import assert from 'node:assert/strict';

import { test } from '@zukhruf/parameterized-test';
import { BinCmdOperator } from 'sh-syntax/sync';

import {
  type Call,
  type Script,
  parseCommand,
  walkCommands,
} from './shell-lex.ts';

// One line per call the walk reaches, in order: depth and language, folder, whether
// stdout is filtered, and the words from the program on.
function facts(command: string, cwd = '/start'): string[] {
  const seen: string[] = [];
  const walked = walkCommands(command, 'bash', cwd, (call: Call) => {
    seen.push(
      `${call.depth}:${call.variant} ${call.cwd} ${call.filtered ? 'filtered' : 'shown'} ${call.words.map((word) => word.text).join(' ')}`,
    );
    return undefined;
  });
  // The whole result, so a command the walk cannot read fails with why.
  assert.deepEqual(walked, { kind: 'finished' });
  return seen;
}

void test.each(
  [
    [
      'cd carried across &&',
      'cd /repo && npm test',
      ['0:bash /start shown cd /repo', '0:bash /repo shown npm test'],
    ],
    [
      'a relative cd, and an assignment it reads',
      'D=sub; cd "$D" && cd .. && ls',
      [
        '0:bash /start shown cd sub',
        '0:bash /start/sub shown cd ..',
        '0:bash /start shown ls',
      ],
    ],
    [
      'the left side of a pipe filtered, the right side shown',
      'npm test 2>&1 | tail -5',
      ['0:bash /start filtered npm test', '0:bash /start shown tail -5'],
    ],
    [
      'a cd inside a pipe stays in its subshell',
      'cd /a | cat; pwd',
      [
        '0:bash /start filtered cd /a',
        '0:bash /start shown cat',
        '0:bash /start shown pwd',
      ],
    ],
    [
      'a stdout redirect on a group filters each command in it',
      '{ npm test; echo done; } > out.txt; ls',
      [
        '0:bash /start filtered npm test',
        '0:bash /start filtered echo done',
        '0:bash /start shown ls',
      ],
    ],
    [
      'a stderr redirect leaves stdout shown',
      'npm test 2> err.txt',
      ['0:bash /start shown npm test'],
    ],
    [
      'a command substitution runs first, filtered',
      'echo "$(git status)" && ls <(git diff)',
      [
        '0:bash /start filtered git status',
        '0:bash /start shown echo "$(git status)"',
        '0:bash /start filtered git diff',
        '0:bash /start shown ls <(git diff)',
      ],
    ],
    [
      'a nested bash -c re-parsed from the outer folder',
      `cd /a && bash -c 'cd b && npm test | head'`,
      [
        '0:bash /start shown cd /a',
        '0:bash /a shown bash -c cd b && npm test | head',
        '1:bash /a shown cd b',
        '1:bash /a/b filtered npm test',
        '1:bash /a/b shown head',
      ],
    ],
    [
      'an sh -c read as POSIX and a zsh -c read as zsh, past wrappers',
      `sudo -u root timeout 5 sh -c 'ls' && env A=1 zsh -o pipefail -c 'print \${(f)x}'`,
      [
        '0:bash /start shown sh -c ls',
        '1:sh /start shown ls',
        '0:bash /start shown zsh -o pipefail -c print ${(f)x}',
        '1:zsh /start shown set -o pipefail',
        '1:zsh /start shown print ${(f)x}',
      ],
    ],
    [
      'a nested shell inherits a filtered stdout',
      `bash -c 'npm test' | tail`,
      [
        '0:bash /start filtered bash -c npm test',
        '1:bash /start filtered npm test',
        '0:bash /start shown tail',
      ],
    ],
    [
      'a heredoc fed to bash re-parsed',
      "bash <<'EOF'\nnpm test | head\nEOF\nls",
      [
        '0:bash /start shown bash',
        '1:bash /start filtered npm test',
        '1:bash /start shown head',
        '0:bash /start shown ls',
      ],
    ],
    [
      'a heredoc of data and a script file not walked as shell',
      "cat <<'EOF'\nrm -rf /\nEOF\nbash run.sh <<'EOF'\nrm -rf /\nEOF",
      ['0:bash /start shown cat', '0:bash /start shown bash run.sh'],
    ],
    [
      'a function body walked where it is declared',
      'bump() { sed -i s/a/b/ "$1"; }; bump f',
      ['0:bash /start shown sed -i s/a/b/ "$1"', '0:bash /start shown bump f'],
    ],
    [
      'if, while and for bodies walked in order',
      'if test -d x; then cd x; fi; for f in $(ls); do echo $f; done',
      [
        '0:bash /start shown test -d x',
        '0:bash /start shown cd x',
        '0:bash /start/x filtered ls',
        '0:bash /start/x shown echo $f',
      ],
    ],
    [
      'a word after non-ASCII text cut from UTF-8 bytes',
      'echo "é — ✓" && grep "$X" ü.txt',
      ['0:bash /start shown echo é — ✓', '0:bash /start shown grep "$X" ü.txt'],
    ],
  ] as const,
  ([shape, command, expected]) =>
    test(`the walk reports ${shape}`, () => {
      assert.deepEqual(facts(command), expected);
    }),
);

