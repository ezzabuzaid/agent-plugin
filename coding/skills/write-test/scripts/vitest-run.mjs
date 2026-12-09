// Runs a Vitest project's tests for mutate.mjs: the arguments of the `vitest`
// CLI, run through Vitest's own Node API (startVitest from vitest/node,
// resolved from the working directory) with two additions. A Vite plugin
// applies the run's in-memory mutant to the source Vite loads, before its own
// transforms: Vite reads and transforms a project's sources itself, so Node's
// module load hook never sees them. The plugin takes the mutant from the
// mutant-hook.mjs that NODE_OPTIONS (the carrier) preloads into every process
// and worker of the run: this file's plain import of the hook reads the runs
// that preload serves in the same thread. A reporter prints the run's
// structured evidence, as node-evidence.mjs does for node:test. Dependencies
// Vitest leaves to Node get the mutant through the hook's load hook.
//
//   node /abs/path/vitest-run.mjs run src/a.test.ts -t 'the named test'
//
// Nothing of the run is written into the tree: the project's own reporters
// (a junit file), coverage, snapshot writes, the results cache and the
// file-system module cache, which would keep a mutated transform for later
// runs, are all off.
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { applyMutant } from './mutant-hook.mjs';
import { MAX_FAILURES, failureLine, isAssertion } from './node-evidence.mjs';

const vitestNode = createRequire(join(process.cwd(), 'package.json')).resolve(
  'vitest/node',
);
const { parseCLI, startVitest } = await import(pathToFileURL(vitestNode).href);
// eslint-disable-next-line modern-node/parse-args -- the arguments go whole to Vitest's own CLI parser, which wants the program name first; the rule counts process.argv.slice() as passed whole only as a direct call argument, not spread into one.
const { filter, options } = parseCLI(['vitest', ...process.argv.slice(2)]);

// Vite names a module by its real path, with a query for some loads.
const mutant = {
  name: 'write-test-mutant',
  enforce: 'pre',
  transform: (code, id) =>
    applyMutant(pathToFileURL(id.split('?')[0]).href, code),
};

// The evidence of node-evidence.mjs: `run` counts every test of the run's
// modules, `cancelled` the tests a stopped run never finished, and `failures`
// lists each failed test's first error.
const evidence = {
  onTestRunEnd(testModules) {
    const counts = { run: 0, pass: 0, fail: 0, cancelled: 0, asserted: 0 };
    const failures = [];
    for (const testCase of testModules.flatMap((testModule) => [
      ...testModule.children.allTests(),
    ])) {
      const result = testCase.result();
      counts.run += 1;
      if (result.state === 'passed') counts.pass += 1;
      if (result.state === 'pending') counts.cancelled += 1;
      // Only a failed result always has errors (TestResultFailed in vitest's reporters.d.ts).
      if (result.state === 'failed') {
        counts.fail += 1;
        if (result.errors.some(isAssertion)) counts.asserted += 1;
        failures.push(failureLine(result.errors[0]));
      }
    }
    const line = { ...counts, failures: failures.slice(0, MAX_FAILURES) };
    process.stdout.write(
      `write-test:${process.env.WRITE_TEST_REPORT_ID}:${JSON.stringify(line)}\n`,
    );
  },
};

const vitest = await startVitest(
  'test',
  filter,
  {
    ...options,
    watch: false,
    reporters: ['default', evidence],
    coverage: { enabled: false },
    update: 'none',
    cache: false,
    experimental: { fsModuleCache: false },
  },
  { plugins: [mutant] },
);
await vitest.close();
