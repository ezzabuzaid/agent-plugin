import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { text } from 'node:stream/consumers';

import { TemporaryFiles } from '@zukhruf/fs';
import { test } from '@zukhruf/parameterized-test';

import { runToEnd as endOf, run as runProgram } from '../testing/run.ts';

// Every child runs with no GIT_* variable: inside a git hook (pre-push) git
// sets GIT_DIR and GIT_INDEX_FILE, which would point the tests' git at the
// outer checkout.
const childEnv = Object.fromEntries(
  Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')),
);
const run = (file: string, args: string[], options: { cwd?: string } = {}) =>
  runProgram(file, args, { ...options, env: childEnv });
const runToEnd = (file: string, args: string[]) =>
  endOf(file, args, { env: childEnv });
const hookEntry = new URL('../hook.ts', import.meta.url).pathname;
const scriptEntry = new URL('check-report.ts', import.meta.url).pathname;

// The hook as Claude Code runs it: hook input on stdin, the decision on stdout.
async function hook(
  input: Record<string, unknown>,
  env: Record<string, string> = {},
): Promise<unknown> {
  const child = spawn(process.execPath, [hookEntry], {
    stdio: ['pipe', 'pipe', 'inherit'],
    env: { ...childEnv, ...env },
  });
  const closed = once(child, 'close');
  child.stdin.end(JSON.stringify(input));
  const out = await text(child.stdout);
  await closed;
  return out.trim() === '' ? undefined : JSON.parse(out);
}
function specific(output: unknown, field: string): string | undefined {
  if (
    typeof output !== 'object' ||
    output === null ||
    !('hookSpecificOutput' in output)
  )
    return undefined;
  const fields = output.hookSpecificOutput;
  if (typeof fields !== 'object' || fields === null || !(field in fields))
    return undefined;
  const value: unknown = Object.entries(fields).find(
    ([key]) => key === field,
  )?.[1];
  return typeof value === 'string' ? value : undefined;
}
const decision = (output: unknown) => specific(output, 'permissionDecision');
const reason = (output: unknown) =>
  specific(output, 'permissionDecisionReason') ?? '';

const preTool = (
  toolName: string,
  toolInput: Record<string, unknown>,
  extra: Record<string, unknown> = {},
  env: Record<string, string> = {},
) =>
  hook(
    {
      hook_event_name: 'PreToolUse',
      agent_type: 'coding:implementer',
      tool_name: toolName,
      tool_input: toolInput,
      cwd: '/',
      ...extra,
    },
    env,
  );

test('the implementer is refused a git command that writes to the repo, and the refusal names who commits and how to restore', async (t) => {
  await test.each(
    [
      'git commit -m fix',
      'git -C /repo commit -m fix -- src/a.ts',
      'cd /repo && git add src/a.ts',
      'git push origin main',
      'git stash',
      'git checkout -- src/a.ts',
      'git switch other',
      'git restore src/a.ts',
      'git reset --hard',
      'git rebase main',
      'git merge other',
      'git tag v1',
      'git tag -d v1',
      'npx nx run p:test && /usr/bin/git commit -am x',
      // A wrapper or a shell runs the same git.
      'env GIT_DIR=.git git commit -m x',
      'env -u X git commit -m x',
      'command git commit -m x',
      'time git commit -m x',
      'nice git commit -m x',
      'nice -n 5 git commit -m x',
      'timeout 60 git commit -m x',
      'gtimeout -k 30 60 git commit -m x',
      'sudo git commit -m x',
      'xargs git add',
      'git ls-files | xargs git add',
      'sh -c "git commit -m x"',
      'bash -c "git add ."',
      'bash -lc "cd /repo && git commit -m x"',
      // Global options whose value is not the subcommand.
      'git --git-dir .git commit -m x',
      'git --work-tree . commit -m x',
      'git --namespace x commit -m x',
      'git --exec-path=/x commit -m x',
      'git -c alias.x=commit x',
      'git -c alias.ci=!git-commit ci',
      // Other verbs that change the index, HEAD, a ref, the tree or a remote.
      'git clean -fd',
      'git pull',
      'git cherry-pick abc',
      'git revert abc',
      'git rm src/a.ts',
      'git mv src/a.ts src/b.ts',
      'git am x.patch',
      'git update-ref refs/heads/x HEAD',
      'git worktree add ../x',
      'git checkout-index -a',
      'git commit-tree HEAD^{tree}',
      'git branch new-branch',
      'git branch -d old',
      'git branch -D old',
      'git branch -m old new',
      'git branch -M new',
      'git branch -c old new',
      'git branch -C new',
      'git branch --delete old',
      'git branch --move old new',
      'git branch --copy old new',
      'git apply --index wip.patch',
      'git apply --cached wip.patch',
      'git apply -3 wip.patch',
      // git reads by an allowlist: an alias, a verb not listed, or a read verb
      // in a writing form is refused.
      'git pc',
      'git tc',
      'git fb x',
      'git config alias.c commit',
      'git stage x',
      'git fetch origin main:main',
      'git fetch origin +refs/heads/x:refs/heads/x',
      'git diff --output=src/a.ts',
      'git log --output=notes.md',
      'git-commit -m x',
      '/usr/lib/git-core/git-add .',
      'git apply --3way p',
      'git branch --edit-description',
      'git branch --unset-upstream',
      'exec git commit',
      'nohup git commit',
      'git --config-env=x=y commit',
      'git --super-prefix=x/ commit',
      // A substitution, eval, npx and find -exec run the git inside them.
      'echo `git commit`',
      '`git commit`',
      'echo "$(git commit)"',
      '$(git commit)',
      'eval "git commit"',
      'npx git commit',
      'npx -y git commit',
      'find . -exec git add {} \\;',
      'find . -execdir git add {} +',
      // The writing forms of config, reflog, notes, remote and apply.
      'git config user.email x@y.z',
      'git config --unset user.email',
      'git config set user.email x',
      'git reflog expire --all',
      'git reflog delete x',
      'git notes add -m x',
      'git notes --ref=x add -m y',
      'git remote add o url',
      'git apply -N p',
      'git apply --intent-to-add p',
      // A fetch that writes local branches through an option.
      'git fetch --refmap=+refs/heads/*:refs/heads/* origin main',
      'git -c remote.origin.fetch=+refs/heads/*:refs/heads/* fetch origin',
      'git -c Remote.origin.url=x log',
      // builtin runs the command, and a heredoc fed to a shell is shell code.
      'builtin command git commit -m x',
      'sh <<EOF\ngit commit -m x\nEOF',
      "bash -s <<-'EOF'\n\tgit commit -m x\n\tEOF",
      'cat <<EOF\n$(git commit -m x)\nEOF',
      // A newline ends a command, as ; does.
      'echo a\ngit commit -m x',
      // A comment ends at its newline; the next line still runs.
      'echo a # note\ngit commit -m x',
      '# step 1\ngit commit -m x',
      // A <<- body ends at its tab-indented terminator; what follows runs.
      "cat > /tmp/r.md <<-'EOF'\n\tdata\n\tEOF\ngit commit -m x",
      'git reflog drop',
      'git --config-env=remote.origin.url=X log',
      'git -cremote.origin.url=x log',
    ] as const,
    (command) =>
      t.test(command, async () => {
        const output = await preTool('Bash', { command });

        assert.equal(decision(output), 'deny');
        assert.match(reason(output), /main session/);
        assert.match(reason(output), /git show HEAD:<path> > <path>/);
      }),
  );
});

