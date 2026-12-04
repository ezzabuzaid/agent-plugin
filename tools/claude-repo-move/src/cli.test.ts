import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import {
  chmod,
  mkdir,
  readFile,
  readdir,
  rm,
  stat,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';

import { TemporaryFiles } from '@zukhruf/fs';
import { test } from '@zukhruf/parameterized-test';

const CLI = join(import.meta.dirname, 'cli.ts');
const exec = promisify(execFile);

/** Claude Code's name for the projects folder of a working directory. */
function enc(path: string): string {
  return path.replaceAll(/[^a-zA-Z0-9]/g, '-');
}

interface World {
  home: string;
  bin: string;
  code: string;
  from: string;
  to: string;
  calls: string;
}

async function world(dir: string): Promise<World> {
  const home = join(dir, 'home');
  const bin = join(dir, 'bin');
  const code = join(home, 'code');
  await mkdir(join(home, '.claude', 'projects'), { recursive: true });
  await mkdir(bin);
  await mkdir(code);
  return {
    home,
    bin,
    code,
    from: join(code, 'repo'),
    to: join(code, 'renamed'),
    calls: join(dir, 'backlog-calls.txt'),
  };
}

async function checkout(path: string): Promise<void> {
  await mkdir(path, { recursive: true });
  await exec('git', ['init', '-q', path]);
}

/** A transcript as Claude Code writes it: a first line without a cwd, then a message line with the session's cwd. */
async function transcript(
  w: World,
  folder: string,
  cwd: string,
  session = crypto.randomUUID(),
): Promise<void> {
  const dir = join(w.home, '.claude', 'projects', folder);
  await mkdir(dir, { recursive: true });
  const lines = [
    { type: 'mode', mode: 'normal', sessionId: session },
    { type: 'user', cwd, sessionId: session, message: { content: 'hi' } },
  ];
  await writeFile(
    join(dir, `${session}.jsonl`),
    lines.map((line) => `${JSON.stringify(line)}\n`).join(''),
  );
}

async function memory(
  w: World,
  folder: string,
  name: string,
  text: string,
): Promise<string> {
  const dir = join(w.home, '.claude', 'projects', folder, 'memory');
  await mkdir(dir, { recursive: true });
  const path = join(dir, name);
  await writeFile(path, text);
  return path;
}

async function claudeJson(
  w: World,
  projects: Record<string, unknown>,
): Promise<void> {
  await writeFile(
    join(w.home, '.claude.json'),
    `${JSON.stringify({ numStartups: 4, projects, userID: 'u' }, null, 2)}\n`,
  );
}

async function readProjects(w: World): Promise<Record<string, unknown>> {
  const parsed: unknown = JSON.parse(
    await readFile(join(w.home, '.claude.json'), 'utf8'),
  );
  assert.ok(
    typeof parsed === 'object' && parsed !== null && 'projects' in parsed,
  );
  const { projects } = parsed;
  assert.ok(typeof projects === 'object' && projects !== null);
  return Object.fromEntries(Object.entries(projects));
}

/**
 * A row of `agent-backlog repos --json`, in the shape the real CLI printed on
 * the Mac on 2026-12-04 (agent-backlog row 28, `mutex`), with the counts
 * changed.
 */
function backlogRow(id: number, gitCommonDirectory: string) {
  return {
    id,
    name: 'repo',
    gitCommonDirectory,
    createdAtMs: 1791113427659,
    lastSeenAtMs: 1796396069422,
    totalCount: 3,
    openCount: 1,
    doneCount: 2,
    openDefectCount: 0,
    lastItemUpdateMs: 1796398090814,
  };
}

/** An `agent-backlog` first on PATH: it records each call's arguments, prints the rows for `repos --json` and exits with `moveExit` for `repos move`. */
async function backlog(
  w: World,
  rows: readonly unknown[],
  moveExit = 0,
): Promise<void> {
  const rowsFile = join(w.bin, 'rows.json');
  await writeFile(rowsFile, JSON.stringify(rows, null, 2));
  const script = join(w.bin, 'agent-backlog');
  await writeFile(
    script,
    [
      '#!/bin/sh',
      `printf '%s\\n' "$*" >> '${w.calls}'`,
      `if [ "$1" = repos ] && [ "$2" = --json ]; then cat '${rowsFile}'; exit 0; fi`,
      `if [ "$1" = repos ] && [ "$2" = move ]; then exit ${moveExit}; fi`,
      'exit 9',
      '',
    ].join('\n'),
  );
  await chmod(script, 0o755);
}

async function calls(w: World): Promise<string[]> {
  try {
    return (await readFile(w.calls, 'utf8')).split('\n').filter(Boolean);
  } catch (error) {
    if (Error.isError(error) && 'code' in error && error.code === 'ENOENT') {
      return [];
    }
    throw error;
  }
}

interface Run {
  code: number;
  stdout: string;
  stderr: string;
}

function run(w: World, args: readonly string[]): Promise<Run> {
  return new Promise((resolve) => {
    execFile(
      process.execPath,
      [CLI, ...args],
      {
        env: {
          PATH: `${w.bin}:${process.env.PATH ?? ''}`,
          HOME: w.home,
          NODE_OPTIONS: process.env.NODE_OPTIONS,
        },
      },
      (error, stdout, stderr) => {
        const code =
          error === null ? 0 : typeof error.code === 'number' ? error.code : -1;
        resolve({ code, stdout, stderr });
      },
    );
  });
}

/** Every path under `dir` with the content of each file, to compare a tree before and after. */
async function listing(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  const lines = await Promise.all(
    entries.map(async (entry) => {
      const path = join(entry.parentPath, entry.name);
      return entry.isFile() ? `${path}\n${await readFile(path, 'utf8')}` : path;
    }),
  );
  return lines.sort();
}

async function exists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

/** The repo with a session at its root and one in `sub`, keys in ~/.claude.json, a backlog row and text that names it. */
async function fullWorld(dir: string) {
  const w = await world(dir);
  await checkout(w.from);
  await mkdir(join(w.from, 'sub'));
  await transcript(w, enc(w.from), w.from);
  await transcript(w, enc(join(w.from, 'sub')), join(w.from, 'sub'));
  const text = `Repo at ${w.from}/src and ${w.from}. Folder ~/.claude/projects/${enc(w.from)}/memory and ${enc(join(w.from, 'sub'))}.\n`;
  const memoryFile = await memory(w, enc(w.from), 'MEMORY.md', text);
  await writeFile(join(w.home, '.claude', 'CLAUDE.md'), text);
  await writeFile(
    join(w.home, '.claude', 'settings.json'),
    JSON.stringify({ note: text }),
  );
  await claudeJson(w, {
    [w.from]: { hasTrustDialogAccepted: true, allowedTools: ['Bash(ls)'] },
    [join(w.from, 'sub')]: { hasTrustDialogAccepted: false, mcpServers: {} },
    [w.home]: { hasTrustDialogAccepted: true },
  });
  await backlog(w, [backlogRow(28, join(w.from, '.git'))]);
  return { w, memoryFile };
}

void test.each(
  [
    { where: 'at <from>', inside: true, cwd: (w: World) => w.from },
    {
      where: 'in <from>/sub',
      inside: true,
      cwd: (w: World) => join(w.from, 'sub'),
    },
    {
      where: 'in the sibling <from>-x',
      inside: false,
      cwd: (w: World) => `${w.from}-x`,
    },
  ],
  ({ where, inside, cwd }) =>
    test(`a process with its working directory ${where} ${inside ? 'stops the move before any change' : 'does not stop the move'}`, async () => {
      using dir = new TemporaryFiles().directorySync('repo-move-');
      const w = await world(dir.path);
      await checkout(w.from);
      await mkdir(join(w.from, 'sub'));
      await checkout(`${w.from}-x`);
      await backlog(w, []);
      const before = await listing(w.home);
      using sleeper = spawn(
        process.execPath,
        ['-e', 'setTimeout(() => {}, 60_000)'],
        { cwd: cwd(w), stdio: 'ignore' },
      );
      await once(sleeper, 'spawn');

      const result = await run(w, [w.from, w.to]);

      if (inside) {
        assert.equal(result.code, 1);
        assert.match(result.stderr, new RegExp(`process ${sleeper.pid}`));
        assert.deepEqual(await listing(w.home), before);
      } else {
        assert.equal(result.code, 0, result.stderr);
        assert.ok(await exists(w.to));
      }
    }),
);

test('a <to> that exists while <from> exists stops the move before any change', async () => {
  using dir = new TemporaryFiles().directorySync('repo-move-');
  const w = await world(dir.path);
  await checkout(w.from);
  await mkdir(w.to);
  await backlog(w, []);
  const before = await listing(w.home);

  const result = await run(w, [w.from, w.to]);

  assert.equal(result.code, 1);
  assert.match(result.stderr, /already exists/);
  assert.deepEqual(await listing(w.home), before);
});

test('a projects folder that already exists at the target name stops the move before the checkout moves', async () => {
  using dir = new TemporaryFiles().directorySync('repo-move-');
  const w = await world(dir.path);
  await checkout(w.from);
  await transcript(w, enc(w.from), w.from);
  await transcript(w, enc(w.to), w.to);
  await backlog(w, []);
  const before = await listing(w.home);

  const result = await run(w, [w.from, w.to]);

  assert.equal(result.code, 1);
  assert.match(result.stderr, new RegExp(`${enc(w.to)} already exists`));
  assert.deepEqual(await listing(w.home), before);
});

test('a sibling repo whose folder name has the repo’s name as a prefix keeps its projects folder and its ~/.claude.json key', async () => {
  using dir = new TemporaryFiles().directorySync('repo-move-');
  const w = await world(dir.path);
  const sibling = `${w.from}-x`;
  await checkout(w.from);
  await checkout(sibling);
  await transcript(w, enc(w.from), w.from);
  await transcript(w, enc(sibling), sibling);
  await claudeJson(w, {
    [w.from]: { hasTrustDialogAccepted: true },
    [sibling]: { hasTrustDialogAccepted: true, allowedTools: ['x'] },
  });
  await backlog(w, []);
  const siblingFolder = join(w.home, '.claude', 'projects', enc(sibling));
  const siblingBefore = await listing(siblingFolder);

  const result = await run(w, [w.from, w.to]);

  assert.equal(result.code, 0, result.stderr);
  assert.deepEqual(await listing(siblingFolder), siblingBefore);
  const projects = await readProjects(w);
  assert.deepEqual(projects[sibling], {
    hasTrustDialogAccepted: true,
    allowedTools: ['x'],
  });
  assert.deepEqual(Object.keys(projects).sort(), [w.to, sibling].sort());
});

test('a move takes the checkout, the projects folders of sessions at and under <from>, the ~/.claude.json keys with their values, the backlog row and the text that names the repo', async () => {
  using dir = new TemporaryFiles().directorySync('repo-move-');
  const { w } = await fullWorld(dir.path);
  const projectsDir = join(w.home, '.claude', 'projects');

  const result = await run(w, [w.from, w.to]);

  assert.equal(result.code, 0, result.stderr);
  assert.ok(!(await exists(w.from)));
  assert.ok(await exists(join(w.to, '.git')));
  assert.deepEqual((await readdir(projectsDir)).sort(), [
    enc(w.to),
    enc(join(w.to, 'sub')),
  ]);
  assert.deepEqual(await readProjects(w), {
    [w.to]: { hasTrustDialogAccepted: true, allowedTools: ['Bash(ls)'] },
    [join(w.to, 'sub')]: { hasTrustDialogAccepted: false, mcpServers: {} },
    [w.home]: { hasTrustDialogAccepted: true },
  });
  assert.deepEqual(await calls(w), ['repos --json', `repos move 28 ${w.to}`]);
  const expected = `Repo at ${w.to}/src and ${w.to}. Folder ~/.claude/projects/${enc(w.to)}/memory and ${enc(join(w.to, 'sub'))}.\n`;
  assert.equal(
    await readFile(join(projectsDir, enc(w.to), 'memory', 'MEMORY.md'), 'utf8'),
    expected,
  );
  assert.equal(
    await readFile(join(w.home, '.claude', 'CLAUDE.md'), 'utf8'),
    expected,
  );
  assert.equal(
    await readFile(join(w.home, '.claude', 'settings.json'), 'utf8'),
    JSON.stringify({ note: expected }),
  );
});

test('repair mode: with <from> gone and <to> a checkout, the Claude data moves and the checkout stays as it is', async () => {
  using dir = new TemporaryFiles().directorySync('repo-move-');
  const w = await world(dir.path);
  await checkout(w.to);
  await writeFile(join(w.to, 'file.txt'), 'kept\n');
  await transcript(w, enc(w.from), w.from);
  await claudeJson(w, { [w.from]: { hasTrustDialogAccepted: true } });
  await backlog(w, [backlogRow(5, join(w.from, '.git'))]);
  const checkoutBefore = await listing(w.to);

  const result = await run(w, [w.from, w.to]);

  assert.equal(result.code, 0, result.stderr);
  assert.deepEqual(await listing(w.to), checkoutBefore);
  assert.deepEqual(await readdir(join(w.home, '.claude', 'projects')), [
    enc(w.to),
  ]);
  assert.deepEqual(await readProjects(w), {
    [w.to]: { hasTrustDialogAccepted: true },
  });
  assert.deepEqual(await calls(w), ['repos --json', `repos move 5 ${w.to}`]);
});

void test.each(
  [
    { case: 'is missing', arrange: async () => {} },
    {
      case: 'is not a git checkout',
      arrange: async (w: World) => {
        await mkdir(w.to);
      },
    },
  ],
  ({ case: name, arrange }) =>
    test(`repair mode refuses when <from> is gone and <to> ${name}`, async () => {
      using dir = new TemporaryFiles().directorySync('repo-move-');
      const w = await world(dir.path);
      await arrange(w);
      await transcript(w, enc(w.from), w.from);
      await backlog(w, []);
      const before = await listing(w.home);

      const result = await run(w, [w.from, w.to]);

      assert.equal(result.code, 1);
      assert.match(result.stderr, /not a git checkout/);
      assert.deepEqual(await listing(w.home), before);
    }),
);

test('--dry-run changes nothing', async () => {
  using dir = new TemporaryFiles().directorySync('repo-move-');
  const { w } = await fullWorld(dir.path);
  const before = await listing(w.home);

  const result = await run(w, [w.from, w.to, '--dry-run']);

  assert.equal(result.code, 0, result.stderr);
  assert.deepEqual(await listing(w.home), before);
  assert.deepEqual(await calls(w), ['repos --json']);
});

test('--dry-run lists each folder move, ~/.claude.json key move, backlog move and file replacement it would make', async () => {
  using dir = new TemporaryFiles().directorySync('repo-move-');
  const { w, memoryFile } = await fullWorld(dir.path);
  const projectsDir = join(w.home, '.claude', 'projects');

  const result = await run(w, [w.from, w.to, '--dry-run']);

  const lines = result.stdout.split('\n');
  for (const line of [
    `would move checkout ${w.from} -> ${w.to}`,
    `would move folder ${join(projectsDir, enc(w.from))} -> ${join(projectsDir, enc(w.to))}`,
    `would move folder ${join(projectsDir, enc(join(w.from, 'sub')))} -> ${join(projectsDir, enc(join(w.to, 'sub')))}`,
    `would move ~/.claude.json key ${w.from} -> ${w.to}`,
    `would move ~/.claude.json key ${join(w.from, 'sub')} -> ${join(w.to, 'sub')}`,
    `would run agent-backlog repos move 28 ${w.to}`,
    `would replace in ${memoryFile}`,
    `would replace in ${join(w.home, '.claude', 'CLAUDE.md')}`,
    `would replace in ${join(w.home, '.claude', 'settings.json')}`,
  ]) {
    assert.ok(lines.includes(line), `missing line: ${line}\n${result.stdout}`);
  }
});

test('the report lists a tracked file of a known checkout that names <from>, leaves it as it is, and leaves out an untracked one', async () => {
  using dir = new TemporaryFiles().directorySync('repo-move-');
  const w = await world(dir.path);
  const other = join(w.code, 'other');
  await checkout(w.from);
  await checkout(other);
  const tracked = join(other, 'tracked.md');
  const untracked = join(other, 'untracked.md');
  await writeFile(tracked, `see ${w.from}/README.md\n`);
  await writeFile(untracked, `see ${w.from}\n`);
  await exec('git', ['-C', other, 'add', 'tracked.md']);
  await claudeJson(w, { [other]: { hasTrustDialogAccepted: true } });
  await backlog(w, []);

  const result = await run(w, [w.from, w.to]);

  assert.equal(result.code, 0, result.stderr);
  assert.ok(
    result.stdout.split('\n').includes(`still names ${w.from}: ${tracked}`),
    result.stdout,
  );
  assert.ok(!result.stdout.includes(untracked), result.stdout);
  assert.equal(await readFile(tracked, 'utf8'), `see ${w.from}/README.md\n`);
});

test('a writer that puts back the old ~/.claude.json after the tool wrote it makes the tool fail and say its change was lost', async () => {
  using dir = new TemporaryFiles().directorySync('repo-move-');
  const w = await world(dir.path);
  await checkout(w.from);
  await claudeJson(w, { [w.from]: { hasTrustDialogAccepted: true } });
  await backlog(w, []);
  const path = join(w.home, '.claude.json');
  const original = await readFile(path, 'utf8');
  // Like a running Claude session: it rewrites the whole file from what it read before.
  const restorer = `
    const fs = require('node:fs');
    const [path, original] = process.argv.slice(1);
    const timer = setInterval(() => {
      if (fs.readFileSync(path, 'utf8') === original) return;
      clearInterval(timer);
      setTimeout(() => fs.writeFileSync(path, original), 500);
    }, 20);`;
  using writer = spawn(process.execPath, ['-e', restorer, path, original], {
    stdio: 'ignore',
  });
  await once(writer, 'spawn');

  const result = await run(w, [w.from, w.to]);

  assert.equal(result.code, 1);
  assert.match(result.stderr, /~\/\.claude\.json change was lost/);
});

test('without a backlog row for the repo the backlog step is skipped with a note and the move succeeds', async () => {
  using dir = new TemporaryFiles().directorySync('repo-move-');
  const w = await world(dir.path);
  await checkout(w.from);
  await backlog(w, [backlogRow(3, join(w.code, 'elsewhere', '.git'))]);

  const result = await run(w, [w.from, w.to]);

  assert.equal(result.code, 0, result.stderr);
  assert.match(result.stdout, /no agent-backlog repo .* skipped/);
  assert.deepEqual(await calls(w), ['repos --json']);
});

test('a failed step stops the move: the message names the step, and the later steps do not run', async () => {
  using dir = new TemporaryFiles().directorySync('repo-move-');
  const w = await world(dir.path);
  await checkout(w.from);
  await transcript(w, enc(w.from), w.from);
  const text = `repo at ${w.from}\n`;
  const memoryFile = await memory(w, enc(w.from), 'MEMORY.md', text);
  await backlog(w, [backlogRow(7, join(w.from, '.git'))], 1);

  const result = await run(w, [w.from, w.to]);

  assert.equal(result.code, 1);
  const stderr = result.stderr.split('\n');
  assert.ok(
    stderr.some((line) => /^failed at step \d+ \(agent-backlog\)/.test(line)),
    result.stderr,
  );
  assert.ok(
    stderr.includes('done: checkout, projects folders, ~/.claude.json'),
    result.stderr,
  );
  assert.ok(
    stderr.includes('not done: agent-backlog, text, report'),
    result.stderr,
  );
  assert.ok(!result.stdout.includes('still names'), result.stdout);
  assert.equal(
    await readFile(memoryFile.replace(enc(w.from), enc(w.to)), 'utf8'),
    text,
  );
});

test('a memory in another project’s folder that names <from> is rewritten too', async () => {
  using dir = new TemporaryFiles().directorySync('repo-move-');
  const w = await world(dir.path);
  await checkout(w.from);
  await transcript(w, 'home-sessions', w.home);
  const file = await memory(
    w,
    'home-sessions',
    'note.md',
    `work in ${w.from}/src\n`,
  );
  await backlog(w, []);

  const result = await run(w, [w.from, w.to]);

  assert.equal(result.code, 0, result.stderr);
  assert.equal(await readFile(file, 'utf8'), `work in ${w.to}/src\n`);
});

test('text that names the sibling <from>-x, by path or by its folder name, stays as it is', async () => {
  using dir = new TemporaryFiles().directorySync('repo-move-');
  const w = await world(dir.path);
  const sibling = `${w.from}-x`;
  await checkout(w.from);
  await checkout(sibling);
  await transcript(w, enc(w.from), w.from);
  await transcript(w, enc(sibling), sibling);
  const text = `sibling ${sibling}/src and ~/.claude/projects/${enc(sibling)}/memory\n`;
  const file = await memory(w, enc(sibling), 'MEMORY.md', text);
  await writeFile(join(w.home, '.claude', 'CLAUDE.md'), text);
  await writeFile(join(w.home, '.claude', 'settings.json'), text);
  await backlog(w, []);

  const result = await run(w, [w.from, w.to]);

  assert.equal(result.code, 0, result.stderr);
  for (const path of [
    file,
    join(w.home, '.claude', 'CLAUDE.md'),
    join(w.home, '.claude', 'settings.json'),
  ]) {
    assert.equal(await readFile(path, 'utf8'), text, path);
  }
});

test('with two backlog rows only the row of this repo is moved', async () => {
  using dir = new TemporaryFiles().directorySync('repo-move-');
  const w = await world(dir.path);
  await checkout(w.from);
  await backlog(w, [
    backlogRow(11, join(`${w.from}-x`, '.git')),
    backlogRow(12, join(w.from, '.git')),
  ]);

  const result = await run(w, [w.from, w.to]);

  assert.equal(result.code, 0, result.stderr);
  assert.deepEqual(await calls(w), ['repos --json', `repos move 12 ${w.to}`]);
});

test('a checkout whose projects folder name would pass 200 characters moves into a folder named by its first 200 characters, a dash and a base-36 hash', async () => {
  using dir = new TemporaryFiles().directorySync('repo-move-');
  const base = await world(dir.path);
  const parent = join(base.code, 'a'.repeat(100), 'b'.repeat(100));
  const w = {
    ...base,
    from: join(parent, 'repo'),
    to: join(parent, 'renamed'),
  };
  await checkout(w.from);
  await transcript(w, 'long-repo-sessions', w.from);
  await backlog(w, []);

  const result = await run(w, [w.from, w.to]);

  assert.equal(result.code, 0, result.stderr);
  const folders = await readdir(join(w.home, '.claude', 'projects'));
  assert.equal(folders.length, 1, folders.join('\n'));
  const [folder = ''] = folders;
  assert.match(folder, /^-[A-Za-z0-9-]{199}-[0-9a-z]+$/);
  assert.ok(!folder.includes('renamed'), folder);
});

test('--dry-run names the projects folder of a 238-character <to> as Claude Code named it on 2026-12-04', async () => {
  using dir = new TemporaryFiles().directorySync('repo-move-');
  const w = await world(dir.path);
  const to = `/private/tmp/claude-501/s/725722824719/longpath/${'a'.repeat(90)}/${'b'.repeat(90)}/repo_x.y`;
  const captured = `-private-tmp-claude-501-s-725722824719-longpath-${'a'.repeat(90)}-${'b'.repeat(61)}-wo70hk`;
  await checkout(w.from);
  await transcript(w, 'repo-sessions', w.from);
  await backlog(w, []);
  const projectsDir = join(w.home, '.claude', 'projects');

  const result = await run(w, [w.from, to, '--dry-run']);

  assert.equal(result.code, 0, result.stderr);
  assert.ok(
    result.stdout
      .split('\n')
      .includes(
        `would move folder ${join(projectsDir, 'repo-sessions')} -> ${join(projectsDir, captured)}`,
      ),
    result.stdout,
  );
});

test('a projects folder named for <from> that holds only memory moves, and a folder named for the sibling <from>-x without transcripts stays', async () => {
  using dir = new TemporaryFiles().directorySync('repo-move-');
  const w = await world(dir.path);
  await checkout(w.from);
  await memory(w, enc(w.from), 'MEMORY.md', 'notes\n');
  await memory(w, enc(`${w.from}-x`), 'MEMORY.md', 'sibling notes\n');
  await backlog(w, []);

  const result = await run(w, [w.from, w.to]);

  assert.equal(result.code, 0, result.stderr);
  const projectsDir = join(w.home, '.claude', 'projects');
  assert.deepEqual(
    (await readdir(projectsDir)).sort(),
    [enc(`${w.from}-x`), enc(w.to)].sort(),
  );
  assert.equal(
    await readFile(join(projectsDir, enc(w.to), 'memory', 'MEMORY.md'), 'utf8'),
    'notes\n',
  );
});

void test.each(
  [
    {
      case: 'one projects folder holds sessions of <from> and of an unrelated folder',
      refusal: /also holds sessions of/,
      arrange: async (w: World) => {
        await transcript(w, 'mixed-sessions', w.from);
        await transcript(w, 'mixed-sessions', w.home);
      },
    },
    {
      case: 'one projects folder holds sessions of <from> and of <from>/sub, which move to two folders',
      refusal: /holds sessions of several folders/,
      arrange: async (w: World) => {
        await mkdir(join(w.from, 'sub'));
        await transcript(w, 'mixed-sessions', w.from);
        await transcript(w, 'mixed-sessions', join(w.from, 'sub'));
      },
    },
    {
      case: '~/.claude.json already has the <to> key',
      refusal: /already has the key/,
      arrange: async (w: World) => {
        await claudeJson(w, {
          [w.from]: { hasTrustDialogAccepted: true },
          [w.to]: { hasTrustDialogAccepted: false },
        });
      },
    },
  ],
  ({ case: name, refusal, arrange }) =>
    test(`the move is refused before any change when ${name}`, async () => {
      using dir = new TemporaryFiles().directorySync('repo-move-');
      const w = await world(dir.path);
      await checkout(w.from);
      await arrange(w);
      await backlog(w, []);
      const before = await listing(w.home);

      const result = await run(w, [w.from, w.to]);

      assert.equal(result.code, 1);
      assert.match(result.stderr, refusal);
      assert.deepEqual(await listing(w.home), before);
    }),
);

test('text that names <from>.bak or xyz<from> stays as it is', async () => {
  using dir = new TemporaryFiles().directorySync('repo-move-');
  const w = await world(dir.path);
  await checkout(w.from);
  const text = `backup ${w.from}.bak and relative xyz${w.from}\n`;
  await writeFile(join(w.home, '.claude', 'CLAUDE.md'), text);
  await backlog(w, []);

  const result = await run(w, [w.from, w.to]);

  assert.equal(result.code, 0, result.stderr);
  assert.equal(
    await readFile(join(w.home, '.claude', 'CLAUDE.md'), 'utf8'),
    text,
  );
});

test('the report lists a tracked file in the moved checkout itself that names <from>', async () => {
  using dir = new TemporaryFiles().directorySync('repo-move-');
  const w = await world(dir.path);
  await checkout(w.from);
  await writeFile(join(w.from, 'notes.md'), `built in ${w.from}\n`);
  await exec('git', ['-C', w.from, 'add', 'notes.md']);
  await backlog(w, []);

  const result = await run(w, [w.from, w.to]);

  assert.equal(result.code, 0, result.stderr);
  assert.ok(
    result.stdout
      .split('\n')
      .includes(`still names ${w.from}: ${join(w.to, 'notes.md')}`),
    result.stdout,
  );
});

void test.each(
  [
    {
      missing: '~/.claude.json',
      path: (w: World) => join(w.home, '.claude.json'),
    },
    {
      missing: '~/.claude/projects',
      path: (w: World) => join(w.home, '.claude', 'projects'),
    },
  ],
  ({ missing, path }) =>
    test(`without ${missing} the checkout still moves`, async () => {
      using dir = new TemporaryFiles().directorySync('repo-move-');
      const w = await world(dir.path);
      await checkout(w.from);
      await claudeJson(w, { [w.from]: { hasTrustDialogAccepted: true } });
      await rm(path(w), { recursive: true });
      await backlog(w, []);

      const result = await run(w, [w.from, w.to]);

      assert.equal(result.code, 0, result.stderr);
      assert.ok(!(await exists(w.from)));
      assert.ok(await exists(join(w.to, '.git')));
      assert.ok(!(await exists(path(w))));
    }),
);

test('repair mode resolves a <from> whose folder is gone through the symlink of the folder above it', async () => {
  using dir = new TemporaryFiles().directorySync('repo-move-');
  const w = await world(dir.path);
  const real = join(w.code, 'real');
  const link = join(w.code, 'link');
  await mkdir(real);
  await symlink(real, link);
  await checkout(w.to);
  await transcript(w, 'gone-sessions', join(real, 'gone', 'repo'));
  await backlog(w, []);

  const result = await run(w, [join(link, 'gone', 'repo'), w.to]);

  assert.equal(result.code, 0, result.stderr);
  assert.deepEqual(await readdir(join(w.home, '.claude', 'projects')), [
    enc(w.to),
  ]);
});