// One line per script the walk parses, in order: depth and language, the folder it starts
// in, and its text.
function scripts(command: string): string[] {
  const seen: string[] = [];
  const walked = walkCommands(
    command,
    'bash',
    '/start',
    () => undefined,
    (script: Script) => {
      seen.push(
        `${script.depth}:${script.variant} ${script.cwd} ${script.source.toString()}`,
      );
    },
  );
  assert.deepEqual(walked, { kind: 'finished' });
  return seen;
}

void test.each(
  [
    ["the agent's command", 'cd /a && ls', ['0:bash /start cd /a && ls']],
    [
      'a -c script with no call, from the folder it starts in',
      `cd /a && zsh -c 'status=1'`,
      [`0:bash /start cd /a && zsh -c 'status=1'`, '1:zsh /a status=1'],
    ],
    [
      'a heredoc fed to a shell',
      "sh <<'EOF'\nx=1\nEOF",
      ["0:bash /start sh <<'EOF'\nx=1\nEOF", '1:sh /start x=1\n'],
    ],
    [
      'a $( ) as part of the script around it, and a nested shell in it',
      `echo $(zsh -c 'path=x')`,
      [`0:bash /start echo $(zsh -c 'path=x')`, '1:zsh /start path=x'],
    ],
  ] as const,
  ([shape, command, expected]) =>
    test(`the walk reports the script of ${shape}`, () => {
      assert.deepEqual(scripts(command), expected);
    }),
);

const OPERATORS = new Map<number, string>([
  [BinCmdOperator.AndStmt, '&&'],
  [BinCmdOperator.OrStmt, '||'],
  [BinCmdOperator.Pipe, '|'],
  [BinCmdOperator.PipeAll, '|&'],
]);

// One line per call: depth, program and its path, a list frame as `;index/length` (with
// `&` for a background statement) and a binary frame as its operator and side.
function paths(command: string): string[] {
  const seen: string[] = [];
  const walked = walkCommands(command, 'bash', '/start', (call: Call) => {
    const last = call.path.at(-1);
    // The path ends at the call's own statement.
    assert.equal(
      last?.kind === 'list' ? last.list[last.index] : last?.cmd[last.side],
      call.stmt,
    );
    const frames = call.path.map((frame) =>
      frame.kind === 'list'
        ? `;${frame.index}/${frame.list.length}${frame.list[frame.index]!.background ? '&' : ''}`
        : `${OPERATORS.get(frame.cmd.op)}${frame.side}`,
    );
    seen.push(`${call.depth} ${call.words[0]!.text}: ${frames.join(' ')}`);
    return undefined;
  });
  assert.deepEqual(walked, { kind: 'finished' });
  return seen;
}

