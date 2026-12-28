import { hash } from 'node:crypto';
import { once } from 'node:events';
import { type FSWatcher, watch } from 'node:fs';
import { readFile } from 'node:fs/promises';
import {
  Agent as HttpAgent,
  type IncomingHttpHeaders,
  IncomingMessage,
  type OutgoingHttpHeaders,
  type ServerResponse,
  createServer,
  request as httpRequest,
} from 'node:http';
import { Agent as HttpsAgent, request as httpsRequest } from 'node:https';
import { basename, dirname, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import { brotliDecompress, gunzip, inflate, zstdDecompress } from 'node:zlib';

import { Backoff, Lock } from '@zukhruf/async';
import { atomicWrite } from '@zukhruf/fs';
import { createRequestLogger } from 'evlog';
import pMemoize from 'p-memoize';
import { z } from 'zod';

import {
  type AccountEntry,
  type KeychainAccount,
  type NativeAccount,
  type PoolConfig,
  defaultUpstream,
  readConfig,
  sameEmail,
} from './config.ts';
import {
  type Log,
  type RequestDrain,
  initRequestLog,
  messageOf,
} from './logging.ts';

/** `expiresAt` is in ms since the epoch; a setup token from the Keychain never expires (`Infinity`). */
export interface Credential {
  token: string;
  expiresAt: number;
}

/** Where account tokens live. `serve` wires it to the OS keyring (token-store.ts). */
export interface TokenSource {
  read(entry: AccountEntry): Promise<Credential>;
}

export interface PoolOptions {
  configPath: string;
  tokens: TokenSource;
  /** The pool parks accounts until a reset time and throttles Keychain reads, so it takes the clock as an input. */
  now: () => number;
  /** Takes one wide event per request; `serve` wires the NDJSON files. */
  drain: RequestDrain;
  /** Takes one text line per thing the pool did; `serve` writes them to stdout. */
  log: Log;
  /**
   * How long a stop waits for the requests in flight before it cuts them, in ms. The listener closes at once; a new
   * request meanwhile is refused, and Claude Code retries a refused connection for about 170 s (measured on CLI
   * 2.1.332), so the stop must end well inside that window. The LaunchAgent's ExitTimeOut must exceed it.
   */
  stopGrace: number;
  /**
   * How long a request keeps sending again to an upstream it could not connect to, in ms, before the client gets the
   * 502; `serve` passes connectRetryLimit.
   */
  connectRetryLimit: number;
}

export interface PoolHandle extends AsyncDisposable {
  origin: string;
  close: () => Promise<void>;
}

/** A Keychain account stays broken until its Keychain item holds another token; a native account is never broken, only stale until Claude Code refreshes it. */
type Health =
  | { state: 'ok' }
  | { state: 'parked'; until: number; claim: string }
  | { state: 'broken'; failedToken: string | null; checkedAt: number }
  | { state: 'stale'; failedToken: string | null };

interface Knowledge {
  health: Health;
  sevenDayReset: number | undefined;
  fiveHourReset: number | undefined;
}

type Member =
  | { entry: KeychainAccount; credential: Credential | null }
  | { entry: NativeAccount; credential: Credential | null };

/** Narrows the entry per branch, so each member pairs its credential with the kind of entry it came from. */
const memberOf = (
  entry: AccountEntry,
  credential: Credential | null,
): Member =>
  entry.source === 'native' ? { entry, credential } : { entry, credential };

interface Pin {
  alias: string;
  lastUsed: number;
}

/**
 * What one upstream send came to: an answer, or a failure on a socket that never connected, so no byte of the request
 * reached the upstream and sending it again cannot charge or act twice. Any other failure rejects.
 */
type Forwarded =
  | { kind: 'answered'; response: IncomingMessage }
  | { kind: 'unconnected'; error: Error };

interface BufferedResponse {
  status: number;
  headers: IncomingHttpHeaders;
  body: Buffer;
}

/** What one upstream call came to. `ok` is any answer below 400; `aborted` is a call the client's leaving ended. */
type Outcome =
  | 'ok'
  | 'quota-429'
  | 'rate-429'
  | '401'
  | 'subscription-refused'
  | 'upstream-error'
  | 'aborted';

interface Attempt {
  /** The account whose token went upstream; absent when a foreign token, or none, went as the client sent it. */
  account?: string;
  outcome: Outcome;
  status?: number;
  claim?: string;
  reset?: string;
  /** From sending this call to its response headers, on the `now` clock. */
  firstByteMs?: number;
  error?: string;
}

/** Why a bearer that is no pool member goes upstream untouched. */
type PassThrough =
  | { reason: 'excluded'; account: string }
  | { reason: 'not in config' }
  | { reason: 'profile refused'; status: number }
  | { reason: 'profile failed' };

/** Who sent a request: a member by the token the pool holds for it, or by the account its token logs in to. */
type Identity =
  | { kind: 'member'; member: Member; via: 'token' | 'profile' }
  | { kind: 'foreign'; passThrough: PassThrough }
  | { kind: 'none' };

type Caller =
  | { kind: 'member'; account: string; via: 'token' | 'profile' }
  | ({ kind: 'foreign' } & PassThrough)
  | { kind: 'none' };

const callerOf = (identity: Identity): Caller => {
  switch (identity.kind) {
    case 'member':
      return {
        kind: 'member',
        account: identity.member.entry.alias,
        via: identity.via,
      };
    case 'foreign':
      return { kind: 'foreign', ...identity.passThrough };
    case 'none':
      return identity;
  }
};

/** What GET /api/oauth/profile said of a bearer. A setup token lacks the scope it needs and gets a 403. */
type Profile =
  | { kind: 'account'; email: string }
  | { kind: 'refused'; status: number }
  | { kind: 'failed'; error: string };

/** The answer for one bearer, cached under the bearer's SHA-256: the pool never keeps a token it does not hold. */
interface ProfileLookup {
  profile: Profile;
  /** The last line logged for this bearer, so each kind of answer is logged once. */
  logged: string | undefined;
}

/** The part of the profile that Claude Code validates; the rest of the body is ignored. */
const oauthProfile = z.object({
  account: z.object({ uuid: z.string(), email: z.string() }),
  organization: z.object({ uuid: z.string() }),
});

/** The log line of a pass-through. It names the email of an account in no entry, so the owner can add it. */
function passThroughLine(
  { passThrough }: Extract<Identity, { kind: 'foreign' }>,
  profile: Profile,
): string {
  switch (passThrough.reason) {
    case 'excluded':
      return `its account ${passThrough.account} is excluded`;
    case 'not in config':
      return `its account ${profile.kind === 'account' ? profile.email : '?'} is in no entry of the config`;
    case 'profile refused':
      return `the profile endpoint refused it (${passThrough.status})`;
    case 'profile failed':
      return `its profile could not be read (${profile.kind === 'failed' ? profile.error : '?'})`;
  }
}

/** What a request did, for its wide event. It never holds a token, a header value other than the session id, or a body. */
interface Trail {
  session?: string;
  caller: Caller;
  inference: boolean;
  attempts: Attempt[];
  answeredBy?: string;
  moved?: { from: string; to: string };
}

const nativeRereadInterval = 30_000;
/** The account of a token never changes, so an answer lasts; the bound only drops the bearers of expired logins. */
const profileLifetime = 24 * 60 * 60 * 1000;
const failedProfileLifetime = 30_000;
const profileTimeout = 10_000;
const brokenRecheckInterval = 60_000;
const pinIdleLimit = 24 * 60 * 60 * 1000;
/** A quota 429 without a reset header parks the account this long. */
const unknownResetPark = 5 * 60 * 1000;
/** A refused subscription names no time at which it works again, so its account is tried again after this long. */
const refusedSubscriptionPark = 10 * 60 * 1000;
const refusedSubscriptionCode = 'oauth_not_allowed_for_organization';
/**
 * Node abandons each address's connect at this limit (default 500 ms), and an IPv4 connect to api.anthropic.com, 12-33 ms,
 * outlasts 500 ms when one SYN is lost and resent after about 1 s (#7181); a family with no route still fails at once.
 */
const connectAttemptTimeout = 2_500;
/** Node's global agent's settings: `timeout` closes an idle kept-alive socket and never cuts an answer that streams. */
const upstreamAgentOptions = {
  keepAlive: true,
  scheduling: 'lifo',
  timeout: 5_000,
  autoSelectFamilyAttemptTimeout: connectAttemptTimeout,
} as const;
/**
 * A request whose connect fails is sent again for this long (ms), since no byte of it reached the upstream. Measured
 * network drops lasted seconds to about 4 minutes (#6970: 67 EHOSTUNREACH 502s in 4 minutes killed two subagents);
 * 60 s rides out a blip and still lets the client see an outage.
 */
export const connectRetryLimit = 60_000;
/** 250 ms after the first failed connect, then doubling up to 4 s, so a long drop costs few connects. */
const connectRetryBackoff = new Backoff({
  initial: 250,
  multiplier: 2,
  max: 4_000,
  jitter: { kind: 'none' },
});

const hopByHop = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'proxy-connection',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'host',
  'content-length',
]);

