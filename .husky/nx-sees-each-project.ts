import { posix } from 'node:path';

import { type Commit, type Snapshot, Step } from '@zukhruf/git-hooks';

const projectFiles = ['**/package.json', '**/project.json'];

// Nx reads .nxignore with git's ignore rules, so git check-ignore with
// .nxignore as the excludes file answers what Nx leaves out of its graph.
// A project folder that .nxignore hides has no typecheck, lint or test in Nx,
// and `nx show project` only says that it cannot find it (#7247).
export class NxSeesEachProject extends Step<Commit> {
  readonly name = 'nx-sees-each-project';

  async run(commit: Commit) {
    if (!(await commit.touches(['.nxignore', ...projectFiles])))
      return this.skip('no .nxignore, package.json or project.json changed');
    const tree = await commit.tree();
    if ((await tree.read('.nxignore')) === undefined)
      return this.skip('the commit has no .nxignore');
    const files = tree
      .entries(projectFiles)
      .filter((entry) => entry.kind === 'file')
      .map((entry) => entry.path);
    const snapshot = await commit.snapshot();
    const hidden = await hiddenByNxignore(snapshot, files);
    if (hidden.size === 0) return this.pass();
    const folders = new Set<string>();
    for (const file of hidden.keys()) {
      const ancestors = ancestorFolders(file);
      const ignored = await hiddenByNxignore(snapshot, ancestors);
      folders.add(
        ancestors.find((folder) => ignored.has(folder)) ?? posix.dirname(file),
      );
    }
    return this.fail(
      [
        '.nxignore hides these project files from Nx, so no typecheck, lint or test of theirs runs:',
        ...[...hidden].map(([file, rule]) => `  ${file} (${rule})`),
        'Add an allow-line to .nxignore after the line that hides the folder:',
        ...[...folders].map((folder) => `  !${folder}/`),
      ].join('\n'),
    );
  }
}

/** The folders above `file`, the outermost first: `a/b/c.json` gives `a`, `a/b`. */
function ancestorFolders(file: string): string[] {
  const parts = file.split('/').slice(0, -1);
  return parts.map((_, index) => parts.slice(0, index + 1).join('/'));
}

/** Each path that the last matching .nxignore line excludes, with that line. */
async function hiddenByNxignore(
  snapshot: Snapshot,
  paths: readonly string[],
): Promise<Map<string, string>> {
  if (paths.length === 0) return new Map();
  const git = await snapshot.run('git', [
    '-c',
    'core.excludesFile=.nxignore',
    'check-ignore',
    '--no-index',
    '--verbose',
    ...paths,
  ]);
  // Exit 1: no path is ignored. Any other status but 0 is git's own error.
  if (git.status === 1) return new Map();
  if (git.status !== 0)
    throw new Error(`git check-ignore failed: ${git.stderr.trimEnd()}`);
  const hidden = new Map<string, string>();
  for (const line of git.stdout.split('\n')) {
    const match =
      /^(?<source>[^:]*):(?<line>\d+):(?<pattern>[^\t]*)\t(?<path>.+)$/.exec(
        line,
      );
    if (match?.groups === undefined) continue;
    const { source, pattern, path } = match.groups;
    if (source !== '.nxignore' || pattern === undefined || path === undefined)
      continue;
    if (pattern.startsWith('!')) continue;
    hidden.set(path, `.nxignore:${match.groups['line']}: ${pattern}`);
  }
  return hidden;
}
