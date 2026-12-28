// Runtime features that attacks and unsafe code use, switched off from the
// start command.
import { output } from './support/child.mjs';
import { inScratch } from './support/scratch.mjs';

// What an expression gives in a child started with `flags`: its value, or the
// code (else the name) of the error it throws.
const gives = async (expression, flags = [], options) =>
  (
    await output(
      [
        ...flags,
        '-e',
        `let seen;
         try { seen = ${expression}; } catch (error) { seen = error.code ?? error.name; }
         console.log(String(seen));`,
      ],
      options,
    )
  ).trim();

const readProto = "({}).__proto__ === Object.prototype";
const evaluate = "eval('1 + 1')";
const frozen = 'Object.isFrozen(Array.prototype)';

// An empty file is no addon: Node that may load addons tries it and fails with
// another code than Node that may not.
const loadAddon = (flags) =>
  inScratch({ 'empty.node': '' }, (cwd) =>
    gives("require('./empty.node')", flags, { cwd }),
  );

export default {
  apis: [
    'cli:--disable-proto',
    'cli:--disallow-code-generation-from-strings',
    'cli:--frozen-intrinsics',
    'cli:--no-addons',
  ],
  reviewedAt: 'v26.15.1',
  features: {
    '--disable-proto: throw': {
      effect: 'an access of Object.prototype.__proto__ throws ERR_PROTO_ACCESS',
      on: () => gives(readProto, ['--disable-proto=throw']),
      off: () => gives(readProto),
    },
    '--disable-proto: delete': {
      effect: 'Object.prototype has no __proto__',
      on: () =>
        gives("'__proto__' in Object.prototype", ['--disable-proto=delete']),
      off: () => gives("'__proto__' in Object.prototype"),
    },
    '--disallow-code-generation-from-strings': {
      effect: 'eval of a string throws an EvalError',
      on: () => gives(evaluate, ['--disallow-code-generation-from-strings']),
      off: () => gives(evaluate),
    },
    '--frozen-intrinsics': {
      effect: 'the built-in prototypes, such as Array.prototype, are frozen',
      on: () => gives(frozen, ['--frozen-intrinsics']),
      off: () => gives(frozen),
    },
    '--no-addons': {
      effect: 'require of a native addon throws ERR_DLOPEN_DISABLED',
      on: () => loadAddon(['--no-addons']),
      off: () => loadAddon([]),
    },
  },
};
