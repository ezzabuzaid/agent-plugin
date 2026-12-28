// The commands that Claude Code runs from the files of a repository: the hooks of its settings and
// of a plugin, and the settings whose value is a command.
import { argvText, shellText } from './commands.mjs';
import { Tree, isRecord, refuser } from './tree.mjs';

const HOOK = 'claude-hook';
const SETTING = 'claude-setting';
// The types of a hook that start no program.
const PROGRAMLESS = new Set(['prompt', 'agent', 'http', 'mcp_tool']);
// The settings that hold a command text, under the key `command` or by themselves.
const COMMAND_OBJECTS = ['statusLine', 'fileSuggestion'];
const COMMAND_TEXTS = [
  'apiKeyHelper',
  'awsAuthRefresh',
  'awsCredentialExport',
  'gcpAuthRefresh',
  'otelHeadersHelper',
];
// What Claude Code fills in where a hook runs in no shell, by the kind of the file that holds it.
const FILLED_IN_SETTINGS = ['${CLAUDE_PROJECT_DIR}'];
const FILLED_IN_PLUGIN = [...FILLED_IN_SETTINGS, '${CLAUDE_PLUGIN_ROOT}'];

// The place of a key, or of the object that lacks it.
const keyPath = (object, at, key) =>
  object[key] === undefined ? at : [...at, key];

// Claude Code gives a command text to /bin/sh.
const shellRows = (context, { file, form, tree }, { command, at, name }) =>
  context.reader.rows(
    shellText({
      written: command,
      variant: 'posix',
      lineOf: tree.mapLines(at),
    }),
    { common: { file, form, name } },
  );

async function hookRows(context, place, { hook, at, name }) {
  const { file, form, tree, filled } = place;
  const refuse = (path, reason) => [
    refuser(context, place)(path, reason, name),
  ];
  if (!isRecord(hook)) return refuse(at, 'the hook is not an object');
  if (PROGRAMLESS.has(hook.type)) return [];
  if (hook.type !== 'command')
    return refuse(at, 'the `type` of the hook is not known here');
  const { command, args, shell } = hook;
  const path = keyPath(hook, at, 'command');
  if (typeof command !== 'string')
    return refuse(path, 'the command is not a string');
  if (args === undefined) {
    if (shell !== undefined && typeof shell !== 'string')
      return refuse([...at, 'shell'], '`shell` is not a string');
    // `bash` is the shell of a hook that names none, and it is /bin/sh.
    if (shell !== undefined && shell !== 'bash')
      return refuse(path, `the shell is ${shell}, not bash`);
    return shellRows(context, place, { command, at: path, name });
  }
  const argsPath = [...at, 'args'];
  if (!Array.isArray(args) || !args.every((word) => typeof word === 'string'))
    return refuse(argsPath, '`args` is not a list of strings');
  return context.reader.rows(
    argvText({
      words: [command, ...args],
      written: `${command}\n${tree.source(argsPath)}`,
      line: tree.line(path),
      isGiven: (text) => !filled.some((variable) => text.includes(variable)),
    }),
    { common: { file, form, name } },
  );
}

// The rows of one map of events, found at `at` in the file.
async function eventRows(context, place, hooks, at) {
  const rows = [];
  const refusal = refuser(context, place);
  const refuse = (path, reason, name) => rows.push(refusal(path, reason, name));
  if (!isRecord(hooks)) {
    refuse(at, '`hooks` is not an object');
    return rows;
  }
  for (const [event, groups] of Object.entries(hooks)) {
    if (!Array.isArray(groups)) {
      refuse([...at, event], 'the value of the event is not a list', event);
      continue;
    }
    for (const [index, group] of groups.entries()) {
      const path = [...at, event, index];
      if (!isRecord(group)) {
        refuse(path, 'the item of the event is not an object', event);
        continue;
      }
      const { matcher } = group;
      const hasMatcher = typeof matcher === 'string' && matcher !== '';
      const name = hasMatcher ? `${event}:${matcher}` : event;
      if (matcher !== undefined && typeof matcher !== 'string')
        refuse([...path, 'matcher'], '`matcher` is not a string', name);
      if (!Array.isArray(group.hooks)) {
        refuse(keyPath(group, path, 'hooks'), '`hooks` is not a list', name);
        continue;
      }
      for (const [order, hook] of group.hooks.entries())
        rows.push(
          ...(await hookRows(context, place, {
            hook,
            at: [...path, 'hooks', order],
            name,
          })),
        );
    }
  }
  return rows;
}

const fileReader =
  ({ form, filled }, read) =>
  async (context, file, text) => {
    const { data, tree } = Tree.json(text);
    const place = { file, form, tree, filled };
    return isRecord(data)
      ? read(context, place, data)
      : [refuser(context, place)([], 'the file is not an object')];
  };

/** A settings file: `.claude/settings.json` or `.claude/settings.local.json`. */
export const settingsRows = fileReader(
  { form: SETTING, filled: FILLED_IN_SETTINGS },
  async (context, place, data) => {
    const rows = [];
    const refusal = refuser(context, place);
    for (const name of [...COMMAND_OBJECTS, ...COMMAND_TEXTS]) {
      const setting = data[name];
      if (setting === undefined) continue;
      const isObject = COMMAND_OBJECTS.includes(name);
      if (isObject && !isRecord(setting)) {
        rows.push(refusal([name], `\`${name}\` is not an object`, name));
        continue;
      }
      const command = isObject ? setting.command : setting;
      const at = isObject ? keyPath(setting, [name], 'command') : [name];
      if (typeof command === 'string')
        rows.push(...(await shellRows(context, place, { command, at, name })));
      else rows.push(refusal(at, 'the command is not a string', name));
    }
    if (data.hooks !== undefined)
      rows.push(
        ...(await eventRows(context, { ...place, form: HOOK }, data.hooks, [
          'hooks',
        ])),
      );
    return rows;
  },
);

/** The hooks/hooks.json of a plugin. Its `modules` are loaded, not started. */
export const hooksFileRows = fileReader(
  { form: HOOK, filled: FILLED_IN_PLUGIN },
  async (context, place, { hooks }) =>
    hooks === undefined ? [] : eventRows(context, place, hooks, ['hooks']),
);

/** A plugin.json, whose `hooks` is a map of events, a path to a file, or a list of both. */
export const pluginRows = fileReader(
  { form: HOOK, filled: FILLED_IN_PLUGIN },
  async (context, place, { hooks }) => {
    if (hooks === undefined) return [];
    const items = Array.isArray(hooks)
      ? hooks.map((item, index) => ({ item, at: ['hooks', index] }))
      : [{ item: hooks, at: ['hooks'] }];
    const rows = [];
    for (const { item, at } of items)
      // A path names a file that has its own rows when it is a hooks/hooks.json.
      if (typeof item !== 'string')
        rows.push(...(await eventRows(context, place, item, at)));
    return rows;
  },
);
