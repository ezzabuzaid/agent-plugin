import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cp, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';

import { TemporaryFiles } from '@zukhruf/fs';

// #5777: each rule module loads on its own, so one module that throws while it
// loads turns off only its own rules. These run the committed bundle as Claude
// Code does (#7099), a child process with the input on stdin, and break a
// module's chunk in the child's memory with a loader hook; the files on disk
// stay as they are. esbuild names a rule module's chunk after its file
// (chunks/stop-<hash>.mjs), and rules/index.ts's after its folder (rules-<hash>).
const BREAK_ONE_MODULE = `data:text/javascript,${encodeURIComponent(`
import { registerHooks } from 'node:module';
registerHooks({
  load(url, context, nextLoad) {
    const target = process.env.BREAK;
    if (target && new RegExp('/chunks/' + target + '-[A-Z0-9]+[.]mjs$').test(url)) {
      return { format: 'module', shortCircuit: true, source: 'throw new Error("broken on purpose: ' + target + '");' };
    }
    return nextLoad(url, context);
  },
});
`)}`;

async function runHook(
  input: object,
  broken?: string,
  bundle = join(import.meta.dirname, 'bundle'),
) {
  const child = execFile(
    process.execPath,
    ['--import', BREAK_ONE_MODULE, join(bundle, 'hook.mjs')],
    {
      env: { ...process.env, BREAK: broken ?? '' },
    },
  );
  child.stdin?.end(JSON.stringify(input));
  const [stdout, stderr, code] = await Promise.all([
    text(child.stdout),
    text(child.stderr),
    new Promise((resolve) => void child.on('close', resolve)),
  ]);
  return { stdout, stderr, code };
}

async function text(stream: NodeJS.ReadableStream | null) {
  let all = '';
  for await (const chunk of stream ?? []) all += chunk.toString();
  return all;
}

const LONG_QUESTION = {
  hook_event_name: 'PreToolUse',
  tool_name: 'AskUserQuestion',
  tool_input: {
    questions: [
      {
        question: 'x'.repeat(200),
        header: 'h',
        multiSelect: false,
        options: [
          { label: 'a', description: 'b' },
          { label: 'c', description: 'd' },
        ],
      },
    ],
  },
};
const LONG_QUESTION_DENIED = JSON.stringify({
  hookSpecificOutput: {
    hookEventName: 'PreToolUse',
    permissionDecision: 'deny',
    permissionDecisionReason:
      '[guard:dialog-only-asks]\nThe dialog only asks: put the explanation in the chat, in plain words, then ask a one-line question with short labels (your pick first). Limits: a question of 150 characters, an option description of 100.',
  },
});
const SAFE_TO_CLOSE_SENT_BACK = JSON.stringify({
  hookSpecificOutput: {
    hookEventName: 'Stop',
    additionalContext:
      "[stop-feedback:close-check-before-safe-to-close]\nYou wrote 'Safe to close' without running the housekeeping skill's scripts/close-check.mjs --all and scripts/records-check.mjs in this turn. Run both, read their whole output (no pipe or redirect), mark every line they print (done with its evidence, or open with its item or reason), and give the Duty list.",
  },
});

const SAFE_TO_CLOSE_TURN = [
  {
    type: 'user',
    origin: { kind: 'human' },
    message: { role: 'user', content: 'Fix the reaper.' },
  },
  {
    type: 'assistant',
    message: {
      role: 'assistant',
      content: [
        {
          type: 'tool_use',
          id: 'toolu_Skill',
          name: 'Skill',
          input: { skill: 'housekeeping', args: 'Before the done report.' },
        },
      ],
    },
  },
  {
    type: 'assistant',
    message: {
      role: 'assistant',
      content: [{ type: 'text', text: 'Safe to close.' }],
    },
  },
];

async function safeToCloseStop(broken?: string) {
  await using folder = await new TemporaryFiles().directory(
    'ezzs-way-of-coding-broken-',
  );
  const transcriptPath = join(folder.path, 'transcript.jsonl');
  await writeFile(
    transcriptPath,
    `${SAFE_TO_CLOSE_TURN.map((entry) => JSON.stringify(entry)).join('\n')}\n`,
  );
  return await runHook(
    { hook_event_name: 'Stop', transcript_path: transcriptPath },
    broken,
  );
}

test('with dialog.ts broken, a Safe to close claim with no close check is still sent back, and stderr names dialog.ts', async () => {
  const { stdout, stderr, code } = await safeToCloseStop('dialog');

  assert.equal(code, 0);
  assert.equal(stdout.trim(), SAFE_TO_CLOSE_SENT_BACK);
  assert.match(
    stderr,
    /rules\/dialog\.ts failed to load.*broken on purpose: dialog$/m,
  );
});

test('with stop.ts broken, a 200-character AskUserQuestion is still denied', async () => {
  const { stdout, stderr, code } = await runHook(LONG_QUESTION, 'stop');

  assert.equal(code, 0);
  assert.equal(stdout.trim(), LONG_QUESTION_DENIED);
  assert.match(stderr, /rules\/stop\.ts failed to load/);
});

test('with no module broken, the hook gives the same output for both inputs and writes nothing to stderr', async () => {
  const stop = await safeToCloseStop();
  const question = await runHook(LONG_QUESTION);

  assert.deepEqual(stop, {
    stdout: `${SAFE_TO_CLOSE_SENT_BACK}\n`,
    stderr: '',
    code: 0,
  });
  assert.deepEqual(question, {
    stdout: `${LONG_QUESTION_DENIED}\n`,
    stderr: '',
    code: 0,
  });
});

test('with rules/index.ts broken, the hook exits 0 with no output and names index.ts on stderr', async () => {
  const { stdout, stderr, code } = await runHook(LONG_QUESTION, 'rules');

  assert.equal(code, 0);
  assert.equal(stdout, '');
  assert.match(
    stderr,
    /rules\/index\.ts failed to load, every rule is off: broken on purpose: rules$/m,
  );
});

// Runs a copy of bundle/ with no node_modules anywhere above it, so a bundling
// break (an ESM bundle calling require) or a missed dependency fails here.
test('the bundle runs alone, with no node_modules, and denies a 200-character AskUserQuestion', async () => {
  await using folder = await new TemporaryFiles().directory(
    'ezzs-way-of-coding-alone-',
  );
  const alone = join(folder.path, 'plugin');
  await cp(join(import.meta.dirname, 'bundle'), alone, { recursive: true });

  const question = await runHook(LONG_QUESTION, undefined, alone);

  assert.deepEqual(question, {
    stdout: `${LONG_QUESTION_DENIED}\n`,
    stderr: '',
    code: 0,
  });
});
