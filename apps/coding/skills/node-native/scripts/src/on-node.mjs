// Runs the current program on one exact Node version.
//
//   runOn(version, { mirror })
//     Returns when this process already is Node `version` (`v26.15.1`).
//     Otherwise it runs the same program, with the same Node flags, arguments
//     and stdio, on that Node, and ends this process the way the other one
//     ended: with its exit code, or by its signal. SIGINT, SIGTERM and SIGHUP
//     sent to this process go on to the other one, so stopping this process
//     never leaves that Node running.
//
// get-node downloads that Node once into its cache folder and checks the
// archive against the mirror's SHASUMS256.txt. `mirror` is the base URL of the
// downloads. Without it get-node's own rule applies: the first of the variables
// NODE_MIRROR, NVM_NODEJS_ORG_MIRROR, N_NODE_MIRROR and NODIST_NODE_MIRROR that
// is set, then https://nodejs.org/dist.
//
// The whole fetch has ten minutes. A mirror that never answers ends as an Error
// that names the mirror and the limit. A mirror that lists the version and then
// stalls on the archive ends this process with exit 1 and an AbortError:
// get-node 15.0.4 emits an `error` event after the abort that no caller can
// listen to.
import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { promisify } from 'node:util';

import getNode from 'get-node';

const VERSION = /^v\d+\.\d+\.\d+$/;
const FETCH_MINUTES = 10;
/** @type {NodeJS.Signals[]} */
const STOP_SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'];

async function fetchNode(version, mirror) {
  // A mirror that accepts the connection and never answers would hang for good.
  const signal = AbortSignal.timeout(FETCH_MINUTES * 60_000);
  try {
    const { path } = await getNode(version.slice(1), {
      mirror,
      progress: false,
      signal,
    });
    return path;
  } catch (error) {
    const from =
      mirror === undefined
        ? 'the mirror NODE_MIRROR, NVM_NODEJS_ORG_MIRROR, N_NODE_MIRROR or NODIST_NODE_MIRROR names, else https://nodejs.org/dist'
        : mirror;
    const why = signal.aborted
      ? `not done after the limit of ${FETCH_MINUTES} minutes`
      : error.message;
    throw new Error(
      `Node ${version} could not be fetched from ${from}: ${why}`,
      { cause: error },
    );
  }
}

/**
 * @param {string} version
 * @param {{ mirror: string | undefined }} options
 */
export async function runOn(version, { mirror }) {
  if (!VERSION.test(version))
    throw new TypeError(
      `${version} is not a Node version (v<major>.<minor>.<patch>)`,
    );
  if (process.version === version) return;

  const path = await fetchNode(version, mirror);
  // Another version would fetch and run again, without end.
  const { stdout } = await promisify(execFile)(path, ['--version']);
  if (stdout.trim() !== version)
    throw new Error(`${path} is Node ${stdout.trim()}, not ${version}`);

  const child = spawn(path, [...process.execArgv, ...process.argv.slice(1)], {
    stdio: 'inherit',
  });
  const forward = (/** @type {NodeJS.Signals} */ name) => child.kill(name);
  for (const name of STOP_SIGNALS) process.on(name, forward);
  const [code, signal] = await once(child, 'exit');
  for (const name of STOP_SIGNALS) process.off(name, forward);
  if (signal) {
    process.kill(process.pid, signal);
    await once(process, 'exit');
  }
  process.exit(code);
}
