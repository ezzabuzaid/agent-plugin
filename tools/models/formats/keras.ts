import { type Format, holds, zipMagic } from './format.ts';

const hdf5Signature = '\u0089HDF\r\n\u001A\n';

/** An HDF5 file (Keras 2 `.h5`), or the zip of a Keras 3 `.keras` file. */
export const keras: Format = {
  name: 'keras',
  extensions: ['.h5', '.hdf5', '.keras'],
  sniff: (head, name) =>
    holds(head, 0, hdf5Signature) ||
    (name.endsWith('.keras') && holds(head, 0, zipMagic)),
};
