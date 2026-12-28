// Reads the start commands of a repository: every place where its own files start a program,
// with the program, its Node flags, its environment variables and its entry file.
//
//   readStarts({ repo, files, flags, variables }) → Promise<Row[]>, sorted by file, then line
//
//   repo       the absolute path of the repository.
//   files      the paths that git lists, relative to `repo`. No other file is read. A symbolic
//              link, also one to itself, and a folder (a git submodule) have no text of their own
//              and give no row.
//   flags      Map: each flag of Node and each alias of one (`--require`, `-r`) → { id, value? },
//              its surface id and how it takes a value; starts/node-names.mjs reads it, and the
//              variables, from the surface.
//   variables  Set: the environment variables that Node itself reads.
//
// Content never throws: what the module cannot read is an `unread` row with the reason. A file that
// its parser refuses is one such row; a shell text that is too long or too deep for its parser is one
// after the rows of the commands that came before. A text
// that starts no program (only assignments, only comments, a function that is never called) gives
// no row.
//
// Every row:
//   file, line   where the command is. In a text over several lines, the line of the command. A
//                command whose words come from a variable or an array has the line where those
//                words are written (the assignment), not the line of the statement that runs it:
//                the walk does not name that statement (zukhruf #11813).
//   form         see below.
//   name         the script, target, step, stage, service, shell file, hook event or setting; absent
//                for a shebang and where the file itself, or its whole map of starts, is unread.
//   command      the simple command as written; absent where no text was read. A command that the
//                shell builds from a variable is spelled as the shell reads it.
//   kind         'node' | 'program' | 'unread'
// kind 'node': the program behind the wrappers is `node`.
//   cwd          the folder it starts in, relative to `repo` (absolute outside it); null when the
//                text does not say, as in a container.
//   wrappers     [{ name, words }] in order (`env`, `npx`, `timeout`).
//   flags        [{ flag, id, negated?, value?, from }], those of NODE_OPTIONS first, as Node
//                reads them. `flag` is the spelling as written. `id` is the flag that Node takes it
//                for: an underscore is a dash, an alias is its flag, and `--no-<flag>` is the flag
//                with `negated: true`: the command asks for the opposite of what `id` names (so
//                does `--warnings`, whose id is `cli:--no-warnings`). `id` is null for a spelling
//                that the snapshot does not have: a flag that is removed or misspelled, or an
//                option of V8 that `node --help` does not list (`--stack-size`), which works.
//                `value` is there for a flag that takes one or is written `--flag=value`; null
//                when the command gives none. `from`: 'command' | 'NODE_OPTIONS'. Of a NODE_OPTIONS
//                that the command gives in part (`"$NODE_OPTIONS --import=x"`), each whole word is
//                a flag and the rest is in `unknown`.
//   env          [{ name, value, from, node }]. `value` is null when the text does not give it;
//                `node` says whether Node itself reads the variable. `from`: 'command' |
//                'target' | 'step' | 'job' | 'workflow' | 'dockerfile' | 'service'. What sudo's
//                policy drops is not applied.
//   envFiles     the files that the target or service names (`envFile`, `env_file`). Node's own
//                `--env-file` is in `flags`.
//   entry        the file Node runs, as written; for a shebang, the file itself, relative to
//                `repo`. Or, when there is none,
//   mode         'eval' | 'print' | 'test' | 'run' | 'stdin' | 'repl' | 'sea' (`--build-sea`) |
//                'info' (`--version`, `--help`, `--prof-process`: Node prints and exits).
//                The mode 'inspect' (`node inspect x.js`, the debugger) has the `entry` that it
//                debugs beside it, and the flags for that entry are in `flags`; there is no entry
//                when it joins a process (`-p <pid>`, `<host>:<port>`) or runs `--probe`.
//   arguments    the words after the entry, or after the options.
//   unknown      the words whose value the text does not give (`$VAR`, `${{ … }}`, `{args.x}`),
//                as written. An `entry` in this list may be flags: `node $FLAGS x.js`. Or it may
//                be the value of the flag before it, when the surface does not say whether that
//                flag takes one: `node --stack-trace-limit 5`. Also the words of a NODE_OPTIONS
//                that hold an expansion (`$NODE_OPTIONS`), or its name, `NODE_OPTIONS`, when no
//                word of the command gives the value (an `export`, the env of a service).
// kind 'program': any other program: `program`, `arguments`, and cwd, wrappers, env, envFiles and
//   unknown as above. cross-env, dotenv and nodemon are programs: what is behind them is not read.
// kind 'unread': `reason`.
//
// A statement that runs again with the same words (a loop, a function) gives one row. Two statements
// give two rows, also with the same words on one line.
//
// Forms:
//   shebang            the first line of any file.
//   shell-script       *.sh, and a file whose shebang names sh or bash.
//   package-script     `scripts` of a package.json.
//   package-nx-target  `nx.targets` of a package.json; read as nx-target.
//   nx-target          `targets` of a project.json and `targetDefaults` of the nx.json: `command`,
//                      `options.command` and `options.commands`, with `options.args` added as
//                      nx:run-commands adds them, and `options.env`, `envFile` and `cwd`. A
//                      configuration that changes one of these is a start of its own, over the
//                      options of its target, with the name `<target>:<configuration>`.
//   workflow-step      `run:` of .github/workflows/*.y?ml and of action.y?ml. With no `shell:` a
//                      step runs in bash, or in pwsh when `runs-on` names a Windows runner.
//   dockerfile         ENTRYPOINT and CMD of a stage, read together as Docker joins them; its env
//                      is the ENV lines of the stage. A stage made from an earlier stage of the same
//                      file has the ENTRYPOINT, CMD, SHELL and ENV of that one until it sets its own.
//                      What any other base image sets is not seen.
//                      Its HEALTHCHECK and ONBUILD have their rows at the stage that holds them.
//   dockerfile-run     RUN of a Dockerfile.
//   dockerfile-healthcheck  the CMD of the last HEALTHCHECK of a stage.
//                      An instruction behind ONBUILD has the form it has without it, with the env
//                      and the ENTRYPOINT that the stage ends with.
//   compose            `entrypoint` and `command` of a service, joined. An image's own ENTRYPOINT
//                      is not seen: with only a `command`, the program is its first word.
//   claude-hook        a hook of the type `command` that Claude Code runs: `hooks` of a
//                      .claude/settings.json and .claude/settings.local.json, of a plugin's
//                      hooks/hooks.json, and of a .claude-plugin/plugin.json, also in a list. Any
//                      hooks/hooks.json is read as a plugin's, and one of another shape is an
//                      `unread` row. The name is `<event>:<matcher>`, or the event when there is no
//                      matcher. The text is read as /bin/sh reads it; one with `args` runs in no
//                      shell, and what Claude Code fills in there (`${CLAUDE_PROJECT_DIR}`, and in a plugin
//                      `${CLAUDE_PLUGIN_ROOT}`) is in `unknown`. A hook starts in the folder where
//                      the session is, so `cwd` is null; its `startsIn` is not read.
//   claude-setting     a setting of those two settings files whose value is a command, with its key
//                      as the name: `statusLine`, `fileSuggestion`, `apiKeyHelper`,
//                      `awsAuthRefresh`, `awsCredentialExport`, `gcpAuthRefresh` and
//                      `otelHeadersHelper`.
//
// Claude Code also starts commands from these places, which are not read:
//   - a hooks file with another name, to which a plugin.json gives the path;
//   - `hooks` in the frontmatter of a skill, a command or an agent;
//   - the servers of a .mcp.json;
//   - the settings `subagentStatusLine`, `proxyAuthHelper`, `policyHelper` and `processWrapper`;
//   - an entry of a marketplace.json that stands for the manifest of a plugin.
// The `env` map of a settings file is not read either, so no row of its hooks has those variables.
import { constants, open } from 'node:fs/promises';
import { basename, dirname, join, matchesGlob } from 'node:path';