const localTime = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** What a restart keeps: the pins and parks it cannot derive again. Broken and stale come back from the tokens. */
const poolState = z.strictObject({
  pins: z.array(
    z.strictObject({
      session: z.string(),
      alias: z.string(),
      lastUsed: z.number(),
    }),
  ),
  accounts: z.array(
    z.strictObject({
      alias: z.string(),
      park: z.strictObject({ until: z.number(), claim: z.string() }).optional(),
      sevenDayReset: z.number().optional(),
      fiveHourReset: z.number().optional(),
    }),
  ),
});
type PoolState = z.infer<typeof poolState>;

async function readState(path: string, log: Log): Promise<PoolState> {
  try {
    return poolState.parse(JSON.parse(await readFile(path, 'utf8')));
  } catch (error) {
    log(`state: starting empty (${stateFailureReason(error)})`);
    return { pins: [], accounts: [] };
  }
}

function stateFailureReason(error: unknown): string {
  if (Error.isError(error) && 'code' in error && error.code === 'ENOENT') {
    return 'no state file';
  }
  if (error instanceof SyntaxError || error instanceof z.ZodError) {
    return 'the state file does not parse';
  }
  return messageOf(error);
}

function forwardableHeaders(headers: IncomingHttpHeaders): OutgoingHttpHeaders {
  const listed = new Set(
    (headers.connection ?? '')
      .split(',')
      .map((name) => name.trim().toLowerCase())
      .filter(Boolean),
  );
  const kept: OutgoingHttpHeaders = {};
  for (const [name, value] of Object.entries(headers)) {
    if (value !== undefined && !hopByHop.has(name) && !listed.has(name)) {
      kept[name] = value;
    }
  }
  return kept;
}

function bearerOf(headers: IncomingHttpHeaders): string | null {
  const match = /^Bearer\s(.+)$/i.exec(headers.authorization ?? '');
  return match?.[1]?.trim() ?? null;
}

function isInference(request: IncomingMessage): boolean {
  const path = new URL(request.url ?? '/', 'http://pool').pathname;
  return (
    request.method === 'POST' &&
    (path === '/v1/messages' || path === '/v1/messages/count_tokens')
  );
}

function header(
  headers: IncomingHttpHeaders,
  name: string,
): string | undefined {
  const value = headers[name];
  return Array.isArray(value) ? value[0] : value;
}

function unixHeader(
  headers: IncomingHttpHeaders,
  name: string,
): number | undefined {
  const value = Number(header(headers, name));
  return Number.isFinite(value) && value > 0 ? value * 1000 : undefined;
}

