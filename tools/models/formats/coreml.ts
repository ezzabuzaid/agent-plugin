import type { Format } from './format.ts';

/** A Core ML folder is one candidate: the walk sums its bytes and does not enter it. */
export const coremlBundles = ['.mlmodelc', '.mlpackage'];

/** A `.mlmodel` is a protobuf with no magic, so the name decides. */
export const coreml: Format = {
  name: 'coreml',
  extensions: ['.mlmodel'],
  sniff: (_head, name) =>
    [...coremlBundles, '.mlmodel'].some((extension) =>
      name.endsWith(extension),
    ),
};
