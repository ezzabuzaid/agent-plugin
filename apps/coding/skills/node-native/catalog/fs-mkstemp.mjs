// Create and open a unique temporary file in one step, readable and writable by
// its owner only. The caller closes it and removes it.
import { randomUUID } from 'node:crypto';
import { closeSync, existsSync, fstatSync, mkstempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { mkstemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';

const prefix = () => join(tmpdir(), 'node-native-mkstemp-');
// What a file a call made is, seen through its descriptor and its path: empty,
// the same file on both sides, its permission bits, and what a write leaves.
const opened = ({ path, fd }) => {
  const [byFd, byPath] = [fstatSync(fd), statSync(path)];
  const made = { size: byFd.size, same: byFd.ino === byPath.ino, mode: byPath.mode & 0o777 };
  writeFileSync(fd, 'x');
  return { ...made, text: readFileSync(path, 'utf8') };
};
// Runs `read` on a file `make` opened, then closes and removes the file.
const used = (make, read) => {
  const file = make();
  try {
    return read(file);
  } finally {
    closeSync(file.fd);
    rmSync(file.path);
  }
};
const native = (read) => used(() => mkstempSync(prefix()), read);
const nativeAsync = async (read) => {
  const { path, handle } = await mkstemp(prefix());
  try {
    return await read({ path, fd: handle.fd });
  } finally {
    await handle.close();
    await rm(path);
  }
};
// The path and its text after `write` made a file that holds 'x'.
const written = async (write, read = (path) => readFileSync(path, 'utf8')) => {
  const path = await write();
  try {
    return read(path);
  } finally {
    await rm(path);
  }
};
const nativeWrite = async () => {
  const { path, handle } = await mkstemp(prefix());
  await using file = handle;
  await file.writeFile('x');
  return path;
};
const modeOf = (path) => (statSync(path).mode & 0o777).toString(8);
const tmpFile = (tmp, options) => () => {
  const { name, fd } = tmp.fileSync(options);
  return { path: name, fd };
};

export default {
  apis: ['fs:fsPromises.mkstemp', 'fs:fs.mkstemp', 'fs:fs.mkstempSync'],
  reviewedAt: 'v26.15.1',
  replaces: {
    'tmp@0.2.7': {
      fileSync: {
        native: () => native(opened),
        package: ({ default: tmp }) => used(tmpFile(tmp), opened),
      },
      'fileSync: prefix': {
        native: () => native(({ path }) => basename(path).startsWith('node-native-mkstemp-')),
        package: ({ default: tmp }) => used(tmpFile(tmp, { prefix: 'node-native-mkstemp' }), ({ path }) => basename(path).startsWith('node-native-mkstemp-')),
      },
      'fileSync: postfix': {
        gap: 'takes only a prefix: the random part always ends the name, so the file has no extension',
        native: () => native(({ path }) => path.endsWith('.txt')),
        package: ({ default: tmp }) => used(tmpFile(tmp, { postfix: '.txt' }), ({ path }) => path.endsWith('.txt')),
      },
      'fileSync: removeCallback': {
        gap: 'returns no cleanup: close the descriptor and remove the file yourself; tmp does both in removeCallback, and at exit',
        native: () => native((file) => typeof file.removeCallback),
        package: ({ default: tmp }) => {
          const file = tmp.fileSync();
          file.removeCallback();
          return typeof file.removeCallback;
        },
      },
      file: {
        native: () => nativeAsync(opened),
        package: async ({ default: tmp }) => {
          const file = await new Promise((resolve, reject) => {
            tmp.file((error, path, fd) => (error ? reject(error) : resolve({ path, fd })));
          });
          return used(() => file, opened);
        },
      },
    },
    'tmp-promise@3.0.3': {
      file: {
        native: () => nativeAsync(opened),
        package: async ({ default: tmp }) => {
          const { path, fd, cleanup } = await tmp.file();
          try {
            return opened({ path, fd });
          } finally {
            await cleanup();
          }
        },
      },
      withFile: {
        native: () => nativeAsync(opened),
        package: ({ default: tmp }) => tmp.withFile(async ({ path, fd }) => opened({ path, fd })),
      },
    },
    'temp@0.9.4': {
      openSync: {
        native: () => native(opened),
        package: ({ default: temp }) => used(() => temp.openSync(), opened),
      },
      open: {
        native: () => nativeAsync(opened),
        package: async ({ default: temp }) => {
          const file = await temp.open();
          return used(() => file, opened);
        },
      },
      'openSync: suffix': {
        gap: 'takes only a prefix: the random part always ends the name, so the file has no extension',
        native: () => native(({ path }) => path.endsWith('.txt')),
        package: ({ default: temp }) => used(() => temp.openSync({ suffix: '.txt' }), ({ path }) => path.endsWith('.txt')),
      },
    },
    'tempy@3.2.0': {
      temporaryWrite: {
        native: () => written(nativeWrite),
        package: ({ temporaryWrite }) => written(() => temporaryWrite('x')),
      },
      'temporaryWrite: extension': {
        gap: 'takes only a prefix: the random part always ends the name, so the file has no extension',
        native: () => written(nativeWrite, (path) => path.endsWith('.txt')),
        package: ({ temporaryWrite }) => written(() => temporaryWrite('x', { extension: 'txt' }), (path) => path.endsWith('.txt')),
      },
      'temporaryFile: path only': {
        gap: 'creates the file; temporaryFile only returns a free path, for a program that must create the file itself',
        native: () => native(({ path }) => existsSync(path)),
        package: ({ temporaryFile }) => existsSync(temporaryFile()),
      },
    },
    'temp-write@6.0.1': {
      default: {
        native: () => written(nativeWrite),
        package: ({ default: tempWrite }) => written(() => tempWrite('x')),
      },
      'default: file name': {
        gap: 'the random part always ends the name; temp-write keeps a given file name, in a unique directory',
        native: () => written(nativeWrite, (path) => basename(path) === 'a.txt'),
        package: ({ default: tempWrite }) => written(() => tempWrite('x', 'a.txt'), (path) => basename(path) === 'a.txt'),
      },
    },
  },
  idioms: {
    randomFileName: {
      seed: 'join\\(\\s*(?:os\\.)?tmpdir\\(\\)\\s*,[^;]{0,80}?(?:randomUUID|randomBytes|Date\\.now|Math\\.random)\\(',
      improves: 'only the owner can read the file, and creating it fails rather than follows a file or link already there; writeFile gives the default mode',
      native: () => written(nativeWrite, modeOf),
      idiom: () =>
        written(async () => {
          const path = join(tmpdir(), `node-native-mkstemp-${randomUUID()}`);
          await writeFile(path, 'x');
          return path;
        }, modeOf),
    },
  },
  lint: {
    noRawTempDirectory: {
      eslint: '10.16.0',
      plugin: '@zukhruf/eslint@0.8.858',
      rule: 'zukhruf/no-raw-temp-directory',
      idiom: 'randomFileName',
      on: 'zukhruf/base',
      note: 'asks for a directory of TemporaryFiles from @zukhruf/fs, not for mkstemp',
      code: "import { randomUUID } from 'node:crypto';\nimport { writeFile } from 'node:fs/promises';\nimport { tmpdir } from 'node:os';\nimport { join } from 'node:path';\nconst path = join(tmpdir(), `upload-${randomUUID()}`);\nawait writeFile(path, 'x');",
    },
  },
};