void test.each(
  [
    ['statements joined by ;', 'a; b', ['0 a: ;0/2', '0 b: ;1/2']],
    [
      'the sides of && and of the pipe on its right',
      'a && b | c',
      ['0 a: ;0/1 &&x', '0 b: ;0/1 &&y |x', '0 c: ;0/1 &&y |y'],
    ],
    [
      'the sides of || and |&',
      'a || b |& c',
      ['0 a: ;0/1 ||x', '0 b: ;0/1 ||y |&x', '0 c: ;0/1 ||y |&y'],
    ],
    [
      'a statement sent to the background',
      'a & b',
      ['0 a: ;0/2&', '0 b: ;1/2'],
    ],
    [
      'the own path of a -c script',
      "bash -c 'x; y' && z",
      ['0 bash: ;0/1 &&x', '1 x: ;0/2', '1 y: ;1/2', '0 z: ;0/1 &&y'],
    ],
    [
      'the own path of a heredoc fed to a shell',
      "a; bash <<'EOF'\nx | y\nEOF",
      ['0 a: ;0/2', '0 bash: ;1/2', '1 x: ;0/1 |x', '1 y: ;0/1 |y'],
    ],
    [
      'the own path of a $( )',
      'z; echo $(a; b) | c',
      [
        '0 z: ;0/2',
        '0 a: ;0/2',
        '0 b: ;1/2',
        '0 echo: ;1/2 |x',
        '0 c: ;1/2 |y',
      ],
    ],
    [
      'a function body below its declaration',
      'f() { a; b | c; }; f',
      ['0 a: ;0/2 ;0/2', '0 b: ;0/2 ;1/2 |x', '0 c: ;0/2 ;1/2 |y', '0 f: ;1/2'],
    ],
  ] as const,
  ([shape, command, expected]) =>
    test(`the path of each call shows ${shape}`, () => {
      assert.deepEqual(paths(command), expected);
    }),
);

// One line per call: its program, then for each substitution around it, innermost first,
// the statement that holds it and the length of the path down to that statement.
function substitutions(command: string): string[] {
  const seen: string[] = [];
  const walked = walkCommands(command, 'bash', '/start', (call: Call) => {
    const around: string[] = [];
    for (let at = call.substitution; at; at = at.outer) {
      const text = call.source.subarray(at.stmt.start, at.stmt.end).toString();
      around.push(`${text} @${at.path.length}`);
    }
    seen.push([call.words[0]!.text, ...around].join(' < '));
    return undefined;
  });
  assert.deepEqual(walked, { kind: 'finished' });
  return seen;
}

void test.each(
  [
    [
      'an assignment',
      'a; x=$(b | c) && d',
      ['a', 'b < x=$(b | c) @2', 'c < x=$(b | c) @2', 'd'],
    ],
    ['an argument', 'echo $(b)', ['b < echo $(b) @1', 'echo']],
    ['a redirect', 'a > $(b)', ['b < a > $(b) @1', 'a']],
    [
      'a $( ) inside a $( )',
      'x=$(echo $(b))',
      ['b < echo $(b) @1 < x=$(echo $(b)) @1', 'echo < x=$(echo $(b)) @1'],
    ],
    ['no $( )', 'a | b', ['a', 'b']],
  ] as const,
  ([shape, command, expected]) =>
    test(`the substitution of each call shows ${shape}`, () => {
      assert.deepEqual(substitutions(command), expected);
    }),
);

// #7492 step 3: a command that another runs is a call of its own, and the script it starts
// is walked, each with its machine, depth, language and folder.
void test.each(
  [
    [
      'the command of find -exec in the folder, of -execdir in none the walk knows',
      String.raw`cd /a && find . -exec git status {} \; -execdir rm {} +`,
      [
        '0:bash local /start cd /a',
        '0:bash local /a find . -exec git status {} ; -execdir rm {} +',
        '0:bash local /a git status {}',
        '0:bash local null rm {}',
      ],
    ],
    [
      'the command of xargs past its options',
      'ls | xargs -n1 -I {} cp {} /tmp',
      [
        '0:bash local /start ls',
        '0:bash local /start xargs -n1 -I {} cp {} /tmp',
        '0:bash local /start cp {} /tmp',
      ],
    ],
    [
      'env -C moves the folder of its command',
      'env -C /b git status && env -iC sub ls',
      ['0:bash local /b git status', '0:bash local /start/sub ls'],
    ],
    [
      'env -S splits its string into the words of env',
      `env -S '-C /b git status'`,
      ['0:bash local /b git status'],
    ],
    [
      "ssh's command on its host, read as bash, with the local values filled in",
      `D=x; ssh -p 22 host "cd $D && ls $E"`,
      [
        '0:bash local /start ssh -p 22 host "cd $D && ls $E"',
        '1:bash other null cd x',
        '1:bash other null ls $_',
      ],
    ],
    [
      "ssh's heredoc on its host",
      "ssh host <<'EOF'\nls\nEOF",
      ['0:bash local /start ssh host', '1:bash other null ls'],
    ],
    [
      'the shell docker run starts in a container',
      `docker run --rm -it -v /a:/a img sh -c 'ls'`,
      [
        '0:bash local /start docker run --rm -it -v /a:/a img sh -c ls',
        '1:sh other null ls',
      ],
    ],
    [
      'a fish heredoc read as bash',
      "fish <<'EOF'\nls\nEOF",
      ['0:bash local /start fish', '1:bash local /start ls'],
    ],
    [
      'eval runs its words in this shell, whose folder its cd moves',
      `eval 'cd /c' && ls`,
      [
        '0:bash local /start eval cd /c',
        '0:bash local /start cd /c',
        '0:bash local /c ls',
      ],
    ],
    [
      'an alias and an array in the place of the program',
      'alias l="ls -a"; l x; a=(git log); "${a[@]}" -1',
      [
        '0:bash local /start alias l=ls -a',
        '0:bash local /start ls -a x',
        '0:bash local /start git log -1',
      ],
    ],
  ] as const,
  ([shape, command, expected]) =>
    test(`the walk reads a command another runs: ${shape}`, () => {
      const seen: string[] = [];
      const walked = walkCommands(command, 'bash', '/start', (call: Call) => {
        seen.push(
          `${call.depth}:${call.variant} ${call.machine} ${call.cwd} ${call.words.map((word) => word.text).join(' ')}`,
        );
        return undefined;
      });
      assert.deepEqual(walked, { kind: 'finished' });
      assert.deepEqual(seen, expected);
    }),
);

