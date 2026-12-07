import { coreml } from './coreml.ts';
import type { Format } from './format.ts';
import { ggml } from './ggml.ts';
import { gguf } from './gguf.ts';
import { keras } from './keras.ts';
import { onnx } from './onnx.ts';
import { pytorch } from './pytorch.ts';
import { safetensors } from './safetensors.ts';
import { tflite } from './tflite.ts';

export const formats: readonly Format[] = [
  gguf,
  ggml,
  safetensors,
  onnx,
  pytorch,
  tflite,
  keras,
  coreml,
];

export const modelExtensions = new Set(
  formats.flatMap((format) => format.extensions),
);

/** Extensions a model shares with other data: a file with one of these, or with none, is a candidate from 1 MiB. */
export const ambiguousExtensions = new Set([
  '.bin',
  '.dat',
  '.model',
  '.weights',
]);

export const ambiguousLeastBytes = 1024 * 1024;

export function sniff(head: Uint8Array, name: string): Format | undefined {
  return formats.find((format) => format.sniff(head, name));
}
