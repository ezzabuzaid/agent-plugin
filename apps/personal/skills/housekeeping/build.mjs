// The plugin installs from git, with no node_modules, so the skill ships src/close-check.mjs and
// src/records-check.mjs with @deepagents/trajectory bundled in, at scripts/<name>.mjs: the paths
// SKILL.md runs and the shell guard and the ezzs-way-of-coding stop rule match. src/session.mjs
// sits as deep as scripts/, so the installer path it builds from its own URL is right in both.
import { readFileSync } from 'node:fs';

import {
  REQUIRE_SHIM,
  bundleOptions,
  writeBundle,
} from '@agent-plugin/coding-bundle';

/** The esbuild options of each script's bundle. */
export const options = ['close-check', 'records-check'].map((name) => {
  const entry = new URL(`src/${name}.mjs`, import.meta.url);
  // The source's header comment is the script's contract, which callers read at the top of the
  // file they run; esbuild drops comments, so the banner carries it. Line 1 is the hashbang,
  // which esbuild keeps.
  const lines = readFileSync(entry, 'utf8').split('\n');
  const header = lines.slice(
    1,
    lines.findIndex((line, index) => index > 0 && !line.startsWith('//')),
  );
  return bundleOptions(
    {
      // The project root, where nx runs the build and its staleness test.
      root: import.meta.dirname,
      entry: entry.pathname,
      outfile: new URL(`scripts/${name}.mjs`, import.meta.url).pathname,
    },
    [
      ...header,
      '//',
      `// Built from src/${name}.mjs by build.mjs: edit the source, then run \`npm run build\`.`,
      // @alwaysmeticulous/agent-traces, under @deepagents/trajectory, is CommonJS and requires Node built-ins.
      REQUIRE_SHIM,
    ],
  );
});

if (import.meta.main) for (const option of options) await writeBundle(option);