test('the walk reads the script watch runs through sh -c, and each of its calls is repeated', () => {
  const seen: string[] = [];
  const walked = walkCommands(
    `cd /w && watch -n 5 'npm view x | head -1'; ls`,
    'bash',
    '/start',
    (call: Call) => {
      seen.push(
        `${call.depth}:${call.variant} ${call.cwd} ${call.repeated ? 'repeated' : 'once'} ${call.words.map((word) => word.text).join(' ')}`,
      );
      return undefined;
    },
  );
  assert.deepEqual(walked, { kind: 'finished' });
  assert.deepEqual(seen, [
    '0:bash /start once cd /w',
    '0:bash /w once watch -n 5 npm view x | head -1',
    '1:sh /w repeated npm view x',
    '1:sh /w repeated head -1',
    '0:bash /w once ls',
  ]);
});

test('a call keeps its path after the walk moves on', () => {
  const calls: Call[] = [];
  walkCommands('a; b && c', 'bash', '/start', (call) => {
    calls.push(call);
    return undefined;
  });
  assert.deepEqual(
    calls.map((call) => call.path.map((frame) => frame.kind)),
    [['list'], ['list', 'binary'], ['list', 'binary']],
  );
});

test('the walk stops at the first call the visitor returns a value for', () => {
  const seen: string[] = [];
  const walked = walkCommands('ls; rm x; pwd', 'bash', '/start', (call) => {
    seen.push(call.words[0]!.text);
    return call.words[0]!.text === 'rm' ? 'refused' : undefined;
  });
  assert.deepEqual(walked, { kind: 'stopped', value: 'refused' });
  assert.deepEqual(seen, ['ls', 'rm']);
});

test('the walk stops at an eval whose text it cannot know, with its words as written', () => {
  const walked = walkCommands(
    'eval "$x"; ls',
    'bash',
    '/start',
    () => undefined,
  );
  assert.deepEqual(walked, {
    kind: 'unwalked',
    reason: 'unknown-text',
    script: '"$x"',
  });
});

test('the walk stops at a script nested more than 4 shells deep, with its text', () => {
  const quote = (text: string) => `'${text.replaceAll("'", String.raw`'\''`)}'`;
  let command = 'git push';
  for (let level = 0; level < 5; level++) command = `bash -c ${quote(command)}`;
  const walked = walkCommands(command, 'bash', '/start', () => undefined);
  assert.deepEqual(walked, {
    kind: 'unwalked',
    reason: 'depth',
    script: 'git push',
  });
});

test('the walk stops past 4 scripts that eval makes, one in another', () => {
  const walked = walkCommands(
    'eval eval eval eval eval ls',
    'bash',
    '/start',
    () => undefined,
  );
  assert.deepEqual(walked, { kind: 'unwalked', reason: 'depth', script: 'ls' });
});