function isQuotaRejection(response: IncomingMessage): boolean {
  return (
    response.statusCode === 429 &&
    header(response.headers, 'anthropic-ratelimit-unified-status') ===
      'rejected'
  );
}

function outcomeOf(response: IncomingMessage): Outcome {
  const status = response.statusCode ?? 0;
  if (isQuotaRejection(response)) return 'quota-429';
  if (status === 429) return 'rate-429';
  if (status === 401) return '401';
  return status < 400 ? 'ok' : 'upstream-error';
}

async function buffer(
  answer: IncomingMessage | BufferedResponse,
): Promise<BufferedResponse> {
  if (!(answer instanceof IncomingMessage)) {
    return answer;
  }
  const chunks = await answer.toArray();
  return {
    status: answer.statusCode ?? 502,
    headers: answer.headers,
    body: Buffer.concat(chunks),
  };
}

const decoders = new Map<string, (body: Buffer) => Promise<Buffer>>([
  ['br', promisify(brotliDecompress)],
  ['gzip', promisify(gunzip)],
  ['deflate', promisify(inflate)],
  ['zstd', promisify(zstdDecompress)],
]);

const subscriptionRefusal = z.object({
  error: z.object({
    details: z.object({ error_code: z.literal(refusedSubscriptionCode) }),
  }),
});

async function isSubscriptionRefusal({
  headers,
  body,
}: BufferedResponse): Promise<boolean> {
  const encoding = headers['content-encoding'];
  const decode =
    encoding === undefined
      ? (plain: Buffer) => Promise.resolve(plain)
      : decoders.get(encoding);
  if (!decode) {
    return false;
  }
  try {
    const decoded: unknown = JSON.parse((await decode(body)).toString());
    return subscriptionRefusal.safeParse(decoded).success;
  } catch {
    return false;
  }
}

const parksAccount = ({ outcome }: Attempt): boolean =>
  outcome === 'quota-429' || outcome === 'subscription-refused';

class Pool implements Disposable {
  readonly #options: PoolOptions;
  readonly #log: Log;
  readonly #statePath: string;
  #config: PoolConfig;
  #members: Member[] = [];
  readonly #knowledge = new Map<string, Knowledge>();
  readonly #pins = new Map<string, Pin>();
  #nativeRereadAt = Number.NEGATIVE_INFINITY;
  readonly #profiles = new Map<
    string,
    { lookup: ProfileLookup; expiresAt: number }
  >();
  /** One state write at a time; a change counts up #changes, and a write records in #written the count it took in. */
  readonly #writes = new Lock();
  #changes = 0;
  #written = 0;
  /** The upstream's sockets, one agent per scheme, since a config reload may change the upstream's. */
  readonly #httpsAgent = new HttpsAgent(upstreamAgentOptions);
  readonly #httpAgent = new HttpAgent(upstreamAgentOptions);

  constructor(
    options: PoolOptions,
    config: PoolConfig,
    statePath: string,
    log: Log,
  ) {
    this.#options = options;
    this.#config = config;
    this.#statePath = statePath;
    this.#log = log;
  }

  /** Takes back what the last run saved, before the first load: a park outlives the restart, an ended park does not. */
  restore(state: PoolState): void {
    const now = this.#options.now();
    for (const {
      alias,
      park,
      sevenDayReset,
      fiveHourReset,
    } of state.accounts) {
      const health: Health =
        park !== undefined && park.until > now
          ? { state: 'parked', until: park.until, claim: park.claim }
          : { state: 'ok' };
      this.#knowledge.set(alias, { health, sevenDayReset, fiveHourReset });
    }
    for (const { session, alias, lastUsed } of state.pins) {
      if (now - lastUsed <= pinIdleLimit) {
        this.#pins.set(session, { alias, lastUsed });
      }
    }
  }

