import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';

import { createOpenRouter } from '@openrouter/ai-sdk-provider';
import {
  APICallError,
  type EmbeddingModelMiddleware,
  wrapEmbeddingModel,
} from 'ai';

import { EMBEDDING_DIMENSIONS } from './task-search.ts';

type WrapEmbed = NonNullable<EmbeddingModelMiddleware['wrapEmbed']>;
type EmbedCall = Parameters<WrapEmbed>[0];
type EmbedResult = Awaited<ReturnType<WrapEmbed>>;

const KEYCHAIN_SERVICE = 'openrouter';
const KEYCHAIN_ACCOUNT = 'agent-backlog';
// security(1) exits with errSecItemNotFound (-25300) as 44 when the
// keychain holds no such item.
const SECURITY_ITEM_NOT_FOUND = 44;
// The systemd credential of the same secret: `<service>.<account>`.
const CREDENTIAL_NAME = `${KEYCHAIN_SERVICE}.${KEYCHAIN_ACCOUNT}`;
const CREDSTORE = '.config/credstore.encrypted';

/** The search by meaning has no OpenRouter API key in any place. */
export class OpenRouterKeyMissingError extends Error {
  override readonly name = 'OpenRouterKeyMissingError';

  constructor() {
    super(
      `similar needs an OpenRouter API key: set OPENROUTER_API_KEY; or on macOS store it in the Keychain with security add-generic-password -s ${KEYCHAIN_SERVICE} -a ${KEYCHAIN_ACCOUNT} -w; or on Linux encrypt it as a systemd credential, the key on stdin, with systemd-creds --user encrypt --name=${CREDENTIAL_NAME} - ~/${CREDSTORE}/${CREDENTIAL_NAME}.`,
    );
  }
}

/**
 * The OpenRouter API key: `OPENROUTER_API_KEY` of `env`; else on macOS the
 * Keychain item of service `openrouter` and account `agent-backlog`; else on
 * Linux the systemd credential `openrouter.agent-backlog`, from
 * `$CREDENTIALS_DIRECTORY` inside a service that loads it, or decrypted from
 * `<home>/.config/credstore.encrypted`. Programs are found on `env.PATH`.
 */
export async function openRouterApiKey(
  env: NodeJS.ProcessEnv,
  platform: NodeJS.Platform,
  home: string,
): Promise<string | undefined> {
  const fromEnvironment = env.OPENROUTER_API_KEY;
  if (fromEnvironment) return fromEnvironment;
  if (platform === 'darwin') return fromKeychain(env);
  if (platform === 'linux') return fromSystemdCredential(env, home);
  return undefined;
}

async function fromKeychain(
  env: NodeJS.ProcessEnv,
): Promise<string | undefined> {
  try {
    const { stdout } = await promisify(execFile)(
      'security',
      [
        'find-generic-password',
        '-s',
        KEYCHAIN_SERVICE,
        '-a',
        KEYCHAIN_ACCOUNT,
        '-w',
      ],
      { env },
    );
    return stdout.trim();
  } catch (error) {
    if (
      Error.isError(error) &&
      'code' in error &&
      error.code === SECURITY_ITEM_NOT_FOUND
    ) {
      return undefined;
    }
    throw error;
  }
}

async function fromSystemdCredential(
  env: NodeJS.ProcessEnv,
  home: string,
): Promise<string | undefined> {
  const loaded = env.CREDENTIALS_DIRECTORY;
  if (loaded) {
    const value = await readIfPresent(join(loaded, CREDENTIAL_NAME));
    if (value !== undefined) return value.toString('utf8').trim();
  }
  const encrypted = await readIfPresent(join(home, CREDSTORE, CREDENTIAL_NAME));
  if (encrypted === undefined) return undefined;
  // The encrypted bytes go on stdin, so no secret is ever in argv.
  const decrypting = promisify(execFile)(
    'systemd-creds',
    ['--user', 'decrypt', `--name=${CREDENTIAL_NAME}`, '-', '-'],
    { env },
  );
  decrypting.child.stdin?.end(encrypted);
  const { stdout } = await decrypting;
  return stdout.trim();
}

async function readIfPresent(path: string): Promise<Buffer | undefined> {
  try {
    return await readFile(path);
  } catch (error) {
    if (Error.isError(error) && 'code' in error && error.code === 'ENOENT') {
      return undefined;
    }
    throw error;
  }
}

const MODEL = 'qwen/qwen3-embedding-8b';
/**
 * The one OpenRouter provider that embeds every item and query. Providers
 * give other vectors for the same text: DeepInfra against Nebius had a cosine
 * of 0.9981-0.9983, and against SiliconFlow 0.9981-0.9983, where one
 * provider against itself had 1.000000 (m5/c2/route/probe.log, 2026-11-25),
 * so a fallback would mix two embeddings under one identity. DeepInfra:
 * $0.01 per million tokens, no 429 in 10 calls of 64 items, 6 at once; Nebius
 * answered 429 for a quota of tokens and left 1,000 items with no vector.
 */
