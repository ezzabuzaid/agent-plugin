// Call the native function at an address: a resolved symbol, a pointer a native
// call returned, or a slot of a vtable.
import { outcome } from './support/outcome.mjs';

// `null` is the process image, which holds the C library's `abs` and `div`.
const native = async (symbol, signature, call) => {
  const { DynamicLibrary } = await import('node:ffi');
  using library = new DynamicLibrary(null);
  return call(library.toFunction(library.getSymbol(symbol), signature));
};

export default {
  apis: ['ffi:library.toFunction', 'ffi:library.getSymbol', 'ffi:new DynamicLibrary'],
  reviewedAt: 'v26.15.1',
  flags: ['--experimental-ffi'],
  replaces: {
    'koffi@3.5.1': {
      call: {
        native: () => native('abs', { arguments: ['int32'], return: 'int32' }, (fn) => fn(-42)),
        package: ({ default: koffi }) => koffi.call(koffi.load(null).symbol('abs'), koffi.proto('int', ['int']), -42),
      },
      'call: struct by value': {
        gap: 'a signature cannot return a structure by value',
        native: () => outcome(() => native('div', { arguments: ['int32', 'int32'], return: { quot: 'int32', rem: 'int32' } }, (fn) => fn(7, 2)), (error) => error.code),
        package: ({ default: koffi }) => {
          const type = koffi.proto(koffi.struct({ quot: 'int', rem: 'int' }), ['int', 'int']);
          return koffi.call(koffi.load(null).symbol('div'), type, 7, 2);
        },
      },
    },
  },
};
