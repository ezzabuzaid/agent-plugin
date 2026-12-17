import { type Format, holds } from './format.ts';

/** The legacy llama.cpp magics `ggml`, `ggmf` and `ggjt`, written as little-endian u32 values. */
const magics = ['lmgg', 'fmgg', 'tjgg'];

export const ggml: Format = {
  name: 'ggml',
  extensions: ['.ggml'],
  sniff: (head) => magics.some((magic) => holds(head, 0, magic)),
};
