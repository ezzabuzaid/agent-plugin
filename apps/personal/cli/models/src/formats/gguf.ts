import { type Format, holds } from './format.ts';

export const gguf: Format = {
  name: 'gguf',
  extensions: ['.gguf'],
  sniff: (head) => holds(head, 0, 'GGUF'),
};
