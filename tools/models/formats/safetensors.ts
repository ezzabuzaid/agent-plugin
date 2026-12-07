import { type Format, holds } from './format.ts';

const largestHeader = 100 * 1024 * 1024;

/** A u64le length of the JSON header, then the header itself. */
export const safetensors: Format = {
  name: 'safetensors',
  extensions: ['.safetensors'],
  sniff: (head) => {
    if (head.length < 9) return false;
    const length = new DataView(head.buffer, head.byteOffset).getBigUint64(
      0,
      true,
    );
    return length >= 8n && length < largestHeader && holds(head, 8, '{');
  },
};