import { hooksFileRows, pluginRows, settingsRows } from './starts/claude.mjs';
import { CommandReader } from './starts/commands.mjs';
import { composeRows } from './starts/compose.mjs';
import { dockerfileRows } from './starts/dockerfile.mjs';
import {
  packageRows,
  projectRows,
  workspaceRows,
} from './starts/manifests.mjs';
import { isShebang, scriptFileRows } from './starts/shell-files.mjs';
import { UnreadableText } from './starts/tree.mjs';
import { actionRows, workflowRows } from './starts/workflow.mjs';

/**
 * @typedef {{ file: string, line: number, form: string, name?: string }} Place
 * @typedef {{ name: string, words: string[] }} Wrapper
 * @typedef {{ flag: string, id: string | null, negated?: true, value?: string | null, from: 'command' | 'NODE_OPTIONS' }} Flag
 * @typedef {{ name: string, value: string | null, from: 'command' | 'target' | 'step' | 'job' | 'workflow' | 'dockerfile' | 'service', node: boolean }} Variable
 * @typedef {Place & { command: string, cwd: string | null, wrappers: Wrapper[], env: Variable[], envFiles: string[], arguments: string[], unknown: string[] }} Start
 * @typedef {{ entry: string } | { mode: 'inspect', entry?: string } | { mode: 'eval' | 'print' | 'test' | 'run' | 'stdin' | 'repl' | 'sea' | 'info' }} Target
 * @typedef {Start & { kind: 'node', flags: Flag[] } & Target} NodeRow
 * @typedef {Start & { kind: 'program', program: string }} ProgramRow
 * @typedef {Place & { kind: 'unread', command?: string, reason: string }} UnreadRow
 * @typedef {NodeRow | ProgramRow | UnreadRow} Row
 */

