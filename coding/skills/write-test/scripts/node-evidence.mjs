// Add alongside the command's human reporter. Node's root summary can count
// an empty file as a passing test; its per-file summaries count real tests.
// Requires Node's default process isolation, which emits per-file summaries.
//
// A synchronous Transform, not an async generator: with --test-force-exit, Node
// exits as soon as the first reporter sharing a destination (stdout) ends, and
// an async generator still lags behind the events at that point.
//
// A failure counts as node:test counts one: a todo test's failure does not
// fail the run, so it counts nowhere here. `asserted` counts the counted
// failures whose error is an assertion's (node:assert's ERR_ASSERTION, or any
// AssertionError), so mutate.mjs can tell a test that failed on its assertion
// from a run that broke before or beside one. `failures` lists the counted
// failures' errors, so mutate.mjs reads why the run failed without the text a
// todo test printed: per failing test, `Name [code]: first line of the
// message` of what it threw (the cause node:test wraps). A file whose process
// failed (it could not load, or exited) is a failing test whose error says
// only "test failed"; Node printed the real error to that file's stderr, so
// its entry is that stderr, at most 10 lines, without stack frames or blank
// lines. A parent whose subtests failed has no error of its own and no entry.
// At most 20 entries, each line at most 200 characters.
import { Transform } from 'node:stream';

// Also vitest-run.mjs's caps.
export const MAX_FAILURES = 20;
const MAX_LINE = 200;

const files = [];
const stderr = new Map();
const failures = [];
let asserted = 0;

// Also vitest-run.mjs's definition of `asserted`.
export const isAssertion = (error) =>
  error?.code === 'ERR_ASSERTION' || error?.name === 'AssertionError';

// Also vitest-run.mjs's entry of `failures`.
export function failureLine(error) {
  const message = String(error?.message ?? error).split('\n', 1)[0];
  const head =
    typeof error === 'object' && error !== null
      ? `${error.name ?? 'Error'}${error.code === undefined ? '' : ` [${error.code}]`}: `
      : '';
  return `${head}${message}`.slice(0, MAX_LINE);
}

function failureOf({ file, details: { error } }) {
  if (error.failureType === 'subtestsFailed') return undefined;
  if ('exitCode' in error) {
    return (stderr.get(file) ?? '')
      .split('\n')
      .filter((line) => line.trim() !== '' && !/^\s+at /.test(line))
      .slice(0, 10)
      .map((line) => line.slice(0, MAX_LINE))
      .join('\n');
  }
  return failureLine(error.cause);
}

export default new Transform({
  writableObjectMode: true,
  transform({ type, data }, _encoding, callback) {
    if (type === 'test:stderr')
      stderr.set(
        data.entryFile,
        (stderr.get(data.entryFile) ?? '') + data.message,
      );
    if (type === 'test:fail' && data.todo === undefined) {
      if (isAssertion(data.details.error.cause)) asserted += 1;
      const entry = failureOf(data);
      if (entry !== undefined) failures.push(entry);
    }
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
    const evidence = { ...counts, failures: failures.slice(0, MAX_FAILURES) };
    callback(
      null,
      `write-test:${process.env.WRITE_TEST_REPORT_ID}:${JSON.stringify(evidence)}\n`,
    );
  },
});
