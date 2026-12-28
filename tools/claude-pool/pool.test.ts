import assert from 'node:assert/strict';
import { AsyncLocalStorage } from 'node:async_hooks';
import { subscribe, unsubscribe } from 'node:diagnostics_channel';
import { readFile, rename, stat, writeFile } from 'node:fs/promises';
import { ClientRequest, request as httpRequest } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import {
  brotliCompressSync,
  deflateSync,
  gzipSync,
  zstdCompressSync,
} from 'node:zlib';

import { TemporaryFiles } from '@zukhruf/fs';
import { TcpEndpoint } from '@zukhruf/net';
import { HttpServer } from '@zukhruf/net/http';
import { Command, ExitError } from '@zukhruf/process';
import { waitFor } from '@zukhruf/testing/async';
import type { DrainContext, WideEvent } from 'evlog';
import { z } from 'zod';

import { add } from './accounts.ts';
import {
  type AccountEntry,
  type KeychainAccount,
  readConfig,
} from './config.ts';
import {
  type Credential,
  type PoolStatus,
  connectRetryLimit,
  startPool,
  poolStatus as statusSchema,
} from './pool.ts';

const hour = 60 * 60 * 1000;
const day = 24 * hour;
const forever = Number.POSITIVE_INFINITY;

interface Seen {
  method: string;
  path: string;
  headers: IncomingMessage['headers'];
  authorization: string | undefined;
  body: string;
}

type Answer = (seen: Seen, response: ServerResponse) => void | Promise<void>;

const profilePath = '/api/oauth/profile';

/**
 * Stands in for api.anthropic.com: a real HTTP server that records each request it receives. GET /api/oauth/profile
 * answers as Anthropic does: the account of a login token in `logins` (token → email), and a 403 for any other token,
 * as for a setup token, which lacks the scope.
 */
async function fakeAnthropic(
  answer: Answer,
  logins: ReadonlyMap<string, string> = new Map(),
  endpoint = new TcpEndpoint(),
) {
  const seen: Seen[] = [];
  const server = await new HttpServer(
    async (request: IncomingMessage, response) => {
      const body = Buffer.concat(await request.toArray()).toString();
      const record: Seen = {
        method: request.method ?? '',
        path: request.url ?? '',
        headers: request.headers,
        authorization: request.headers.authorization,
        body,
      };
      seen.push(record);
      if (record.method === 'GET' && record.path === profilePath) {
        const email = logins.get(
          record.authorization?.slice('Bearer '.length) ?? '',
        );
        if (email === undefined) {
          response.writeHead(403, { 'content-type': 'application/json' });
          response.end(
            '{"type":"error","error":{"type":"permission_error","message":"OAuth token does not meet scope requirement any_of(user:profile, user:office)"}}',
          );
        } else {
          response.writeHead(200, { 'content-type': 'application/json' });
          response.end(
            JSON.stringify({
              account: { uuid: `uuid-${email}`, email },
              organization: { uuid: 'organization-uuid' },
            }),
          );
        }
        return;
      }
      await answer(record, response);
    },
  ).serve(endpoint);
  const isLookup = (record: Seen) =>
    record.method === 'GET' && record.path === profilePath;
  return Object.assign(server, {
    seen,
    /** The token of each request other than a profile lookup. */
    tokens: () =>
      seen
        .filter((record) => !isLookup(record))
        .map((record) => record.authorization),
    /** The token of each profile lookup. */
    lookups: () =>
      seen
        .filter((record) => isLookup(record))
        .map((record) => record.authorization),
  });
}

/** The token a request carried, for a fake upstream that answers by it. */
function sentToken(seen: Seen): string {
  if (seen.authorization === undefined) {
    throw new Error(`${seen.method} ${seen.path} came with no token`);
  }
  return seen.authorization;
}

const unix = (time: number) => String(Math.floor(time / 1000));

/** A success as Anthropic sends it to a subscription: the unified rate-limit headers and an SSE body. */
function allowed(
  response: ServerResponse,
  body: string,
  resets: { sevenDay: number; fiveHour: number },
) {
  response.writeHead(200, {
    'content-type': 'text/event-stream',
    'anthropic-ratelimit-unified-status': 'allowed',
    'anthropic-ratelimit-unified-7d-status': 'allowed',
    'anthropic-ratelimit-unified-7d-reset': unix(resets.sevenDay),
    'anthropic-ratelimit-unified-5h-reset': unix(resets.fiveHour),
  });
  response.end(body);
}

/** The 429 of an exhausted subscription, with the header set measured from a rejected account. */
function rejected(
  response: ServerResponse,
  body: string,
  limit: { claim: 'seven_day' | 'five_hour'; reset: number; sevenDay: number },
) {
  response.writeHead(429, {
    'content-type': 'application/json',
    'anthropic-ratelimit-unified-status': 'rejected',
    'anthropic-ratelimit-unified-representative-claim': limit.claim,
    'anthropic-ratelimit-unified-reset': unix(limit.reset),
    'anthropic-ratelimit-unified-7d-status':
      limit.claim === 'seven_day' ? 'rejected' : 'allowed',
    'anthropic-ratelimit-unified-7d-utilization':
      limit.claim === 'seven_day' ? '1.0' : '0.4',
    'anthropic-ratelimit-unified-7d-reset': unix(limit.sevenDay),
    'anthropic-ratelimit-unified-overage-status': 'rejected',
  });
  response.end(body);
}

function unauthorized(response: ServerResponse) {
  response.writeHead(401, { 'content-type': 'application/json' });
  response.end(
    '{"type":"error","error":{"type":"authentication_error","message":"OAuth token has expired."}}',
  );
}

/** The body of the 403 for an account whose subscription ended, as captured from Anthropic. */
const refusal =
  '{"type":"error","error":{"type":"permission_error","message":"OAuth authentication is currently not allowed for this organization.","details":{"error_code":"oauth_not_allowed_for_organization"}},"request_id":"req_1"}';

function forbidden(
  response: ServerResponse,
  body: string | Buffer,
  encoding?: string,
) {
  response.writeHead(403, {
    'content-type': 'application/json',
    'x-should-retry': 'false',
    ...(encoding === undefined ? {} : { 'content-encoding': encoding }),
  });
  response.end(body);
}

const keychainEntry = (alias: string): AccountEntry => ({
  alias,
  email: `${alias}@example.com`,
  source: 'keychain',
  service: `${alias}-oauth-token`,
  account: `${alias}@example.com`,
});

const nativeEntry = (alias: string): AccountEntry => ({
  alias,
  email: `${alias}@example.com`,
  source: 'native',
});

const setupToken = (token: string): Credential => ({
  token,
  expiresAt: forever,
});

/**
 * evlog keeps one drain per process, and the pools of this file run at the same time, so they share this drain. It gives
 * each event to the pool whose request emitted it: each test pool starts inside poolEvents.run with its own list.
 */
const poolEvents = new AsyncLocalStorage<WideEvent[]>();
const routedDrain = Object.assign(
  (context: DrainContext) => {
    const events = poolEvents.getStore();
    if (!events) throw new Error('a wide event came from outside a test pool');
    events.push(context.event);
  },
  { flush: async () => {} },
);

/** Starts the pool on port 0 over a config file in a temp directory, with tokens from `tokens` in place of the Keychain. */
async function startTestPool(setup: {
  upstream: string;
  rotation: AccountEntry[];
  excluded?: AccountEntry[];
  tokens: Map<string, Credential>;
  now: () => number;
  /** Records the alias of each token read: each one is a Keychain access in production. */
  reads?: string[];
  /** Runs in each token read before it answers, so a test can hold a load as a slow keyring does. */
  onRead?: () => Promise<void>;
  /** The config directory of an earlier pool, so this one starts as that pool restarted; the caller removes it. */
  directory?: string;
  /** How long close() waits for requests in flight; short here, so a test that leaves a stream open still ends fast. */
  stopGrace?: number;
  /** How long a request whose connect fails is sent again; production's limit unless a test needs it shorter. */
  connectRetryLimit?: number;
  /** Sees each log line as the pool logs it, after it is collected, so a test can act at that exact point. */
  onLog?: (line: string) => void;
}) {
  await using resources = new AsyncDisposableStack();
  const directory =
    setup.directory ??
    resources.use(await new TemporaryFiles().directory('claude-pool-')).path;
  const configPath = join(directory, 'accounts.json');
  const config = {
    port: 0,
    upstream: setup.upstream,
    rotation: setup.rotation,
    excluded: setup.excluded ?? [],
  };
  await writeFile(configPath, JSON.stringify(config));
  /** Each request's wide event as the drain receives it, in place of the NDJSON files. */
  const events: WideEvent[] = [];
  /** Each line of the pool's text log, in place of stdout. */
  const logLines: string[] = [];
  const pool = resources.use(
    // The server's requests run in the context its listen ran in, so the drain finds this pool's events there.
    await poolEvents.run(events, () =>
      startPool({
        configPath,
        now: setup.now,
        drain: routedDrain,
        log: (line) => {
          logLines.push(line);
          setup.onLog?.(line);
        },
        stopGrace: setup.stopGrace ?? 200,
        connectRetryLimit: setup.connectRetryLimit ?? connectRetryLimit,
        tokens: {
          async read(entry) {
            setup.reads?.push(entry.alias);
            await setup.onRead?.();
            const credential = setup.tokens.get(entry.alias);
            if (!credential) throw new Error(`no token for ${entry.alias}`);
            return credential;
          },
        },
      }),
    ),
  );
  const owned = resources.move();
  const cleanup = () => owned.disposeAsync();
  return {
    origin: pool.origin,
    configPath,
    events,
    logLines,
    cleanup,
    [Symbol.asyncDispose]: cleanup,
  };
}