test('the implementer may read git, apply its own patch and restore its own file from HEAD', async (t) => {
  await test.each(
    [
      'git status --porcelain',
      // A comment is no command.
      'git status # then git commit -m x',
      'git diff -- src/a.ts',
      'git log --oneline -5',
      'git show HEAD~1',
      'git blame src/a.ts',
      'git apply --check wip.patch',
      'git apply wip.patch',
      'git show HEAD:src/a.ts > src/a.ts',
      'git diff -- src > /tmp/wip.patch',
      'npx nx run p:typecheck --skip-sync',
      'git fetch origin',
      'git branch',
      'git branch -l',
      'git branch --list "feat/*"',
      'git branch -a',
      'git branch -r',
      'git branch -v',
      'git branch --show-current',
      'git branch --contains HEAD',
      'git stash list',
      'git stash show -p',
      'git tag',
      'git tag -l "v*"',
      'git tag --list',
      'git -c core.pager=cat log -1',
      'command -v git',
      'bash -c "git status"',
      'git tag --sort=-v:refname',
      'git tag -n',
      'git worktree list',
      'git log -p',
      'git diff --stat',
      'git config --get user.name',
      'git remote -v',
      'git reflog',
      'git notes list',
      // Reads beyond the list forms: config's get form and the other read verbs.
      'git config user.email',
      'git config --file x.cfg user.name',
      'git notes --ref=x list',
      'git notes show HEAD',
      'git reflog show',
      'git reflog list',
      'git reflog -n5',
      'git remote show origin',
      'git remote get-url origin',
      'git ls-remote',
      'git range-diff a...b',
      'git cherry',
      'git show-branch',
      'git whatchanged',
      'git diff-tree HEAD',
      'git diff-index HEAD',
      'git diff-files',
      'git annotate src/a.ts',
      'git verify-commit HEAD',
      // A heredoc body is data, and backticks in single quotes are text.
      "grep -rn '`git stash`' .",
      "cat > /tmp/r.md <<'EOF'\nrun `git stash`, then $(git commit)\nEOF",
      'cat > /tmp/r.md <<EOF\nconst f = (x) => x + 1;\nEOF\necho done',
      "cat > /tmp/gen.mjs <<'EOF'\nconsole.log(`${args.join(' ')}`);\nEOF",
      'bash script.sh <<EOF\ngit commit\nEOF',
      "cat > /tmp/r.md <<-'EOF'\n\tgit commit -m x\n\tEOF\ngit status",
      'git notes --ref x list',
    ] as const,
    (command) =>
      t.test(command, async () => {
        const output = await preTool('Bash', { command });

        assert.notEqual(decision(output), 'deny');
      }),
  );
});

test('the implementer is refused a write to Claude Code’s memories or settings, and may write its scratch report', async (t) => {
  await test.each(
    [
      ['Edit', 'file_path', '.claude/projects/-repo/memory/MEMORY.md', 'deny'],
      ['Write', 'file_path', '.claude/settings.json', 'deny'],
      ['Write', 'file_path', '.claude/settings.local.json', 'deny'],
      ['NotebookEdit', 'notebook_path', '.claude/projects/x/n.ipynb', 'deny'],
      ['Write', 'file_path', '.claude/scratch/implement/x.md', 'allow'],
      ['Write', 'file_path', '.claude/skills/x/settings.json', 'allow'],
      ['Write', 'file_path', '~/.claude/settings.json', 'deny'],
    ] as const,
    ([tool, field, path, expected]) =>
      t.test(`${tool} ${path}`, async () => {
        // Assumes homedir() follows HOME, as Node does on POSIX: the ~/ row
        // reaches the temporary home only through it.
        await using home = await new TemporaryFiles().directory('home-');

        const output = await preTool(
          tool,
          { [field]: path.startsWith('~/') ? path : join(home.path, path) },
          {},
          { HOME: home.path },
        );

        if (expected === 'deny') {
          assert.equal(decision(output), 'deny');
          assert.match(
            reason(output),
            /Claude Code’s own memories and settings/,
          );
        } else {
          assert.notEqual(decision(output), 'deny');
        }
      }),
  );
});

test('the implementer is refused a Bash write to Claude Code’s memories or settings', async (t) => {
  await test.each(
    [
      'echo {} > ~/.claude/settings.json',
      'echo {} >> $HOME/.claude/settings.local.json',
      'echo x | tee ~/.claude/projects/-repo/memory/MEMORY.md',
      "sed -i '' 's/a/b/' ~/.claude/settings.json",
      'cp /tmp/x.json ~/.claude/settings.json',
      'mv /tmp/x.md ~/.claude/projects/-repo/memory/MEMORY.md',
      'rm -f ~/.claude/projects/-repo/memory/MEMORY.md',
      'sudo tee -a ~/.claude/settings.json',
      'cd ~ && echo x > .claude/settings.json',
      'cd && echo x > .claude/settings.json',
      'echo {} >| ~/.claude/settings.json',
      'echo {} &>> ~/.claude/settings.json',
      'echo {} &> ~/.claude/settings.json',
      'rm -rf ~/.claude',
      'rm -r ~',
      'echo {} > ~/.claude/Settings.json',
      'echo x > ~/.Claude/Projects/-repo/memory/MEMORY.md',
      'prettier --write ~/.claude/settings.json',
      'npx prettier -w ~/.claude/settings.json',
      'echo $(echo {} > ~/.claude/settings.json)',
      'find . -exec cp {} ~/.claude/settings.json \\;',
      // A glob whose fixed part is ~/.claude or above.
      'rm -rf ~/.claude/*',
      'rm -rf ~/.claude/pro*',
      'cd ~/.claude && rm -rf *',
    ] as const,
    (command) =>
      t.test(command, async () => {
        // Assumes homedir() follows HOME, as Node does on POSIX.
        await using home = await new TemporaryFiles().directory('home-');

        const output = await preTool(
          'Bash',
          { command },
          {},
          { HOME: home.path },
        );

        assert.equal(decision(output), 'deny');
        assert.match(reason(output), /Claude Code’s own memories and settings/);
      }),
  );
});

test('the implementer is refused a write through a symlink into Claude Code’s memories', async () => {
  await using home = await new TemporaryFiles().directory('home-');
  await using elsewhere = await new TemporaryFiles().directory('link-');
  await mkdir(join(home.path, '.claude', 'projects'), { recursive: true });
  const link = join(elsewhere.path, 'notes');
  await symlink(join(home.path, '.claude', 'projects'), link);

  const output = await preTool(
    'Bash',
    { command: `echo x > ${join(link, 'MEMORY.md')}` },
    {},
    { HOME: home.path },
  );

  assert.equal(decision(output), 'deny');
  assert.match(reason(output), /Claude Code’s own memories and settings/);
});

test('the implementer may remove a glob below Claude Code’s own folders', async () => {
  // Assumes homedir() follows HOME, as Node does on POSIX.
  await using home = await new TemporaryFiles().directory('home-');

  const output = await preTool(
    'Bash',
    { command: 'rm -rf ~/.claude/scratch/implement/x/*' },
    {},
    { HOME: home.path },
  );

  assert.notEqual(decision(output), 'deny');
});

// The subagent's transcript as Claude Code lays it out: its brief first.
async function transcript(folder: string, brief: string, entries: unknown[]) {
  const first = { type: 'user', message: { role: 'user', content: brief } };
  const session = join(folder, 'session.jsonl');
  await writeFile(session, `${JSON.stringify(first)}\n`);
  await mkdir(join(folder, 'session', 'subagents'), { recursive: true });
  await writeFile(
    join(folder, 'session', 'subagents', 'agent-i1.jsonl'),
    `${[first, ...entries].map((entry) => JSON.stringify(entry)).join('\n')}\n`,
  );
  return session;
}

async function gitRepo(folder: string): Promise<string> {
  const repo = join(folder, 'repo');
  await mkdir(join(repo, 'src'), { recursive: true });
  await run('git', ['init', '-q'], { cwd: repo });
  return repo;
}

