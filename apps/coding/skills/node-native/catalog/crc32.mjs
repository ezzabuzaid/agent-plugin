// CRC-32 and CRC-32C (Castagnoli) checksums of bytes and strings, in one call or rolled over chunks.
import { crc32, crc32c } from 'node:zlib';

const TEXT = 'The quick brown fox jumps over the lazy dog ✓';
const bytes = () => new TextEncoder().encode(TEXT);
// crc-32 returns a signed 32-bit integer; zlib.crc32 an unsigned one.
const unsigned = (value) => value >>> 0;

// Bytes, a string, and a checksum continued over a second chunk.
const castagnoli = () => [crc32c(bytes()), crc32c(TEXT), crc32c('def', crc32c('abc'))];

export default {
  apis: ['zlib:zlib.crc32', 'zlib:zlib.crc32c'],
  reviewedAt: 'v26.15.1',
  replaces: {
    'crc-32@1.2.2': {
      buf: {
        native: () => crc32(bytes()),
        package: ({ default: CRC32 }) => unsigned(CRC32.buf(bytes())),
      },
      str: {
        native: () => crc32(TEXT),
        package: ({ default: CRC32 }) => unsigned(CRC32.str(TEXT)),
      },
      // bstr reads each UTF-16 code unit as one byte: a binary string.
      bstr: {
        native: () => crc32(Buffer.from(TEXT, 'latin1')),
        package: ({ default: CRC32 }) => unsigned(CRC32.bstr(TEXT)),
      },
      'buf: seed': {
        native: () => crc32('def', crc32('abc')),
        package: ({ default: CRC32 }) => unsigned(CRC32.str('def', CRC32.str('abc'))),
      },
      'buf: sign': {
        gap: 'zlib.crc32 returns an unsigned 32-bit integer; crc-32 returns it signed (apply >>> 0 to compare)',
        native: () => crc32(bytes()),
        package: ({ default: CRC32 }) => CRC32.buf(bytes()),
      },
    },
    'crc@4.3.2': {
      crc32: {
        native: () => crc32(bytes()),
        package: ({ crc32: crc }) => crc(bytes()),
      },
      'crc32: string': {
        native: () => crc32(TEXT),
        package: ({ crc32: crc }) => crc(TEXT),
      },
      'crc32: previous': {
        native: () => crc32('def', crc32('abc')),
        package: ({ crc32: crc }) => crc('def', crc('abc')),
      },
    },
    '@node-rs/crc32@1.10.8': {
      crc32: {
        native: () => [crc32(bytes()), crc32(TEXT), crc32('def', crc32('abc'))],
        package: ({ crc32: crc }) => [crc(bytes()), crc(TEXT), crc('def', crc('abc'))],
      },
      crc32c: {
        native: castagnoli,
        package: ({ crc32c: crc }) => [crc(bytes()), crc(TEXT), crc('def', crc('abc'))],
      },
    },
    'fast-crc32c@2.0.0': {
      calculate: {
        native: castagnoli,
        package: ({ default: { calculate } }) => [calculate(Buffer.from(bytes())), calculate(TEXT), calculate('def', calculate('abc'))],
      },
    },
    '@aws-crypto/crc32c@6.0.1': {
      crc32c: {
        native: () => crc32c(bytes()),
        package: ({ crc32c: crc }) => crc(bytes()),
      },
      Crc32c: {
        native: () => crc32c('def', crc32c('abc')),
        package: ({ Crc32c }) => new Crc32c().update(Buffer.from('abc')).update(Buffer.from('def')).digest(),
      },
      AwsCrc32c: {
        gap: 'zlib.crc32c returns an integer; AwsCrc32c is the checksum class the AWS SDK takes, and its digest is 4 big-endian bytes',
        native: () => crc32c(bytes()),
        package: async ({ AwsCrc32c }) => {
          const hash = new AwsCrc32c();
          hash.update(bytes());
          return hash.digest();
        },
      },
    },
  },
};
