import { type Format, holds } from './format.ts';

const externalDataSuffixes = ['.onnx_data', '.onnx.data'];

/**
 * The external data of an ONNX graph (`model_q4.onnx_data`, `cohere-encoder.int8.onnx.data`) holds raw tensors with no
 * header, so only its name tells it. A `._` name is the AppleDouble file macOS writes beside a copy on a foreign
 * volume.
 */
export function isOnnxExternalData(name: string): boolean {
  return (
    !name.startsWith('._') &&
    externalDataSuffixes.some((suffix) => name.endsWith(suffix))
  );
}

/** The graph file whose tensors an external-data file holds: `model.onnx_data` and `model.onnx.data` → `model.onnx`. */
export function onnxGraphName(externalData: string): string {
  const suffix = externalDataSuffixes.find((each) =>
    externalData.endsWith(each),
  );
  return suffix === undefined
    ? externalData
    : `${externalData.slice(0, -suffix.length)}.onnx`;
}

/**
 * An ONNX file is a protobuf ModelProto whose first field is ir_version (tag 0x08). An ORT file is a FlatBuffer
 * with the file identifier `ORTM` at offset 4.
 */
export const onnx: Format = {
  name: 'onnx',
  extensions: ['.onnx', '.ort', ...externalDataSuffixes],
  sniff: (head, name) =>
    (name.endsWith('.onnx') && holds(head, 0, [0x08])) ||
    (name.endsWith('.ort') &&
      (holds(head, 0, [0x08]) || holds(head, 4, 'ORTM'))) ||
    isOnnxExternalData(name),
};