/** A Messages request shaped as Claude Code 2.1.332 sends it through ANTHROPIC_BASE_URL. */
function message(
  origin: string,
  token: string,
  session: string,
  body = '{"model":"claude-haiku-4-5","max_tokens":1}',
  signal?: AbortSignal,
) {
  return fetch(`${origin}/v1/messages?beta=true`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${token}`,
      'anthropic-beta': 'claude-code-20250219,oauth-2025-04-20',
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
      'x-claude-code-session-id': session,
    },
    body,
    signal,
  });
}

async function poolStatus(origin: string): Promise<PoolStatus> {
  return statusSchema.parse(
    await (await fetch(`${origin}/_pool/status`)).json(),
  );
}

const accountIn = (status: PoolStatus, alias: string) =>
  status.accounts.find((account) => account.alias === alias);

async function rewriteConfig(
  configPath: string,
  upstream: string,
  rotation: AccountEntry[],
) {
  const temporary = `${configPath}.test.tmp`;
  await writeFile(
    temporary,
    JSON.stringify({ port: 0, upstream, rotation, excluded: [] }),
  );
  await rename(temporary, configPath);
}

/** The pins in the state file the pool wrote. */
async function savedPins(statePath: string): Promise<unknown[]> {
  return z
    .object({ pins: z.array(z.unknown()) })
    .parse(JSON.parse(await readFile(statePath, 'utf8'))).pins;
}

const savedLines = (logLines: string[]) =>
  logLines.filter((line) => line.startsWith('state: saved ('));

const session1 = '4bd965a1-0000-4000-8000-000000000001';
const session2 = '7c1e22b0-0000-4000-8000-000000000002';
const session3 = '9a0f3c4d-0000-4000-8000-000000000003';

test('a weekly-limit 429 is resent on the next account, and the client sees only that answer', async () => {
  const now = Date.UTC(2026, 0, 1);
  await using upstream = await fakeAnthropic((seen, response) => {
    if (seen.authorization === 'Bearer token-a') {
      rejected(response, '{"error":"a is out"}', {
        claim: 'seven_day',
        reset: now + 2 * day,
        sevenDay: now + 2 * day,
      });
    } else {
      allowed(response, 'event: message_start\ndata: {"from":"b"}\n\n', {
        sevenDay: now + 5 * day,
        fiveHour: now + hour,
      });
    }
  });
  await using pool = await startTestPool({
    upstream: upstream.origin,
    rotation: [keychainEntry('a'), keychainEntry('b')],
    tokens: new Map([
      ['a', setupToken('token-a')],
      ['b', setupToken('token-b')],
    ]),
    now: () => now,
  });

  const response = await message(
    pool.origin,
    'token-a',
    session1,
    '{"model":"claude-haiku-4-5","max_tokens":7}',
  );

  assert.equal(response.status, 200);
  assert.equal(
    response.headers.get('anthropic-ratelimit-unified-status'),
    'allowed',
  );
  assert.equal(
    await response.text(),
    'event: message_start\ndata: {"from":"b"}\n\n',
  );
  assert.deepEqual(upstream.tokens(), ['Bearer token-a', 'Bearer token-b']);
  assert.deepEqual(
    upstream.seen.map((seen) => seen.body),
    [
      '{"model":"claude-haiku-4-5","max_tokens":7}',
      '{"model":"claude-haiku-4-5","max_tokens":7}',
    ],
  );
});

test('a per-minute 429 reaches the client and moves no account', async () => {
  const now = Date.UTC(2026, 0, 1);
  await using upstream = await fakeAnthropic((seen, response) => {
    if (seen.body.includes('"first"')) {
      response.writeHead(429, {
        'retry-after': '3',
        'anthropic-ratelimit-unified-status': 'allowed',
      });
      response.end('{"type":"error","error":{"type":"rate_limit_error"}}');
    } else {
      allowed(response, 'ok', { sevenDay: now + day, fiveHour: now + hour });
    }
  });
  await using pool = await startTestPool({
    upstream: upstream.origin,
    rotation: [keychainEntry('a'), keychainEntry('b')],
    tokens: new Map([
      ['a', setupToken('token-a')],
      ['b', setupToken('token-b')],
    ]),
    now: () => now,
  });

  const limited = await message(
    pool.origin,
    'token-a',
    session1,
    '{"first":true}',
  );
  const next = await message(
    pool.origin,
    'token-a',
    session1,
    '{"second":true}',
  );

  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get('retry-after'), '3');
  assert.equal(
    await limited.text(),
    '{"type":"error","error":{"type":"rate_limit_error"}}',
  );
  assert.equal(next.status, 200);
  await next.text();
  assert.deepEqual(upstream.tokens(), ['Bearer token-a', 'Bearer token-a']);
});

test('a 401 on a swapped-in account marks it broken and resends on the next account', async () => {
  const now = Date.UTC(2026, 0, 1);
  await using upstream = await fakeAnthropic((seen, response) => {
    if (seen.authorization === 'Bearer token-c')
      rejected(response, '{}', {
        claim: 'seven_day',
        reset: now + day,
        sevenDay: now + day,
      });
    else if (seen.authorization === 'Bearer token-a') unauthorized(response);
    else
      allowed(response, 'from b', {
        sevenDay: now + day,
        fiveHour: now + hour,
      });
  });
  await using pool = await startTestPool({
    upstream: upstream.origin,
    rotation: [keychainEntry('c'), keychainEntry('a'), keychainEntry('b')],
    tokens: new Map([
      ['a', setupToken('token-a')],
      ['b', setupToken('token-b')],
      ['c', setupToken('token-c')],
    ]),
    now: () => now,
  });

  const response = await message(pool.origin, 'token-c', session1);

  assert.equal(response.status, 200);
  assert.equal(await response.text(), 'from b');
  assert.deepEqual(upstream.tokens(), [
    'Bearer token-c',
    'Bearer token-a',
    'Bearer token-b',
  ]);
  assert.equal(accountIn(await poolStatus(pool.origin), 'a')?.state, 'broken');
});

test("a 401 on the caller's own token reaches the client, so Claude Code refreshes its login", async () => {
  const now = Date.UTC(2026, 0, 1);
  await using upstream = await fakeAnthropic((_seen, response) =>
    unauthorized(response),
  );
  await using pool = await startTestPool({
    upstream: upstream.origin,
    rotation: [keychainEntry('a'), keychainEntry('b')],
    tokens: new Map([
      ['a', setupToken('token-a')],
      ['b', setupToken('token-b')],
    ]),
    now: () => now,
  });

  const response = await message(pool.origin, 'token-a', session1);

  assert.equal(response.status, 401);
  assert.match(await response.text(), /authentication_error/);
  assert.deepEqual(upstream.tokens(), ['Bearer token-a']);
});

test('an account whose subscription Anthropic refuses is set aside for 10 minutes, and its session goes to the next account', async (t) => {
  let now = Date.UTC(2026, 0, 1);
  const minute = 60_000;
  await using upstream = await fakeAnthropic((seen, response) => {
    if (seen.authorization === 'Bearer token-a') {
      forbidden(response, brotliCompressSync(refusal), 'br');
    } else {
      allowed(response, 'from b', {
        sevenDay: now + day,
        fiveHour: now + hour,
      });
    }
  });
  await using pool = await startTestPool({
    upstream: upstream.origin,
    rotation: [keychainEntry('a'), keychainEntry('b')],
    tokens: new Map([
      ['a', setupToken('token-a')],
      ['b', setupToken('token-b')],
    ]),
    now: () => now,
  });
  const send = async (session: string) => {
    upstream.seen.length = 0;
    const response = await message(pool.origin, 'token-a', session);
    return { body: await response.text(), tokens: upstream.tokens() };
  };

  const first = await send(session1);
  const status = await poolStatus(pool.origin);
  const second = await send(session1);
  now += 10 * minute - 1;
  const before = await send(session2);
  now += 1;
  const after = await send(session3);

  assert.deepEqual(first, {
    body: 'from b',
    tokens: ['Bearer token-a', 'Bearer token-b'],
  });
  assert.deepEqual(accountIn(status, 'a'), {
    alias: 'a',
    list: 'rotation',
    sevenDayReset: null,
    fiveHourReset: null,
    state: 'parked',
    parkedUntil: new Date(now).toISOString(),
    claim: 'oauth_not_allowed_for_organization',
  });
  assert.deepEqual(second, { body: 'from b', tokens: ['Bearer token-b'] });
  assert.deepEqual(before.tokens, ['Bearer token-b']);
  assert.deepEqual(after.tokens, ['Bearer token-a', 'Bearer token-b']);
  assert.match(
    pool.logLines.find((line) => line.startsWith('session ')) ?? '',
    / a → b \(oauth_not_allowed_for_organization, tried again /,
  );
  const [event] = await waitFor(
    () => {
      assert.equal(pool.events.length, 4);
      return pool.events;
    },
    { signal: t.signal },
  );
  assert.partialDeepStrictEqual(event, {
    attempts: [
      { account: 'a', outcome: 'subscription-refused', status: 403 },
      { account: 'b', outcome: 'ok', status: 200 },
    ],
  });
});

test('a 403 that does not refuse the subscription reaches the client as it is, and its account stays ok', async () => {
  const now = Date.UTC(2026, 0, 1);
  const otherCode = refusal.replace(
    'oauth_not_allowed_for_organization',
    'model_not_allowed',
  );
  await using upstream = await fakeAnthropic((seen, response) => {
    if (seen.body.includes('"not-json"')) {
      forbidden(response, '<html>Forbidden</html>');
    } else {
      forbidden(response, brotliCompressSync(otherCode), 'br');
    }
  });
  await using pool = await startTestPool({
    upstream: upstream.origin,
    rotation: [keychainEntry('a'), keychainEntry('b')],
    tokens: new Map([
      ['a', setupToken('token-a')],
      ['b', setupToken('token-b')],
    ]),
    now: () => now,
  });

  const coded = await message(pool.origin, 'token-a', session1);
  const notJson = await message(
    pool.origin,
    'token-a',
    session1,
    '{"not-json":true}',
  );

  assert.equal(coded.status, 403);
  assert.equal(coded.headers.get('content-encoding'), 'br');
  assert.equal(coded.headers.get('x-should-retry'), 'false');
  assert.equal(await coded.text(), otherCode);
  assert.equal(notJson.status, 403);
  assert.equal(await notJson.text(), '<html>Forbidden</html>');
  assert.deepEqual(upstream.tokens(), ['Bearer token-a', 'Bearer token-a']);
  assert.equal(accountIn(await poolStatus(pool.origin), 'a')?.state, 'ok');
});

test('with one subscription refused and the other at its quota limit, the client gets the 429 of the limit, not the 403', async () => {
  const now = Date.UTC(2026, 0, 1);
  await using upstream = await fakeAnthropic((seen, response) => {
    if (seen.authorization === 'Bearer token-a') {
      forbidden(response, brotliCompressSync(refusal), 'br');
    } else {
      rejected(response, 'limit of b', {
        claim: 'seven_day',
        reset: now + 2 * day,
        sevenDay: now + 2 * day,
      });
    }
  });
  await using pool = await startTestPool({
    upstream: upstream.origin,
    rotation: [keychainEntry('a'), keychainEntry('b')],
    tokens: new Map([
      ['a', setupToken('token-a')],
      ['b', setupToken('token-b')],
    ]),
    now: () => now,
  });

  const response = await message(pool.origin, 'token-a', session1);

  assert.equal(response.status, 429);
  assert.equal(await response.text(), 'limit of b');
});

test("with every subscription refused, in any encoding, the client gets Anthropic's 403, and an account that refuses again is parked again", async () => {
  let now = Date.UTC(2026, 0, 1);
  await using upstream = await fakeAnthropic((seen, response) => {
    const token = sentToken(seen);
    if (token === 'Bearer token-a') {
      forbidden(response, gzipSync(refusal), 'gzip');
    } else if (token === 'Bearer token-b') {
      forbidden(response, deflateSync(refusal), 'deflate');
    } else if (token === 'Bearer token-c') {
      forbidden(response, zstdCompressSync(refusal), 'zstd');
    } else {
      forbidden(response, refusal);
    }
  });
  await using pool = await startTestPool({
    upstream: upstream.origin,
    rotation: ['a', 'b', 'c', 'd'].map(keychainEntry),
    tokens: new Map(
      ['a', 'b', 'c', 'd'].map((alias) => [
        alias,
        setupToken(`token-${alias}`),
      ]),
    ),
    now: () => now,
  });

  const first = await message(pool.origin, 'token-a', session1);
  const firstBody = await first.text();
  now += 5 * 60_000;
  const again = await message(pool.origin, 'token-a', session1);
  const againBody = await again.text();
  const parked = accountIn(await poolStatus(pool.origin), 'a');

  assert.equal(first.status, 403);
  assert.equal(firstBody, refusal);
  assert.equal(again.status, 403);
  assert.equal(againBody, refusal);
  assert.deepEqual(upstream.tokens(), [
    'Bearer token-a',
    'Bearer token-b',
    'Bearer token-c',
    'Bearer token-d',
    'Bearer token-a',
  ]);
  assert.partialDeepStrictEqual(parked, {
    state: 'parked',
    parkedUntil: new Date(now + 10 * 60_000).toISOString(),
  });
});

test('an excluded or unknown token goes upstream untouched and is never rotated', async () => {
  const now = Date.UTC(2026, 0, 1);
  await using upstream = await fakeAnthropic((seen, response) => {
    if (seen.authorization === 'Bearer token-a')
      allowed(response, 'a', { sevenDay: now + day, fiveHour: now + hour });
    else
      rejected(response, '{"error":"out"}', {
        claim: 'seven_day',
        reset: now + day,
        sevenDay: now + day,
      });
  });
  await using pool = await startTestPool({
    upstream: upstream.origin,
    rotation: [keychainEntry('a')],
    excluded: [keychainEntry('d')],
    tokens: new Map([
      ['a', setupToken('token-a')],
      ['d', setupToken('token-d')],
    ]),
    now: () => now,
  });

  const excluded = await message(pool.origin, 'token-d', session1);
  const unknown = await message(pool.origin, 'token-x', session2);

  assert.equal(excluded.status, 429);
  assert.equal(await excluded.text(), '{"error":"out"}');
  assert.equal(unknown.status, 429);
  await unknown.text();
  assert.deepEqual(upstream.tokens(), ['Bearer token-d', 'Bearer token-x']);
});

test("a pool member's non-inference request keeps the caller's own token", async () => {
  const now = Date.UTC(2026, 0, 1);
  await using upstream = await fakeAnthropic((seen, response) => {
    if (seen.method === 'POST' && seen.authorization === 'Bearer token-b') {
      rejected(response, '{}', {
        claim: 'seven_day',
        reset: now + day,
        sevenDay: now + day,
      });
    } else {
      allowed(response, '{}', { sevenDay: now + day, fiveHour: now + hour });
    }
  });
  await using pool = await startTestPool({
    upstream: upstream.origin,
    rotation: [keychainEntry('b'), keychainEntry('a')],
    tokens: new Map([
      ['a', setupToken('token-a')],
      ['b', setupToken('token-b')],
    ]),
    now: () => now,
  });

  await (await message(pool.origin, 'token-b', session1)).text();
  const profile = await fetch(`${pool.origin}/api/oauth/profile`, {
    headers: {
      authorization: 'Bearer token-b',
      'x-claude-code-session-id': session1,
    },
  });
  await profile.text();

  assert.deepEqual(
    upstream.seen.map((seen) => [seen.method, seen.path, seen.authorization]),
    [
      ['POST', '/v1/messages?beta=true', 'Bearer token-b'],
      ['POST', '/v1/messages?beta=true', 'Bearer token-a'],
      ['GET', '/api/oauth/profile', 'Bearer token-b'],
    ],
  );
});

test('the connectivity check HEAD /api/hello passes through without auth', async () => {
  await using upstream = await fakeAnthropic((_seen, response) => {
    response.writeHead(200);
    response.end();
  });
  await using pool = await startTestPool({
    upstream: upstream.origin,
    rotation: [keychainEntry('a')],
    tokens: new Map([['a', setupToken('token-a')]]),
    now: () => Date.UTC(2026, 0, 1),
  });

  const response = await fetch(`${pool.origin}/api/hello`, { method: 'HEAD' });

  assert.equal(response.status, 200);
  assert.deepEqual(
    upstream.seen.map((seen) => [seen.method, seen.path, seen.authorization]),
    [['HEAD', '/api/hello', undefined]],
  );
});

test('with every account parked, the account that comes back soonest answers with its own response', async () => {
  const now = Date.UTC(2026, 0, 1);
  const resets = new Map([
    ['token-a', now + 3 * hour],
    ['token-b', now + hour],
    ['token-c', now + 2 * hour],
  ]);
  await using upstream = await fakeAnthropic((seen, response) => {
    const token = sentToken(seen);
    const reset = z.number().parse(resets.get(token.slice('Bearer '.length)));
    if (
      seen.body.includes('"later"') &&
      seen.authorization === 'Bearer token-b'
    ) {
      allowed(response, 'b is back', {
        sevenDay: now + day,
        fiveHour: now + hour,
      });
      return;
    }
    rejected(response, `{"out":"${token}"}`, {
      claim: 'five_hour',
      reset,
      sevenDay: now + day,
    });
  });
  await using pool = await startTestPool({
    upstream: upstream.origin,
    rotation: [keychainEntry('a'), keychainEntry('b'), keychainEntry('c')],
    tokens: new Map([
      ['a', setupToken('token-a')],
      ['b', setupToken('token-b')],
      ['c', setupToken('token-c')],
    ]),
    now: () => now,
  });

  const first = await message(
    pool.origin,
    'token-a',
    session1,
    '{"first":true}',
  );
  const firstBody = await first.text();
  const later = await message(
    pool.origin,
    'token-a',
    session1,
    '{"later":true}',
  );

  assert.equal(first.status, 429);
  assert.equal(firstBody, '{"out":"Bearer token-b"}');
  assert.equal(
    first.headers.get('anthropic-ratelimit-unified-reset'),
    unix(now + hour),
  );
  assert.equal(later.status, 200);
  assert.equal(await later.text(), 'b is back');
  assert.deepEqual(upstream.tokens(), [
    'Bearer token-a',
    'Bearer token-b',
    'Bearer token-c',
    'Bearer token-b',
  ]);
});

/**
 * Arranges, through requests only: session 1 served by `a` (weekly reset in 6 days); `a` hits its 5-hour limit on
 * session 2, so `b` (weekly reset in 2 days) serves it; then the clock passes `a`'s 5-hour reset.
 */
async function arrangeTwoKnownResets() {
  let now = Date.UTC(2026, 0, 1);
  const start = now;
  let aFiveHourOut = false;
  await using resources = new AsyncDisposableStack();
  const upstream = resources.use(
    await fakeAnthropic((seen, response) => {
      if (seen.authorization === 'Bearer token-a') {
        if (aFiveHourOut && seen.body.includes('"limit-a"')) {
          rejected(response, '{}', {
            claim: 'five_hour',
            reset: start + hour,
            sevenDay: start + 6 * day,
          });
        } else {
          allowed(response, 'from a', {
            sevenDay: start + 6 * day,
            fiveHour: start + hour,
          });
        }
      } else {
        allowed(response, 'from b', {
          sevenDay: start + 2 * day,
          fiveHour: start + hour,
        });
      }
    }),
  );
  const pool = resources.use(
    await startTestPool({
      upstream: upstream.origin,
      rotation: [keychainEntry('a'), keychainEntry('b')],
      tokens: new Map([
        ['a', setupToken('token-a')],
        ['b', setupToken('token-b')],
      ]),
      now: () => now,
    }),
  );
  await (await message(pool.origin, 'token-a', session1)).text();
  aFiveHourOut = true;
  await (
    await message(pool.origin, 'token-a', session2, '{"limit-a":true}')
  ).text();
  now += hour + 60_000;
  upstream.seen.length = 0;
  const owned = resources.move();
  return {
    upstream,
    pool,
    advance: (ms: number) => {
      now += ms;
    },
    [Symbol.asyncDispose]: () => owned.disposeAsync(),
  };
}

test('a new session goes to the first account of the rotation, though its own login is another working account whose weekly quota resets sooner', async () => {
  await using arranged = await arrangeTwoKnownResets();

  const response = await message(arranged.pool.origin, 'token-b', session3);

  assert.equal(await response.text(), 'from a');
  assert.deepEqual(arranged.upstream.tokens(), ['Bearer token-a']);
});

test('a new session that starts on the first account while its login is another account has not moved', async (t) => {
  const now = Date.UTC(2026, 0, 1);
  await using upstream = await fakeAnthropic((_seen, response) =>
    allowed(response, 'ok', { sevenDay: now + day, fiveHour: now + hour }),
  );
  await using pool = await startTestPool({
    upstream: upstream.origin,
    rotation: [keychainEntry('a'), keychainEntry('b')],
    tokens: new Map([
      ['a', setupToken('token-a')],
      ['b', setupToken('token-b')],
    ]),
    now: () => now,
  });

  await (await message(pool.origin, 'token-b', session1)).text();
  const [event] = await waitFor(
    () => {
      assert.equal(pool.events.length, 1);
      return pool.events;
    },
    { signal: t.signal },
  );
  assert.ok(event);

  assert.deepEqual(event.caller, {
    kind: 'member',
    account: 'b',
    via: 'token',
  });
  assert.equal(event.answeredBy, 'a');
  assert.equal(event.moved, undefined);
  assert.deepEqual(
    pool.logLines.filter((line) => line.startsWith('session ')),
    [],
  );
});

test('a session keeps its account after the rotation is reordered, while a new session follows the new order', async (t) => {
  const now = Date.UTC(2026, 0, 1);
  await using upstream = await fakeAnthropic((seen, response) =>
    allowed(response, sentToken(seen), {
      sevenDay: now + day,
      fiveHour: now + hour,
    }),
  );
  await using pool = await startTestPool({
    upstream: upstream.origin,
    rotation: [keychainEntry('a'), keychainEntry('b')],
    tokens: new Map([
      ['a', setupToken('token-a')],
      ['b', setupToken('token-b')],
    ]),
    now: () => now,
  });
  const before = await (await message(pool.origin, 'token-a', session1)).text();

  // The pool's watch can miss a change made before it runs; the write repeats until the pool shows it.
  await waitFor(
    async () => {
      await rewriteConfig(pool.configPath, upstream.origin, [
        keychainEntry('b'),
        keychainEntry('a'),
      ]);
      const { accounts } = await poolStatus(pool.origin);
      assert.deepEqual(
        accounts.map((account) => account.alias),
        ['b', 'a'],
      );
    },
    { signal: t.signal },
  );
  const pinned = await (await message(pool.origin, 'token-a', session1)).text();
  const fresh = await (await message(pool.origin, 'token-a', session2)).text();

  assert.equal(before, 'Bearer token-a');
  assert.equal(pinned, 'Bearer token-a');
  assert.equal(fresh, 'Bearer token-b');
});

test("a session that moved stays on its new account after its own account's limit resets", async () => {
  await using arranged = await arrangeTwoKnownResets();

  const response = await message(arranged.pool.origin, 'token-a', session2);

  assert.equal(await response.text(), 'from b');
  assert.deepEqual(arranged.upstream.tokens(), ['Bearer token-b']);
});

test('a session pin is forgotten after 24 hours idle', async () => {
  await using arranged = await arrangeTwoKnownResets();
  arranged.advance(day + 60_000);

  const status = await poolStatus(arranged.pool.origin);
  const response = await message(arranged.pool.origin, 'token-a', session2);

  assert.equal(status.pinnedSessions, 0);
  assert.equal(await response.text(), 'from a');
});

test("a new session goes to the next account of the rotation when the first is at its limit, though a later account's weekly quota resets sooner", async () => {
  const start = Date.UTC(2026, 0, 1);
  let now = start;
  await using upstream = await fakeAnthropic((seen, response) => {
    if (seen.authorization === 'Bearer token-a') {
      rejected(response, '{}', {
        claim: 'seven_day',
        reset: start + 3 * day,
        sevenDay: start + 3 * day,
      });
    } else if (seen.authorization === 'Bearer token-c') {
      allowed(response, 'from c', {
        sevenDay: start + 2 * day,
        fiveHour: start + hour,
      });
    } else if (seen.body.includes('"limit-b"')) {
      rejected(response, '{}', {
        claim: 'five_hour',
        reset: start + hour,
        sevenDay: start + 5 * day,
      });
    } else {
      allowed(response, 'from b', {
        sevenDay: start + 5 * day,
        fiveHour: start + hour,
      });
    }
  });
  await using pool = await startTestPool({
    upstream: upstream.origin,
    rotation: [keychainEntry('a'), keychainEntry('b'), keychainEntry('c')],
    tokens: new Map([
      ['a', setupToken('token-a')],
      ['b', setupToken('token-b')],
      ['c', setupToken('token-c')],
    ]),
    now: () => now,
  });
  // All three weekly resets must be known before b's limit ends.
  const arranged = await (
    await message(pool.origin, 'token-a', session1, '{"limit-b":true}')
  ).text();
  now += hour + 60_000;
  upstream.seen.length = 0;

  const response = await message(pool.origin, 'token-a', session2);

  assert.equal(arranged, 'from c');
  assert.equal(await response.text(), 'from b');
  assert.deepEqual(upstream.tokens(), ['Bearer token-b']);
});

test('a streamed answer reaches the client event by event, intact and in order', async (t) => {
  const now = Date.UTC(2026, 0, 1);
  const release = Promise.withResolvers<undefined>();
  const events = [
    'event: message_start\ndata: {"type":"message_start"}\n\n',
    'event: content_block_delta\ndata: {"delta":{"text":"Hel"}}\n\n',
    'event: content_block_delta\ndata: {"delta":{"text":"lo"}}\n\n',
    'event: message_stop\ndata: {"type":"message_stop"}\n\n',
  ];
  await using upstream = await fakeAnthropic(async (_seen, response) => {
    response.writeHead(200, {
      'content-type': 'text/event-stream',
      'anthropic-ratelimit-unified-7d-reset': unix(now + day),
    });
    response.write(events[0]);
    await release.promise;
    for (const event of events.slice(1)) {
      response.write(event);
    }
    response.end();
  });
  await using pool = await startTestPool({
    upstream: upstream.origin,
    rotation: [keychainEntry('a')],
    tokens: new Map([['a', setupToken('token-a')]]),
    now: () => now,
  });

  // A proxy that buffers would hold the headers until the upstream ends, which waits for the first event to arrive.
  const response = await message(
    pool.origin,
    'token-a',
    session1,
    undefined,
    t.signal,
  );
  assert.ok(response.body);
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  const first = await reader.read();
  release.resolve(undefined);
  let rest = '';
  for (
    let chunk = await reader.read();
    !chunk.done;
    chunk = await reader.read()
  )
    rest += chunk.value;

  assert.equal(first.value, events[0]);
  assert.equal([first.value, rest].join(''), events.join(''));
});

test('a client that disconnects mid-stream ends the upstream request', async (t) => {
  const upstreamClosed = Promise.withResolvers<undefined>();
  await using upstream = await fakeAnthropic((_seen, response) => {
    response.writeHead(200, { 'content-type': 'text/event-stream' });
    response.write('event: ping\ndata: {}\n\n');
    response.on('close', () => upstreamClosed.resolve(undefined));
  });
  await using pool = await startTestPool({
    upstream: upstream.origin,
    rotation: [keychainEntry('a')],
    tokens: new Map([['a', setupToken('token-a')]]),
    now: () => Date.UTC(2026, 0, 1),
  });
  const abort = new AbortController();

  const response = await message(
    pool.origin,
    'token-a',
    session1,
    undefined,
    abort.signal,
  );
  assert.ok(response.body);
  await response.body.getReader().read();
  abort.abort();

  await waitFor(() => upstreamClosed.promise, {
    signal: t.signal,
  });
});

test('/_pool/status shows a parked account with its reset and claim, and no token', async () => {
  const now = Date.UTC(2026, 0, 1);
  await using upstream = await fakeAnthropic((seen, response) => {
    if (seen.authorization === 'Bearer token-a') {
      rejected(response, '{}', {
        claim: 'seven_day',
        reset: now + 3 * day,
        sevenDay: now + 3 * day,
      });
    } else {
      allowed(response, 'b', {
        sevenDay: now + 5 * day,
        fiveHour: now + 2 * hour,
      });
    }
  });
  await using pool = await startTestPool({
    upstream: upstream.origin,
    rotation: [keychainEntry('a'), keychainEntry('b')],
    excluded: [keychainEntry('d')],
    tokens: new Map([
      ['a', setupToken('token-a')],
      ['b', setupToken('token-b')],
      ['d', setupToken('token-d')],
    ]),
    now: () => now,
  });
  await (await message(pool.origin, 'token-a', session1)).text();

  const raw = await (await fetch(`${pool.origin}/_pool/status`)).text();
  const status = statusSchema.parse(JSON.parse(raw));

  const iso = (time: number) =>
    new Date(Math.floor(time / 1000) * 1000).toISOString();
  assert.deepEqual(status, {
    accounts: [
      {
        alias: 'a',
        list: 'rotation',
        state: 'parked',
        parkedUntil: iso(now + 3 * day),
        claim: 'seven_day',
        sevenDayReset: iso(now + 3 * day),
        fiveHourReset: null,
      },
      {
        alias: 'b',
        list: 'rotation',
        state: 'ok',
        sevenDayReset: iso(now + 5 * day),
        fiveHourReset: iso(now + 2 * hour),
      },
      {
        alias: 'd',
        list: 'excluded',
        state: 'ok',
        sevenDayReset: null,
        fiveHourReset: null,
      },
    ],
    pinnedSessions: 1,
  });
  assert.doesNotMatch(raw, /token-/);
});

test('a config reload keeps a parked account parked', async (t) => {
  const now = Date.UTC(2026, 0, 1);
  await using upstream = await fakeAnthropic((seen, response) => {
    if (seen.authorization === 'Bearer token-a') {
      rejected(response, '{}', {
        claim: 'seven_day',
        reset: now + day,
        sevenDay: now + day,
      });
    } else {
      allowed(response, 'not a', {
        sevenDay: now + 5 * day,
        fiveHour: now + hour,
      });
    }
  });
  await using pool = await startTestPool({
    upstream: upstream.origin,
    rotation: [keychainEntry('a'), keychainEntry('b')],
    tokens: new Map([
      ['a', setupToken('token-a')],
      ['b', setupToken('token-b')],
      ['c', setupToken('token-c')],
    ]),
    now: () => now,
  });
  await (await message(pool.origin, 'token-a', session1)).text();

  // The pool's watch can miss a change made before it runs; the write repeats until the pool shows it.
  await waitFor(
    async () => {
      await rewriteConfig(pool.configPath, upstream.origin, [
        keychainEntry('a'),
        keychainEntry('b'),
        keychainEntry('c'),
      ]);
      assert.ok(accountIn(await poolStatus(pool.origin), 'c'));
    },
    { signal: t.signal },
  );
  upstream.seen.length = 0;
  await (await message(pool.origin, 'token-a', session2)).text();

  assert.equal(accountIn(await poolStatus(pool.origin), 'a')?.state, 'parked');
  assert.equal(upstream.tokens().includes('Bearer token-a'), false);
});

test('a broken setup-token account comes back once its Keychain item holds a new token', async () => {
  let now = Date.UTC(2026, 0, 1);
  const start = now;
  await using upstream = await fakeAnthropic((seen, response) => {
    if (seen.authorization === 'Bearer token-a-old') unauthorized(response);
    else if (
      seen.authorization === 'Bearer token-b' &&
      seen.body.includes('"first"')
    ) {
      rejected(response, '{}', {
        claim: 'five_hour',
        reset: start + 60_000,
        sevenDay: start + day,
      });
    } else if (
      seen.authorization === 'Bearer token-b' &&
      seen.body.includes('"second"')
    ) {
      rejected(response, '{}', {
        claim: 'seven_day',
        reset: start + day,
        sevenDay: start + day,
      });
    } else
      allowed(response, sentToken(seen), {
        sevenDay: start + day,
        fiveHour: start + hour,
      });
  });
  const tokens = new Map([
    ['a', setupToken('token-a-old')],
    ['b', setupToken('token-b')],
  ]);
  await using pool = await startTestPool({
    upstream: upstream.origin,
    rotation: [keychainEntry('a'), keychainEntry('b')],
    tokens,
    now: () => now,
  });
  await (
    await message(pool.origin, 'token-b', session1, '{"first":true}')
  ).text();
  const broken = accountIn(await poolStatus(pool.origin), 'a')?.state;

  tokens.set('a', setupToken('token-a-new'));
  now += 61_000;
  const response = await message(
    pool.origin,
    'token-b',
    session2,
    '{"second":true}',
  );

  assert.equal(broken, 'broken');
  assert.equal(await response.text(), 'Bearer token-a-new');
  assert.equal(accountIn(await poolStatus(pool.origin), 'a')?.state, 'ok');
});

test('an expired native token is skipped as stale until Claude Code stores a fresh one', async () => {
  let now = Date.UTC(2026, 0, 1);
  const start = now;
  await using upstream = await fakeAnthropic((seen, response) => {
    if (seen.authorization === 'Bearer token-b') {
      rejected(response, '{"out":"b"}', {
        claim: 'seven_day',
        reset: start + day,
        sevenDay: start + day,
      });
    } else
      allowed(response, sentToken(seen), {
        sevenDay: start + day,
        fiveHour: start + hour,
      });
  });
  const tokens = new Map([
    ['claude', { token: 'native-old', expiresAt: now - 1000 }],
    ['b', setupToken('token-b')],
  ]);
  await using pool = await startTestPool({
    upstream: upstream.origin,
    rotation: [nativeEntry('claude'), keychainEntry('b')],
    tokens,
    now: () => now,
  });

  const whileStale = await (
    await message(pool.origin, 'token-b', session1)
  ).text();
  const stale = accountIn(await poolStatus(pool.origin), 'claude')?.state;
  tokens.set('claude', { token: 'native-new', expiresAt: now + 8 * hour });
  now += 31_000;
  const afterRefresh = await (
    await message(pool.origin, 'token-b', session2, '{"second":true}')
  ).text();

  assert.equal(whileStale, '{"out":"b"}');
  assert.equal(stale, 'stale');
  assert.equal(afterRefresh, 'Bearer native-new');
  assert.equal(upstream.tokens().includes('Bearer native-old'), false);
});

test('a 401 on a swapped-in native token makes it stale, never broken', async () => {
  const now = Date.UTC(2026, 0, 1);
  await using upstream = await fakeAnthropic((seen, response) => {
    if (seen.authorization === 'Bearer token-c')
      rejected(response, '{}', {
        claim: 'seven_day',
        reset: now + day,
        sevenDay: now + day,
      });
    else if (seen.authorization === 'Bearer native') unauthorized(response);
    else allowed(response, 'b', { sevenDay: now + day, fiveHour: now + hour });
  });
  await using pool = await startTestPool({
    upstream: upstream.origin,
    rotation: [nativeEntry('claude'), keychainEntry('b'), keychainEntry('c')],
    tokens: new Map([
      ['claude', { token: 'native', expiresAt: now + hour }],
      ['b', setupToken('token-b')],
      ['c', setupToken('token-c')],
    ]),
    now: () => now,
  });

  const response = await message(pool.origin, 'token-c', session1);

  assert.equal(response.status, 200);
  assert.equal(await response.text(), 'b');
  assert.equal(
    accountIn(await poolStatus(pool.origin), 'claude')?.state,
    'stale',
  );
});

test('a login the pool holds no token of is routed as the member of its account: it stays there, and moves on a limit', async (t) => {
  const now = Date.UTC(2026, 0, 1);
  let claudeOut = false;
  await using upstream = await fakeAnthropic(
    (seen, response) => {
      if (seen.authorization === 'Bearer mac-login' && claudeOut) {
        rejected(response, '{"out":"claude"}', {
          claim: 'seven_day',
          reset: now + day,
          sevenDay: now + day,
        });
      } else {
        allowed(response, sentToken(seen), {
          sevenDay: now + 2 * day,
          fiveHour: now + hour,
        });
      }
    },
    new Map([['mac-login', 'Claude@Example.com']]),
  );
  await using pool = await startTestPool({
    upstream: upstream.origin,
    rotation: [nativeEntry('claude'), keychainEntry('b')],
    tokens: new Map([
      ['claude', { token: 'devbox-login', expiresAt: now + hour }],
      ['b', setupToken('token-b')],
    ]),
    now: () => now,
  });

  const first = await (
    await message(pool.origin, 'mac-login', session1)
  ).text();
  claudeOut = true;
  const second = await (
    await message(pool.origin, 'mac-login', session1, '{"second":true}')
  ).text();
  const third = await (
    await message(pool.origin, 'mac-login', session1, '{"third":true}')
  ).text();
  const [event] = await waitFor(
    () => {
      assert.equal(pool.events.length, 3);
      return pool.events;
    },
    { signal: t.signal },
  );
  assert.ok(event);

  assert.equal(first, 'Bearer mac-login');
  assert.equal(second, 'Bearer token-b');
  assert.equal(third, 'Bearer token-b');
  assert.deepEqual(upstream.tokens(), [
    'Bearer mac-login',
    'Bearer mac-login',
    'Bearer token-b',
    'Bearer token-b',
  ]);
  assert.deepEqual(upstream.lookups(), ['Bearer mac-login']);
  assert.deepEqual(event.caller, {
    kind: 'member',
    account: 'claude',
    via: 'profile',
  });
  assert.equal(
    accountIn(await poolStatus(pool.origin), 'claude')?.state,
    'parked',
  );
});

test('a login whose account is an excluded entry goes upstream untouched', async (t) => {
  const now = Date.UTC(2026, 0, 1);
  await using upstream = await fakeAnthropic(
    (seen, response) => {
      if (seen.authorization === 'Bearer token-a')
        allowed(response, 'a', { sevenDay: now + day, fiveHour: now + hour });
      else
        rejected(response, '{"error":"d is out"}', {
          claim: 'seven_day',
          reset: now + day,
          sevenDay: now + day,
        });
    },
    new Map([['d-login', 'd@example.com']]),
  );
  await using pool = await startTestPool({
    upstream: upstream.origin,
    rotation: [keychainEntry('a')],
    excluded: [keychainEntry('d')],
    tokens: new Map([['a', setupToken('token-a')]]),
    now: () => now,
  });

  const response = await message(pool.origin, 'd-login', session1);
  const [event] = await waitFor(
    () => {
      assert.equal(pool.events.length, 1);
      return pool.events;
    },
    { signal: t.signal },
  );
  assert.ok(event);

  assert.equal(response.status, 429);
  assert.equal(await response.text(), '{"error":"d is out"}');
  assert.deepEqual(upstream.tokens(), ['Bearer d-login']);
  assert.deepEqual(event.caller, {
    kind: 'foreign',
    reason: 'excluded',
    account: 'd',
  });
});

test('a login whose account is in no entry of the config goes upstream untouched', async (t) => {
  const now = Date.UTC(2026, 0, 1);
  await using upstream = await fakeAnthropic(
    (seen, response) => {
      if (seen.authorization === 'Bearer token-a')
        allowed(response, 'a', { sevenDay: now + day, fiveHour: now + hour });
      else
        rejected(response, '{"error":"stranger is out"}', {
          claim: 'seven_day',
          reset: now + day,
          sevenDay: now + day,
        });
    },
    new Map([['stranger-login', 'stranger@example.com']]),
  );
  await using pool = await startTestPool({
    upstream: upstream.origin,
    rotation: [keychainEntry('a')],
    tokens: new Map([['a', setupToken('token-a')]]),
    now: () => now,
  });

  const response = await message(pool.origin, 'stranger-login', session1);
  const [event] = await waitFor(
    () => {
      assert.equal(pool.events.length, 1);
      return pool.events;
    },
    { signal: t.signal },
  );
  assert.ok(event);

  assert.equal(response.status, 429);
  assert.equal(await response.text(), '{"error":"stranger is out"}');
  assert.deepEqual(upstream.tokens(), ['Bearer stranger-login']);
  assert.deepEqual(event.caller, { kind: 'foreign', reason: 'not in config' });
});

test('a setup token the pool does not hold passes through, and its profile is asked once, not per request', async () => {
  let now = Date.UTC(2026, 0, 1);
  await using upstream = await fakeAnthropic((_seen, response) =>
    rejected(response, '{"error":"out"}', {
      claim: 'seven_day',
      reset: now + day,
      sevenDay: now + day,
    }),
  );
  await using pool = await startTestPool({
    upstream: upstream.origin,
    rotation: [keychainEntry('a')],
    tokens: new Map([['a', setupToken('token-a')]]),
    now: () => now,
  });

  const together = await Promise.all(
    [session1, session2, session3].map(
      async (session) =>
        (await message(pool.origin, 'other-setup', session)).status,
    ),
  );
  now += hour;
  const later = (await message(pool.origin, 'other-setup', session1)).status;

  assert.deepEqual(together, [429, 429, 429]);
  assert.equal(later, 429);
  assert.deepEqual(upstream.lookups(), ['Bearer other-setup']);
  assert.deepEqual(upstream.tokens(), [
    'Bearer other-setup',
    'Bearer other-setup',
    'Bearer other-setup',
    'Bearer other-setup',
  ]);
});

test('a native login that Claude Code refreshed is its member at once, with no re-read of the stored login', async () => {
  const now = Date.UTC(2026, 0, 1);
  await using upstream = await fakeAnthropic(
    (seen, response) => {
      if (seen.authorization === 'Bearer native-new') {
        rejected(response, '{}', {
          claim: 'seven_day',
          reset: now + day,
          sevenDay: now + day,
        });
      } else {
        allowed(response, sentToken(seen), {
          sevenDay: now + 2 * day,
          fiveHour: now + hour,
        });
      }
    },
    new Map([['native-new', 'claude@example.com']]),
  );
  const reads: string[] = [];
  await using pool = await startTestPool({
    upstream: upstream.origin,
    rotation: [nativeEntry('claude'), keychainEntry('b')],
    // The stored login stays the old one: the pool knows the new one by its account alone.
    tokens: new Map([
      ['claude', { token: 'native-old', expiresAt: now + hour }],
      ['b', setupToken('token-b')],
    ]),
    reads,
    now: () => now,
  });
  // Foreign traffic just before must not hold the refreshed login back.
  await (await message(pool.origin, 'dclaude-setup', session1)).text();

  const response = await message(pool.origin, 'native-new', session2);

  // Passed through as foreign, the request would carry native-new upstream and the client would get its 429.
  assert.equal(response.status, 200);
  assert.equal(await response.text(), 'Bearer token-b');
  assert.deepEqual(reads.toSorted(), ['b', 'claude']);
});

test('a config whose entry has no email is refused with the file, the alias and the fix', async () => {
  await using directory = await new TemporaryFiles().directory('claude-pool-');
  const configPath = join(directory.path, 'accounts.json');
  await writeFile(
    configPath,
    JSON.stringify({
      port: 0,
      rotation: [{ alias: 'claude', source: 'native' }],
      excluded: [],
    }),
  );

  await assert.rejects(readConfig(configPath), (error: Error) => {
    assert.match(error.message, /account "claude" in rotation has no email/);
    assert.ok(error.message.startsWith(`${configPath}: `));
    assert.match(error.message, /add "email": /);
    return true;
  });
});

test('a config in which two entries have the same email, in any case, is refused', async () => {
  await using directory = await new TemporaryFiles().directory('claude-pool-');
  const configPath = join(directory.path, 'accounts.json');
  await writeFile(
    configPath,
    JSON.stringify({
      port: 0,
      rotation: [nativeEntry('claude')],
      excluded: [{ ...keychainEntry('d'), email: 'CLAUDE@example.com' }],
    }),
  );

  await assert.rejects(
    readConfig(configPath),
    /accounts "claude" and "d" have the same email CLAUDE@example\.com/,
  );
});

const cli = new URL('./cli.ts', import.meta.url).pathname;

/** Runs the CLI against the test's config file. */
async function runScript(configPath: string, ...args: string[]) {
  const run = await new Command(process.execPath, [cli, ...args], {
    env: { ...process.env, CLAUDE_POOL_CONFIG: configPath },
    clock: globalThis,
  }).run();
  if (run.signal !== undefined) throw new ExitError('claude-pool', run);
  return { code: run.exitCode, stdout: run.stdout, stderr: run.stderr };
}

const claudePool = (configPath: string, ...args: string[]) =>
  runScript(configPath, ...args);

/**
 * Waits until the pool shows the config the CLI wrote. The pool's watch can miss a change made before it runs, so each
 * try writes the file again with the bytes it holds, as an atomic replace like the CLI's.
 */
const reloaded = (
  pool: { origin: string; configPath: string },
  check: (status: PoolStatus) => boolean,
  signal: AbortSignal,
) =>
  waitFor(
    async () => {
      const temporary = `${pool.configPath}.test.tmp`;
      await writeFile(temporary, await readFile(pool.configPath));
      await rename(temporary, pool.configPath);
      assert.ok(check(await poolStatus(pool.origin)));
    },
    { signal },
  );

test('claude-pool exclude and include move an account out of and back into the routing', async (t) => {
  const now = Date.UTC(2026, 0, 1);
  await using upstream = await fakeAnthropic((seen, response) => {
    if (seen.authorization === 'Bearer token-a') {
      rejected(response, '{"out":"a"}', {
        claim: 'seven_day',
        reset: now + day,
        sevenDay: now + day,
      });
    } else {
      allowed(response, 'from b', {
        sevenDay: now + 2 * day,
        fiveHour: now + hour,
      });
    }
  });
  await using pool = await startTestPool({
    upstream: upstream.origin,
    rotation: [keychainEntry('a'), keychainEntry('b')],
    tokens: new Map([
      ['a', setupToken('token-a')],
      ['b', setupToken('token-b')],
    ]),
    now: () => now,
  });

  const excluded = await claudePool(pool.configPath, 'exclude', 'b');
  await reloaded(
    pool,
    (status) => accountIn(status, 'b')?.list === 'excluded',
    t.signal,
  );
  const whileExcluded = await message(pool.origin, 'token-a', session1);
  const whileExcludedBody = await whileExcluded.text();
  const included = await claudePool(pool.configPath, 'include', 'b');
  await reloaded(
    pool,
    (status) => accountIn(status, 'b')?.list === 'rotation',
    t.signal,
  );
  const afterInclude = await message(pool.origin, 'token-a', session1);

  assert.equal(excluded.code, 0, excluded.stderr);
  assert.equal(included.code, 0, included.stderr);
  assert.equal(whileExcluded.status, 429);
  assert.equal(whileExcludedBody, '{"out":"a"}');
  assert.equal(await afterInclude.text(), 'from b');
  assert.deepEqual(upstream.tokens(), ['Bearer token-a', 'Bearer token-b']);
});

test('claude-pool exclude of an unknown alias fails and leaves the config as it was', async () => {
  await using directory = await new TemporaryFiles().directory('claude-pool-');
  const configPath = join(directory.path, 'accounts.json');
  const config = `${JSON.stringify({ port: 0, rotation: [keychainEntry('a')], excluded: [] })}\n`;
  await writeFile(configPath, config);

  const result = await claudePool(configPath, 'exclude', 'nobody');

  assert.equal(result.code, 1);
  assert.match(result.stderr, /unknown alias: nobody/);
  assert.equal(await readFile(configPath, 'utf8'), config);
});

test('a config the CLI writes stays readable by its owner only, since it names each account email', async () => {
  await using directory = await new TemporaryFiles().directory('claude-pool-');
  const configPath = join(directory.path, 'accounts.json');
  await writeFile(
    configPath,
    JSON.stringify({
      port: 0,
      rotation: [keychainEntry('a'), keychainEntry('b')],
      excluded: [],
    }),
    {
      mode: 0o644,
    },
  );

  const result = await claudePool(configPath, 'exclude', 'b');

  assert.equal(result.code, 0, result.stderr);
  assert.equal((await stat(configPath)).mode & 0o777, 0o600);
});

/** A token store in memory in place of the OS keyring: `add` stores the token the user would give on stdin or at the hidden prompt, and the pool reads from it. */
function memoryStore(
  tokens: Map<string, Credential>,
  outcome: 'typed' | 'cancelled' = 'typed',
) {
  const written: Array<{ service: string; account: string }> = [];
  return {
    written,
    async read(entry: AccountEntry) {
      const credential = tokens.get(entry.alias);
      if (!credential) throw new Error(`no token for ${entry.alias}`);
      return credential;
    },
    async add(entry: KeychainAccount) {
      written.push({ service: entry.service, account: entry.account });
      if (outcome === 'cancelled')
        throw new Error('no setup token was given; the keyring is unchanged');
      tokens.set(entry.alias, setupToken(`token-${entry.alias}`));
    },
  };
}

test('an added account joins the rotation and serves once the pool reloads', async (t) => {
  const now = Date.UTC(2026, 0, 1);
  await using upstream = await fakeAnthropic((seen, response) => {
    if (seen.authorization === 'Bearer token-a') {
      rejected(response, '{}', {
        claim: 'seven_day',
        reset: now + day,
        sevenDay: now + day,
      });
    } else {
      allowed(response, sentToken(seen), {
        sevenDay: now + 2 * day,
        fiveHour: now + hour,
      });
    }
  });
  const tokens = new Map([['a', setupToken('token-a')]]);
  const store = memoryStore(tokens);
  await using pool = await startTestPool({
    upstream: upstream.origin,
    rotation: [keychainEntry('a')],
    tokens,
    now: () => now,
  });

  await add(pool.configPath, { alias: 'p', email: 'p@example.com' }, store);
  await reloaded(
    pool,
    (status) => accountIn(status, 'p')?.list === 'rotation',
    t.signal,
  );
  const response = await message(pool.origin, 'token-a', session1);

  assert.deepEqual(store.written, [
    { service: 'p-oauth-token', account: 'p@example.com' },
  ]);
  assert.equal(await response.text(), 'Bearer token-p');
  const saved = await readFile(pool.configPath, 'utf8');
  const { rotation } = z
    .object({ rotation: z.array(z.unknown()) })
    .parse(JSON.parse(saved));
  assert.deepEqual(rotation.at(-1), {
    alias: 'p',
    email: 'p@example.com',
    source: 'keychain',
    service: 'p-oauth-token',
    account: 'p@example.com',
  });
  assert.equal(saved.includes('token-p'), false);
});

test('adding an alias that already exists fails and changes neither the config nor the Keychain', async () => {
  await using directory = await new TemporaryFiles().directory('claude-pool-');
  const configPath = join(directory.path, 'accounts.json');
  const config = `${JSON.stringify({ port: 0, rotation: [keychainEntry('a')], excluded: [keychainEntry('d')] })}\n`;
  await writeFile(configPath, config);
  const store = memoryStore(new Map());

  await assert.rejects(
    add(configPath, { alias: 'd', email: 'd2@example.com' }, store),
    /d already exists/,
  );

  assert.equal(await readFile(configPath, 'utf8'), config);
  assert.deepEqual(store.written, []);
});

test('adding an account whose email another entry has fails and changes neither the config nor the Keychain', async () => {
  await using directory = await new TemporaryFiles().directory('claude-pool-');
  const configPath = join(directory.path, 'accounts.json');
  const config = `${JSON.stringify({ port: 0, rotation: [keychainEntry('a')], excluded: [keychainEntry('d')] })}\n`;
  await writeFile(configPath, config);
  const store = memoryStore(new Map());

  await assert.rejects(
    add(configPath, { alias: 'p', email: 'D@Example.com' }, store),
    /D@Example\.com is already account d/,
  );

  assert.equal(await readFile(configPath, 'utf8'), config);
  assert.deepEqual(store.written, []);
});

test('an add whose token store write fails leaves the config untouched', async () => {
  await using directory = await new TemporaryFiles().directory('claude-pool-');
  const configPath = join(directory.path, 'accounts.json');
  const config = `${JSON.stringify({ port: 0, rotation: [keychainEntry('a')], excluded: [] })}\n`;
  await writeFile(configPath, config);
  const store = memoryStore(new Map(), 'cancelled');

  await assert.rejects(
    add(configPath, { alias: 'p', email: 'p@example.com' }, store),
    /the keyring is unchanged/,
  );

  assert.deepEqual(store.written, [
    { service: 'p-oauth-token', account: 'p@example.com' },
  ]);
  assert.equal(await readFile(configPath, 'utf8'), config);
});

test('claude-pool remove stops requests from going to that account', async (t) => {
  const now = Date.UTC(2026, 0, 1);
  await using upstream = await fakeAnthropic((seen, response) => {
    if (seen.authorization === 'Bearer token-a') {
      rejected(response, '{"out":"a"}', {
        claim: 'seven_day',
        reset: now + day,
        sevenDay: now + day,
      });
    } else {
      allowed(response, 'from b', {
        sevenDay: now + 2 * day,
        fiveHour: now + hour,
      });
    }
  });
  await using pool = await startTestPool({
    upstream: upstream.origin,
    rotation: [keychainEntry('a'), keychainEntry('b')],
    tokens: new Map([
      ['a', setupToken('token-a')],
      ['b', setupToken('token-b')],
    ]),
    now: () => now,
  });
  const before = await (await message(pool.origin, 'token-a', session1)).text();

  const removed = await claudePool(pool.configPath, 'remove', 'b');
  await reloaded(
    pool,
    (status) => accountIn(status, 'b') === undefined,
    t.signal,
  );
  upstream.seen.length = 0;
  const after = await message(pool.origin, 'token-a', session2);

  assert.equal(before, 'from b');
  assert.equal(removed.code, 0, removed.stderr);
  assert.equal(after.status, 429);
  assert.equal(await after.text(), '{"out":"a"}');
  assert.deepEqual(upstream.tokens(), ['Bearer token-a']);
});

test("Claude Code's headers reach upstream on a swapped request, and hop-by-hop headers do not", async () => {
  const now = Date.UTC(2026, 0, 1);
  await using upstream = await fakeAnthropic((seen, response) => {
    if (seen.authorization === 'Bearer token-b')
      rejected(response, '{}', {
        claim: 'seven_day',
        reset: now + day,
        sevenDay: now + day,
      });
    else allowed(response, 'ok', { sevenDay: now + day, fiveHour: now + hour });
  });
  await using pool = await startTestPool({
    upstream: upstream.origin,
    rotation: [keychainEntry('b'), keychainEntry('a')],
    tokens: new Map([
      ['a', setupToken('token-a')],
      ['b', setupToken('token-b')],
    ]),
    now: () => now,
  });
  const body = '{"model":"claude-haiku-4-5","max_tokens":1}';

  const status = await new Promise<number | undefined>((resolve, reject) => {
    const outgoing = httpRequest(
      `${pool.origin}/v1/messages?beta=true`,
      {
        method: 'POST',
        headers: {
          authorization: 'Bearer token-b',
          'anthropic-beta': 'claude-code-20250219,oauth-2025-04-20',
          'anthropic-version': '2023-06-01',
          'content-type': 'application/json',
          'x-claude-code-session-id': session1,
          connection: 'keep-alive, x-pool-hop',
          'x-pool-hop': 'only for the next hop',
          'proxy-authorization': 'Basic c2VjcmV0',
        },
      },
      (response) => {
        response.resume();
        response.on('end', () => resolve(response.statusCode));
      },
    );
    outgoing.on('error', reject);
    outgoing.end(body);
  });

  assert.equal(status, 200);
  assert.deepEqual(upstream.tokens(), ['Bearer token-b', 'Bearer token-a']);
  const seen = upstream.seen.at(-1);
  assert.ok(seen);
  assert.equal(seen.authorization, 'Bearer token-a');
  assert.equal(
    seen.headers['anthropic-beta'],
    'claude-code-20250219,oauth-2025-04-20',
  );
  assert.equal(seen.headers['anthropic-version'], '2023-06-01');
  assert.equal(seen.headers['content-type'], 'application/json');
  assert.equal(seen.headers['x-claude-code-session-id'], session1);
  assert.equal(seen.headers['content-length'], String(Buffer.byteLength(body)));
  assert.equal(seen.headers['x-pool-hop'], undefined);
  assert.equal(seen.headers['proxy-authorization'], undefined);
  assert.equal(seen.body, body);
});

test('a config file that stops parsing leaves the pool routing on the accounts it had', async (t) => {
  const now = Date.UTC(2026, 0, 1);
  await using upstream = await fakeAnthropic((seen, response) => {
    if (seen.authorization === 'Bearer token-a') {
      rejected(response, '{}', {
        claim: 'seven_day',
        reset: now + day,
        sevenDay: now + day,
      });
    } else {
      allowed(response, 'from b', {
        sevenDay: now + 2 * day,
        fiveHour: now + hour,
      });
    }
  });
  await using pool = await startTestPool({
    upstream: upstream.origin,
    rotation: [keychainEntry('a'), keychainEntry('b')],
    tokens: new Map([
      ['a', setupToken('token-a')],
      ['b', setupToken('token-b')],
    ]),
    now: () => now,
  });

  // The pool's watch can miss a change made before it runs; the write repeats until the pool logs that it refused it.
  await waitFor(
    async () => {
      await writeFile(pool.configPath, '{"port": 0, "rotation": [');
      assert.ok(
        pool.logLines.some((line) =>
          line.startsWith('config: kept the previous accounts ('),
        ),
      );
    },
    { signal: t.signal },
  );
  const response = await message(pool.origin, 'token-a', session1);

  assert.equal(await response.text(), 'from b');
  assert.deepEqual(upstream.tokens(), ['Bearer token-a', 'Bearer token-b']);
});

test('an upstream that drops a connection after it read the request gets it once, and the client gets a 502', async () => {
  await using upstream = await fakeAnthropic((_seen, response) => {
    response.socket?.destroy();
  });
  await using pool = await startTestPool({
    upstream: upstream.origin,
    rotation: [keychainEntry('a')],
    tokens: new Map([['a', setupToken('token-a')]]),
    now: () => Date.UTC(2026, 0, 1),
  });

  const response = await message(pool.origin, 'token-a', session1);

  assert.equal(response.status, 502);
  assert.match(await response.text(), /upstream unreachable/);
  assert.equal(upstream.seen.length, 1);
});

test('a kept-alive connection the upstream drops is not sent on again, since the request may have reached it', async () => {
  const now = Date.UTC(2026, 0, 1);
  await using upstream = await fakeAnthropic((seen, response) => {
    if (seen.body.includes('"first"')) {
      allowed(response, 'first', { sevenDay: now + day, fiveHour: now + hour });
    } else {
      response.socket?.destroy();
    }
  });
  await using pool = await startTestPool({
    upstream: upstream.origin,
    rotation: [keychainEntry('a')],
    tokens: new Map([['a', setupToken('token-a')]]),
    now: () => now,
  });
  const first = await message(
    pool.origin,
    'token-a',
    session1,
    '{"first":true}',
  );
  assert.equal(await first.text(), 'first');

  const second = await message(pool.origin, 'token-a', session1);

  assert.equal(second.status, 502);
  assert.equal(upstream.seen.length, 2);
});

test('an account whose token cannot be read at start is broken, and the others serve', async () => {
  const now = Date.UTC(2026, 0, 1);
  await using upstream = await fakeAnthropic((seen, response) => {
    if (seen.authorization === 'Bearer token-c')
      rejected(response, '{}', {
        claim: 'seven_day',
        reset: now + day,
        sevenDay: now + day,
      });
    else
      allowed(response, sentToken(seen), {
        sevenDay: now + day,
        fiveHour: now + hour,
      });
  });
  await using pool = await startTestPool({
    upstream: upstream.origin,
    rotation: [keychainEntry('a'), keychainEntry('b'), keychainEntry('c')],
    tokens: new Map([
      ['b', setupToken('token-b')],
      ['c', setupToken('token-c')],
    ]),
    now: () => now,
  });

  const response = await message(pool.origin, 'token-c', session1);

  assert.equal(await response.text(), 'Bearer token-b');
  assert.equal(accountIn(await poolStatus(pool.origin), 'a')?.state, 'broken');
});

test('a client that leaves before the first byte ends the upstream request', async (t) => {
  const upstreamClosed = Promise.withResolvers<undefined>();
  const received = Promise.withResolvers<undefined>();
  await using upstream = await fakeAnthropic((_seen, response) => {
    response.on('close', () => upstreamClosed.resolve(undefined));
    received.resolve(undefined);
  });
  await using pool = await startTestPool({
    upstream: upstream.origin,
    rotation: [keychainEntry('a')],
    tokens: new Map([['a', setupToken('token-a')]]),
    now: () => Date.UTC(2026, 0, 1),
  });
  const abort = new AbortController();

  const pending = message(
    pool.origin,
    'token-a',
    session1,
    undefined,
    abort.signal,
  );
  await received.promise;
  abort.abort();
  await assert.rejects(pending, { name: 'AbortError' });

  await waitFor(() => upstreamClosed.promise, {
    signal: t.signal,
  });
});

/** a hits its weekly limit, b answers with a weekly reset in 5 days, c with one in 2 days. */
function threeAccounts(now: number): Answer {
  return (seen, response) => {
    if (seen.authorization === 'Bearer token-a') {
      rejected(response, '{"out":"a"}', {
        claim: 'seven_day',
        reset: now + 3 * day,
        sevenDay: now + 3 * day,
      });
    } else if (seen.authorization === 'Bearer token-b') {
      allowed(response, 'from b', {
        sevenDay: now + 5 * day,
        fiveHour: now + hour,
      });
    } else {
      allowed(response, 'from c', {
        sevenDay: now + 2 * day,
        fiveHour: now + hour,
      });
    }
  };
}

const threeTokens = () =>
  new Map([
    ['a', setupToken('token-a')],
    ['b', setupToken('token-b')],
    ['c', setupToken('token-c')],
  ]);

test('after a restart a parked account gets no request, and a session keeps the account it moved to', async () => {
  const now = Date.UTC(2026, 0, 1);
  await using upstream = await fakeAnthropic(threeAccounts(now));
  await using directory = await new TemporaryFiles().directory('claude-pool-');
  const setup = {
    upstream: upstream.origin,
    rotation: [keychainEntry('a'), keychainEntry('b'), keychainEntry('c')],
    tokens: threeTokens(),
    now: () => now,
    directory: directory.path,
  };
  {
    await using first = await startTestPool(setup);
    await (await message(first.origin, 'token-a', session1)).text();
  }
  upstream.seen.length = 0;

  // With c before b, only the pin leads to b.
  await using restarted = await startTestPool({
    ...setup,
    rotation: [keychainEntry('a'), keychainEntry('c'), keychainEntry('b')],
  });
  const response = await message(restarted.origin, 'token-a', session1);

  assert.equal(await response.text(), 'from b');
  assert.deepEqual(upstream.tokens(), ['Bearer token-b']);
  assert.equal(
    accountIn(await poolStatus(restarted.origin), 'a')?.state,
    'parked',
  );
});

test('a park that ended while the pool was down is dropped at start, so the account is judged by its token again', async () => {
  let now = Date.UTC(2026, 0, 1);
  const start = now;
  await using upstream = await fakeAnthropic((seen, response) => {
    if (seen.authorization === 'Bearer token-a') {
      rejected(response, '{}', {
        claim: 'five_hour',
        reset: start + hour,
        sevenDay: start + day,
      });
    } else {
      allowed(response, 'from b', {
        sevenDay: start + day,
        fiveHour: start + hour,
      });
    }
  });
  await using directory = await new TemporaryFiles().directory('claude-pool-');
  const tokens = new Map([
    ['a', setupToken('token-a')],
    ['b', setupToken('token-b')],
  ]);
  const setup = {
    upstream: upstream.origin,
    rotation: [keychainEntry('a'), keychainEntry('b')],
    tokens,
    now: () => now,
    directory: directory.path,
  };
  {
    await using first = await startTestPool(setup);
    await (await message(first.origin, 'token-a', session1)).text();
  }
  now += 2 * hour;
  tokens.delete('a');

  await using restarted = await startTestPool(setup);

  // Kept as a park, the account would skip the token check at start and show ok with no token to send.
  assert.equal(
    accountIn(await poolStatus(restarted.origin), 'a')?.state,
    'broken',
  );
});

test('a state file that does not parse starts the pool with no pins and no parks', async () => {
  const now = Date.UTC(2026, 0, 1);
  await using upstream = await fakeAnthropic((seen, response) =>
    allowed(response, sentToken(seen), {
      sevenDay: now + day,
      fiveHour: now + hour,
    }),
  );
  await using directory = await new TemporaryFiles().directory('claude-pool-');
  await writeFile(join(directory.path, 'state.json'), '{"pins": [');

  await using pool = await startTestPool({
    upstream: upstream.origin,
    rotation: [keychainEntry('a'), keychainEntry('b')],
    tokens: new Map([
      ['a', setupToken('token-a')],
      ['b', setupToken('token-b')],
    ]),
    now: () => now,
    directory: directory.path,
  });
  const response = await message(pool.origin, 'token-a', session1);

  assert.equal(await response.text(), 'Bearer token-a');
  const status = await poolStatus(pool.origin);
  assert.deepEqual(
    status.accounts.map((account) => account.state),
    ['ok', 'ok'],
  );
});

test('a burst of new sessions writes the state file a few times, not once per session', async (t) => {
  const now = Date.UTC(2026, 0, 1);
  const sessions = Array.from(
    { length: 20 },
    (_, index) => `burst-${index}-0000-4000-8000-000000000000`,
  );
  const arrived = Promise.withResolvers<undefined>();
  let waiting = 0;
  await using upstream = await fakeAnthropic(async (_seen, response) => {
    // Every request is held until all have arrived, so the pool pins all the sessions at once.
    if (++waiting === sessions.length) arrived.resolve(undefined);
    await arrived.promise;
    allowed(response, 'ok', { sevenDay: now + day, fiveHour: now + hour });
  });
  await using pool = await startTestPool({
    upstream: upstream.origin,
    rotation: [keychainEntry('a'), keychainEntry('b')],
    tokens: new Map([
      ['a', setupToken('token-a')],
      ['b', setupToken('token-b')],
    ]),
    now: () => now,
  });

  await Promise.all(
    sessions.map(async (session) =>
      (await message(pool.origin, 'token-a', session)).text(),
    ),
  );
  // A new pin is the only change here, so the write that holds every pin is the burst's last.
  await waitFor(
    () =>
      assert.ok(
        savedLines(pool.logLines).some((line) =>
          line.includes(`(${sessions.length} pins,`),
        ),
        `no write seen of all ${sessions.length} pins`,
      ),
    { signal: t.signal },
  );

  const writes = savedLines(pool.logLines);
  assert.ok(
    writes.length <= sessions.length / 4,
    `${writes.length} writes for ${sessions.length} new sessions:\n${writes.join('\n')}`,
  );
});

test("the pool's own state writes never reload the config", async (t) => {
  const now = Date.UTC(2026, 0, 1);
  const reads: string[] = [];
  await using upstream = await fakeAnthropic(threeAccounts(now));
  await using pool = await startTestPool({
    upstream: upstream.origin,
    rotation: [keychainEntry('a'), keychainEntry('b'), keychainEntry('c')],
    tokens: threeTokens(),
    reads,
    now: () => now,
  });

  // A park and a pin: both write the state file.
  await (await message(pool.origin, 'token-a', session1)).text();
  await waitFor(
    () =>
      assert.ok(
        savedLines(pool.logLines).some((line) => line.includes('(1 pins,')),
      ),
    { signal: t.signal },
  );
  // File events come in order, so once this later change is loaded, the pool has seen the events of its state writes.
  await rewriteConfig(pool.configPath, upstream.origin, [
    keychainEntry('a'),
    keychainEntry('b'),
  ]);
  await waitFor(
    async () =>
      assert.equal((await poolStatus(pool.origin)).accounts.length, 2),
    { signal: t.signal },
  );
  // The close waits for every reload that a file event asked for.
  await pool.cleanup();

  // Each token read is a Keychain access: three at the start, two for the one config change.
  assert.equal(reads.length, 5, reads.join(' '));
});

test('a burst of config changes costs a few reloads, not one per change, and ends on the last config', async (t) => {
  const rotation = [keychainEntry('a'), keychainEntry('b')];
  const changesDuringReload = 20;
  const held = Promise.withResolvers<undefined>();
  const release = Promise.withResolvers<undefined>();
  let onRead = async () => {};
  await using upstream = await fakeAnthropic(threeAccounts(0));
  await using pool = await startTestPool({
    upstream: upstream.origin,
    rotation: [...rotation, keychainEntry('c')],
    tokens: threeTokens(),
    onRead: () => onRead(),
    now: () => Date.UTC(2026, 0, 1),
  });
  onRead = async () => {
    held.resolve(undefined);
    await release.promise;
  };

  try {
    await rewriteConfig(pool.configPath, upstream.origin, rotation);
    await waitFor(() => held.promise, { signal: t.signal });
    for (let change = 1; change < changesDuringReload; change++) {
      await rewriteConfig(pool.configPath, upstream.origin, rotation);
    }
    await rewriteConfig(pool.configPath, upstream.origin, [keychainEntry('c')]);
  } finally {
    // The close waits for the held reload, so a failure above must free it too.
    release.resolve(undefined);
  }
  await waitFor(
    async () =>
      assert.deepEqual(
        (await poolStatus(pool.origin)).accounts.map(({ alias }) => alias),
        ['c'],
      ),
    { signal: t.signal },
  );
  await pool.cleanup();

  const reloads = pool.logLines.filter((line) => line === 'config: reloaded');
  assert.ok(
    reloads.length <= changesDuringReload / 4,
    `${reloads.length} reloads for ${changesDuringReload + 1} changes`,
  );
});

test('a stop waits for the reload of a change the pool saw', async (t) => {
  const reading = Promise.withResolvers<undefined>();
  await using scratch = await new TemporaryFiles().directory('claude-pool-');
  let onRead = async () => {};
  await using upstream = await fakeAnthropic(threeAccounts(0));
  await using pool = await startTestPool({
    upstream: upstream.origin,
    rotation: [keychainEntry('a'), keychainEntry('b')],
    tokens: threeTokens(),
    onRead: () => onRead(),
    now: () => Date.UTC(2026, 0, 1),
  });
  onRead = async () => {
    reading.resolve(undefined);
    // Slower than a stop that waits for nothing: such a stop makes one file write, its last state.
    for (let write = 0; write < 50; write++) {
      await rewriteConfig(join(scratch.path, 'slow.json'), upstream.origin, []);
    }
  };

  await rewriteConfig(pool.configPath, upstream.origin, [keychainEntry('c')]);
  await waitFor(() => reading.promise, { signal: t.signal });
  await pool.cleanup();

  assert.ok(
    pool.logLines.includes('config: reloaded'),
    pool.logLines.join('\n'),
  );
});

test('the state file is readable by its owner only, since it names each account', async (t) => {
  const now = Date.UTC(2026, 0, 1);
  await using upstream = await fakeAnthropic(threeAccounts(now));
  await using pool = await startTestPool({
    upstream: upstream.origin,
    rotation: [keychainEntry('a'), keychainEntry('b'), keychainEntry('c')],
    tokens: threeTokens(),
    now: () => now,
  });
  const statePath = join(dirname(pool.configPath), 'state.json');

  await (await message(pool.origin, 'token-a', session1)).text();
  await waitFor(
    async () => assert.equal((await savedPins(statePath)).length, 1),
    {
      signal: t.signal,
    },
  );

  assert.equal((await stat(statePath)).mode & 0o777, 0o600);
});

test("a session's last use before a restart keeps its pin, though that use alone wrote no state", async () => {
  let now = Date.UTC(2026, 0, 1);
  await using upstream = await fakeAnthropic(threeAccounts(now));
  await using directory = await new TemporaryFiles().directory('claude-pool-');
  const setup = {
    upstream: upstream.origin,
    rotation: [keychainEntry('a'), keychainEntry('b'), keychainEntry('c')],
    tokens: threeTokens(),
    now: () => now,
    directory: directory.path,
  };
  {
    await using first = await startTestPool(setup);
    await (await message(first.origin, 'token-a', session1)).text();
    now += 23 * hour;
    await (await message(first.origin, 'token-a', session1)).text();
  }
  // 25 hours after the move, 2 hours after the last use: the pin is idle less than a day.
  now += 2 * hour;
  upstream.seen.length = 0;

  // With c before b, only the pin leads to b.
  await using restarted = await startTestPool({
    ...setup,
    rotation: [keychainEntry('a'), keychainEntry('c'), keychainEntry('b')],
  });
  const response = await message(restarted.origin, 'token-a', session1);

  assert.equal(await response.text(), 'from b');
  assert.deepEqual(upstream.tokens(), ['Bearer token-b']);
});

test('more requests of a pinned session on the same account leave the state file as it was', async (t) => {
  const now = Date.UTC(2026, 0, 1);
  await using upstream = await fakeAnthropic(threeAccounts(now));
  await using pool = await startTestPool({
    upstream: upstream.origin,
    rotation: [keychainEntry('a'), keychainEntry('b'), keychainEntry('c')],
    tokens: threeTokens(),
    now: () => now,
  });
  await (await message(pool.origin, 'token-a', session1)).text();
  // The park and the pin may each write; the pin is the later change, so the write that holds it is the last.
  await waitFor(
    () =>
      assert.ok(
        savedLines(pool.logLines).some((line) => line.includes('(1 pins,')),
      ),
    { signal: t.signal },
  );
  const before = savedLines(pool.logLines).length;

  for (let request = 0; request < 5; request++) {
    await (await message(pool.origin, 'token-a', session1)).text();
  }
  // Writes run one at a time, so the close ends after any that a request asked for; it makes one write of its own.
  await pool.cleanup();

  assert.equal(savedLines(pool.logLines).length, before + 1);
});

test("a foreign token's request is logged as foreign, and no part of the token is in its event", async (t) => {
  const now = Date.UTC(2026, 0, 1);
  const foreignToken = 'foreign-login-7f3a9c41d2';
  await using upstream = await fakeAnthropic((_seen, response) =>
    allowed(response, 'ok', { sevenDay: now + day, fiveHour: now + hour }),
  );
  await using pool = await startTestPool({
    upstream: upstream.origin,
    rotation: [keychainEntry('a')],
    tokens: new Map([['a', setupToken('token-a')]]),
    now: () => now,
  });

  await (await message(pool.origin, foreignToken, session1)).text();
  const [event] = await waitFor(
    () => {
      assert.equal(pool.events.length, 1);
      return pool.events;
    },
    { signal: t.signal },
  );
  assert.ok(event);

  assert.deepEqual(event.caller, {
    kind: 'foreign',
    reason: 'profile refused',
    status: 403,
  });
  assert.deepEqual(event.attempts, [
    { outcome: 'ok', status: 200, firstByteMs: 0 },
  ]);
  const serialized = JSON.stringify(event);
  const parts = [
    foreignToken,
    foreignToken.slice(0, 8),
    foreignToken.slice(-8),
    'Bearer',
  ];
  assert.deepEqual(
    parts.filter((part) => serialized.includes(part)),
    [],
  );
});

test('a client that leaves mid-stream is logged as having left, not as an error', async (t) => {
  await using upstream = await fakeAnthropic((_seen, response) => {
    response.writeHead(200, { 'content-type': 'text/event-stream' });
    response.write('event: ping\ndata: {}\n\n');
  });
  await using pool = await startTestPool({
    upstream: upstream.origin,
    rotation: [keychainEntry('a')],
    tokens: new Map([['a', setupToken('token-a')]]),
    now: () => Date.UTC(2026, 0, 1),
  });
  const abort = new AbortController();

  const response = await message(
    pool.origin,
    'token-a',
    session1,
    undefined,
    abort.signal,
  );
  assert.ok(response.body);
  await response.body.getReader().read();
  abort.abort();
  const [event] = await waitFor(
    () => {
      assert.equal(pool.events.length, 1);
      return pool.events;
    },
    { signal: t.signal },
  );
  assert.ok(event);

  assert.equal(event.clientLeft, true);
  assert.equal(event.status, 200);
  assert.equal(event.answeredBy, 'a');
  assert.equal(event.error, undefined);
  assert.equal(event.level, 'info');
});

test('an upstream that drops the connection is logged as a 502 with its error message', async (t) => {
  await using upstream = await fakeAnthropic((_seen, response) => {
    response.socket?.destroy();
  });
  await using pool = await startTestPool({
    upstream: upstream.origin,
    rotation: [keychainEntry('a')],
    tokens: new Map([['a', setupToken('token-a')]]),
    now: () => Date.UTC(2026, 0, 1),
  });

  const response = await message(pool.origin, 'token-a', session1);
  const body = await response.text();
  const [event] = await waitFor(
    () => {
      assert.equal(pool.events.length, 1);
      return pool.events;
    },
    { signal: t.signal },
  );
  assert.ok(event);

  assert.equal(event.status, 502);
  assert.equal(event.level, 'error');
  const { message: error } = z
    .object({ message: z.string() })
    .parse(event.error);
  assert.equal(body, `claude-pool: upstream unreachable (${error})\n`);
  assert.deepEqual(event.attempts, [
    { account: 'a', outcome: 'upstream-error', error },
  ]);
  assert.equal(event.clientLeft, false);
});

/** A port nothing listens on: a server took it and closed, so a connect to it is refused. */
async function closedPort(): Promise<number> {
  await using listener = await new HttpServer(
    (_request: IncomingMessage, response: ServerResponse) => response.end(),
  ).serve(new TcpEndpoint());
  return Number(new URL(listener.origin).port);
}

const refusedAttempts = z.array(
  z.strictObject({
    account: z.literal('a'),
    outcome: z.literal('upstream-error'),
    error: z.string(),
  }),
);

test('an upstream that keeps refusing the connection is a 502 once the retry limit passed, and each refused attempt names the connect error', async (t) => {
  const upstream = new URL(`http://localhost:${await closedPort()}`);
  // localhost often resolves to 127.0.0.1 and ::1; Node then tries both and fails with an AggregateError of no message.
  await using pool = await startTestPool({
    upstream: upstream.origin,
    rotation: [keychainEntry('a')],
    tokens: new Map([['a', setupToken('token-a')]]),
    now: () => Date.UTC(2026, 0, 1),
    connectRetryLimit: 1_000,
  });

  // The test's signal: a pool that never gives up still ends the request when the test times out.
  const response = await message(
    pool.origin,
    'token-a',
    session1,
    undefined,
    t.signal,
  );
  const body = await response.text();
  const [event] = await waitFor(
    () => {
      assert.equal(pool.events.length, 1);
      return pool.events;
    },
    { signal: t.signal },
  );
  assert.ok(event);

  assert.equal(response.status, 502);
  const attempts = refusedAttempts.parse(event.attempts);
  assert.ok(attempts.length >= 2, `${attempts.length} attempt(s)`);
  const refused = new RegExp(`ECONNREFUSED \\S+:${upstream.port}`);
  assert.deepEqual(
    attempts.filter(({ error }) => !refused.test(error)),
    [],
  );
  const last = attempts.at(-1);
  assert.ok(last);
  assert.equal(body, `claude-pool: upstream unreachable (${last.error})\n`);
  assert.deepEqual(
    pool.logLines.filter((line) => line.startsWith('upstream: ')),
    attempts
      .slice(0, -1)
      .map(
        ({ error }, retry) =>
          `upstream: connect failed (${error}), retry ${retry + 1} in ${250 * 2 ** retry} ms`,
      ),
  );
});

test('an upstream that refuses connections and then accepts gets the request once, and its answer reaches the client', async (t) => {
  const now = Date.UTC(2026, 0, 1);
  const port = await closedPort();
  await using pool = await startTestPool({
    upstream: `http://127.0.0.1:${port}`,
    rotation: [keychainEntry('a')],
    tokens: new Map([['a', setupToken('token-a')]]),
    now: () => now,
  });

  const pending = message(pool.origin, 'token-a', session1);
  // The upstream starts listening once the pool has had a connect refused and waits to try again.
  await waitFor(
    () =>
      assert.ok(
        pool.logLines.some((line) =>
          line.startsWith('upstream: connect failed ('),
        ),
      ),
    { signal: t.signal },
  );
  await using upstream = await fakeAnthropic(
    (_seen, response) =>
      allowed(response, 'from a', {
        sevenDay: now + day,
        fiveHour: now + hour,
      }),
    new Map(),
    new TcpEndpoint({ port }),
  );
  const response = await pending;
  const body = await response.text();
  const [event] = await waitFor(
    () => {
      assert.equal(pool.events.length, 1);
      return pool.events;
    },
    { signal: t.signal },
  );
  assert.ok(event);

  assert.equal(response.status, 200);
  assert.equal(body, 'from a');
  assert.equal(upstream.seen.length, 1);
  const attempts = z.array(z.unknown()).min(2).parse(event.attempts);
  assert.deepEqual(attempts.at(-1), {
    account: 'a',
    outcome: 'ok',
    status: 200,
    firstByteMs: 0,
  });
  const refused = new RegExp(`ECONNREFUSED \\S+:${port}`);
  assert.deepEqual(
    refusedAttempts
      .parse(attempts.slice(0, -1))
      .filter(({ error }) => !refused.test(error)),
    [],
  );
  assert.equal(event.answeredBy, 'a');
});

test('a client that leaves while the pool waits to connect again ends the request: no more attempts, and no answer written', async (t) => {
  const abort = new AbortController();
  const port = await closedPort();
  await using pool = await startTestPool({
    upstream: `http://127.0.0.1:${port}`,
    rotation: [keychainEntry('a')],
    tokens: new Map([['a', setupToken('token-a')]]),
    now: () => Date.UTC(2026, 0, 1),
    // The pool logs each wait just before it starts it, so the client leaves inside the first wait.
    onLog: (line) => {
      if (line.startsWith('upstream: connect failed (')) abort.abort();
    },
  });

  const pending = message(
    pool.origin,
    'token-a',
    session1,
    undefined,
    abort.signal,
  );
  await assert.rejects(pending, { name: 'AbortError' });
  const [event] = await waitFor(
    () => {
      assert.equal(pool.events.length, 1);
      return pool.events;
    },
    { signal: t.signal },
  );
  assert.ok(event);

  assert.equal(event.clientLeft, true);
  assert.equal(event.status, undefined);
  assert.equal(event.level, 'info');
  const outcomes = z
    .array(z.object({ outcome: z.string() }))
    .min(1)
    .parse(event.attempts)
    .map(({ outcome }) => outcome);
  assert.deepEqual(new Set(outcomes), new Set(['upstream-error']));
});

test("the pool's upstream requests, its profile lookup too, keep their sockets alive and give each address 2.5 s to connect", async () => {
  await using upstream = await fakeAnthropic((_seen, response) => {
    response.end('ok');
  });
  await using pool = await startTestPool({
    upstream: upstream.origin,
    rotation: [keychainEntry('a')],
    tokens: new Map([['a', setupToken('token-a')]]),
    now: () => Date.UTC(2026, 0, 1),
  });
  // Node announces each outgoing request on this channel; the pool's to the upstream carries the agent it went through.
  const requests: ClientRequest[] = [];
  const onStart = (started: unknown) => {
    const { request } = z
      .object({ request: z.instanceof(ClientRequest) })
      .parse(started);
    if (request.getHeader('host') === new URL(upstream.origin).host) {
      requests.push(request);
    }
  };

  subscribe('http.client.request.start', onStart);
  try {
    // A token the pool does not hold: the pool asks its profile, then passes the request through.
    assert.equal(
      await (await message(pool.origin, 'token-x', session1)).text(),
      'ok',
    );
  } finally {
    unsubscribe('http.client.request.start', onStart);
  }

  assert.deepEqual(
    requests.map((request) => `${request.method} ${request.path}`),
    ['GET /api/oauth/profile', 'POST /v1/messages?beta=true'],
  );
  const agents = z
    .array(
      z.object({
        agent: z.object({
          options: z.object({
            keepAlive: z.boolean(),
            autoSelectFamilyAttemptTimeout: z.number(),
          }),
        }),
      }),
    )
    .parse(requests);
  const options = { keepAlive: true, autoSelectFamilyAttemptTimeout: 2_500 };
  assert.deepEqual(
    agents.map(({ agent }) => agent.options),
    [options, options],
  );
});

test("the pool's own GET /_pool/status is not logged, while the request after it is", async (t) => {
  const now = Date.UTC(2026, 0, 1);
  await using upstream = await fakeAnthropic((_seen, response) =>
    allowed(response, 'ok', { sevenDay: now + day, fiveHour: now + hour }),
  );
  await using pool = await startTestPool({
    upstream: upstream.origin,
    rotation: [keychainEntry('a')],
    tokens: new Map([['a', setupToken('token-a')]]),
    now: () => now,
  });

  await poolStatus(pool.origin);
  await (await message(pool.origin, 'token-a', session1)).text();
  await waitFor(() => assert.notEqual(pool.events.length, 0), {
    signal: t.signal,
  });
  await poolStatus(pool.origin);

  assert.deepEqual(
    pool.events.map((event) => [event.method, event.path]),
    [['POST', '/v1/messages']],
  );
});

test('a request that moves after a quota 429 is one event with both attempts, the claim, and the account that answered', async (t) => {
  const now = Date.UTC(2026, 0, 1);
  await using upstream = await fakeAnthropic((seen, response) => {
    if (seen.authorization === 'Bearer token-a') {
      rejected(response, '{"error":"a is out"}', {
        claim: 'seven_day',
        reset: now + 2 * day,
        sevenDay: now + 2 * day,
      });
    } else {
      allowed(response, 'from b', {
        sevenDay: now + 5 * day,
        fiveHour: now + hour,
      });
    }
  });
  await using pool = await startTestPool({
    upstream: upstream.origin,
    rotation: [keychainEntry('a'), keychainEntry('b')],
    tokens: new Map([
      ['a', setupToken('token-a')],
      ['b', setupToken('token-b')],
    ]),
    now: () => now,
  });

  assert.equal(
    await (await message(pool.origin, 'token-a', session1)).text(),
    'from b',
  );
  const [logged] = await waitFor(
    () => {
      assert.equal(pool.events.length, 1);
      return pool.events;
    },
    { signal: t.signal },
  );
  assert.ok(logged);

  const { timestamp, service, environment, duration, durationMs, ...event } =
    logged;
  assert.deepEqual(event, {
    level: 'info',
    method: 'POST',
    path: '/v1/messages',
    session: session1,
    caller: { kind: 'member', account: 'a', via: 'token' },
    inference: true,
    attempts: [
      {
        account: 'a',
        outcome: 'quota-429',
        status: 429,
        firstByteMs: 0,
        claim: 'seven_day',
        reset: new Date(Number(unix(now + 2 * day)) * 1000).toISOString(),
      },
      { account: 'b', outcome: 'ok', status: 200, firstByteMs: 0 },
    ],
    moved: { from: 'a', to: 'b' },
    answeredBy: 'b',
    clientLeft: false,
    status: 200,
  });
  assert.equal(durationMs, 0);
});

/** What fetch rejects with when nothing listens on the port any more. */
const connectionRefused = (error: unknown) =>
  Error.isError(error) &&
  Error.isError(error.cause) &&
  'code' in error.cause &&
  error.cause.code === 'ECONNREFUSED';

test('a stop lets an answer that is streaming finish, and refuses new connections meanwhile', async (t) => {
  const rest = Promise.withResolvers<undefined>();
  await using upstream = await fakeAnthropic(async (_seen, response) => {
    response.writeHead(200, { 'content-type': 'text/event-stream' });
    response.write('event: one\ndata: {}\n\n');
    await rest.promise;
    response.end('event: two\ndata: {}\n\n');
  });
  const pool = await startTestPool({
    upstream: upstream.origin,
    rotation: [keychainEntry('a')],
    tokens: new Map([['a', setupToken('token-a')]]),
    now: () => Date.UTC(2026, 0, 1),
    stopGrace: 10_000,
  });
  try {
    const response = await message(pool.origin, 'token-a', session1);
    assert.ok(response.body);
    const reader = response.body
      .pipeThrough(new TextDecoderStream())
      .getReader();
    let body = (await reader.read()).value ?? '';

    const stopped = pool.cleanup();
    await waitFor(
      () =>
        assert.rejects(fetch(`${pool.origin}/_pool/status`), connectionRefused),
      {
        signal: t.signal,
      },
    );
    rest.resolve(undefined);
    for (
      let chunk = await reader.read();
      !chunk.done;
      chunk = await reader.read()
    )
      body += chunk.value;
    await stopped;

    assert.equal(body, 'event: one\ndata: {}\n\nevent: two\ndata: {}\n\n');
  } finally {
    rest.resolve(undefined);
    await pool.cleanup();
  }
});

test('a stop cuts an answer still running at its grace limit, and ends', async () => {
  await using upstream = await fakeAnthropic((_seen, response) => {
    response.writeHead(200, { 'content-type': 'text/event-stream' });
    response.write('event: one\ndata: {}\n\n');
  });
  const pool = await startTestPool({
    upstream: upstream.origin,
    rotation: [keychainEntry('a')],
    tokens: new Map([['a', setupToken('token-a')]]),
    now: () => Date.UTC(2026, 0, 1),
    stopGrace: 100,
  });
  const response = await message(pool.origin, 'token-a', session1);
  assert.ok(response.body);
  const reader = response.body.getReader();
  await reader.read();

  await pool.cleanup();

  await assert.rejects(reader.read(), {
    name: 'TypeError',
    message: 'terminated',
  });
});
