import { lstat, readFile, readdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

import { isUnreadable } from './unreadable.ts';

export type HookSourceType = 'user' | 'project' | 'plugin';

export interface Hook {
  kind: 'hook';
  id: string;
  event: string;
  matcher: string;
  command: string;
  timeout?: number;
  scriptPath?: string;
  scriptExists: boolean;
  description?: string;
  source: string;
  sourceType: HookSourceType;
  configPath: string;
  rootDir: string;
}

// The script a hook command runs, if any: "bash ~/foo.sh",
// "node ${CLAUDE_PLUGIN_ROOT}/x.mjs" or a bare path; "npx tsc" has none.
function resolveScriptPath(
  command: string,
  home: string,
  pluginRoot?: string,
): string | undefined {
  const tokens = command.match(/(?:[^\s"']|"[^"]*"|'[^']*')+/g) ?? [];
  for (const raw of tokens) {
    let token = raw.replaceAll(/^["']|["']$/g, '');
    if (pluginRoot !== undefined) {
      token = token.replaceAll('${CLAUDE_PLUGIN_ROOT}', pluginRoot);
    }
    if (token.startsWith('~/')) token = join(home, token.slice(2));
    if (/\.(?:sh|mjs|cjs|js|ts|mts|cts|py|rb)$/i.test(token)) {
      return resolve(token);
    }
  }
  return undefined;
}

// The first comment of a script, skipping a comment that is only a file path
// (the "// hooks/src/foo.mts" header some bundlers write).
async function extractDescription(
  scriptPath: string,
): Promise<string | undefined> {
  let content: string;
  try {
    content = await readFile(scriptPath, 'utf8');
  } catch (error) {
    if (isUnreadable(error)) return undefined;
    throw error;
  }
  const fileShape = /^[\w./-]+\.(?:mts|cts|ts|js|mjs|cjs|sh|py|rb)$/;
  for (const line of content.split('\n').slice(0, 12)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#!')) continue;
    const comment = /^(?:#|\/\/)\s*(\S.*|[^\S\r\n\u2028\u2029])$/
      .exec(trimmed)?.[1]
      ?.trim();
    if (comment === undefined) return undefined;
    if (!fileShape.test(comment)) return comment;
  }
  return undefined;
}

// A plugin's hooks.json sits at <pluginRoot>/hooks/hooks.json. Its name is
// the `name` of <pluginRoot>/.claude-plugin/plugin.json, else the folder name
// (the one above a version folder).
async function pluginInfo(
  configPath: string,
  manifestNames: Map<string, string | undefined>,
): Promise<{ pluginRoot: string; pluginName: string }> {
  const pluginRoot = dirname(dirname(configPath));
  if (!manifestNames.has(pluginRoot)) {
    manifestNames.set(pluginRoot, await readManifestName(pluginRoot));
  }
  const manifestName = manifestNames.get(pluginRoot);
  if (manifestName !== undefined && manifestName !== '') {
    return { pluginRoot, pluginName: manifestName };
  }

  const segments = pluginRoot.split('/');
  const last = segments.at(-1) ?? '';
  const pluginName = /^v?\d/.test(last) ? (segments.at(-2) ?? last) : last;
  return { pluginRoot, pluginName };
}

async function readManifestName(
  pluginRoot: string,
): Promise<string | undefined> {
  const manifest = await readJson(
    join(pluginRoot, '.claude-plugin', 'plugin.json'),
  );
  return isRecord(manifest) && typeof manifest['name'] === 'string'
    ? manifest['name']
    : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

// Settings shape:
//   { hooks: { <Event>: [ { matcher, hooks: [ { type: 'command', command, timeout } ] } ] } }
async function expandHookEntries(
  config: unknown,
  configPath: string,
  sourceType: HookSourceType,
  baseLabel: string,
  home: string,
  claude: string,
  manifestNames: Map<string, string | undefined>,
): Promise<Hook[]> {
  if (!isRecord(config) || !isRecord(config['hooks'])) return [];

  const plugin =
    sourceType === 'plugin'
      ? await pluginInfo(configPath, manifestNames)
      : undefined;
  const source = plugin ? `Plugin: ${plugin.pluginName}` : baseLabel;
  const rootDir =
    sourceType === 'user'
      ? join(claude, 'hooks')
      : (plugin?.pluginRoot ?? dirname(configPath));

  const hooks: Hook[] = [];
  for (const [event, entries] of Object.entries(config['hooks'])) {
    if (!Array.isArray(entries)) continue;
    let index = 0;
    for (const entry of entries) {
      if (!isRecord(entry) || !Array.isArray(entry['hooks'])) continue;
      const matcher = String(entry['matcher'] ?? '');
      for (const hook of entry['hooks']) {
        if (!isRecord(hook)) continue;
        const command = String(hook['command'] ?? '');
        if (!command) continue;
        const timeout = hook['timeout'];

        const scriptPath = resolveScriptPath(command, home, plugin?.pluginRoot);
        let scriptExists = false;
        let description: string | undefined;
        if (scriptPath !== undefined) {
          try {
            await lstat(scriptPath);
            scriptExists = true;
            description = await extractDescription(scriptPath);
          } catch (error) {
            if (!isUnreadable(error)) throw error;
          }
        }

        hooks.push({
          kind: 'hook',
          id: `${source}::${event}::${index++}`,
          event,
          matcher,
          command,
          ...(typeof timeout === 'number' ? { timeout } : {}),
          ...(scriptPath === undefined ? {} : { scriptPath }),
          scriptExists,
          ...(description === undefined ? {} : { description }),
          source,
          sourceType,
          configPath,
          rootDir,
        });
      }
    }
  }
  return hooks;
}

async function findHooksJsonFiles(dir: string): Promise<string[]> {
  const results: string[] = [];
  try {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name === '.nx') continue;
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        results.push(...(await findHooksJsonFiles(full)));
      } else if (entry.name === 'hooks.json' && full.includes('/hooks/')) {
        results.push(full);
      }
    }
  } catch (error) {
    if (!isUnreadable(error)) throw error;
  }
  return results;
}

// A missing or malformed JSON file holds nothing.
async function readJson(path: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(path, 'utf8'));
  } catch (error) {
    if (isUnreadable(error) || error instanceof SyntaxError) return undefined;
    throw error;
  }
}

/**
 * Every hook of the user's settings, cwd's project settings and the plugin
 * cache's hooks.json files, sorted by event and then source. `claude` is
 * Claude Code's config folder; `home` expands a hook command's `~/`.
 */
export async function indexHooks(
  home: string,
  claude: string,
  cwd: string,
): Promise<Hook[]> {
  const settings = [
    { path: join(claude, 'settings.json'), type: 'user', label: 'User' },
    {
      path: join(cwd, '.claude/settings.json'),
      type: 'project',
      label: 'Project',
    },
    {
      path: join(cwd, '.claude/settings.local.json'),
      type: 'project',
      label: 'Project',
    },
  ] as const;
  const manifestNames = new Map<string, string | undefined>();
  const all: Hook[] = [];

  for (const { path, type, label } of settings) {
    all.push(
      ...(await expandHookEntries(
        await readJson(path),
        path,
        type,
        label,
        home,
        claude,
        manifestNames,
      )),
    );
  }
  for (const path of await findHooksJsonFiles(join(claude, 'plugins/cache'))) {
    all.push(
      ...(await expandHookEntries(
        await readJson(path),
        path,
        'plugin',
        'Plugin',
        home,
        claude,
        manifestNames,
      )),
    );
  }

  return all.toSorted(
    (a, b) =>
      a.event.localeCompare(b.event) || a.source.localeCompare(b.source),
  );
}