  #snapshot(): PoolState {
    return {
      pins: [...this.#pins].map(([session, { alias, lastUsed }]) => ({
        session,
        alias,
        lastUsed,
      })),
      accounts: [...this.#knowledge].map(
        ([alias, { health, sevenDayReset, fiveHourReset }]) => ({
          alias,
          ...(health.state === 'parked'
            ? { park: { until: health.until, claim: health.claim } }
            : {}),
          sevenDayReset,
          fiveHourReset,
        }),
      ),
    };
  }

  /** Logs each write it makes, so the log shows what a burst of changes cost. */
  async #write(): Promise<void> {
    const state = this.#snapshot();
    try {
      await atomicWrite(this.#statePath, `${JSON.stringify(state)}\n`, {
        clock: globalThis,
        mode: 0o600,
      });
      this.#log(
        `state: saved (${state.pins.length} pins, ${state.accounts.length} accounts)`,
      );
    } catch (error) {
      this.#log(`state: not saved (${messageOf(error)})`);
    }
  }

  /** A burst of changes costs at most two writes: the one that runs and one more that takes in every change since. */
  #save(): void {
    this.#changes += 1;
    void this.#writeChanges(this.#changes);
  }

  async #writeChanges(change: number): Promise<void> {
    await this.#writes.run(
      async () => {
        // A write that started after this change took it in already.
        if (this.#written >= change) {
          return;
        }
        const through = this.#changes;
        await this.#write();
        this.#written = through;
      },
      { signal: undefined },
    );
  }

  /** The last write, on close: it also keeps each pin's last use, which alone never asks for a write. */
  async flush(): Promise<void> {
    await this.#writes.run(() => this.#write(), { signal: undefined });
  }

  /** Closes the upstream sockets, on close, once the server let no request still use one. */
  [Symbol.dispose](): void {
    this.#httpsAgent.destroy();
    this.#httpAgent.destroy();
  }

  get port(): number {
    return this.#config.port;
  }

  async load(config: PoolConfig): Promise<void> {
    const members = await Promise.all(
      config.rotation.map(async (entry): Promise<Member> => {
        try {
          return memberOf(entry, await this.#options.tokens.read(entry));
        } catch (error) {
          this.#log(
            `account ${entry.alias}: token unavailable (${messageOf(error)})`,
          );
          return memberOf(entry, null);
        }
      }),
    );
    const now = this.#options.now();
    for (const { entry, credential } of members) {
      const known = this.#knowledgeOf(entry.alias);
      // A reload re-reads every token, so only a park survives it.
      if (known.health.state === 'parked') {
        continue;
      }
      if (credential === null) {
        known.health =
          entry.source === 'native'
            ? { state: 'stale', failedToken: null }
            : { state: 'broken', failedToken: null, checkedAt: now };
      } else if (entry.source === 'native' && credential.expiresAt <= now) {
        known.health = { state: 'stale', failedToken: credential.token };
      } else {
        known.health = { state: 'ok' };
      }
    }
    if (config.port !== this.#config.port) {
      this.#log(`config: port ${config.port} takes effect after a restart`);
    }
    this.#config = { ...config, port: this.#config.port };
    this.#members = members;
  }

  #knowledgeOf(alias: string): Knowledge {
    let known = this.#knowledge.get(alias);
    if (!known) {
      known = {
        health: { state: 'ok' },
        sevenDayReset: undefined,
        fiveHourReset: undefined,
      };
      this.#knowledge.set(alias, known);
    }
    return known;
  }

  /** The health at this moment: a park ends by itself when its reset time passes. */
  #healthOf(alias: string): Health {
    const known = this.#knowledgeOf(alias);
    if (
      known.health.state === 'parked' &&
      known.health.until <= this.#options.now()
    ) {
      known.health = { state: 'ok' };
      this.#save();
    }
    return known.health;
  }

  #nativeMember(): Extract<Member, { entry: NativeAccount }> | undefined {
    return this.#members.find(
      (member): member is Extract<Member, { entry: NativeAccount }> =>
        member.entry.source === 'native',
    );
  }

  /**
   * Claude Code owns the native login and refreshes it; to recover a stale login the pool reads it again at most once
   * per 30 s. A call that comes while a read runs joins it (`cache: false` keeps p-memoize's dedupe of calls in flight
   * and nothing else).
   */
  readonly #rereadNative = pMemoize(
    async (): Promise<void> => {
      if (this.#options.now() - this.#nativeRereadAt < nativeRereadInterval) {
        return;
      }
      const native = this.#nativeMember();
      if (!native) {
        return;
      }
      this.#nativeRereadAt = this.#options.now();
      try {
        native.credential = await this.#options.tokens.read(native.entry);
      } catch (error) {
        this.#log(
          `account ${native.entry.alias}: token unavailable (${messageOf(error)})`,
        );
        return;
      }
      const known = this.#knowledgeOf(native.entry.alias);
      const { credential } = native;
      if (
        known.health.state === 'stale' &&
        credential.token !== known.health.failedToken &&
        credential.expiresAt > this.#options.now()
      ) {
        known.health = { state: 'ok' };
        this.#log(`account ${native.entry.alias} recovered: new token`);
      }
    },
    { cache: false, cacheKey: () => 'native' },
  );

  /**
   * A broken Keychain account is read again at most once per 60 s; a new token in its item brings it back.
   * A call for an account whose recheck runs joins it (`cache: false`: only the dedupe of calls in flight).
   */
  readonly #brokenRecheck = pMemoize(
    async (member: Member, entry: KeychainAccount): Promise<void> => {
      const { alias } = entry;
      const known = this.#knowledgeOf(alias);
      if (
        known.health.state !== 'broken' ||
        this.#options.now() - known.health.checkedAt < brokenRecheckInterval
      ) {
        return;
      }
      const failedToken = known.health.failedToken;
      known.health = {
        state: 'broken',
        failedToken,
        checkedAt: this.#options.now(),
      };
      try {
        const credential = await this.#options.tokens.read(entry);
        if (
          credential.token !== failedToken &&
          this.#members.includes(member)
        ) {
          member.credential = credential;
          known.health = { state: 'ok' };
          this.#log(`account ${alias} recovered: new token`);
        }
      } catch (error) {
        this.#log(`account ${alias}: token unavailable (${messageOf(error)})`);
      }
    },
    { cache: false, cacheKey: ([, entry]) => entry.alias },
  );

  /** Brings stale and broken accounts back when their token source holds a usable token again. */
  async #recover(member: Member): Promise<void> {
    if (member.entry.source === 'native') {
      const health = this.#healthOf(member.entry.alias);
      const expired =
        member.credential !== null &&
        member.credential.expiresAt <= this.#options.now();
      if (health.state === 'stale' || (health.state === 'ok' && expired)) {
        await this.#rereadNative();
        const after = this.#knowledgeOf(member.entry.alias);
        if (
          member.credential !== null &&
          member.credential.expiresAt <= this.#options.now() &&
          after.health.state === 'ok'
        ) {
          after.health = {
            state: 'stale',
            failedToken: member.credential.token,
          };
          this.#log(
            `account ${member.entry.alias}: stale (token expired; waiting for Claude Code to refresh it)`,
          );
        }
      }
    } else if (this.#healthOf(member.entry.alias).state === 'broken') {
      await this.#brokenRecheck(member, member.entry);
    }
  }

  /**
   * A bearer the pool holds is that member. Any other bearer is known by the account it logs in to: the same account
   * logs in with other tokens on other machines, and Claude Code refreshes its own login.
   */
  async #identify(bearer: string | null): Promise<Identity> {
    if (bearer === null) {
      return { kind: 'none' };
    }
    const held = this.#members.find(
      (member) => member.credential?.token === bearer,
    );
    if (held) {
      return { kind: 'member', member: held, via: 'token' };
    }
    const lookup = await this.#lookup(bearer);
    const { profile } = lookup;
    const identity = this.#identityOf(profile);
    const line =
      identity.kind === 'member'
        ? `a login the pool holds no token of is account ${identity.member.entry.alias}`
        : `a token passes through untouched: ${passThroughLine(identity, profile)}`;
    if (lookup.logged !== line) {
      lookup.logged = line;
      this.#log(line);
    }
    return identity;
  }

  /** Matched on the config at hand, so a reload that moves an account takes effect at the next request. */
  #identityOf(profile: Profile): Exclude<Identity, { kind: 'none' }> {
    if (profile.kind === 'refused') {
      return {
        kind: 'foreign',
        passThrough: { reason: 'profile refused', status: profile.status },
      };
    }
    if (profile.kind === 'failed') {
      return { kind: 'foreign', passThrough: { reason: 'profile failed' } };
    }
    const member = this.#members.find((candidate) =>
      sameEmail(candidate.entry.email, profile.email),
    );
    if (member) {
      return { kind: 'member', member, via: 'profile' };
    }
    const excluded = this.#config.excluded.find((entry) =>
      sameEmail(entry.email, profile.email),
    );
    return {
      kind: 'foreign',
      passThrough: excluded
        ? { reason: 'excluded', account: excluded.alias }
        : { reason: 'not in config' },
    };
  }

  /**
   * The profile of a bearer, asked once and kept for its lifetime; a call for a bearer whose lookup runs joins it.
   * A failed lookup (no answer, a 5xx) is kept only briefly, so a blip never strands a member's login.
   */
  readonly #lookup = pMemoize(
    async (bearer: string): Promise<ProfileLookup> => ({
      profile: await this.#askProfile(bearer),
      logged: undefined,
    }),
    {
      cacheKey: ([bearer]) => hash('sha256', bearer, 'base64url'),
      cache: {
        has: (digest) =>
          (this.#profiles.get(digest)?.expiresAt ?? 0) > this.#options.now(),
        get: (digest) => this.#profiles.get(digest)?.lookup,
        set: (digest, lookup) => {
          const now = this.#options.now();
          for (const [seen, { expiresAt }] of this.#profiles) {
            if (expiresAt <= now) this.#profiles.delete(seen);
          }
          const lifetime =
            lookup.profile.kind === 'failed'
              ? failedProfileLifetime
              : profileLifetime;
          this.#profiles.set(digest, { lookup, expiresAt: now + lifetime });
        },
      },
    },
  );

  /**
   * Asks the upstream the pool sends every request to, with the headers Claude Code sends to this endpoint, through the
   * pool's agents, so a slow connect gets the same time as a forwarded request's.
   */
  async #askProfile(bearer: string): Promise<Profile> {
    const url = new URL(
      '/api/oauth/profile',
      this.#config.upstream ?? defaultUpstream,
    );
    const [send, agent] =
      url.protocol === 'https:'
        ? [httpsRequest, this.#httpsAgent]
        : [httpRequest, this.#httpAgent];
    try {
      const { promise, resolve, reject } =
        Promise.withResolvers<IncomingMessage>();
      const headers = {
        authorization: `Bearer ${bearer}`,
        'anthropic-beta': 'oauth-2025-04-20',
      };
      // The timeout bounds the body too: the signal ends the response that is still arriving.
      const signal = AbortSignal.timeout(profileTimeout);
      send(url, { headers, signal, agent }, resolve).on('error', reject).end();
      const response = await promise;
      // Read whole, so the socket goes back to the agent and a failure mid-body lands in this catch.
      const body = Buffer.concat(await response.toArray()).toString();
      const status = response.statusCode ?? 0;
      if (status === 401 || status === 403) {
        return { kind: 'refused', status };
      }
      if (status < 200 || status > 299) {
        return { kind: 'failed', error: `status ${status}` };
      }
      const parsed = oauthProfile.safeParse(JSON.parse(body));
      return parsed.success
        ? { kind: 'account', email: parsed.data.account.email }
        : { kind: 'failed', error: 'the profile does not parse' };
    } catch (error) {
      return { kind: 'failed', error: messageOf(error) };
    }
  }

  #prunePins(): void {
    const now = this.#options.now();
    for (const [session, pin] of this.#pins) {
      if (now - pin.lastUsed > pinIdleLimit) {
        this.#pins.delete(session);
      }
    }
  }

  /**
   * The pin comes first, and a session does not go back after a reset: the prompt cache belongs to one account.
   */
  async #choose(
    session: string | undefined,
    attempted: ReadonlySet<string>,
  ): Promise<Member | undefined> {
    const open = this.#members.filter(
      (member) => !attempted.has(member.entry.alias),
    );
    await Promise.all(open.map((member) => this.#recover(member)));
    const usable = open.filter(
      (member) =>
        member.credential !== null &&
        this.#healthOf(member.entry.alias).state === 'ok',
    );
    const pinned = session === undefined ? undefined : this.#pins.get(session);
    return (
      usable.find((member) => member.entry.alias === pinned?.alias) ?? usable[0]
    );
  }

  #why(alias: string): string {
    if (!this.#members.some((member) => member.entry.alias === alias)) {
      return 'excluded';
    }
    const health = this.#healthOf(alias);
    if (health.state === 'parked') {
      const then =
        health.claim === refusedSubscriptionCode ? 'tried again' : 'resets';
      return `${health.claim}, ${then} ${localTime.format(health.until)}`;
    }
    return health.state;
  }

  #observe(alias: string, response: IncomingMessage): void {
    const known = this.#knowledgeOf(alias);
    known.sevenDayReset =
      unixHeader(response.headers, 'anthropic-ratelimit-unified-7d-reset') ??
      known.sevenDayReset;
    known.fiveHourReset =
      unixHeader(response.headers, 'anthropic-ratelimit-unified-5h-reset') ??
      known.fiveHourReset;
    const status = response.statusCode ?? 0;
    if (known.health.state === 'parked' && status >= 200 && status < 300) {
      known.health = { state: 'ok' };
      this.#save();
    }
  }

  #park(alias: string, response: IncomingMessage, attempt: Attempt): void {
    const { claim, until } =
      attempt.outcome === 'subscription-refused'
        ? {
            claim: refusedSubscriptionCode,
            until: this.#options.now() + refusedSubscriptionPark,
          }
        : {
            claim:
              header(
                response.headers,
                'anthropic-ratelimit-unified-representative-claim',
              ) ?? 'unknown',
            until:
              unixHeader(
                response.headers,
                'anthropic-ratelimit-unified-reset',
              ) ?? this.#options.now() + unknownResetPark,
          };
    this.#knowledgeOf(alias).health = { state: 'parked', until, claim };
    this.#save();
    this.#log(`parked ${alias} until ${localTime.format(until)} (${claim})`);
    attempt.claim = claim;
    attempt.reset = new Date(until).toISOString();
  }

  /**
   * One upstream call on one account, recorded on the request's trail. A send that never connected goes again, on the
   * same account, after a doubling wait, until connectRetryLimit; each send is an attempt on the trail. `answer` is what
   * the client gets: the response itself, or its read copy when it is a 403, whose body says what it refuses.
   */
  async #send(
    trail: Trail,
    account: string | undefined,
    request: IncomingMessage,
    body: Buffer,
    authorization: string | undefined,
    signal: AbortSignal,
  ): Promise<{
    response: IncomingMessage;
    answer: IncomingMessage | BufferedResponse;
    attempt: Attempt;
  }> {
    const accountField = account === undefined ? {} : { account };
    const failed = (error: unknown): Attempt => ({
      ...accountField,
      outcome: signal.aborted ? 'aborted' : 'upstream-error',
      error: messageOf(error),
    });
    // The real clock, as the waits are real timers.
    const giveUpAt = performance.now() + this.#options.connectRetryLimit;
    for (let retries = 0; ; retries += 1) {
      const sentAt = this.#options.now();
      let forwarded: Forwarded;
      try {
        forwarded = await this.#forward(request, body, authorization, signal);
      } catch (error) {
        trail.attempts.push(failed(error));
        throw error;
      }
      if (forwarded.kind === 'answered') {
        const { response } = forwarded;
        const attempt: Attempt = {
          ...accountField,
          outcome: outcomeOf(response),
          status: response.statusCode ?? 0,
          firstByteMs: this.#options.now() - sentAt,
        };
        trail.attempts.push(attempt);
        if (response.statusCode !== 403) {
          return { response, answer: response, attempt };
        }
        const answer = await buffer(response);
        if (await isSubscriptionRefusal(answer)) {
          attempt.outcome = 'subscription-refused';
        }
        return { response, answer, attempt };
      }
      trail.attempts.push(failed(forwarded.error));
      const wait = connectRetryBackoff.duration(retries);
      if (signal.aborted || performance.now() + wait > giveUpAt) {
        throw forwarded.error;
      }
      this.#log(
        `upstream: connect failed (${messageOf(forwarded.error)}), retry ${retries + 1} in ${wait} ms`,
      );
      // Rejects when the client leaves, which ends the request with no answer.
      await delay(wait, undefined, { signal });
    }
  }

  /**
   * One send. It is `unconnected` only when it failed while the socket the agent gave it was still connecting; a
   * kept-alive socket was connected before, so its failure rejects, as does one before any socket or after the connect.
   */
  #forward(
    request: IncomingMessage,
    body: Buffer,
    authorization: string | undefined,
    signal: AbortSignal,
  ): Promise<Forwarded> {
    const url = new URL(
      request.url ?? '/',
      this.#config.upstream ?? defaultUpstream,
    );
    const headers = forwardableHeaders(request.headers);
    if (authorization === undefined) {
      delete headers.authorization;
    } else {
      headers.authorization = authorization;
    }
    if (body.length > 0 || request.headers['content-length'] !== undefined) {
      headers['content-length'] = body.length;
    }
    const [send, agent] =
      url.protocol === 'https:'
        ? [httpsRequest, this.#httpsAgent]
        : [httpRequest, this.#httpAgent];
    // No timeout: an answer streams for as long as the model writes. The signal ends it when the client leaves.
    const { promise, resolve, reject } = Promise.withResolvers<Forwarded>();
    let socket: 'none' | 'connecting' | 'connected' = 'none';
    const outgoing = send(
      url,
      { method: request.method, headers, signal, agent },
      (response) => resolve({ kind: 'answered', response }),
    );
    outgoing.once('socket', (given) => {
      if (given.connecting) {
        socket = 'connecting';
        given.once('connect', () => {
          socket = 'connected';
        });
      } else {
        socket = 'connected';
      }
    });
    outgoing.on('error', (error) => {
      if (socket === 'connecting') {
        resolve({ kind: 'unconnected', error });
      } else {
        reject(error);
      }
    });
    outgoing.end(body);
    return promise;
  }

  async #relay(
    answer: IncomingMessage | BufferedResponse,
    client: ServerResponse,
  ): Promise<void> {
    const headers = forwardableHeaders(answer.headers);
    if (answer instanceof IncomingMessage) {
      client.writeHead(answer.statusCode ?? 502, headers);
      await pipeline(answer, client);
    } else {
      client.writeHead(answer.status, headers);
      client.end(answer.body);
    }
  }

  /** Answers one client request, and records it as one wide event unless it is the pool's own status endpoint. */
  async handle(
    request: IncomingMessage,
    client: ServerResponse,
  ): Promise<void> {
    const path = new URL(request.url ?? '/', 'http://pool').pathname;
    if (request.method === 'GET' && path === '/_pool/status') {
      const status = await this.status();
      client.writeHead(200, { 'content-type': 'application/json' });
      client.end(JSON.stringify(status));
      return;
    }
    const startedAt = this.#options.now();
    const event = createRequestLogger({ method: request.method, path });
    const trail: Trail = {
      caller: { kind: 'none' },
      inference: isInference(request),
      attempts: [],
    };
    const abort = new AbortController();
    client.on('close', () => {
      if (!client.writableFinished) {
        abort.abort();
      }
    });
    try {
      await this.#route(request, client, trail, abort.signal);
    } catch (error) {
      // A client that left reads no answer, and its leaving is no error.
      if (!abort.signal.aborted) {
        event.error(Error.isError(error) ? error : new Error(String(error)));
        if (client.headersSent) {
          client.destroy();
        } else {
          client.writeHead(502, { 'content-type': 'text/plain' });
          client.end(
            `claude-pool: upstream unreachable (${messageOf(error)})\n`,
          );
        }
      }
    } finally {
      event.set({
        ...trail,
        clientLeft: abort.signal.aborted,
        ...(client.headersSent ? { status: client.statusCode } : {}),
      });
      event.emit({ _durationMs: this.#options.now() - startedAt });
    }
  }

  async #route(
    request: IncomingMessage,
    client: ServerResponse,
    trail: Trail,
    signal: AbortSignal,
  ): Promise<void> {
    const body = Buffer.concat(await request.toArray());
    const identity = await this.#identify(bearerOf(request.headers));
    trail.caller = callerOf(identity);
    const caller = identity.kind === 'member' ? identity.member : undefined;
    const session = header(request.headers, 'x-claude-code-session-id');
    if (session !== undefined) {
      trail.session = session;
    }
    if (!caller || !trail.inference) {
      const { answer } = await this.#send(
        trail,
        caller?.entry.alias,
        request,
        body,
        request.headers.authorization,
        signal,
      );
      if (caller) {
        trail.answeredBy = caller.entry.alias;
      }
      await this.#relay(answer, client);
      return;
    }
    this.#prunePins();
    const pinned =
      session === undefined ? undefined : this.#pins.get(session)?.alias;
    const attempted = new Set<string>();
    // A session with no pin was on no account, so never count a move from the caller's.
    let movedFrom = pinned;
    const rejections = new Map<string, BufferedResponse>();
    for (;;) {
      const target = await this.#choose(session, attempted);
      if (!target?.credential) {
        await this.#answerWhenNoneIsOpen(
          request,
          body,
          client,
          caller,
          rejections,
          trail,
          signal,
        );
        return;
      }
      const alias = target.entry.alias;
      attempted.add(alias);
      movedFrom ??= alias;
      // On its own account a caller keeps its own token: it may be a login of that account the pool does not hold.
      const { response, answer, attempt } = await this.#send(
        trail,
        alias,
        request,
        body,
        target === caller
          ? request.headers.authorization
          : `Bearer ${target.credential.token}`,
        signal,
      );
      this.#observe(alias, response);
      if (parksAccount(attempt)) {
        this.#park(alias, response, attempt);
        rejections.set(alias, await buffer(answer));
        continue;
      }
      if (response.statusCode === 401 && target !== caller) {
        response.resume();
        const failedToken = target.credential.token;
        if (target.entry.source === 'native') {
          this.#knowledgeOf(alias).health = { state: 'stale', failedToken };
          this.#log(`account ${alias}: stale (401 on its cached token)`);
          void this.#rereadNative();
        } else {
          this.#knowledgeOf(alias).health = {
            state: 'broken',
            failedToken,
            checkedAt: Number.NEGATIVE_INFINITY,
          };
          this.#log(`account ${alias}: broken (401)`);
        }
        continue;
      }
      if (movedFrom !== alias) {
        trail.moved = { from: movedFrom, to: alias };
        this.#log(
          `session ${session?.slice(0, 8) ?? '(none)'} ${movedFrom} → ${alias} (${this.#why(movedFrom)})`,
        );
      }
      if (session !== undefined) {
        this.#pins.set(session, { alias, lastUsed: this.#options.now() });
        if (pinned !== alias) {
          this.#save();
        }
      }
      trail.answeredBy = alias;
      await this.#relay(answer, client);
      return;
    }
  }

  /**
   * Every account is parked, broken or stale. The client gets Anthropic's own answer from the parked account that
   * comes back first: the rejection it gave this request, or a fresh answer when it was parked before (its park may be over).
   * An account at a quota limit answers before one whose subscription is refused: the limit is what the client can wait for.
   * With no parked account, the caller's own token gets the real answer.
   */
  async #answerWhenNoneIsOpen(
    request: IncomingMessage,
    body: Buffer,
    client: ServerResponse,
    caller: Member,
    rejections: ReadonlyMap<string, BufferedResponse>,
    trail: Trail,
    signal: AbortSignal,
  ): Promise<void> {
    const until = (member: Member) => {
      const health = this.#healthOf(member.entry.alias);
      return health.state === 'parked'
        ? health.until
        : Number.POSITIVE_INFINITY;
    };
    const refused = (member: Member) => {
      const health = this.#healthOf(member.entry.alias);
      return (
        health.state === 'parked' && health.claim === refusedSubscriptionCode
      );
    };
    const soonest = this.#members
      .filter(
        (member) =>
          member.credential !== null &&
          until(member) !== Number.POSITIVE_INFINITY,
      )
      .toSorted(
        (left, right) =>
          Number(refused(left)) - Number(refused(right)) ||
          until(left) - until(right),
      )[0];
    if (!soonest?.credential) {
      const { answer } = await this.#send(
        trail,
        caller.entry.alias,
        request,
        body,
        request.headers.authorization,
        signal,
      );
      trail.answeredBy = caller.entry.alias;
      await this.#relay(answer, client);
      return;
    }
    const alias = soonest.entry.alias;
    trail.answeredBy = alias;
    const rejection = rejections.get(alias);
    if (rejection) {
      await this.#relay(rejection, client);
      return;
    }
    const { response, answer, attempt } = await this.#send(
      trail,
      alias,
      request,
      body,
      `Bearer ${soonest.credential.token}`,
      signal,
    );
    this.#observe(alias, response);
    if (parksAccount(attempt)) {
      this.#park(alias, response, attempt);
    }
    await this.#relay(answer, client);
  }

  async status(): Promise<PoolStatus> {
    await Promise.all(this.#members.map((member) => this.#recover(member)));
    this.#prunePins();
    const iso = (time: number | undefined) =>
      time === undefined ? null : new Date(time).toISOString();
    const view = (
      entry: AccountEntry,
      list: 'rotation' | 'excluded',
    ): PoolStatus['accounts'][number] => {
      const known = this.#knowledgeOf(entry.alias);
      const health = this.#healthOf(entry.alias);
      const listed = {
        alias: entry.alias,
        list,
        sevenDayReset: iso(known.sevenDayReset),
        fiveHourReset: iso(known.fiveHourReset),
      };
      return health.state === 'parked'
        ? {
            ...listed,
            state: health.state,
            parkedUntil: new Date(health.until).toISOString(),
            claim: health.claim,
          }
        : { ...listed, state: health.state };
    };
    return {
      accounts: [
        ...this.#config.rotation.map((entry) => view(entry, 'rotation')),
        ...this.#config.excluded.map((entry) => view(entry, 'excluded')),
      ],
      pinnedSessions: this.#pins.size,
    };
  }
}

