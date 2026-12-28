// A module that must run before the entry: environment checks, instrumentation.
import { output } from './support/child.mjs';
import { inScratch } from './support/scratch.mjs';

// Each file prints its own name when it is evaluated; the output is the order.
const files = {
  'instrumentation.mjs': "console.log('instrumentation');",
  'server.mjs': "console.log('server');",
};
const order = (entry, flags) =>
  inScratch({ ...files, 'entry.mjs': entry }, (cwd) => output([...flags, 'entry.mjs'], { cwd }));

export default {
  apis: ['cli:--import'],
  reviewedAt: 'v26.15.1',
  idioms: {
    importInstrumentationFirst: {
      // A statement at the start of a line that drops the module's exports, and
      // a file name that says it is there for its effect.
      seed: String.raw`(?<=^|[\n'"\x60])await import\(\s*['"](?:[^'"\n]*\/)?(?:[\w-]+[-.])?(?:instrument(?:ation)?|tracing|telemetry|otel|opentelemetry|preload|env)(?:\.[\w.]+)?['"]\s*\)`,
      native: () => order("console.log('entry');", ['--import', './instrumentation.mjs']),
      idiom: () => order("await import('./instrumentation.mjs');\nconsole.log('entry');", []),
    },
    importInstrumentationFirstWithStaticImports: {
      improves:
        'the preload runs before the static imports of the entry; await import() in the entry runs after all of them',
      native: () => order("import './server.mjs';\nconsole.log('entry');", ['--import', './instrumentation.mjs']),
      idiom: () =>
        order("import './server.mjs';\nawait import('./instrumentation.mjs');\nconsole.log('entry');", []),
    },
  },
};
