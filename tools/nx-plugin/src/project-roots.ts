// Copied from zukhruf `packages/nx/src/project-roots.ts` (`projectRootFiles`,
// 2026-12-16, #8744): @zukhruf/nx does not export it. The ledger is C16 in
// docs/copied-code.md. Mirror every fix in both copies and name both files in
// the commit.
import { basename, dirname, join } from 'node:path';

import { readJsonFile } from '@nx/devkit';
import {
  buildPackageJsonPatterns,
  buildPackageJsonWorkspacesMatcher,
} from '@nx/devkit/internal';

/**
 * Selects the project roots by the rule and the matcher of Nx's own
 * package.json plugin: each folder with a `project.json`, and a `package.json`
 * folder only when the package-manager workspace globs match it. Gives the
 * `project.json` or `package.json` file of each root.
 */
export function projectRootFiles(
  configFiles: readonly string[],
  workspaceRoot: string,
): string[] {
  const projectJsonRoots = new Set(
    configFiles
      .filter((file) => basename(file) === 'project.json')
      .map((file) => dirname(file)),
  );
  const isInWorkspaces = buildPackageJsonWorkspacesMatcher(
    buildPackageJsonPatterns(workspaceRoot, (file: string) =>
      readJsonFile<object>(join(workspaceRoot, file)),
    ),
  );
  return configFiles.filter((file) =>
    basename(file) === 'project.json'
      ? true
      : !projectJsonRoots.has(dirname(file)) && isInWorkspaces(file),
  );
}
