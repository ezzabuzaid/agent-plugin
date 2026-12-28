// The starts in package.json, project.json and nx.json.
import { dirname, join, resolve } from 'node:path';

import { shellText } from './commands.mjs';
import { Tree, isRecord } from './tree.mjs';

const PROJECT_ROOT = '{projectRoot}';
const WORKSPACE_ROOT = '{workspaceRoot}';
// The tokens that Nx fills in before it runs a command.
const TOKEN =
  /\{(?:args(?:\.[^{}\s]+)?|projectName|projectRoot|workspaceRoot)\}/;
// The options of a target that say what it starts and how.
const SETTINGS = [
  'command',
  'commands',
  'args',
  'forwardAllArgs',
  'env',
  'envFile',
  'cwd',
];

// npm runs a script in /bin/sh, in the folder of its package.json.
async function scriptRows(context, file, data, tree) {
  const { reader, unread, repo } = context;
  const form = 'package-script';
  if (data.scripts === undefined) return [];
  if (!isRecord(data.scripts))
    return [
      unread({
        file,
        form,
        line: tree.line(['scripts']),
        command: tree.source(['scripts']),
        reason: '`scripts` is not an object',
      }),
    ];
  const rows = [];
  for (const [name, script] of Object.entries(data.scripts)) {
    const path = ['scripts', name];
    if (typeof script !== 'string') {
      rows.push(
        unread({
          file,
          form,
          name,
          line: tree.line(path),
          command: tree.source(path),
          reason: 'the script is not a string',
        }),
      );
      continue;
    }
    rows.push(
      ...(await reader.rows(
        shellText({
          written: script,
          variant: 'posix',
          lineOf: tree.mapLines(path),
        }),
        { common: { file, form, name }, cwd: join(repo, dirname(file)) },
      )),
    );
  }
  return rows;
}

// The folder that `options.cwd` names. Nx starts a command at the root of the workspace. A token
// that this file does not decide leaves the folder unknown.
function resolveFolder(cwd, { repo, projectRoot }) {
  if (cwd === undefined) return repo;
  const path = cwd
    .replaceAll(WORKSPACE_ROOT, '.')
    .replaceAll(PROJECT_ROOT, projectRoot ?? PROJECT_ROOT);
  return path.includes('{') ? null : resolve(repo, path);
}

// The settings among the options at `at` in the file, each with its own place.
const placeSettings = (options, at) =>
  Object.fromEntries(
    SETTINGS.filter((key) => options[key] !== undefined).map((key) => [
      key,
      { value: options[key], at: [...at, key] },
    ]),
  );

// The command with the `args` of its target, as nx:run-commands puts them in: in place of `{args}`,
// else at the end, and not at all in a command that names single arguments (`{args.port}`).
function addArgs(command, args, forward) {
  if (args === undefined || command.includes('{args.')) return command;
  if (command.includes('{args}'))
    return command.replaceAll('{args}', () => args);
  return forward ? `${command} ${args}` : command;
}

/**
 * What one target starts, or one of its configurations. `settings` is what Nx runs it with: the
 * options of the target, under those of the configuration.
 */
class NxStart {
  #context;
  #place;
  #settings;
  #rows = [];

  constructor(context, place, settings) {
    this.#context = context;
    this.#place = place;
    this.#settings = settings;
  }

  async rows() {
    const args = this.#args();
    const commands = this.#commands();
    if (commands.length === 0) {
      if (args !== undefined && !this.#place.executor)
        this.#refuse(
          this.#settings.args.at,
          'the command that gets the `args` is not in this file',
        );
      return this.#rows;
    }
    const env = this.#env();
    const envFiles = this.#envFiles();
    const cwd = this.#cwd();
    const { file, form, name, tree } = this.#place;
    for (const { text, at, forward } of commands)
      this.#rows.push(
        ...(await this.#context.reader.rows(
          shellText({
            written: addArgs(text, args, forward),
            variant: 'posix',
            lineOf: tree.mapLines(at),
            isGiven: (word) => !TOKEN.test(word),
          }),
          { common: { file, form, name }, env, envFiles, cwd },
        )),
      );
    return this.#rows;
  }

  #refuse(at, reason) {
    const { file, form, name, tree } = this.#place;
    this.#rows.push(
      this.#context.unread({
        file,
        form,
        name,
        line: tree.line(at),
        command: tree.source(at),
        reason,
      }),
    );
  }

  // nx:run-commands reads `commands` only where there is no `command`.
  #commands() {
    const { command, commands, forwardAllArgs } = this.#settings;
    const forward = forwardAllArgs?.value ?? true;
    const read = (text, at, own = forward) => {
      if (typeof text === 'string') return [{ text, at, forward: own }];
      this.#refuse(at, 'the command is not a string');
      return [];
    };
    if (command) return read(command.value, command.at);
    if (!commands) return [];
    if (!Array.isArray(commands.value)) {
      this.#refuse(commands.at, '`commands` is not an array');
      return [];
    }
    return commands.value.flatMap((item, index) => {
      const at = [...commands.at, index];
      return isRecord(item) && item.command !== undefined
        ? read(item.command, [...at, 'command'], item.forwardAllArgs)
        : read(item, at);
    });
  }

  #args() {
    const { args } = this.#settings;
    if (!args) return undefined;
    const words = [args.value].flat();
    if (words.every((word) => typeof word === 'string')) return words.join(' ');
    this.#refuse(args.at, '`args` is not a string or a list of strings');
    return undefined;
  }

  #env() {
    const { env } = this.#settings;
    if (!env) return [];
    if (!isRecord(env.value)) {
      this.#refuse(env.at, '`env` is not an object');
      return [];
    }
    return Object.entries(env.value).flatMap(([variable, value]) => {
      // An environment holds strings only, so `true` reaches the program as `'true'`.
      if (['string', 'number', 'boolean'].includes(typeof value))
        return [
          {
            name: variable,
            value: TOKEN.test(String(value)) ? null : String(value),
            from: 'target',
          },
        ];
      this.#refuse(
        [...env.at, variable],
        'the value of the variable is not a string',
      );
      return [];
    });
  }

  #envFiles() {
    const { envFile } = this.#settings;
    if (!envFile) return [];
    if (typeof envFile.value === 'string') return [envFile.value];
    this.#refuse(envFile.at, '`envFile` is not a string');
    return [];
  }

  #cwd() {
    const { cwd } = this.#settings;
    if (!cwd || typeof cwd.value === 'string')
      return resolveFolder(cwd?.value, {
        repo: this.#context.repo,
        projectRoot: this.#place.projectRoot,
      });
    this.#refuse(cwd.at, '`cwd` is not a string');
    return null;
  }
}

