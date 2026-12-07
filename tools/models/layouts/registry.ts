import { hfHub } from './hf-hub.ts';
import type { Claimed, Found, Layout } from './layout.ts';
import { modelFolder } from './model-folder.ts';
import { ollama } from './ollama.ts';
import { singleFile } from './single-file.ts';

/** Tried in order; each claims what it knows and leaves the rest to the next, so every file ends in one model. */
export const layouts: readonly Layout[] = [
  ollama,
  hfHub,
  modelFolder,
  singleFile,
];

export async function claimAll(found: readonly Found[]): Promise<Claimed[]> {
  const models: Claimed[] = [];
  let rest = found;
  for (const layout of layouts) {
    const claim = await layout.claim(rest);
    models.push(...claim.models);
    rest = claim.rest;
  }
  return models;
}
