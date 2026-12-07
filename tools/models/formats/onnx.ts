import { type Format, holds } from './format.ts';

/**
 * An ONNX file is a protobuf ModelProto whose first field is ir_version (tag 0x08). An ORT file is a FlatBuffer
 * with the file identifier `ORTM` at offset 4.
 */
export const onnx: Format = {
  name: 'onnx',
  extensions: ['.onnx', '.ort'],
  sniff: (head, name) =>
    (name.endsWith('.onnx') && holds(head, 0, [0x08])) ||
    (name.endsWith('.ort') &&
      (holds(head, 0, [0x08]) || holds(head, 4, 'ORTM'))),
};