// The rows of one map of targets, found at `at` in the file. `projectRoot` is null in nx.json,
// whose defaults hold for each project.
async function targetRows(
  context,
  { file, form, tree, targets, at, projectRoot },
) {
  const refuse = (path, name, reason) =>
    context.unread({
      file,
      form,
      ...(name !== undefined && { name }),
      line: tree.line(path),
      command: tree.source(path),
      reason,
    });
  if (targets === undefined) return [];
  if (!isRecord(targets))
    return [refuse(at, undefined, `\`${at.join('.')}\` is not an object`)];
  const rows = [];
  // A default may be a list, each item for the projects that its `filter` takes.
  const found = Object.entries(targets).flatMap(([name, target]) =>
    Array.isArray(target)
      ? target.map((item, index) => ({
          name,
          target: item,
          path: [...at, name, index],
        }))
      : [{ name, target, path: [...at, name] }],
  );
  for (const { name, target, path } of found) {
    if (!isRecord(target)) {
      rows.push(refuse(path, name, 'the target is not an object'));
      continue;
    }
    const { options = {}, configurations = {}, executor } = target;
    if (!isRecord(options)) {
      rows.push(
        refuse([...path, 'options'], name, '`options` is not an object'),
      );
      continue;
    }
    const place = { file, form, name, tree, projectRoot, executor };
    const settings = {
      ...placeSettings(options, [...path, 'options']),
      ...(target.command !== undefined && {
        command: { value: target.command, at: [...path, 'command'] },
      }),
    };
    rows.push(...(await new NxStart(context, place, settings).rows()));

    if (!isRecord(configurations)) {
      rows.push(
        refuse(
          [...path, 'configurations'],
          name,
          '`configurations` is not an object',
        ),
      );
      continue;
    }
    for (const [key, configured] of Object.entries(configurations)) {
      const where = [...path, 'configurations', key];
      const full = `${name}:${key}`;
      if (!isRecord(configured)) {
        rows.push(refuse(where, full, 'the configuration is not an object'));
        continue;
      }
      const own = placeSettings(configured, where);
      // It starts what the target starts, in the same way.
      if (Object.keys(own).length === 0) continue;
      rows.push(
        ...(await new NxStart(
          context,
          { ...place, name: full },
          { ...settings, ...own },
        ).rows()),
      );
    }
  }
  return rows;
}

const parseObject = (text) => {
  const { data, tree } = Tree.json(text);
  return { data: isRecord(data) ? data : null, tree };
};

const notAnObject = (context, file, form) => [
  context.unread({ file, form, line: 1, reason: 'the file is not an object' }),
];

export async function packageRows(context, file, text) {
  const { data, tree } = parseObject(text);
  if (!data) return notAnObject(context, file, 'package-script');
  const rows = await scriptRows(context, file, data, tree);
  const form = 'package-nx-target';
  if (data.nx === undefined) return rows;
  if (!isRecord(data.nx))
    return [
      ...rows,
      context.unread({
        file,
        form,
        line: tree.line(['nx']),
        command: tree.source(['nx']),
        reason: '`nx` is not an object',
      }),
    ];
  return [
    ...rows,
    ...(await targetRows(context, {
      file,
      form,
      tree,
      targets: data.nx.targets,
      at: ['nx', 'targets'],
      projectRoot: dirname(file),
    })),
  ];
}

export async function projectRows(context, file, text) {
  const form = 'nx-target';
  const { data, tree } = parseObject(text);
  if (!data) return notAnObject(context, file, form);
  return targetRows(context, {
    file,
    form,
    tree,
    targets: data.targets,
    at: ['targets'],
    projectRoot: dirname(file),
  });
}

export async function workspaceRows(context, file, text) {
  const form = 'nx-target';
  const { data, tree } = parseObject(text);
  if (!data) return notAnObject(context, file, form);
  return targetRows(context, {
    file,
    form,
    tree,
    targets: data.targetDefaults,
    at: ['targetDefaults'],
    projectRoot: null,
  });
}