test('the implementer is refused a repo write outside the brief’s Touch only line, and the refusal names the line', async (t) => {
  await test.each(
    [
      ['a file the line names', 'src/a.ts', 'allow'],
      ['a file under a glob', 'src/lib/deep/x.ts', 'allow'],
      ['a file under a folder', 'docs/guide/x.md', 'allow'],
      ['a file under an absolute entry', 'other/kept.ts', 'allow'],
      ['a sibling of a named file', 'src/b.ts', 'deny'],
      ['a file the parenthetical names', 'notes.md', 'deny'],
      ['a prefix sibling of a folder entry', 'docs-old/x.md', 'deny'],
      ['a prefix sibling of a named file', 'src/a.tsx', 'deny'],
    ] as const,
    ([name, path, expected]) =>
      t.test(name, async () => {
        await using folder = await new TemporaryFiles().directory('impl-');
        const repo = await gitRepo(folder.path);
        const brief = [
          'Build the thing.',
          `- **Repo:** ${repo}`,
          `- **Touch only:** src/a.ts, src/lib/**, docs (not notes.md, not README), ${join(repo, 'other')}`,
        ].join('\n');

        const output = await preTool(
          'Write',
          { file_path: join(repo, path) },
          {
            transcript_path: await transcript(folder.path, brief, []),
            agent_id: 'i1',
          },
        );

        if (expected === 'deny') {
          assert.equal(decision(output), 'deny');
          assert.match(
            reason(output),
            /`Touch only: src\/a\.ts, src\/lib\/\*\*, docs \(not notes\.md, not README\)/,
          );
        } else {
          assert.notEqual(decision(output), 'deny');
        }
      }),
  );
});

test('a Bash write is held to the brief’s Touch only line too, and restoring a listed file from HEAD stays allowed', async (t) => {
  await test.each(
    [
      ['echo x > src/b.ts', 'deny'],
      ['echo x >> src/a.ts', 'allow'],
      ['printf x | tee src/b.ts', 'deny'],
      ['printf x | tee -a src/a.ts', 'allow'],
      ["sed -i '' 's/a/b/' src/b.ts", 'deny'],
      ["sed -i 's/a/b/' src/a.ts", 'allow'],
      ['cp src/a.ts src/b.ts', 'deny'],
      ['cp /etc/hosts src/a.ts', 'allow'],
      ['cp /tmp/a.ts src/', 'allow'],
      ['cp /tmp/b.ts src', 'deny'],
      ['cd src && echo x > b.ts', 'deny'],
      ['mv src/c.ts src/a.ts', 'deny'],
      ['rm src/b.ts', 'deny'],
      ['rm -f src/a.ts', 'allow'],
      ['git show HEAD:src/a.ts > src/a.ts', 'allow'],
      ['git show HEAD:src/b.ts > src/b.ts', 'deny'],
      ['cat src/b.ts > /dev/null', 'allow'],
      ['prettier --write src/b.ts', 'deny'],
      ['npx prettier --write src/a.ts src/b.ts', 'deny'],
      ['npx prettier -w src/a.ts', 'allow'],
      ['prettier --check src/b.ts', 'allow'],
      // The patches sit beside the repo: b.patch changes src/b.ts, a.patch src/a.ts.
      ['git apply ../b.patch', 'deny'],
      ['git apply ../a.patch', 'allow'],
      ['git apply --check ../b.patch', 'allow'],
      // git itself reads the patch's paths: -p, --directory, both sides of a
      // rename and a binary patch.
      ['git apply -p0 ../a.patch', 'deny'],
      ['git apply --directory=other ../a.patch', 'deny'],
      ['git apply ../rename.patch', 'deny'],
      ['git apply ../binary.patch', 'deny'],
      ['git apply --stat ../b.patch', 'allow'],
      // A folder operand is everything under it; the checkout root and a
      // folder holding the checkout are folders too.
      ['npx prettier --write .', 'deny'],
      ['rm -rf .', 'deny'],
      ['rm -rf ../repo', 'deny'],
      ['rm -rf ..', 'deny'],
      ['cp -r /tmp/x .', 'deny'],
      // eslint --fix and nx format write their paths, or the whole project.
      ['npx eslint --fix .', 'deny'],
      ['npx eslint --fix src/b.ts', 'deny'],
      ['eslint --fix src/a.ts', 'allow'],
      ['npx eslint --fix', 'deny'],
      ['npx eslint src/b.ts', 'allow'],
      ['npx nx format:write', 'deny'],
      ['nx format', 'deny'],
      ['npx nx format:write --files=src/b.ts', 'deny'],
      ['npx nx format:write --files=src/a.ts', 'allow'],
      ['npx nx format:check', 'allow'],
      // nx resolves --files from the checkout root, wherever it runs.
      ['cd src && npx nx format:write --files=src/a.ts', 'allow'],
      ['cd src && npx nx format:write --files=a.ts', 'deny'],
      // Another checkout's root is a folder git could commit.
      ['rm -rf ../other', 'deny'],
      // git -C reads the patch's paths from the checkout it names.
      ['cd .. && git -C repo apply ../b.patch', 'deny'],
      // cd - goes back to the previous folder; pushd and popd move as cd does;
      // a subshell's cd ends at its parenthesis.
      ['cd /tmp && cd - && echo x > src/b.ts', 'deny'],
      ['cd src && cd /tmp && cd - && echo x > a.ts', 'allow'],
      ['pushd src && echo x > a.ts', 'allow'],
      ['pushd src && popd && echo x > a.ts', 'deny'],
      ['(cd src) && echo x > src/a.ts', 'allow'],
      ['(cd src && echo x > a.ts) && echo x > src/b.ts', 'deny'],
      // A heredoc body is not parsed as a command.
      ['cat > ../p.mjs <<EOF\nconst f = (x) => x + 1;\nEOF', 'allow'],
    ] as const,
    ([command, expected]) =>
      t.test(command, async () => {
        await using folder = await new TemporaryFiles().directory('impl-');
        const repo = await gitRepo(folder.path);
        await run('git', ['init', '-q', join(folder.path, 'other')]);
        const brief = `Repo: ${repo}\nTouch only: src/a.ts`;
        for (const name of ['a', 'b'])
          await writeFile(
            join(folder.path, `${name}.patch`),
            [
              `diff --git a/src/${name}.ts b/src/${name}.ts`,
              'new file mode 100644',
              '--- /dev/null',
              `+++ b/src/${name}.ts`,
              '@@ -0,0 +1 @@',
              '+x',
              '',
            ].join('\n'),
          );
        // Renames src/b.ts to src/a.ts: the new side is listed, the old is not.
        await writeFile(
          join(folder.path, 'rename.patch'),
          [
            'diff --git a/src/b.ts b/src/a.ts',
            'similarity index 100%',
            'rename from src/b.ts',
            'rename to src/a.ts',
            '',
          ].join('\n'),
        );
        await writeFile(
          join(folder.path, 'binary.patch'),
          [
            'diff --git a/src/b.bin b/src/b.bin',
            'new file mode 100644',
            'index 0000000000000000000000000000000000000000..8352675d67aed6625ece79af41c27fdb4ee2e867',
            'GIT binary patch',
            'literal 3',
            'KcmZQzWC8#H2LJ>B',
            '',
            'literal 0',
            'HcmV?d00001',
            '',
            '',
          ].join('\n'),
        );

        const output = await preTool(
          'Bash',
          { command },
          {
            cwd: repo,
            transcript_path: await transcript(folder.path, brief, []),
            agent_id: 'i1',
          },
        );

        if (expected === 'deny') {
          assert.equal(decision(output), 'deny');
          assert.match(reason(output), /`Touch only: src\/a\.ts`/);
        } else {
          assert.notEqual(decision(output), 'deny');
        }
      }),
  );
});

test('a folder in Touch only covers everything under it, and a symlink in it is followed to where it points', async (t) => {
  await test.each(
    [
      ['rm -rf src', 'allow'],
      ['npx prettier --write src', 'allow'],
      ['npx eslint --fix src', 'allow'],
      ['rm -rf .', 'deny'],
      ['echo x > src/link/b.ts', 'deny'],
      ['cd src/link && echo x > b.ts', 'deny'],
    ] as const,
    ([command, expected]) =>
      t.test(command, async () => {
        await using folder = await new TemporaryFiles().directory('impl-');
        const repo = await gitRepo(folder.path);
        await mkdir(join(repo, 'other'));
        await symlink(join(repo, 'other'), join(repo, 'src', 'link'));
        const brief = `Repo: ${repo}\nTouch only: src`;

        const output = await preTool(
          'Bash',
          { command },
          {
            cwd: repo,
            transcript_path: await transcript(folder.path, brief, []),
            agent_id: 'i1',
          },
        );

        if (expected === 'deny') {
          assert.equal(decision(output), 'deny');
          assert.match(reason(output), /`Touch only: src`/);
        } else {
          assert.notEqual(decision(output), 'deny');
        }
      }),
  );
});

test('an Edit through a symlink inside Touch only is judged where the link points', async () => {
  await using folder = await new TemporaryFiles().directory('impl-');
  const repo = await gitRepo(folder.path);
  await mkdir(join(repo, 'other'));
  await symlink(join(repo, 'other'), join(repo, 'src', 'link'));
  const brief = `Repo: ${repo}\nTouch only: src`;

  const output = await preTool(
    'Write',
    { file_path: join(repo, 'src', 'link', 'b.ts') },
    {
      transcript_path: await transcript(folder.path, brief, []),
      agent_id: 'i1',
    },
  );

  assert.equal(decision(output), 'deny');
  assert.match(reason(output), /`Touch only: src`/);
});

test('a symlinked Repo path and a symlinked Touch only entry are judged where they point', async (t) => {
  await test.each(
    [
      ['a file under a glob below the linked Repo', 'src/x.ts', 'allow'],
      ['a file under the linked entry', 'other/kept.ts', 'allow'],
      ['a file under neither', 'b.ts', 'deny'],
    ] as const,
    ([name, path, expected]) =>
      t.test(name, async () => {
        await using folder = await new TemporaryFiles().directory('impl-');
        const repo = await gitRepo(folder.path);
        await mkdir(join(repo, 'other'));
        await symlink(repo, join(folder.path, 'repo-link'));
        await symlink(join(repo, 'other'), join(folder.path, 'other-link'));
        const brief = `Repo: ${join(folder.path, 'repo-link')}\nTouch only: src/**, ${join(folder.path, 'other-link')}`;

        const output = await preTool(
          'Write',
          { file_path: join(repo, path) },
          {
            transcript_path: await transcript(folder.path, brief, []),
            agent_id: 'i1',
          },
        );

        if (expected === 'deny') {
          assert.equal(decision(output), 'deny');
          assert.match(reason(output), /`Touch only: src\/\*\*, /);
        } else {
          assert.notEqual(decision(output), 'deny');
        }
      }),
  );
});

test('a git apply that reads its patch from stdin is refused, and the refusal names the file route', async (t) => {
  await test.each(
    [
      'git apply < ../a.patch',
      'cat ../a.patch | git apply',
      'git apply -',
    ] as const,
    (command) =>
      t.test(command, async () => {
        await using folder = await new TemporaryFiles().directory('impl-');
        const repo = await gitRepo(folder.path);
        const brief = `Repo: ${repo}\nTouch only: src/a.ts`;

        const output = await preTool(
          'Bash',
          { command },
          {
            cwd: repo,
            transcript_path: await transcript(folder.path, brief, []),
            agent_id: 'i1',
          },
        );

        assert.equal(decision(output), 'deny');
        assert.match(reason(output), /git apply <file>/);
      }),
  );
});

test('a command the hook cannot read is refused with the route around it', async (t) => {
  await test.each(
    ["echo ${args.join(' ')}", 'g=git; $g commit -m x', '"$G" status'] as const,
    (command) =>
      t.test(command, async () => {
        const output = await preTool('Bash', { command });

        assert.equal(decision(output), 'deny');
        assert.match(
          reason(output),
          /write the script with Write, then run the file/,
        );
        assert.doesNotMatch(reason(output), /failed to evaluate/);
      }),
  );
});

test('with a Touch only line the implementer may still write files git cannot commit, such as its scratch report', async () => {
  // The scratch file sits in the temporary folder, outside any checkout: the
  // repo is a folder below it. A run whose temp folder is in a checkout would
  // make the file committable, so the arrange step checks that first.
  await using folder = await new TemporaryFiles().directory('impl-');
  const outside = await runToEnd('git', [
    '-C',
    folder.path,
    'rev-parse',
    '--show-toplevel',
  ]);
  assert.equal(outside.code, 128);
  assert.match(outside.stderr, /not a git repository/);
  const repo = await gitRepo(folder.path);
  const brief = `Repo: ${repo}\nTouch only: src/a.ts`;

  const output = await preTool(
    'Write',
    { file_path: join(folder.path, 'scratch', 'implement', 'x.md') },
    {
      transcript_path: await transcript(folder.path, brief, []),
      agent_id: 'i1',
    },
  );

  assert.notEqual(decision(output), 'deny');
});

test('after `cd ~` or a bare `cd` a Bash write lands in the home folder, so a scratch file there is no repo write', async (t) => {
  await test.each(
    ['cd ~ && echo x > scratch.md', 'cd && echo x > scratch.md'] as const,
    (command) =>
      t.test(command, async () => {
        // The home sits outside any checkout; the repo is a folder elsewhere.
        await using home = await new TemporaryFiles().directory('home-');
        const outside = await runToEnd('git', [
          '-C',
          home.path,
          'rev-parse',
          '--show-toplevel',
        ]);
        assert.equal(outside.code, 128);
        assert.match(outside.stderr, /not a git repository/);
        await using folder = await new TemporaryFiles().directory('impl-');
        const repo = await gitRepo(folder.path);
        const brief = `Repo: ${repo}\nTouch only: src/a.ts`;

        const output = await preTool(
          'Bash',
          { command },
          {
            cwd: repo,
            transcript_path: await transcript(folder.path, brief, []),
            agent_id: 'i1',
          },
          { HOME: home.path },
        );

        assert.notEqual(decision(output), 'deny');
      }),
  );
});

test('a brief with relative Touch only paths and no Repo line refuses the write and says the Repo line is missing', async () => {
  await using folder = await new TemporaryFiles().directory('impl-');
  const repo = await gitRepo(folder.path);

  const output = await preTool(
    'Write',
    { file_path: join(repo, 'src/a.ts') },
    {
      transcript_path: await transcript(
        folder.path,
        'Touch only: src/a.ts',
        [],
      ),
      agent_id: 'i1',
    },
  );

  assert.equal(decision(output), 'deny');
  assert.match(reason(output), /no `Repo:` line/);
});

test('text after the path on the brief’s Repo or Touch only line is not part of the path', async (t) => {
  await test.each(
    [
      ['a bare Repo', (repo: string) => `Repo: ${repo}`, 'src/a.ts'],
      [
        'a Repo with a note in parentheses',
        (repo: string) =>
          `Repo: ${repo} (shared checkout on main, just fast-forwarded; an untracked ._.env is not yours)`,
        'src/a.ts',
      ],
      [
        'a Repo with a note that holds a semicolon, a home path and a hyphenated name',
        (repo: string) =>
          `Repo: ${repo} (shared checkout on main; agent-plugin-ae confirmed it is not editing these; the installed copy is ~/.claude/plugins)`,
        'src/a.ts',
      ],
      [
        'a Repo with a note in parentheses and a closing period',
        (repo: string) => `Repo: ${repo} (shared checkout on main).`,
        'src/a.ts',
      ],
      [
        'a Repo followed by a dash note',
        (repo: string) => `Repo: ${repo} — shared checkout on main`,
        'src/a.ts',
      ],
      [
        'a Repo ending a sentence',
        (repo: string) => `Repo: ${repo}.`,
        'src/a.ts',
      ],
      ['a backticked Repo', (repo: string) => `Repo: \`${repo}\``, 'src/a.ts'],
      [
        'a backticked Repo followed by a note',
        (repo: string) => `Repo: \`${repo}\`, shared checkout on main`,
        'src/a.ts',
      ],
      [
        'a Touch only entry followed by a dash note',
        (repo: string) => `Repo: ${repo}`,
        'src/a.ts — the parser',
      ],
      [
        'a Touch only list ending a sentence',
        (repo: string) => `Repo: ${repo}`,
        'src/c.ts, src/a.ts.',
      ],
      [
        'backticked Touch only entries',
        (repo: string) => `Repo: ${repo}`,
        '`src/c.ts`, `src/a.ts`',
      ],
      [
        'Touch only entries split by a semicolon',
        (repo: string) => `Repo: ${repo}`,
        'src/c.ts; src/a.ts',
      ],
      [
        'Touch only entries split by and',
        (repo: string) => `Repo: ${repo}`,
        'src/c.ts and src/a.ts',
      ],
      [
        'Touch only entries split by a comma and an and',
        (repo: string) => `Repo: ${repo}`,
        'src/c.ts, src/d.ts and src/a.ts',
      ],
      [
        'a backticked Touch only entry holding and, then and',
        (repo: string) => `Repo: ${repo}`,
        '`src/c and d.ts` and src/a.ts',
      ],
      [
        'a Touch only entry with a note holding and',
        (repo: string) => `Repo: ${repo}`,
        'src/a.ts — the parser and src/b.ts',
      ],
    ] as const,
    ([name, repoLine, touchOnly]) =>
      t.test(name, async (t) => {
        await test.each(
          [
            ['a listed path', 'src/a.ts', 'allow'],
            ['an unlisted path', 'src/b.ts', 'deny'],
          ] as const,
          ([pathName, path, expected]) =>
            t.test(pathName, async () => {
              await using folder = await new TemporaryFiles().directory(
                'impl-',
              );
              const repo = await gitRepo(folder.path);
              const brief = `${repoLine(repo)}\nTouch only: ${touchOnly}`;

              const output = await preTool(
                'Write',
                { file_path: join(repo, path) },
                {
                  transcript_path: await transcript(folder.path, brief, []),
                  agent_id: 'i1',
                },
              );

              if (expected === 'deny') {
                assert.equal(decision(output), 'deny');
                assert.match(reason(output), /writes only the paths in/);
              } else {
                assert.notEqual(decision(output), 'deny');
              }
            }),
        );
      }),
  );
});

test('a backticked Touch only entry keeps a space, a semicolon or and in its path', async (t) => {
  await test.each(
    ['src/c and d.ts', 'src/c; d.ts', 'src/c, d.ts'] as const,
    (path) =>
      t.test(path, async () => {
        await using folder = await new TemporaryFiles().directory('impl-');
        const repo = await gitRepo(folder.path);
        const brief = `Repo: ${repo}\nTouch only: \`${path}\` and src/a.ts`;

        const output = await preTool(
          'Write',
          { file_path: join(repo, path) },
          {
            transcript_path: await transcript(folder.path, brief, []),
            agent_id: 'i1',
          },
        );

        assert.notEqual(decision(output), 'deny');
      }),
  );
});

test('a backticked Repo keeps a space in its path', async () => {
  await using folder = await new TemporaryFiles().directory('impl-');
  const repo = await gitRepo(join(folder.path, 'shared checkout'));
  const brief = `Repo: \`${repo}\` (on main)\nTouch only: src/a.ts`;

  const output = await preTool(
    'Write',
    { file_path: join(repo, 'src/a.ts') },
    {
      transcript_path: await transcript(folder.path, brief, []),
      agent_id: 'i1',
    },
  );

  assert.notEqual(decision(output), 'deny');
});

test('a Touch only glob with exclusions allows what it matches and refuses what it takes back', async (t) => {
  await test.each(
    [
      ['Edit', { file_path: 'docs/recipes/x.md' }, 'allow'],
      ['Edit', { file_path: 'packages/a/docs/recipes/y.md' }, 'allow'],
      ['Edit', { file_path: 'GLOSSARY.md' }, 'allow'],
      ['Edit', { file_path: 'docs/adr/x.md' }, 'deny'],
      ['Edit', { file_path: 'packages/a/docs/adr/0001-x.md' }, 'deny'],
      ['Edit', { file_path: 'packages/a/etc/a.api.md' }, 'deny'],
      ['Edit', { file_path: 'src/a.ts' }, 'deny'],
      [
        'Bash',
        {
          command:
            'npx prettier --write packages/assessor/docs/recipes/judge-the-pool.md',
        },
        'allow',
      ],
      ['Bash', { command: 'npx prettier --write docs/adr/x.md' }, 'deny'],
      // A folder that holds an exclusion reaches it.
      ['Bash', { command: 'rm -rf packages/a' }, 'deny'],
    ] as const,
    ([tool, toolInput, expected]) =>
      t.test(`${tool} ${Object.values(toolInput).join(' ')}`, async () => {
        await using folder = await new TemporaryFiles().directory('impl-');
        const repo = await gitRepo(folder.path);
        const brief = `Repo: ${repo}\nTouch only: *.md files outside docs/adr, packages/*/docs/adr and packages/*/etc.`;

        const output = await preTool(
          tool,
          'file_path' in toolInput
            ? { file_path: join(repo, toolInput.file_path) }
            : toolInput,
          {
            cwd: repo,
            transcript_path: await transcript(folder.path, brief, []),
            agent_id: 'i1',
          },
        );

        if (expected === 'deny') {
          assert.equal(decision(output), 'deny');
          assert.ok(
            reason(output).includes(
              'It reads the line as `*.md`, outside `docs/adr`, `packages/*/docs/adr`, `packages/*/etc`.',
            ),
            reason(output),
          );
        } else {
          assert.notEqual(decision(output), 'deny');
        }
      }),
  );
});

test('a Touch only line reads except, not, but not and a brace as written', async (t) => {
  await test.each(
    [
      ['src/** except src/gen', 'src/a.ts', 'allow'],
      ['src/** except src/gen', 'src/gen/a.ts', 'deny'],
      ['src/**, docs/**. Not docs/adr, not docs/old.md', 'docs/x.md', 'allow'],
      ['src/**, docs/**. Not docs/adr, not docs/old.md', 'docs/old.md', 'deny'],
      [
        'src/**, docs/**. Not docs/adr, not docs/old.md',
        'docs/adr/a.md',
        'deny',
      ],
      ['src/**, but not src/gen; docs/**', 'docs/x.md', 'allow'],
      ['src/**, but not src/gen; docs/**', 'src/gen/x.ts', 'deny'],
      ['src/{a,b}.ts', 'src/b.ts', 'allow'],
      ['src/{a,b}.ts', 'src/c.ts', 'deny'],
      ['`src/{a, b}.ts`', 'src/b.ts', 'allow'],
    ] as const,
    ([touchOnly, path, expected]) =>
      t.test(`${touchOnly}: ${path}`, async () => {
        await using folder = await new TemporaryFiles().directory('impl-');
        const repo = await gitRepo(folder.path);
        const brief = `Repo: ${repo}\nTouch only: ${touchOnly}`;

        const output = await preTool(
          'Write',
          { file_path: join(repo, path) },
          {
            transcript_path: await transcript(folder.path, brief, []),
            agent_id: 'i1',
          },
        );

        if (expected === 'deny') {
          assert.equal(decision(output), 'deny');
          assert.match(reason(output), /writes only the paths in/);
        } else {
          assert.notEqual(decision(output), 'deny');
        }
      }),
  );
});

test('a Bash write to a folder the line allows is refused when the folder holds an exclusion', async (t) => {
  await test.each(
    [
      ['rm -rf docs', 'deny'],
      ['rm -rf docs/guide', 'allow'],
      ['rm -rf packages/a', 'deny'],
      ['rm -rf packages/a/src', 'allow'],
      ['npx prettier --write packages', 'deny'],
    ] as const,
    ([command, expected]) =>
      t.test(command, async () => {
        await using folder = await new TemporaryFiles().directory('impl-');
        const repo = await gitRepo(folder.path);
        const brief = `Repo: ${repo}\nTouch only: docs, packages outside docs/adr and packages/*/etc`;

        const output = await preTool(
          'Bash',
          { command },
          {
            cwd: repo,
            transcript_path: await transcript(folder.path, brief, []),
            agent_id: 'i1',
          },
        );

        if (expected === 'deny') {
          assert.equal(decision(output), 'deny');
          assert.match(
            reason(output),
            /outside `docs\/adr`, `packages\/\*\/etc`/,
          );
        } else {
          assert.notEqual(decision(output), 'deny');
        }
      }),
  );
});

test('a Touch only line in prose is reported with the write it lets through, not read as paths', async (t) => {
  await test.each(
    [
      [
        'an entry in prose',
        'package.json, and the source files the bump breaks',
        'src/a.ts',
        /through unchecked[\s\S]*It reads the line as `package\.json`; it reads no path from "the source files the bump breaks"\./,
      ],
      [
        'a line with no path',
        'whatever the bump breaks',
        'src/a.ts',
        /It reads the line as no path; it reads no path from "whatever the bump breaks"\./,
      ],
      [
        'an exclusion in prose, for a write the includes allow',
        'src/**, not the generated files',
        'src/a.ts',
        /it reads no path from "the generated files"/,
      ],
      [
        'a path the line reads',
        'package.json, and the source files the bump breaks',
        'package.json',
        undefined,
      ],
    ] as const,
    ([name, touchOnly, path, report]) =>
      t.test(name, async () => {
        await using folder = await new TemporaryFiles().directory('impl-');
        const repo = await gitRepo(folder.path);
        const brief = `Repo: ${repo}\nTouch only: ${touchOnly}`;

        const output = await preTool(
          'Write',
          { file_path: join(repo, path) },
          {
            transcript_path: await transcript(folder.path, brief, []),
            agent_id: 'i1',
          },
        );

        assert.notEqual(decision(output), 'deny');
        const context = specific(output, 'additionalContext') ?? '';
        if (report === undefined) assert.doesNotMatch(context, /unchecked/);
        else assert.match(context, report);
      }),
  );
});

// A message the main session sends to resume the implementer, as Claude Code
// writes it into the subagent's transcript.
const resumed = (text: string) => ({
  type: 'user',
  isMeta: true,
  origin: { kind: 'coordinator' },
  message: {
    role: 'user',
    content: `The coordinator sent a message while you were working:\n${text}`,
  },
});

test('the latest Touch only line from the main session sets the scope, and the refusal names the message it came from', async (t) => {
  await test.each(
    [
      [
        'a later line that adds b.ts lets a write to b.ts through',
        'Touch only: src/a.ts, src/b.ts',
        'src/b.ts',
        undefined,
      ],
      [
        'a later message with no Touch only line keeps the first scope for a.ts',
        'Also fix the typo.',
        'src/a.ts',
        undefined,
      ],
      [
        'a later message with no Touch only line keeps the first scope, refusing b.ts',
        'Also fix the typo.',
        'src/b.ts',
        /`Touch only: src\/a\.ts`, from the first brief/,
      ],
      [
        'a later line that drops a.ts refuses a.ts',
        'Touch only: src/b.ts',
        'src/a.ts',
        /`Touch only: src\/b\.ts`, from a later message of the main session/,
      ],
      [
        'a later Repo line replaces the first one',
        'Repo: /nowhere/else\nTouch only: src/a.ts',
        'src/a.ts',
        /`Repo: \/nowhere\/else` names no folder/,
      ],
    ] as const,
    ([name, later, path, refusal]) =>
      t.test(name, async () => {
        await using folder = await new TemporaryFiles().directory('impl-');
        const repo = await gitRepo(folder.path);
        const brief = `Repo: ${repo}\nTouch only: src/a.ts`;

        const output = await preTool(
          'Write',
          { file_path: join(repo, path) },
          {
            transcript_path: await transcript(folder.path, brief, [
              resumed(later),
            ]),
            agent_id: 'i1',
          },
        );

        if (refusal === undefined) {
          assert.notEqual(decision(output), 'deny');
        } else {
          assert.equal(decision(output), 'deny');
          assert.match(reason(output), refusal);
        }
      }),
  );
});

test('a meta entry that is not from the main session does not set the scope', async () => {
  await using folder = await new TemporaryFiles().directory('impl-');
  const repo = await gitRepo(folder.path);
  const brief = `Repo: ${repo}\nTouch only: src/a.ts`;
  const reminder = {
    type: 'user',
    isMeta: true,
    message: { role: 'user', content: 'Touch only: src/b.ts' },
  };

  const output = await preTool(
    'Write',
    { file_path: join(repo, 'src/b.ts') },
    {
      transcript_path: await transcript(folder.path, brief, [reminder]),
      agent_id: 'i1',
    },
  );

  assert.equal(decision(output), 'deny');
  assert.match(
    reason(output),
    /`Touch only: src\/a\.ts`, from the first brief/,
  );
});

test('a brief whose Repo names no folder refuses the write and quotes the Repo line', async () => {
  await using folder = await new TemporaryFiles().directory('impl-');
  const repo = await gitRepo(folder.path);
  const missing = join(folder.path, 'missing');

  const output = await preTool(
    'Write',
    { file_path: join(repo, 'src/a.ts') },
    {
      transcript_path: await transcript(
        folder.path,
        `Repo: ${missing}\nTouch only: src/a.ts`,
        [],
      ),
      agent_id: 'i1',
    },
  );

  assert.equal(decision(output), 'deny');
  assert.ok(
    reason(output).includes(`\`Repo: ${missing}\` names no folder`),
    reason(output),
  );
});

test('a Touch only line with no path on it is refused with the one-line shape, even with a list below it', async (t) => {
  await test.each(
    [
      ['a dashed list below it', 'Touch only:\n- src/a.ts\n- src/b.ts'],
      ['a starred list below it', 'Touch only:\n* src/a.ts'],
      ['a bold label and a list below it', '**Touch only:**\n- src/a.ts'],
      ['a list item on the line itself', 'Touch only: - src/a.ts'],
      ['a path on the next line', 'Touch only:\nsrc/a.ts'],
    ] as const,
    ([name, touchOnly]) =>
      t.test(name, async () => {
        await using folder = await new TemporaryFiles().directory('impl-');
        const repo = await gitRepo(folder.path);
        const brief = `Repo: ${repo}\n${touchOnly}`;

        const output = await preTool(
          'Write',
          { file_path: join(repo, 'src/a.ts') },
          {
            transcript_path: await transcript(folder.path, brief, []),
            agent_id: 'i1',
          },
        );

        assert.equal(decision(output), 'deny');
        assert.ok(
          reason(output).includes('`Touch only: a, b, c`'),
          reason(output),
        );
      }),
  );
});

test('a brief with no Touch only line lets the implementer write anywhere in the repo', async () => {
  await using folder = await new TemporaryFiles().directory('impl-');
  const repo = await gitRepo(folder.path);

  const output = await preTool(
    'Write',
    { file_path: join(repo, 'src/any.ts') },
    {
      transcript_path: await transcript(folder.path, `Repo: ${repo}`, []),
      agent_id: 'i1',
    },
  );

  assert.notEqual(decision(output), 'deny');
});

// Fail-open, as the shared hand-back rules are: a hook that cannot read the
// brief cannot know its Touch only line, and never traps the agent.
test('an unreadable transcript lets the implementer’s repo write through', async () => {
  await using folder = await new TemporaryFiles().directory('impl-');
  const repo = await gitRepo(folder.path);

  const output = await preTool(
    'Write',
    { file_path: join(repo, 'src/any.ts') },
    { transcript_path: join(folder.path, 'missing.jsonl'), agent_id: 'i1' },
  );

  assert.notEqual(decision(output), 'deny');
});

test('the implementer’s rules leave other agents and the main session alone', async (t) => {
  await test.each(
    [
      ['coding:reviewer', 'Bash', { command: 'git commit -am x' }],
      ['coding:researcher', 'Bash', { command: 'git commit -am x' }],
      ['the main session', 'Bash', { command: 'git commit -am x' }],
      ['coding:reviewer', 'Write', { file_path: '~/.claude/settings.json' }],
      ['coding:researcher', 'Write', { file_path: '~/.claude/settings.json' }],
      ['the main session', 'Write', { file_path: '~/.claude/settings.json' }],
    ] as const,
    ([agent, tool, toolInput]) =>
      t.test(
        `${agent}: ${tool} ${Object.values(toolInput).join(' ')}`,
        async () => {
          await using home = await new TemporaryFiles().directory('home-');

          const output = await preTool(
            tool,
            toolInput,
            { agent_type: agent === 'the main session' ? undefined : agent },
            { HOME: home.path },
          );

          assert.doesNotMatch(reason(output), /coding:implementer/);
        },
      ),
  );
});

test('the implementer’s Touch only rule leaves other agents and the main session alone, even with a Touch only line in their transcript', async (t) => {
  await test.each(['coding:reviewer', 'the main session'] as const, (agent) =>
    t.test(agent, async () => {
      // The main session has no agent id; the transcript the hook could
      // read is the same one, so the rule would fire if it ignored the type.
      await using folder = await new TemporaryFiles().directory('impl-');
      const repo = await gitRepo(folder.path);
      const brief = `Repo: ${repo}\nTouch only: src/a.ts`;

      const output = await preTool(
        'Write',
        { file_path: join(repo, 'src/b.ts') },
        {
          agent_type: agent === 'the main session' ? undefined : agent,
          transcript_path: await transcript(folder.path, brief, []),
          agent_id: 'i1',
        },
      );

      assert.doesNotMatch(reason(output), /coding:implementer/);
    }),
  );
});

// A repo after an implementer's run: one file changed, one added, one deleted,
// and one it left alone.
async function changedRepo(folder: string): Promise<string> {
  const repo = await gitRepo(folder);
  for (const name of ['a.ts', 'gone.ts', 'untouched.ts'])
    await writeFile(
      join(repo, 'src', name),
      `export const ${name.charAt(0)} = 1;\n`,
    );
  await run('git', ['add', '.'], { cwd: repo });
  await run(
    'git',
    ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'base'],
    { cwd: repo },
  );
  await writeFile(join(repo, 'src/a.ts'), 'export const a = 2;\n');
  await writeFile(join(repo, 'src/new.ts'), 'export const n = 1;\n');
  await run('git', ['rm', '-q', '--cached', 'src/gone.ts'], { cwd: repo });
  await run('rm', [join(repo, 'src/gone.ts')]);
  return repo;
}

const goodReport = (repo: string) => `# Add the thing

Result: done
Repo: ${repo}

Changed:
- src/a.ts — a is 2
- \`src/new.ts\` — the new helper
- src/gone.ts — the old helper is gone

Gates:
| command | exit | note |
|---|---|---|
| \`npx nx run p:typecheck --skip-sync\` | 0 | |
| npx nx run p:test --skip-sync | 0 | 12 tests |

Commit status: uncommitted
Open: none
`;

async function handback(
  folder: string,
  message: string,
  entries: unknown[] = [],
) {
  return hook({
    hook_event_name: 'PreToolUse',
    transcript_path: await transcript(folder, 'Implement the thing.', entries),
    agent_id: 'i1',
    agent_type: 'coding:implementer',
    tool_name: 'SubagentHandback',
    tool_use_id: 'toolu_current',
    tool_input: { message },
  });
}

test('an implementer hand-back with a complete report goes through', async (t) => {
  await test.each(
    [
      ['changes in the working tree', (r: string) => r],
      [
        'a blocked run that changed nothing',
        (r: string) =>
          r
            .replace(
              'Result: done',
              'Result: blocked: the design is unapproved',
            )
            .replace(/^Changed:\n(?:- .*\n)+/m, 'Changed: none\n'),
      ],
      [
        'a partial run with no gate rows',
        (r: string) =>
          r
            .replace('Result: done', 'Result: partial')
            .replace(/^\| `?npx .*\n/gm, ''),
      ],
      [
        'a gate command with an escaped pipe in its cell',
        (r: string) =>
          r.replace(
            '| npx nx run p:test --skip-sync | 0 |',
            "| `rg 'a\\|b' src` | 0 |",
          ),
      ],
    ] as const,
    ([name, edit]) =>
      t.test(name, async () => {
        await using folder = await new TemporaryFiles().directory('impl-');
        const repo = await changedRepo(folder.path);
        const report = join(folder.path, 'report.md');
        await writeFile(report, edit(goodReport(repo)));

        const output = await handback(
          folder.path,
          `Result: done\nReport: ${report}`,
        );

        assert.notEqual(decision(output), 'deny');
      }),
  );
});

test('a hand-back whose Changed paths a Bash interpreter wrote outside Touch only is refused, naming them', async (t) => {
  await test.each(
    [
      ['Touch only: src/**', undefined],
      [
        'Touch only: src/a.ts',
        /These Changed paths are outside `Touch only: src\/a\.ts` \(from the first brief\)[^\n]*: src\/new\.ts src\/gone\.ts\./,
      ],
      [
        'Touch only: src/a.ts, and the files the helper needs',
        /The guard could not check these Changed paths against `Touch only: src\/a\.ts, and the files the helper needs`[^\n]*: src\/new\.ts src\/gone\.ts\./,
      ],
    ] as const,
    ([touchOnly, refusal]) =>
      t.test(touchOnly, async () => {
        await using folder = await new TemporaryFiles().directory('impl-');
        const repo = await changedRepo(folder.path);
        // The write no tool guard sees: a script run by an interpreter.
        await run(process.execPath, [
          '-e',
          `require('node:fs').writeFileSync(${JSON.stringify(join(repo, 'src/new.ts'))}, 'export const n = 2;\\n')`,
        ]);
        const report = join(folder.path, 'report.md');
        await writeFile(report, goodReport(repo));
        const session = await transcript(
          folder.path,
          `Repo: ${repo}\n${touchOnly}`,
          [],
        );

        const output = await hook({
          hook_event_name: 'PreToolUse',
          transcript_path: session,
          agent_id: 'i1',
          agent_type: 'coding:implementer',
          tool_name: 'SubagentHandback',
          tool_use_id: 'toolu_current',
          tool_input: { message: `Result: done\nReport: ${report}` },
        });

        if (refusal === undefined) assert.notEqual(decision(output), 'deny');
        else {
          assert.equal(decision(output), 'deny');
          assert.match(reason(output), refusal);
        }
      }),
  );
});

test('an implementer hand-back is refused once for each piece the report lacks', async (t) => {
  await test.each(
    [
      [
        'no Result line',
        (r: string) => r.replace('Result: done', ''),
        /no `Result:` line/,
      ],
      [
        'a result outside the set',
        (r: string) => r.replace('Result: done', 'Result: mostly'),
        /no `Result:` line/,
      ],
      [
        'blocked with no reason',
        (r: string) => r.replace('Result: done', 'Result: blocked'),
        /no `Result:` line/,
      ],
      [
        'no Repo line',
        (r: string) => r.replace(/^Repo: .*$/m, ''),
        /no `Repo:` line/,
      ],
      [
        'a relative Repo',
        (r: string) => r.replace(/^Repo: .*$/m, 'Repo: repo'),
        /no `Repo:` line/,
      ],
      [
        'a Repo below the checkout root',
        (r: string) => r.replace(/^Repo: (.*)$/m, 'Repo: $1/src'),
        /Repo .*\/repo\/src is not the checkout root; name .*\/repo instead/,
      ],
      [
        'no Changed list',
        (r: string) => r.replace(/^Changed:\n(?:- .*\n)+/m, ''),
        /no `Changed:` list/,
      ],
      [
        'an absolute Changed path',
        (r: string) => r.replace('- src/a.ts', '- /src/a.ts'),
        /relative to the Repo.*\/src\/a\.ts/,
      ],
      [
        'a Changed item with no change named',
        (r: string) => r.replace('- src/a.ts — a is 2', '- src/a.ts'),
        /do not say what changed.*: src\/a\.ts$/m,
      ],
      [
        'a Changed path git shows no change to',
        (r: string) => r.replace('- src/a.ts', '- src/untouched.ts'),
        /git status shows no change to.*src\/untouched\.ts/,
      ],
      [
        'no Gates table',
        (r: string) => r.replace(/^\|.*\n/gm, ''),
        /no `Gates` table/,
      ],
      [
        'a gate with no numeric exit',
        (r: string) => r.replace('| 0 | 12 tests |', '| passed | 12 tests |'),
        /exit must be a number.*passed/,
      ],
      [
        'a done result with no gate rows',
        (r: string) => r.replace(/^\| `?npx .*\n/gm, ''),
        /a done result names the gates it ran/,
      ],
      [
        'a gate with no command',
        (r: string) => r.replace('| npx nx run p:test --skip-sync |', '| |'),
        /names no command/,
      ],
      [
        'no Commit status line',
        (r: string) => r.replace('Commit status: uncommitted', ''),
        /no `Commit status:` line/,
      ],
      [
        'a commit status outside the set',
        (r: string) =>
          r.replace('Commit status: uncommitted', 'Commit status: committed'),
        /no `Commit status:` line/,
      ],
      [
        'a patch that does not exist',
        (r: string) =>
          r.replace(
            'Commit status: uncommitted',
            'Commit status: patch: /nowhere/wip.patch',
          ),
        /patch \/nowhere\/wip\.patch in Commit status does not exist/,
      ],
      [
        'no Open line',
        (r: string) => r.replace('Open: none', ''),
        /no `Open:` line/,
      ],
    ] as const,
    ([name, edit, expected]) =>
      t.test(name, async () => {
        await using folder = await new TemporaryFiles().directory('impl-');
        const repo = await changedRepo(folder.path);
        const report = join(folder.path, 'report.md');
        await writeFile(report, edit(goodReport(repo)));

        const output = await handback(folder.path, `Done. Report: ${report}`);

        assert.equal(decision(output), 'deny');
        assert.match(reason(output), expected);
        assert.match(
          reason(output),
          /call SubagentHandback again; that call goes through/,
        );
      }),
  );
});

test('a report whose Repo is not a git checkout is refused', async () => {
  await using folder = await new TemporaryFiles().directory('impl-');
  const report = join(folder.path, 'report.md');
  await writeFile(report, goodReport(folder.path));

  const output = await handback(folder.path, `Done. Report: ${report}`);

  assert.equal(decision(output), 'deny');
  assert.match(reason(output), /not a git checkout/);
});

test('a report whose work is in a patch file need not show its Changed paths in git status', async () => {
  await using folder = await new TemporaryFiles().directory('impl-');
  const repo = await gitRepo(folder.path);
  const patch = join(folder.path, 'wip.patch');
  await writeFile(patch, 'diff --git a/src/a.ts b/src/a.ts\n');
  const report = join(folder.path, 'report.md');
  await writeFile(
    report,
    goodReport(repo)
      .replace('Result: done', 'Result: partial')
      .replace('Commit status: uncommitted', `Commit status: patch: ${patch}`),
  );

  const output = await handback(folder.path, `Done. Report: ${report}`);

  assert.notEqual(decision(output), 'deny');
});

test('an implementer hand-back that names no report is refused', async () => {
  await using folder = await new TemporaryFiles().directory('impl-');

  const output = await handback(folder.path, 'Result: done. All gates pass.');

  assert.equal(decision(output), 'deny');
  assert.match(reason(output), /names no report file/);
});

test('a second implementer hand-back in the same turn goes through', async () => {
  await using folder = await new TemporaryFiles().directory('impl-');
  const earlier = {
    type: 'assistant',
    message: {
      role: 'assistant',
      content: [
        {
          type: 'tool_use',
          id: 'toolu_first',
          name: 'SubagentHandback',
          input: { message: 'Done.' },
        },
      ],
    },
  };

  const output = await handback(folder.path, 'Done. No report.', [earlier]);

  assert.notEqual(decision(output), 'deny');
});

test('a URL ending in .md in the hand-back is not taken for the report', async () => {
  await using folder = await new TemporaryFiles().directory('impl-');
  const repo = await changedRepo(folder.path);
  const report = join(folder.path, 'report.md');
  await writeFile(report, goodReport(repo));

  const output = await handback(
    folder.path,
    `Done: ${report}, following https://x/y.md`,
  );

  assert.notEqual(decision(output), 'deny');
});

test('an implementer that stops after a hand-back this turn gets no feedback, even with an incomplete report', async () => {
  await using folder = await new TemporaryFiles().directory('impl-');
  const repo = await changedRepo(folder.path);
  const report = join(folder.path, 'report.md');
  await writeFile(report, goodReport(repo).replace('Open: none', ''));
  const handedBack = {
    type: 'assistant',
    message: {
      role: 'assistant',
      content: [
        {
          type: 'tool_use',
          id: 'toolu_first',
          name: 'SubagentHandback',
          input: { message: `Done. Report: ${report}` },
        },
      ],
    },
  };
  const last = {
    type: 'assistant',
    message: {
      role: 'assistant',
      content: [{ type: 'text', text: `Done. Report: ${report}` }],
    },
  };
  const session = await transcript(folder.path, 'Implement the thing.', [
    handedBack,
    last,
  ]);

  const output = await hook({
    hook_event_name: 'SubagentStop',
    transcript_path: session,
    agent_transcript_path: join(
      folder.path,
      'session',
      'subagents',
      'agent-i1.jsonl',
    ),
    agent_id: 'i1',
    agent_type: 'coding:implementer',
    stop_hook_active: false,
  });

  assert.equal(output, undefined);
});

test('an implementer that stops with an incomplete report gets the checks as feedback', async () => {
  await using folder = await new TemporaryFiles().directory('impl-');
  const repo = await changedRepo(folder.path);
  const report = join(folder.path, 'report.md');
  await writeFile(report, goodReport(repo).replace('Open: none', ''));
  const last = {
    type: 'assistant',
    message: {
      role: 'assistant',
      content: [{ type: 'text', text: `Done. Report: ${report}` }],
    },
  };
  const session = await transcript(folder.path, 'Implement the thing.', [last]);

  const output = await hook({
    hook_event_name: 'SubagentStop',
    transcript_path: session,
    agent_transcript_path: join(
      folder.path,
      'session',
      'subagents',
      'agent-i1.jsonl',
    ),
    agent_id: 'i1',
    agent_type: 'coding:implementer',
    stop_hook_active: false,
  });

  assert.match(
    specific(output, 'additionalContext') ?? '',
    /\[stop-feedback:implementer-report-evidence\][\s\S]*no `Open:` line[\s\S]*your next stop goes through/,
  );
});

// The hand-back check-report prints after "between the lines", for a passing report.
function printedHandback(stdout: string): string | undefined {
  return stdout.match(/\n---\n([\s\S]*?)\n---\n/)?.[1];
}

test('the implementer’s check-report names what its report lacks and exits 1 with no hand-back, and passes a complete one', async () => {
  await using folder = await new TemporaryFiles().directory('impl-');
  const repo = await changedRepo(folder.path);
  const good = join(folder.path, 'good.md');
  const bad = join(folder.path, 'bad.md');
  await writeFile(good, goodReport(repo));
  // Complete in every line the hand-back reads, so building one cannot fail.
  await writeFile(
    bad,
    goodReport(repo).replace('- src/a.ts', '- src/untouched.ts'),
  );

  const passed = await run(process.execPath, [scriptEntry, good]);
  const failed = await runToEnd(process.execPath, [scriptEntry, bad]);

  assert.match(passed.stdout, /The report passes its checks\./);
  assert.equal(failed.code, 1);
  assert.match(
    failed.stdout,
    /git status shows no change to[^\n]*src\/untouched\.ts[\s\S]*1 to fix\./,
  );
  assert.doesNotMatch(failed.stdout, /^---$/m);
  assert.equal(failed.stderr, '');
});

test('the hand-back the implementer’s check-report prints goes through the hand-back hook and names the result, changes, gates, commit status, open and report', async () => {
  await using folder = await new TemporaryFiles().directory('impl-');
  const repo = await changedRepo(folder.path);
  const report = join(folder.path, 'report.md');
  await writeFile(report, goodReport(repo));

  const { stdout } = await run(process.execPath, [scriptEntry, report]);
  const message = printedHandback(stdout) ?? '';
  const output = await handback(folder.path, message);

  assert.notEqual(decision(output), 'deny');
  assert.match(message, /^Result: done$/m);
  assert.match(message, /^- src\/a\.ts$/m);
  assert.match(message, /^- src\/new\.ts$/m);
  assert.match(message, /^Gates: 2 run, all exit 0\.$/m);
  assert.match(message, /^Commit status: uncommitted$/m);
  assert.match(message, /^Open: none$/m);
  assert.equal(message.split('\n').at(-1), `Report: ${report}`);
});

test('a large implementer report still gets a hand-back of at most 300 words that shows each failing gate and says how many changes are left out', async () => {
  await using folder = await new TemporaryFiles().directory('impl-');
  const repo = await gitRepo(folder.path);
  const patch = join(folder.path, 'wip.patch');
  await writeFile(patch, 'diff --git a/x b/x\n');
  const report = join(folder.path, 'report.md');
  const items = Array.from(
    { length: 200 },
    (_, i) => `- src/feature/module-${i}/deeply/nested/file-${i}.ts — changed`,
  );
  await writeFile(
    report,
    goodReport(repo)
      .replace('Result: done', `Result: partial ${'because '.repeat(60)}`)
      .replace(/^Changed:\n(?:- .*\n)+/m, `Changed:\n${items.join('\n')}\n`)
      .replace(
        '| npx nx run p:test --skip-sync | 0 | 12 tests |',
        "| npx nx run p:test --skip-sync | 1 | 2 failed |\n| `rg 'a\\|b' src` | 2 | |",
      )
      .replace('Commit status: uncommitted', `Commit status: patch: ${patch}`)
      .replace('Open: none', `Open: ${'more to do '.repeat(40)}\nsecond line`),
  );

  const { stdout } = await run(process.execPath, [scriptEntry, report]);
  const message = printedHandback(stdout) ?? '';
  const words = message.split(/\s+/).filter(Boolean).length;
  const output = await handback(folder.path, message);

  assert.ok(words > 0, 'no hand-back');
  assert.ok(words <= 300, `${words} words:\n${message}`);
  assert.notEqual(decision(output), 'deny');
  assert.match(message, /^\+\d+ more in the report\.$/m);
  assert.match(message, /^Gates: 3 run, 2 non-zero:$/m);
  assert.match(message, /^- npx nx run p:test --skip-sync: exit 1$/m);
  assert.match(message, /^- rg 'a\|b' src: exit 2$/m);
  assert.match(message, new RegExp(`^Commit status: patch: ${patch}$`, 'm'));
  assert.match(message, /^Result: partial(?: because){38} …$/m);
  assert.match(message, /^Open:(?: more to do){13} …$/m);
  assert.doesNotMatch(message, /second line/);
  assert.equal(message.split('\n').at(-1), `Report: ${report}`);
});

// bundle/ is what the plugin ships; the agent runs its check-report.mjs and
// Claude Code runs hook.mjs. The bundle:check target fails when an entry of
// build.ts is stale.
test('the bundled implementer check-report prints the hand-back, and the bundled hook refuses the implementer’s commit', async () => {
  await using folder = await new TemporaryFiles().directory('impl-');
  const repo = await changedRepo(folder.path);
  const report = join(folder.path, 'report.md');
  await writeFile(report, goodReport(repo));
  const bundled = (name: string) =>
    new URL(`../../bundle/${name}`, import.meta.url).pathname;

  const { stdout } = await run(process.execPath, [
    bundled('implementer/check-report.mjs'),
    report,
  ]);
  const child = spawn(process.execPath, [bundled('hook.mjs')], {
    stdio: ['pipe', 'pipe', 'inherit'],
    env: childEnv,
  });
  child.stdin.end(
    JSON.stringify({
      hook_event_name: 'PreToolUse',
      agent_type: 'coding:implementer',
      tool_name: 'Bash',
      tool_input: { command: 'git commit -am x' },
      cwd: '/',
    }),
  );
  const printed = await text(child.stdout);
  let output: unknown;
  try {
    output = JSON.parse(printed);
  } catch {
    assert.fail(`the bundled hook printed no JSON decision: ${printed}`);
  }

  assert.match(
    printedHandback(stdout) ?? '',
    new RegExp(`^Report: ${report}$`, 'm'),
  );
  assert.equal(decision(output), 'deny');
});
