import { EXPERIMENTAL_EMBEDDING_MODEL_MAX_INPUT_BYTES_PER_CALL as MAX_INPUT_BYTES_PER_CALL } from '@ai-sdk/provider-utils';
import { createOpenRouter } from '@openrouter/ai-sdk-provider';
import { Entry } from '@zukhruf/keyring';
import { unavailableEmbeddingModel } from '@zukhruf/model-middleware';
import { wrapEmbeddingModel } from 'ai';

import { EMBEDDING_DIMENSIONS } from './task-search.ts';

const KEYRING_SERVICE = 'openrouter';
const KEYRING_ACCOUNT = 'agent-backlog';

/** The search by meaning has no OpenRouter API key in any place. */
export class OpenRouterKeyMissingError extends Error {
  override readonly name = 'OpenRouterKeyMissingError';

  constructor() {
    super(
      `similar needs an OpenRouter API key: set OPENROUTER_API_KEY, or store it in the OS keyring with keyring set ${KEYRING_SERVICE} ${KEYRING_ACCOUNT} (the bin of @zukhruf/keyring; it reads the key from stdin or asks for it).`,
    );
  }
}

/**
 * The OpenRouter API key: `OPENROUTER_API_KEY` of `env`; else the keyring item (@zukhruf/keyring) of service
 * `openrouter` and account `agent-backlog`. It rejects with KeyringUnavailableError when the keyring cannot be reached.
 */
export async function openRouterApiKey(
  env: NodeJS.ProcessEnv,
): Promise<string | undefined> {
  const key = env.OPENROUTER_API_KEY;
  if (key !== undefined && key !== '') return key;
  return await new Entry(KEYRING_SERVICE, KEYRING_ACCOUNT).getPassword();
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
const MODEL_ID = `${MODEL}:${PROVIDER}`;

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
  if (apiKey === undefined) {
    return unavailableEmbeddingModel({
      provider: 'openrouter',
      modelId: MODEL_ID,
      error: () => new OpenRouterKeyMissingError(),
    });
  }
  return wrapEmbeddingModel({
    model: Object.assign(
      createOpenRouter({ apiKey }).textEmbeddingModel(MODEL, {
        // The tasks are private: `zdr` requires a host with zero data
        // retention. The type of the `provider` setting has `only` and no
        // `zdr`, and a `provider` in extraBody replaces that setting whole.
        extraBody: {
          provider: { only: [PROVIDER], zdr: true },
          dimensions: EMBEDDING_DIMENSIONS,
        },
      }),
      // OpenRouter sums the tokens of a whole request and refuses it past
      // DeepInfra's context of 32,768 ("No endpoints found", probed
      // 2026-11-25), and a token holds at least one byte. The AI SDK sends a
      // longer text alone; its refusal fails every text of the same batch.
      { [MAX_INPUT_BYTES_PER_CALL]: 32_000 },
    ),
    middleware: { specificationVersion: 'v4', overrideModelId: () => MODEL_ID },
  });
}
