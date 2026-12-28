/**
 * launch.ts — the entry of the bundle (dist/cli.mjs, made by build.ts); a copy of
 * memory-curator's memory/launch.ts (copied.md).
 *
 * The bundle leaves out the packages that load native files from their own folder. With
 * CLAUDE_PLUGIN_DATA set, as bin/google-tasks sets it in the plugin, it asks the plugin's
 * native-deps installer for the folder of the native set (the installer waits for a running
 * install, or installs the set first) and resolves those packages from there, never from a
 * node_modules. Unset or empty, Node resolves them from the checkout's node_modules. cli.ts
 * is imported only after, so no import of it resolves before.
 */
import './startup.ts';

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import z from 'zod';

/** The folder of the installed native set; exits when the installer could not install it. */
function nativeSet(data: string): string {
  const installer = fileURLToPath(
    new URL('../../../hooks/native-deps/install.ts', import.meta.url),
  );
  try {
    return execFileSync(process.execPath, [installer, 'ensure', data], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'inherit'],
    }).trim();
  } catch (error) {
    // The installer said why on stderr.
    if (Error.isError(error) && 'status' in error && error.status === 1)
      process.exit(1);
    throw error;
  }
}

if (
  process.env.CLAUDE_PLUGIN_DATA !== undefined &&
  process.env.CLAUDE_PLUGIN_DATA !== ''
) {
  const folder = nativeSet(process.env.CLAUDE_PLUGIN_DATA);
  const { dependencies } = z
    .object({ dependencies: z.record(z.string(), z.string()) })
    .parse(JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')));
  const names = Object.keys(dependencies);
  const parentURL = pathToFileURL(join(folder, 'package.json')).href;
  registerHooks({
    resolve: (specifier, context, nextResolve) => {
      if (
        !names.some(
          (name) => specifier === name || specifier.startsWith(`${name}/`),
        )
      )
        return nextResolve(specifier, context);
      // Node's require() resolver ignores a changed parentURL (Node 26), so a require gets
      // the package's path in the set; import resolves from the set's folder.
      return context.conditions.includes('require')
        ? nextResolve(join(folder, 'node_modules', specifier), context)
        : nextResolve(specifier, { ...context, parentURL });
    },
  });
}

try {
  await import('./cli.ts');
} catch (error) {
  if (
    (process.env.CLAUDE_PLUGIN_DATA !== undefined &&
      process.env.CLAUDE_PLUGIN_DATA !== '') ||
    !(Error.isError(error) && 'code' in error) ||
    error.code !== 'ERR_MODULE_NOT_FOUND'
  )
    throw error;
  process.stderr.write(
    `${error.message}\nCLAUDE_PLUGIN_DATA is not set, so the packages resolve from the checkout's node_modules. From the personal plugin, run the google-tasks command.\n`,
  );
  process.exit(1);
}