void test.each(
  [
    ['a syntax error', 'echo $(date', 'bash', 'echo $(date', 'bash'],
    ['a zsh feature in bash', 'echo ${(f)x}', 'bash', 'echo ${(f)x}', 'bash'],
    ['a bash feature in zsh', 'echo ${!x}', 'zsh', 'echo ${!x}', 'zsh'],
    [
      'an array in POSIX sh, inside an sh -c',
      `ls && sh -c 'echo \${a[0]}'`,
      'bash',
      'echo ${a[0]}',
      'sh',
    ],
    [
      'a heredoc fed to zsh that does not parse',
      "zsh <<'EOF'\necho \"open\nEOF",
      'bash',
      'echo "open\n',
      'zsh',
    ],
  ] as const,
  ([shape, command, variant, unreadable, language]) =>
    test(`the walk reports the script it cannot read: ${shape}`, () => {
      const walked = walkCommands(command, variant, '/start', () => undefined);
      assert.ok(walked.kind === 'unreadable');
      assert.equal(walked.command, unreadable);
      assert.equal(walked.variant, language);
    }),
);

test('parseCommand returns the tree with the source its byte offsets index', () => {
  const parsed = parseCommand('echo ✓ && ls', 'bash');
  assert.ok(parsed.kind === 'parsed');
  const [stmt] = parsed.file.stmts;
  assert.ok(stmt?.cmd?.type === 'BinaryCmd' && stmt.cmd.y);
  const ls = stmt.cmd.y;
  assert.equal(parsed.source.subarray(ls.start, ls.end).toString(), 'ls');
});

void test.each(
  [
    [
      'a syntax error, at its line and column from 1',
      'ls\n  echo $(date',
      'syntax',
      'line 2:8: reached EOF without matching `$(` with `)`',
    ],
    [
      'a feature of another language',
      'echo ${(f)x}',
      'syntax',
      'line 1:6: parameter expansion flags are a zsh feature; tried parsing as bash',
    ],
    // mvdan/sh recurses once per level and overflows the stack inside sh-syntax's Go runtime.
    [
      'a failure of the parser on 3,000 nested subshells',
      `${'( '.repeat(3000)}true${' )'.repeat(3000)}`,
      'failure',
      'RangeError: Maximum call stack size exceeded',
    ],
  ] as const,
  ([shape, command, cause, message]) =>
    test(`parseCommand reports why it cannot read ${shape}`, () => {
      const parsed = parseCommand(command, 'bash');
      assert.ok(parsed.kind === 'unreadable');
      assert.equal(parsed.cause, cause);
      assert.equal(parsed.message, message);
    }),
);

// Where the overflow lands depends on how deep the stack already is: inside the Go
// runtime's allocator it leaves the runtime broken for the parses after it. Every 61st
// depth makes about 150 overflows, of which a few land there on every run.
test('a failure of the parser leaves the next parse readable, wherever the stack overflows', () => {
  const deep = `${'( '.repeat(3000)}true${' )'.repeat(3000)}`;
  const at = (depth: number, act: () => void): void => {
    if (depth === 0) act();
    else at(depth - 1, act);
  };
  const later: string[] = [];
  for (let depth = 0; depth < 9000; depth += 61) {
    try {
      at(depth, () => parseCommand(deep, 'bash'));
    } catch {
      break;
    }
    const parsed = parseCommand('ls', 'bash');
    later.push(parsed.kind === 'parsed' ? parsed.kind : parsed.message);
  }
  assert.ok(later.length >= 100, `${later.length} overflows`);
  assert.deepEqual(
    later.filter((result) => result !== 'parsed'),
    [],
  );
});

// A long option with no value does not end the options: bash and zsh read on to -c.
void test.each(
  [
    ['bash --norc', 'bash', 'bash'],
    ['bash --login', 'bash', 'bash'],
    ['bash --noprofile', 'bash', 'bash'],
    ['bash --posix', 'bash', 'bash'],
    ['bash --noediting', 'bash', 'bash'],
    ['bash --rcfile ~/.rc', 'bash', 'bash'],
    ['bash --init-file ~/.rc', 'bash', 'bash'],
    ['bash -O extglob', 'bash', 'bash'],
    ['bash +O extglob', 'bash', 'bash'],
    ['zsh --no-rcs', 'zsh', 'zsh'],
    ['zsh --emulate sh', 'zsh', 'zsh'],
    ['zsh +-sh-word-split', 'zsh', 'zsh'],
  ] as const,
  ([shell, variant]) =>
    test(`the walk reads the -c script of ${shell} -c`, () => {
      assert.deepEqual(facts(`${shell} -c 'cd /a && ls'`).slice(1), [
        `1:${variant} /start shown cd /a`,
        `1:${variant} /a shown ls`,
      ]);
    }),
);