const resetTime = z.iso.datetime().nullable();
const listedAccount = {
  alias: z.string(),
  list: z.enum(['rotation', 'excluded']),
  sevenDayReset: resetTime,
  fiveHourReset: resetTime,
};

/** The body of GET /_pool/status; the CLI parses it with this schema. */
export const poolStatus = z.strictObject({
  accounts: z.array(
    z.discriminatedUnion('state', [
      z.strictObject({
        ...listedAccount,
        state: z.literal('parked'),
        parkedUntil: z.iso.datetime(),
        claim: z.string(),
      }),
      z.strictObject({
        ...listedAccount,
        state: z.enum(['ok', 'broken', 'stale']),
      }),
    ]),
  ),
  pinnedSessions: z.int().min(0),
});
export type PoolStatus = z.infer<typeof poolStatus>;

export async function startPool(options: PoolOptions): Promise<PoolHandle> {
  await using resources = new AsyncDisposableStack();
  const { log } = options;
  initRequestLog(options.drain);
  // Disposed last: the requests the drain lets finish, and those it cuts, emit their events before this flush.
  resources.defer(() => options.drain.flush());
  const config = await readConfig(options.configPath);
  const statePath = join(dirname(options.configPath), 'state.json');
  // Disposed after the server closes and the state's last write, so no request still uses an upstream socket.
  const pool = resources.use(new Pool(options, config, statePath, log));
  pool.restore(await readState(statePath, log));
  await pool.load(config);
  // Disposed after the server closes, so no request changes the state after its last write.
  resources.defer(() => pool.flush());

  /**
   * One reload at a time; an event counts up changes, and a reload records in loaded the count it took in. Copied from
   * Pool's #writeChanges, so a fix in one goes into both. Here the count is recorded before the work, not after it: the
   * lock makes the two equal.
   */
  const reloads = new Lock();
  let changes = 0;
  let loaded = 0;
  const reload = async (change: number) => {
    await reloads.run(
      async () => {
        // A reload that started after this change took it in already.
        if (loaded >= change) {
          return;
        }
        loaded = changes;
        try {
          await pool.load(await readConfig(options.configPath));
          log('config: reloaded');
        } catch (error) {
          log(`config: kept the previous accounts (${messageOf(error)})`);
        }
      },
      { signal: undefined },
    );
  };
  // The directory, not the file: an atomic write replaces the file, and a watch on the old file sees nothing after it.
  // The filter on the config's name keeps the pool's own state.json writes from reloading the config.
  const watcher: FSWatcher = watch(
    dirname(options.configPath),
    (_event, file) => {
      if (file === basename(options.configPath)) {
        changes += 1;
        void reload(changes);
      }
    },
  );
  resources.defer(async () => {
    watcher.close();
    // The lock is given in the order asked for, so this waits for every reload asked for before the stop.
    await reloads.run(async () => {}, { signal: undefined });
  });

  // The requests in flight, so a stop can let them finish; settles when the last one ends during a stop.
  const inFlight = new Set<ServerResponse>();
  let stopping = false;
  const allFinished = Promise.withResolvers<undefined>();
  // handle answers a failed request itself (a 502, or a cut stream), so its event records how the request ended.
  const server = createServer((request, response) => {
    if (stopping) {
      // A request on a kept-alive connection during a stop is served, and its connection then closes.
      response.shouldKeepAlive = false;
    }
    inFlight.add(response);
    response.on('close', () => {
      inFlight.delete(response);
      if (stopping && inFlight.size === 0) allFinished.resolve(undefined);
    });
    void pool.handle(request, response);
  });
  const listening = once(server, 'listening');
  server.listen(pool.port, '127.0.0.1');
  await listening;
  resources.defer(async () => {
    stopping = true;
    const closed = server[Symbol.asyncDispose]();
    server.closeIdleConnections();
    if (inFlight.size > 0) {
      log(
        `stop: ${inFlight.size} request(s) in flight; waiting up to ${options.stopGrace / 1000} s`,
      );
      const grace = new AbortController();
      const finished = await Promise.race([
        allFinished.promise.then(() => true),
        delay(options.stopGrace, false, { signal: grace.signal }).catch(
          (error: unknown) => {
            // The abort below ends the timer once every request finished; any other failure is real.
            if (grace.signal.aborted) return false;
            throw error;
          },
        ),
      ]);
      grace.abort();
      log(
        finished
          ? 'stop: every request finished'
          : `stop: cut ${inFlight.size} request(s) at the grace limit`,
      );
    }
    server.closeAllConnections();
    await closed;
  });
  const address = server.address();
  if (address === null || typeof address === 'string') {
    throw new Error('claude-pool: the server has no TCP address');
  }

  const owned = resources.move();
  const close = () => owned.disposeAsync();
  return {
    origin: `http://127.0.0.1:${address.port}`,
    close,
    [Symbol.asyncDispose]: close,
  };
}
