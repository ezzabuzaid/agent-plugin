import { lstat, readFile, readdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

import { isUnreadable } from './unreadable.ts';

export type HookSourceType = 'user' | 'project' | 'plugin';

interface HookOrigin {
  source: string;
  sourceType: HookSourceType;
  configPath: string;
  rootDir: string;
}

interface CommandHook extends HookOrigin {
  id: string;
  event: string;
  matcher: string;
  command: string;
  timeout?: number;
  scriptPath?: string;
  scriptExists: boolean;
  description?: string;
}

export interface LoadedHook extends CommandHook {
  kind: 'hook';
}

/** A well-formed hook of a settings file that Claude Code skips because of another entry. */
export interface NotAppliedHook extends CommandHook {
  kind: 'hook-not-applied';
  effect: string;
}

/** The key that is not text: the matcher of a group, or the command of one hook in a group with a good matcher. */
type BadKey = { key: 'matcher' } | { key: 'command'; matcher: string };

interface NotLoadedEntry extends HookOrigin {
  kind: 'hook-not-loaded';
  id: string;
  event: string;
  problem: string;
  /** The value in the file as short JSON; a left-out key has none. */
  value?: string;
  /** What else Claude Code drops with it, for an event where that is known. */
  effect?: string;
}

/** A matcher group or a hook that Claude Code does not load. */
export type NotLoadedHook = NotLoadedEntry & BadKey;

export type Hook = LoadedHook | NotAppliedHook | NotLoadedHook;

const VALUE_LENGTH = 120;

function shortJson(value: unknown): string {
  const json = JSON.stringify(value);
  return json.length > VALUE_LENGTH ? `${json.slice(0, VALUE_LENGTH)}…` : json;
}

function foundType(value: unknown): string {
  if (value === undefined) return 'missing';
  if (value === null) return 'null';
  return Array.isArray(value) ? 'array' : typeof value;
}

const DOCTOR_ON_PRE_TOOL_USE =
  'claude doctor: "nothing it sits in is applied until the entry is fixed or removed"';

// Read on 2026-12-25 from what `claude doctor` of Claude Code 2.1.358 prints for
// settings files; another version can differ. No effect is known for a
// marketplace plugin or for any other event.
function describeEffect(
  event: string,
  key: BadKey['key'],
  sourceType: HookSourceType,
): string | undefined {
  if (sourceType === 'plugin') return undefined;
  if (event === 'PreToolUse') return DOCTOR_ON_PRE_TOOL_USE;
  if (event === 'PostToolUse') {
    return key === 'matcher'
      ? 'Claude Code drops only this matcher group'
      : 'Claude Code drops only this hook';
  }
  return undefined;
}

function notLoaded(
  id: string,
  event: string,
  bad: BadKey,
  value: unknown,
  origin: HookOrigin,
): NotLoadedHook {
  const effect = describeEffect(event, bad.key, origin.sourceType);
  return {
    kind: 'hook-not-loaded',
    id,
    event,
    ...bad,
    problem: `${bad.key}: expected string, received ${foundType(value)}`,
    ...(value === undefined ? {} : { value: shortJson(value) }),
    ...(effect === undefined ? {} : { effect }),
    ...origin,
  };
}

// One PreToolUse entry that is not loaded makes Claude Code skip its whole
// settings file (see describeEffect for the proof), so no other entry applies.
function markSkippedFile(hooks: Hook[]): Hook[] {
  const cause = hooks
    .filter((hook) => hook.kind === 'hook-not-loaded')
    .find((hook) => hook.event === 'PreToolUse');
  if (cause === undefined) return hooks;
  const matcher =
    cause.key === 'command' && cause.matcher !== ''
      ? ` (matcher: ${cause.matcher})`
      : '';
  const effect = `${cause.event}${matcher} ${cause.problem}. ${DOCTOR_ON_PRE_TOOL_USE}`;
  return hooks.map((hook) => {
    if (hook.kind === 'hook') {
      return { ...hook, kind: 'hook-not-applied', effect };
    }
    return hook.event === 'PreToolUse' ? hook : { ...hook, effect };
  });
}

// A prompt, agent, http or mcp_tool hook has no command. An entry with no type
// counts as a command hook when it has the key.
function isCommandHook(hook: Record<string, unknown>): boolean {
  return typeof hook['type'] === 'string'
    ? hook['type'] === 'command'
    : 'command' in hook;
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
  const origin: HookOrigin = { source, sourceType, configPath, rootDir };

  const hooks: Hook[] = [];
  for (const [event, entries] of Object.entries(config['hooks'])) {
    if (!Array.isArray(entries)) continue;
    let index = 0;
    const nextId = () => `${source}::${event}::${index++}`;
    for (const entry of entries) {
      if (!isRecord(entry)) continue;
      const { matcher = '' } = entry;
      if (typeof matcher !== 'string') {
        const bad = { key: 'matcher' } as const;
        hooks.push(notLoaded(nextId(), event, bad, matcher, origin));
        continue;
      }
      if (!Array.isArray(entry['hooks'])) continue;
      for (const hook of entry['hooks']) {
        if (!isRecord(hook)) continue;
        const command = hook['command'];
        if (typeof command !== 'string') {
          if (isCommandHook(hook)) {
            const bad = { key: 'command', matcher } as const;
            hooks.push(notLoaded(nextId(), event, bad, command, origin));
          }
          continue;
        }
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
          id: nextId(),
          event,
          matcher,
          command,
          ...(typeof timeout === 'number' ? { timeout } : {}),
          ...(scriptPath === undefined ? {} : { scriptPath }),
          scriptExists,
          ...(description === undefined ? {} : { description }),
          ...origin,
        });
      }
    }
  }
  return sourceType === 'plugin' ? hooks : markSkippedFile(hooks);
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