const PROVIDER = 'deepinfra';

/**
 * Qwen3-Embedding-8B on OpenRouter, served by PROVIDER alone, at
 * EMBEDDING_DIMENSIONS (OpenRouter does not serve the 0.6B; the 8B is
 * MRL-trained, so it honours `dimensions`). The model id names the provider,
 * so the identity of each vector does too, and a change of provider makes
 * every vector again instead of mixing them. Without a key, each call fails
 * at once with OpenRouterKeyMissingError, before any request: the index then
 * keeps the row to embed it on a later pass.
 */
export function openRouterEmbeddingModel(
  apiKey: string | undefined,
): ReturnType<typeof wrapEmbeddingModel> {
  const provider =
    apiKey === undefined
      ? createOpenRouter({
          // A string key keeps the provider from reading OPENROUTER_API_KEY
          // itself (loadApiKey of @openrouter/ai-sdk-provider 3.1.0): the key
          // is an input of this function. The fetch refuses first.
          apiKey: '',
          fetch: () => Promise.reject(new OpenRouterKeyMissingError()),
        })
      : createOpenRouter({ apiKey });
  return wrapEmbeddingModel({
    model: provider.textEmbeddingModel(MODEL, {
      provider: { order: [PROVIDER], allow_fallbacks: false },
      extraBody: { dimensions: EMBEDDING_DIMENSIONS },
    }),
    middleware: {
      specificationVersion: 'v4',
      overrideModelId: () => `${MODEL}:${PROVIDER}`,
      wrapEmbed: ({ model, params }) =>
        embedWithinContext(model, params, groupsWithinBudget(params.values)),
    },
  });
}

/**
 * The characters of one request. OpenRouter sums the tokens of a whole
 * embeddings request and drops each provider whose context is smaller, so
 * DeepInfra's 32,768 refused 135 items of 199,887 characters with "No
 * endpoints found" (m5/b-c2/probe-batch.py, 2026-11-25). Items measured
 * about 3.6 characters a token; 3 a token keeps a request under 24,000
 * tokens, well inside the context, for text with more tokens per character.
 */
const CHARACTERS_PER_CALL = 72_000;

/** The values in order, in groups under the budget; a longer value alone. */
function groupsWithinBudget(values: readonly string[]): string[][] {
  const groups: string[][] = [];
  let size = 0;
  for (const value of values) {
    const last = groups.at(-1);
    if (last && size + value.length <= CHARACTERS_PER_CALL) {
      last.push(value);
      size += value.length;
    } else {
      groups.push([value]);
      size = value.length;
    }
  }
  return groups;
}

/**
 * One call for each group, in order, as one result. A group that OpenRouter
 * still refuses for its length goes again as two halves; a value alone gets
 * the refusal as a 400, and every other error goes up as it is.
 */
async function embedWithinContext(
  model: EmbedCall['model'],
  params: EmbedCall['params'],
  groups: readonly string[][],
): Promise<EmbedResult> {
  const results: EmbedResult[] = [];
  for (const values of groups) {
    try {
      results.push(await model.doEmbed({ ...params, values }));
    } catch (error) {
      if (!isContextRefusal(error)) throw error;
      const [value] = values;
      if (values.length === 1 && value !== undefined) {
        throw new APICallError({
          message: `The input of ${value.length} characters is longer than the context of every provider that serves ${MODEL} (DeepInfra: 32,768 tokens).`,
          url: error.url,
          requestBodyValues: error.requestBodyValues,
          statusCode: 400,
          isRetryable: false,
          cause: error,
        });
      }
      const half = Math.ceil(values.length / 2);
      results.push(
        await embedWithinContext(model, params, [
          values.slice(0, half),
          values.slice(half),
        ]),
      );
    }
  }
  const [only] = results;
  if (results.length === 1 && only) return only;
  return {
    embeddings: results.flatMap(({ embeddings }) => embeddings),
    usage: {
      tokens: results.reduce(
        (tokens, { usage }) => tokens + (usage?.tokens ?? 0),
        0,
      ),
    },
    warnings: results.flatMap(({ warnings }) => warnings),
  };
}

/**
 * OpenRouter found no provider whose context holds the whole request. For one
 * value it means that value is longer than the context, which OpenAI answers
 * with a 400; the Embedding rule of elt isolates a row only on a 400
 * (`APICallError` with `statusCode` 400), so the lone value takes that form.
 */
function isContextRefusal(error: unknown): error is APICallError {
  return (
    APICallError.isInstance(error) &&
    error.statusCode === 404 &&
    error.message.startsWith('No endpoints found')
  );
}
