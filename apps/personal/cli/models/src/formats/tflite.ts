import { type Format, holds } from './format.ts';

export const tflite: Format = {
  name: 'tflite',
  extensions: ['.tflite'],
  sniff: (head) => holds(head, 4, 'TFL3'),
};