void test.each(
  [
    ['dash', 'sh'],
    ['ash', 'sh'],
    ['/bin/ksh', 'ksh'],
    ['mksh', 'ksh'],
  ] as const,
  ([shell, variant]) =>
    test(`the walk reads a ${shell} -c script as ${variant}`, () => {
      assert.deepEqual(facts(`${shell} -c 'ls'`).slice(1), [
        `1:${variant} /start shown ls`,
      ]);
    }),
);

void test.each(
  [
    [
      'a heredoc to bash -s, whose operands are parameters',
      "bash -s one two <<'EOF'\nls\nEOF",
      ['0:bash /start shown bash -s one two', '1:bash /start shown ls'],
    ],
    [
      'no script after --, where -c is a script file',
      `bash -- -c 'ls'`,
      ['0:bash /start shown bash -- -c ls'],
    ],
    [
      'a heredoc piped from cat into bash',
      "cat <<'EOF' | bash\ncd /a\nls\nEOF",
      [
        '0:bash /start filtered cat',
        '0:bash /start shown bash',
        '1:bash /start shown cd /a',
        '1:bash /a shown ls',
      ],
    ],
    [
      'echo piped into sh, read as POSIX',
      `echo 'cd /a && ls' | sh`,
      [
        '0:bash /start filtered echo cd /a && ls',
        '0:bash /start shown sh',
        '1:sh /start shown cd /a',
        '1:sh /a shown ls',
      ],
    ],
    [
      'printf of lines piped into bash -s',
      String.raw`printf '%s\n' 'cd /a' ls | bash -s x`,
      [
        String.raw`0:bash /start filtered printf %s\n cd /a ls`,
        '0:bash /start shown bash -s x',
        '1:bash /start shown cd /a',
        '1:bash /a shown ls',
      ],
    ],
    [
      'a printf format with escapes piped into zsh',
      String.raw`printf 'cd /a\nls\n' | zsh`,
      [
        String.raw`0:bash /start filtered printf cd /a\nls\n`,
        '0:bash /start shown zsh',
        '1:zsh /start shown cd /a',
        '1:zsh /a shown ls',
      ],
    ],
    [
      'no script from a file, an echo option or a script operand',
      'cat run.sh | bash; echo -e ls | bash; echo ls | bash run.sh',
      [
        '0:bash /start filtered cat run.sh',
        '0:bash /start shown bash',
        '0:bash /start filtered echo -e ls',
        '0:bash /start shown bash',
        '0:bash /start filtered echo ls',
        '0:bash /start shown bash run.sh',
      ],
    ],
    [
      'a here-string on the shell, which replaces the pipe',
      `echo ls | bash <<< 'pwd'`,
      [
        '0:bash /start filtered echo ls',
        '0:bash /start shown bash',
        '1:bash /start shown pwd',
      ],
    ],
    [
      'pushd and popd leaving the folder unknown',
      'pushd /a; ls; cd /b; popd; ls',
      [
        '0:bash /start shown pushd /a',
        '0:bash null shown ls',
        '0:bash null shown cd /b',
        '0:bash /b shown popd',
        '0:bash null shown ls',
      ],
    ],
    [
      'a call of a function that changes the folder leaving it unknown',
      'up() { cd ..; }; go() { up; }; keep() { ls; }; keep; pwd; go; pwd',
      [
        '0:bash /start shown cd ..',
        '0:bash /start shown up',
        '0:bash /start shown ls',
        '0:bash /start shown keep',
        '0:bash /start shown pwd',
        '0:bash /start shown go',
        '0:bash null shown pwd',
      ],
    ],
    [
      "the ANSI-C escapes of $'…' decoded as bash does",
      String.raw`echo $'\x41\101é\U0001F600[\e\c[\a\v\'\"\?\\\z]' $'a\0b'`,
      ['0:bash /start shown echo AAé😀[\x1b\x1b\x07\v\'"?\\\\z] a'],
    ],
  ] as const,
  ([shape, command, expected]) =>
    test(`the walk reports ${shape}`, () => {
      assert.deepEqual(facts(command), expected);
    }),
);
