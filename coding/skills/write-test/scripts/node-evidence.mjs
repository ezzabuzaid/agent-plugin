// Add alongside the command's human reporter. Node's root summary can count
// an empty file as a passing test; its per-file summaries count real tests.
// Requires Node's default process isolation, which emits per-file summaries.
//
// A synchronous Transform, not an async generator: with --test-force-exit, Node
// exits as soon as the first reporter sharing a destination (stdout) ends, and
// an async generator still lags behind the events at that point.
//
// `asserted` counts the failing tests whose error is an assertion's (node:assert's
// ERR_ASSERTION, or any AssertionError), so mutate.mjs can tell a test that
// failed on its assertion from a run that broke before or beside one. A todo
// test's failure does not count: it does not fail the run.
import { Transform } from 'node:stream';

const files = [];
let asserted = 0;

// Also vitest-run.mjs's definition of `asserted`.
export const isAssertion = (error) => error?.code === 'ERR_ASSERTION' || error?.name === 'AssertionError';

export default new Transform({
  writableObjectMode: true,
  transform({ type, data }, _encoding, callback) {
    if (type === 'test:fail' && data.todo === undefined && isAssertion(data.details.error?.cause)) asserted += 1;
    if (type !== 'test:summary') return callback();
    if (data.file !== undefined) {
      files.push(data.counts);
      return callback();
    }
    const counts = { run: 0, pass: 0, fail: 0, cancelled: 0, asserted };
    for (const summary of files) {
      counts.run += summary.tests;
      counts.pass += summary.passed;
      counts.fail += summary.failed;
      counts.cancelled += summary.cancelled;
    }
    callback(null, `write-test:${process.env.WRITE_TEST_REPORT_ID}:${JSON.stringify(counts)}\n`);
  },
});
