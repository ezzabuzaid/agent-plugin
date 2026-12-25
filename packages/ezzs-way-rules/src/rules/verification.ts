import { execFile } from 'node:child_process';
import { readFile, readdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';

import type {
  ClaudeHookInput,
  GuardRule,
  ReminderRule,
} from '@deepagents/experimental/coding-agent-reminders';
import { ClaudeCodeSession, ClaudeCodeSubagent } from '@deepagents/trajectory';
import { parseDocument } from 'yaml';

import { stopEvents } from './events.ts';
import { GIT_PUSH, type ShellSegment, shellSegments } from './shell.ts';
import { handedBackThisTurn, transcriptSteps } from './transcript.ts';

// A final message that hands a verification gap to the user instead of closing it.
// A bare "unverified" counts only as a standalone word: not inside a hyphenated
// name such as this rule's id, and not in talk about *calling* something unverified.
const unverifiedClaim =
  /(?<![-\w])(?<!call(?:ed|ing)? (?:it |them |this |something |anything |behavior )?)unverified(?![-\w])|\b(?:not (?:yet )?(?:been )?(?:verified|confirmed|tested|exercised) live|not (?:yet )?(?:been )?verified|could(?:n't| not) (?:verify|confirm|test)|did(?:n't| not) (?:verify|probe|test)(?: (?:it|this|them))? live|(?:synthetic|mock(?:ed)?) (?:tests?|fixtures?) only|covered (?:only )?by (?:synthetic|mock(?:ed)?) (?:tests?|fixtures?)(?: only)?|untested live|without (?:a )?live (?:check|verification|probe))\b/i;

// Text that mentions a word does not claim it (the use–mention distinction).
// Fenced code blocks quote output or messages, code spans name things (rule
// ids, flags), and quotes cite a word ("unverified", 'unverified') rather than
// say it. A quote stays on one line, so a stray quote mark cannot hide the rest.
// A single quote counts only at word edges, so apostrophes ("couldn't",
// "user's") never open or close one.
export function prose(text: string): string {
  return text
    .replaceAll(
      /^ {0,3}(`{3,}(?!`)|~{3,}(?!~))[^\n]*\n[\s\S]*?(?:^ {0,3}\1[^\n]*$|(?![\s\S]))/gm,
      ' ',
    )
    .replaceAll(/`[^`]*`/g, ' ')
    .replaceAll(
      /"[^"\n]*"|“[^”\n]*”|‘[^’\n]*’|(?<![\w'])'[^'\n]+'(?![\w'])/g,
      ' ',
    );
}

export async function finalAssistantText(
  input: ClaudeHookInput,
): Promise<string> {
  if (typeof input.last_assistant_message === 'string')
    return prose(input.last_assistant_message);
  // On SubagentStop, transcript_path is the parent session's; the subagent's own
  // transcript is agent_transcript_path.
  const subagentStop = input.hook_event_name === 'SubagentStop';
  const path = subagentStop
    ? input.agent_transcript_path
    : input.transcript_path;
  if (typeof path !== 'string' || !path) return '';
  const session = subagentStop
    ? ClaudeCodeSubagent.fromTranscriptPath(path)
    : ClaudeCodeSession.fromTranscriptPath(path);
  let last = '';
  for (const step of await transcriptSteps(session)) {
    if (
      step.source === 'agent' &&
      typeof step.message === 'string' &&
      step.message
    )
      last = step.message;
  }
  return prose(last);
}

// It rejects with execFile's own error, whose `code` is git's exit code or the
// errno of a git that did not start.
function git(args: string[]): Promise<string> {
  const { promise, resolve: done, reject } = Promise.withResolvers<string>();
  execFile('git', args, (error, stdout) => {
    if (error === null) done(stdout);
    else reject(error);
  });
  return promise;
}

function errorCode(error: unknown): unknown {
  return typeof error === 'object' && error !== null && 'code' in error
    ? error.code
    : undefined;
}

// A relative path with no known directory to start from names no directory.
function directoryOf(word: string | undefined, from: string | undefined) {
  if (word === undefined || word === '~') return homedir();
  const path = word.startsWith('~/') ? join(homedir(), word.slice(2)) : word;
  if (isAbsolute(path)) return path;
  return from === undefined ? undefined : resolve(from, path);
}

// The directory git runs in: each -C <dir> after `git` moves it, as git does.
function gitDirectory(words: string[], from: string | undefined) {
  let directory = from;
  for (let at = words.indexOf('git') + 1; words[at]?.startsWith('-'); at++) {
    if (words[at] === '-C') directory = directoryOf(words[++at], directory);
    else if (words[at] === '-c') at++;
  }
  return directory;
}

const isCd = (words: string[]) => words[0]?.replace(/^[({]+/, '') === 'cd';

// The directories the command's `git push` segments run in: a `git -C <dir>`
// on the push, else the last `cd <dir>` before it, else the hook's cwd.
function pushDirectories(segments: ShellSegment[], cwd: string | undefined) {
  let directory = cwd;
  const pushed: string[] = [];
  for (const { code, words } of segments) {
    if (GIT_PUSH.test(code)) {
      const at = gitDirectory(words, directory);
      if (at !== undefined) pushed.push(at);
    } else if (isCd(words) && words[1] !== '-') {
      directory = directoryOf(words[1], directory);
    }
  }
  return pushed;
}

// git exits 128 outside a repository; ENOENT when git or the directory is missing.
async function topLevel(directory: string): Promise<string | undefined> {
  try {
    const path = await git(['-C', directory, 'rev-parse', '--show-toplevel']);
    return path.trim();
  } catch (error) {
    if (errorCode(error) === 128 || errorCode(error) === 'ENOENT')
      return undefined;
    throw error;
  }
}

function triggersOnPush(on: unknown): boolean {
  if (on === 'push') return true;
  if (Array.isArray(on)) return on.includes('push');
  return typeof on === 'object' && on !== null && 'push' in on;
}

async function hasPushWorkflow(repo: string): Promise<boolean> {
  const folder = join(repo, '.github', 'workflows');
  let files: string[];
  try {
    files = await readdir(folder);
  } catch (error) {
    if (errorCode(error) === 'ENOENT' || errorCode(error) === 'ENOTDIR')
      return false;
    throw error;
  }
  for (const file of files.filter((name) => /\.ya?ml$/.test(name))) {
    const document = parseDocument(await readFile(join(folder, file), 'utf8'));
    if (document.errors.length > 0) continue;
    const workflow: unknown = document.toJS();
    if (
      typeof workflow === 'object' &&
      workflow !== null &&
      'on' in workflow &&
      triggersOnPush(workflow.on)
    )
      return true;
  }
  return false;
}

// A repo opts out by its own committed settings, as the compile guard's
// SHARED_CHECKOUT opts in: `"env": { "UNWATCHED_PUSH_RUNS": "1" }` in
// <top level>/.claude/settings.json. A missing or unparsable file is no opt-out.
async function unwatchedPushRuns(repo: string): Promise<boolean> {
  let text: string;
  try {
    text = await readFile(join(repo, '.claude', 'settings.json'), 'utf8');
  } catch (error) {
    if (errorCode(error) === 'ENOENT' || errorCode(error) === 'ENOTDIR')
      return false;
    throw error;
  }
  let settings: unknown;
  try {
    settings = JSON.parse(text);
  } catch (error) {
    if (error instanceof SyntaxError) return false;
    throw error;
  }
  return (
    typeof settings === 'object' &&
    settings !== null &&
    'env' in settings &&
    typeof settings.env === 'object' &&
    settings.env !== null &&
    'UNWATCHED_PUSH_RUNS' in settings.env &&
    settings.env.UNWATCHED_PUSH_RUNS === '1'
  );
}

async function pushesRepoWithRuns(input: ClaudeHookInput): Promise<boolean> {
  const command = input.tool_input?.command;
  if (input.tool_name !== 'Bash' || typeof command !== 'string') return false;
  const cwd = typeof input.cwd === 'string' ? input.cwd : undefined;
  for (const directory of pushDirectories(shellSegments(command), cwd)) {
    const repo = await topLevel(directory);
    if (repo === undefined || (await unwatchedPushRuns(repo))) continue;
    if (await hasPushWorkflow(repo)) return true;
  }
  return false;
}

export const verificationRules: ReminderRule[] = [
  {
    id: 'live-verify-before-unverified',
    target: 'stop-feedback',
    events: stopEvents,
    when: async (input) =>
      unverifiedClaim.test(await finalAssistantText(input)),
    message: [
      'Your final message reports something as unverified, untested live, or covered only by synthetic tests. Do not hand that gap to the user; close it before stopping.',
      '- Run the live check now: widen the probe to the full history instead of a sample window, create real objects in the real app (then delete them and confirm with a fresh read), and use earlier evidence that the data exists.',
      '- Leave it unverified only when the environment genuinely cannot produce it. Then name the exact blocker (missing permission, credential, account, hardware, or a user action) and what the user must do to unblock it. "I did not check" is not a blocker.',
    ].join('\n'),
  },
  {
    // #7415: a pushed Release run finished "success" with nothing published,
    // and no one watched it. A repo whose committed settings set
    // UNWATCHED_PUSH_RUNS=1 (text2sql, Ezz 2026-11-30) is never watched.
    id: 'watch-pushed-runs',
    target: 'tool-result',
    events: ['PostToolUse'],
    when: pushesRepoWithRuns,
    // #7598: gh run watch polls every 3 s by default, and on 2026-12-07 a
    // few sessions' watches spent the account's 5,000/hour REST quota.
    message:
      "This push started the repo's GitHub runs. Before anything else, arm one bounded background watch on the runs of the pushed commit (`gh run list -R <owner/repo> --commit <sha>`, then `gh run watch <id> -R <owner/repo> --interval 60 --exit-status`; the default 3 s interval spends the account's shared REST quota). When gh says the API rate limit is exceeded, read the commit's checks through `gh api graphql` (statusCheckRollup and checkSuites of the commit), which has its own quota, instead of waiting for the reset. For a Release run, check what it published (`npm view <package> version`, or its log's 'No changes were detected'), not only its conclusion.",
  },
];

export const verificationGuards: GuardRule[] = [
  {
    id: 'live-verify-before-handback',
    // The library denies when a guard throws; this guard must fail open.
    when: async (input) => {
      try {
        const message = input.tool_input?.message;
        return (
          input.tool_name === 'SubagentHandback' &&
          typeof message === 'string' &&
          unverifiedClaim.test(prose(message)) &&
          !(await handedBackThisTurn(input))
        );
      } catch {
        return false;
      }
    },
    deny: [
      'Your report hands an unverified gap to your caller. Close it before you hand back: run the live check now.',
      '- Leave it unverified only when the environment genuinely cannot produce it. Then name the exact blocker (missing permission, credential, account, hardware, or a user action) in the report and call SubagentHandback again; that call goes through.',
    ].join('\n'),
  },
];
