// Restarting a program when its files change: `node --watch` against nodemon and
// `tsx watch`. The docs of v26.13.1 say --watch-path is for macOS and Windows only;
// it restarts on Linux too, which the rows that use it prove on each run.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { writeFile } from 'node:fs/promises';
import { delimiter, dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { inScratch } from './support/scratch.mjs';

// Each file holds a mark, `<file>=<version>`, and each run of the script prints
// the marks it sees: a mark in the output says that a run came after the change.
const main = (version) =>
  [
    "import { readFileSync } from 'node:fs';",
    "import { lib } from './lib.mjs';",
    `console.log('ran', '${version}', lib, readFileSync('data.json', 'utf8'), readFileSync('note.txt', 'utf8'));`,
    'setInterval(() => {}, 1000);',
  ].join('\n');
const contents = {
  'x.mjs': main,
  'x.ts': (mark) => `const typed: number = 1;\n${main(mark)}`,
  'x.sh': (mark) => `echo ran ${mark}`,
  'lib.mjs': (mark) => `export const lib = '${mark}';`,
  'data.json': JSON.stringify,
  'note.txt': (mark) => mark,
};
const files = Object.fromEntries(Object.entries(contents).map(([file, content]) => [file, content(`${file}=0`)]));

// nodemon starts `node` from the PATH: this Node, not the machine's.
const PATH = `${dirname(process.execPath)}${delimiter}${process.env.PATH}`;

// Starts Node with `args`, waits for the first run (or for Node to say that it
// failed), gives `use` what it needs to change files and read the output, then
// kills the process group, so the program a watcher started ends with it. The
// temp folder is the working directory, by a relative path: tsx listens on a Unix
// socket there, and the system refuses a socket path of more than about 100 bytes.
const watching = (args, use, { extra = {}, env } = {}) =>
  inScratch({ ...files, ...extra }, async (cwd) => {
    const child = spawn(process.execPath, args, { cwd, env: { ...process.env, PATH, TMPDIR: '.', ...env }, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
    const closed = once(child, 'close');
    let output = '';
    for (const stream of [child.stdout, child.stderr]) stream.setEncoding('utf8').on('data', (text) => (output += text));
    const shows = async (pattern, limit) => {
      const end = performance.now() + limit;
      while (!pattern.test(output)) {
        if (performance.now() > end) return false;
        await sleep(20);
      }
      return true;
    };
    const change = (file, version) => writeFile(join(cwd, file), contents[file](`${file}=${version}`));
    try {
      if (!(await shows(/^ran |Failed running/m, 10_000))) throw new Error(`the script never ran: ${output}`);
      return await use({ change, shows, read: () => output });
    } finally {
      try {
        process.kill(-child.pid, 'SIGKILL');
      } catch (error) {
        if (error.code !== 'ESRCH') throw error;
      }
      await closed;
    }
  });

// Changes each file in turn: did the script run again after it? A watcher can
// start to watch after the script's first line, so a change with no run after it
// is made again, twice, before the answer is no.
const restarts = (args, changed) =>
  watching(args, async ({ change, shows }) => {
    const seen = {};
    for (const file of changed) {
      seen[file] = false;
      for (let version = 1; version <= 3 && !seen[file]; version++) {
        await change(file, version);
        seen[file] = await shows(new RegExp(`^ran .*${RegExp.escape(`${file}=${version}`)}`, 'm'), 2000);
      }
    }
    return seen;
  });

// Is the run after a change there within 1.5 s, and is it there at all?
const delay = (args) =>
  watching(args, async ({ change, shows }) => {
    await change('x.mjs', 1);
    const soon = await shows(/^ran x\.mjs=1/m, 1500);
    return { soon, later: await shows(/^ran x\.mjs=1/m, 8000) };
  });

const row = (flags, args, changed, claim = {}, script = 'x.mjs') => ({
  ...claim,
  native: () => restarts([...flags, script], changed),
  package: ({ bin }) => restarts([bin(), ...args, script], changed),
});
// Without its flag nodemon asks the npm registry for a newer version of itself.
const nodemon = (flags, args, ...rest) => row(flags, ['--no-update-notifier', ...args], ...rest);

// Prints the signal that a restart ends it with.
const signals = {
  'signals.mjs': [
    "import './lib.mjs';",
    "for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => { console.log('got', signal); process.exit(); });",
    "console.log('ran signals');",
    'setInterval(() => {}, 1000);',
  ].join('\n'),
};
const ended = (flags) =>
  watching(
    ['--watch', ...flags, 'signals.mjs'],
    async ({ change, shows, read }) => {
      await change('lib.mjs', 1);
      await shows(/^got .*$/m, 5000);
      return /^got .*$/m.exec(read())?.[0];
    },
    { extra: signals },
  );
// FORCE_COLOR makes Node write to the pipe what it writes to a terminal.
const cleared = (flags) =>
  watching(
    ['--watch', ...flags, 'x.mjs'],
    async ({ change, shows, read }) => {
      await change('x.mjs', 1);
      const restarted = await shows(/ran x\.mjs=1/, 5000);
      return { restarted, cleared: read().includes('\u001Bc') };
    },
    { env: { FORCE_COLOR: '1' } },
  );

export default {
  apis: ['cli:--watch', 'cli:--watch-path', 'cli:--watch-preserve-output', 'cli:--watch-kill-signal'],
  reviewedAt: 'v26.15.1',
  commands: {
    'nodemon@3.1.14': {
      nodemon: nodemon(['--watch'], [], ['x.mjs', 'lib.mjs']),
      'nodemon: file the script does not import': nodemon(['--watch'], [], ['data.json'], {
        gap: 'restarts on a change of any .js, .mjs, .cjs or .json file of the directory; --watch follows only what the script imports',
      }),
      'nodemon: file the script does not import, with --watch-path': nodemon(['--watch-path=.'], [], ['x.mjs', 'data.json']),
      'nodemon: --ext': nodemon(['--watch-path=.'], ['--ext', 'mjs,json'], ['x.mjs', 'data.json', 'note.txt'], {
        gap: 'restarts only for the file extensions it is given; --watch-path restarts for every file of the directory',
      }),
      'nodemon: --ignore': nodemon(['--watch'], ['--ignore', 'lib.mjs'], ['x.mjs', 'lib.mjs'], {
        gap: 'leaves out the files it is given; Node has no flag that leaves out a file',
      }),
      'nodemon: --exec': nodemon(
        ['--watch'],
        ['--exec', 'sh'],
        ['x.sh'],
        { gap: 'starts any program; --watch starts only what Node itself runs' },
        'x.sh',
      ),
      'nodemon: --delay': {
        gap: 'waits the time it is given after a change; Node restarts at once and has no flag for it',
        native: () => delay(['--watch', 'x.mjs']),
        package: ({ bin }) => delay([bin(), '--no-update-notifier', '--delay', '3', 'x.mjs']),
      },
    },
    'tsx@4.23.15': {
      'tsx: watch': row(['--watch'], ['watch'], ['x.ts', 'lib.mjs'], {}, 'x.ts'),
    },
  },
  features: {
    '--watch-preserve-output': {
      effect: 'keeps the output of the earlier runs; without it Node clears the terminal at each restart',
      on: () => cleared(['--watch-preserve-output']),
      off: () => cleared([]),
    },
    '--watch-kill-signal': {
      effect: 'names the signal that ends the script at a restart; without it Node sends SIGTERM',
      on: () => ended(['--watch-kill-signal=SIGINT']),
      off: () => ended([]),
    },
  },
};