const SOURCE = /\.(?:[cm]?[jt]sx?|json|md|dockerignore)$/i;

const named =
  (...globs) =>
  (file) =>
    globs.some((glob) => matchesGlob(basename(file).toLowerCase(), glob));

// A file by its name and that of its folder, wherever that folder is.
const placed = (glob) => (file) =>
  matchesGlob(join(basename(dirname(file)), basename(file)), glob);

// The files that hold starts by their name. Any other file may hold them by its shebang.
const READERS = [
  { form: 'package-script', is: named('package.json'), read: packageRows },
  { form: 'nx-target', is: named('project.json'), read: projectRows },
  { form: 'nx-target', is: (file) => file === 'nx.json', read: workspaceRows },
  {
    form: 'workflow-step',
    is: (file) => matchesGlob(file, '.github/workflows/*.{yml,yaml}'),
    read: workflowRows,
  },
  {
    form: 'workflow-step',
    is: (file) =>
      named('action.{yml,yaml}')(file) &&
      !matchesGlob(file, '.github/workflows/*'),
    read: actionRows,
  },
  {
    form: 'dockerfile',
    is: (file) =>
      !SOURCE.test(file) &&
      named(
        'dockerfile',
        'dockerfile.*',
        '*.dockerfile',
        'containerfile',
        'containerfile.*',
      )(file),
    read: dockerfileRows,
  },
  {
    form: 'compose',
    is: named(
      'compose*.{yml,yaml}',
      'docker-compose*.{yml,yaml}',
      '*.compose.{yml,yaml}',
    ),
    read: composeRows,
  },
  {
    form: 'claude-setting',
    is: placed('.claude/settings{,.local}.json'),
    read: settingsRows,
  },
  {
    form: 'claude-hook',
    is: placed('hooks/hooks.json'),
    read: hooksFileRows,
  },
  {
    form: 'claude-hook',
    is: placed('.claude-plugin/plugin.json'),
    read: pluginRows,
  },
];

const unread = ({ reason, ...place }) => ({ ...place, kind: 'unread', reason });

// The text of a tracked file: whole when `isStart` takes its first bytes, else null. A symbolic
// link is not followed, since git tracks its path and not the text behind it.
async function readText(path, isStart) {
  await using handle = await open(
    path,
    constants.O_RDONLY | constants.O_NOFOLLOW,
  );
  const { buffer, bytesRead } = await handle.read({
    buffer: Buffer.alloc(3),
    position: 0,
  });
  if (!isStart(buffer.toString('utf8', 0, bytesRead))) return null;
  // TextDecoder drops a byte order mark.
  return new TextDecoder().decode(await handle.readFile());
}

async function fileRows(context, file) {
  const reader = READERS.find(({ is }) => is(file));
  const isScript = file.endsWith('.sh');
  const form = reader?.form ?? (isScript ? 'shell-script' : 'shebang');
  let text;
  try {
    text = await readText(
      join(context.repo, file),
      (start) => reader !== undefined || isScript || isShebang(start),
    );
  } catch (error) {
    if (typeof error.code !== 'string') throw error;
    if (error.code === 'ELOOP' || error.code === 'EISDIR') return [];
    return [
      unread({
        file,
        form,
        line: 1,
        reason: `the file cannot be read: ${error.code}`,
      }),
    ];
  }
  if (text === null) return [];
  try {
    return await (reader?.read ?? scriptFileRows)(context, file, text);
  } catch (error) {
    if (!(error instanceof UnreadableText)) throw error;
    return [unread({ file, form, line: error.line, reason: error.message })];
  }
}

/**
 * @param {{ repo: string, files: string[], flags: Map<string, { id: string, value?: import('./starts/node-names.mjs').FlagValue }>, variables: Set<string> }} options
 * @returns {Promise<Row[]>}
 */
export async function readStarts({ repo, files, flags, variables }) {
  const context = {
    repo,
    unread,
    reader: await CommandReader.load({ repo, flags, variables }),
  };
  const rows = [];
  for (const file of [...new Set(files)].sort()) {
    const found = await fileRows(context, file);
    rows.push(...found.sort((a, b) => a.line - b.line));
  }
  return rows;
}
