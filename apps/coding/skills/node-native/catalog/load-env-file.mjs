// Loading a .env file into process.env, from code or from the command line, and
// the programs a start command puts in front of node to do it.
import { mkdtempDisposable, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { output, run } from './support/child.mjs';
import { inScratch } from './support/scratch.mjs';

const keys = ['PROBE_ENV_A', 'PROBE_ENV_B'];

// Writes each file into a fresh directory, runs `use` with their paths, then
// removes the directory and every probe key the run put into process.env.
async function withEnvFiles(files, use) {
  await using dir = await mkdtempDisposable(join(tmpdir(), 'node-native-env-'));
  const paths = await Promise.all(
    files.map(async (content, index) => {
      const path = join(dir.path, `${index}.env`);
      await writeFile(path, content);
      return path;
    }),
  );
  try {
    await use(...paths, join(dir.path, 'missing.env'));
    return Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  } finally {
    for (const key of keys) delete process.env[key];
  }
}

const file = 'PROBE_ENV_A=1\nPROBE_ENV_B="two words"\n';
const second = 'PROBE_ENV_A=second\nPROBE_ENV_B=second\n';
const preset = (value) => {
  process.env.PROBE_ENV_A = value;
};
const print = "process.stdout.write(String(process.env.PROBE_ENV_A) + ' ' + String(process.env.PROBE_ENV_B))";

// A start command: a script that prints three variables, beside these files.
const app = {
  'x.mjs': "console.log(JSON.stringify(['A', 'B', 'C'].map((name) => process.env['PROBE_ENV_' + name] ?? 'unset')));",
  '.env': file,
  'second.env': 'PROBE_ENV_A=second\nPROBE_ENV_C=second\n',
  'expand.env': 'PROBE_ENV_A=1\nPROBE_ENV_B=${PROBE_ENV_A}x\n',
  '.env.local': 'PROBE_ENV_B=local\n',
  '.env.test': 'PROBE_ENV_A=test\nPROBE_ENV_B=test\nPROBE_ENV_C=test\n',
};
const started = (args, env) => inScratch(app, (dir) => output(args, { cwd: dir, env }));
const set = { PROBE_ENV_A: 'kept' };
const script = [process.execPath, 'x.mjs'];

// One row: Node with `flags` against the package's program with `args`, each
// starting x.mjs with the variables of `env` already set.
const starts = (flags, args, { env, ...claim } = {}) => ({
  ...claim,
  native: () => started([...flags, 'x.mjs'], env),
  package: ({ bin }) => started([bin(), ...args, ...script], env),
});
const twoFiles = 'the first file wins; with --env-file the last one wins, so the flags go in reverse order';
const expands = 'expands ${NAME} in a value; --env-file keeps the text as it is';

// `node` with the arguments `load(url)` that preload dotenv/config.
const preload = (flags, load, env) => ({
  native: () => started([...flags, 'x.mjs'], env),
  package: (module, { url }) => started([...load(url), 'x.mjs'], env),
});
const required = (url) => ['-r', fileURLToPath(url)];

// How a script that emits a warning ends, and the same script's child process.
const warns = {
  'warn.mjs': "process.emitWarning('probe');\nconsole.log('ran');",
  'parent.mjs': "import { spawnSync } from 'node:child_process';\nspawnSync(process.execPath, ['warn.mjs'], { stdio: 'inherit' });",
};
const warned = (args) =>
  inScratch(warns, async (dir) => {
    const { stdout, stderr, code } = await run(args, { cwd: dir });
    return { stdout, warned: stderr.includes('Warning: probe'), code };
  });

export default {
  apis: ['process:process.loadEnvFile', 'cli:--env-file', 'cli:--env-file-if-exists'],
  reviewedAt: 'v26.15.1',
  replaces: {
    'dotenv@18.0.9': {
      config: {
        native: () => withEnvFiles([file], (path) => process.loadEnvFile(path)),
        package: ({ default: dotenv }) => withEnvFiles([file], (path) => dotenv.config({ path, quiet: true })),
      },
      'config: variable already set': {
        native: () =>
          withEnvFiles([file], (path) => {
            preset('kept');
            process.loadEnvFile(path);
          }),
        package: ({ default: dotenv }) =>
          withEnvFiles([file], (path) => {
            preset('kept');
            dotenv.config({ path, quiet: true });
          }),
      },
      'config: override': {
        gap: 'never overrides a variable already set; there is no override option',
        native: () =>
          withEnvFiles([file], (path) => {
            preset('kept');
            process.loadEnvFile(path);
          }),
        package: ({ default: dotenv }) =>
          withEnvFiles([file], (path) => {
            preset('kept');
            dotenv.config({ path, override: true, quiet: true });
          }),
      },
      'config: several files': {
        native: () =>
          withEnvFiles([file, second], (first, next) => {
            process.loadEnvFile(first);
            process.loadEnvFile(next);
          }),
        package: ({ default: dotenv }) =>
          withEnvFiles([file, second], (first, next) => dotenv.config({ path: [first, next], quiet: true })),
      },
      'config: missing file': {
        gap: 'throws ENOENT for a missing file; dotenv.config returns { error } and goes on',
        native: async () => {
          try {
            return await withEnvFiles([], (missing) => process.loadEnvFile(missing));
          } catch (error) {
            return `threw ${error.code}`;
          }
        },
        package: ({ default: dotenv }) =>
          withEnvFiles([], (missing) => {
            dotenv.config({ path: missing, quiet: true });
          }),
      },
      'config: --env-file': {
        native: async () => {
          let seen;
          await withEnvFiles([file], async (path) => {
            seen = await output([`--env-file=${path}`, '-e', print]);
          });
          return seen;
        },
        package: async ({ default: dotenv }) => {
          const target = {};
          await withEnvFiles([file], (path) => dotenv.config({ path, processEnv: target, quiet: true }));
          return `${target.PROBE_ENV_A} ${target.PROBE_ENV_B}`;
        },
      },
      'config: --env-file-if-exists and a missing file': {
        native: async () => {
          let seen;
          await withEnvFiles([], async (missing) => {
            seen = await output([`--env-file-if-exists=${missing}`, '-e', print]);
          });
          return seen;
        },
        package: async ({ default: dotenv }) => {
          const target = {};
          await withEnvFiles([], (missing) => dotenv.config({ path: missing, processEnv: target, quiet: true }));
          return `${target.PROBE_ENV_A} ${target.PROBE_ENV_B}`;
        },
      },
    },
    // Loaded by a start command, before the script: `node -r dotenv/config`.
    'dotenv@18.0.9/config': {
      default: preload(['--env-file=.env'], required),
      'default: --import': preload(['--env-file=.env'], (url) => ['--import', url]),
      'default: variable already set': preload(['--env-file=.env'], required, set),
      'default: missing file': preload(['--env-file-if-exists=missing.env'], required, { DOTENV_PATH: 'missing.env' }),
    },
  },
  commands: {
    // Its program has the name of dotenv's own: `dotenv` here is dotenv-cli's cli.js.
    'dotenv-cli@11.1.0': {
      dotenv: starts(['--env-file=.env'], ['-e', '.env', '--']),
      'dotenv: variable already set': starts(['--env-file=.env'], ['-e', '.env', '--'], { env: set }),
      'dotenv: missing file': starts(['--env-file-if-exists=missing.env'], ['-e', 'missing.env', '--']),
      'dotenv: several files': starts(['--env-file=.env', '--env-file=second.env'], ['-e', '.env', '-e', 'second.env', '--'], {
        gap: twoFiles,
      }),
      'dotenv: several files, the flags in reverse order': starts(
        ['--env-file=second.env', '--env-file=.env'],
        ['-e', '.env', '-e', 'second.env', '--'],
      ),
      'dotenv: ${NAME} in a value': starts(['--env-file=expand.env'], ['-e', 'expand.env', '--'], { gap: expands }),
      'dotenv: -o': starts(['--env-file=.env'], ['-o', '-e', '.env', '--'], {
        env: set,
        gap: 'overrides a variable already set; --env-file never does',
      }),
      'dotenv: -c': starts(['--env-file=.env'], ['-c', 'test', '--'], {
        gap: 'finds .env.test.local, .env.local and .env.test beside .env; Node reads only the files its flags name',
      }),
      'dotenv: -c, a flag for each file': starts(
        ['.env', '.env.test', '.env.local', '.env.test.local'].map((name) => `--env-file-if-exists=${name}`),
        ['-c', 'test', '--'],
      ),
    },
    'env-cmd@11.0.0': {
      'env-cmd': starts(['--env-file=.env'], ['-f', '.env']),
      'env-cmd: variable already set': starts(['--env-file=.env'], ['-f', '.env'], {
        env: set,
        gap: 'the file overrides a variable already set; with --env-file the variable stays',
      }),
      'env-cmd: --no-override': starts(['--env-file=.env'], ['--no-override', '-f', '.env'], { env: set }),
    },
    '@dotenvx/dotenvx@2.38.2': {
      dotenvx: starts(['--env-file=.env'], ['run', '-f', '.env', '--']),
      'dotenvx: variable already set': starts(['--env-file=.env'], ['run', '-f', '.env', '--'], { env: set }),
      'dotenvx: several files': starts(
        ['--env-file=.env', '--env-file=second.env'],
        ['run', '-f', '.env', '-f', 'second.env', '--'],
        { gap: twoFiles },
      ),
      'dotenvx: ${NAME} in a value': starts(['--env-file=expand.env'], ['run', '-f', 'expand.env', '--'], { gap: expands }),
    },
    'cross-env@10.1.0': {
      'cross-env': starts(['--env-file=.env'], ['PROBE_ENV_A=1', 'PROBE_ENV_B=two words']),
      'cross-env: variable already set': starts(['--env-file=.env'], ['PROBE_ENV_A=1', 'PROBE_ENV_B=two words'], {
        env: set,
        gap: 'overrides a variable already set; with --env-file the variable stays',
      }),
      'cross-env: NODE_OPTIONS': {
        native: () => warned(['--no-warnings', 'warn.mjs']),
        package: ({ bin }) => warned([bin(), 'NODE_OPTIONS=--no-warnings', process.execPath, 'warn.mjs']),
      },
      'cross-env: NODE_OPTIONS in a child process': {
        gap: 'every Node process the script starts gets NODE_OPTIONS too; a flag is for one process',
        native: () => warned(['--no-warnings', 'parent.mjs']),
        package: ({ bin }) => warned([bin(), 'NODE_OPTIONS=--no-warnings', process.execPath, 'parent.mjs']),
      },
    },
  },
  lint: {
    banDotenv: {
      eslint: '10.16.0',
      plugin: 'eslint-plugin-depend@1.5.0',
      rule: 'depend/ban-dependencies',
      dependency: 'dotenv',
      failed: 'reads only the package name, and the code can need the package for what no native API does; e18e/ban-dependencies, which reports the same hits, had 4 of 12 hits on good code',
      code: "import 'dotenv/config';",
    },
  },
};
