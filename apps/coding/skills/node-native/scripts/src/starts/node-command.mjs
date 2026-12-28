// Reads the words after `node`, and a NODE_OPTIONS value, by Node's own rules
// (src/node_options-inl.h, OptionsParser::Parse; src/node_options.cc, ParseNodeOptionsEnvVar).

// The one word that Node takes for a command and not for a file (src/node.cc, StartExecution; no
// other word is one on Node 26.15.1: `debug`, `test`, `run`, `repl` and `sea` are files).
const INSPECT = 'inspect';
const PROF_PROCESS = '--prof-process';

// The surface ids of the options that say what Node runs in place of an entry file, the
// strongest first: those that win over the command `inspect`, and those that it wins over.
/** @type {[string, string[]][]} */
const MODES_OVER_INSPECT = [
  ['info', ['--version', '--v8-options', '--completion-bash', PROF_PROCESS]],
  ['sea', ['--build-sea', '--experimental-sea-config']],
  ['run', ['--run']],
];
/** @type {[string, string[]][]} */
const MODES = [
  ['info', ['--help']],
  ['test', ['--test']],
  ['print', ['--print']],
  ['eval', ['--eval']],
];

const isOption = (text) => text.length > 1 && text.startsWith('-');

const NEGATION = '--no-';
const isNegation = (flag) => flag.startsWith(NEGATION);

function findOpposite(flag, flags) {
  if (!isNegation(flag)) return flags.get(`${NEGATION}${flag.slice(2)}`);
  const positive = `--${flag.slice(NEGATION.length)}`;
  return isNegation(positive) ? undefined : flags.get(positive);
}

// The flag that Node takes a spelling for: an underscore reads as a dash, an alias as its flag, and
// `--no-<flag>` as the opposite of `--<flag>`, which a flag that needs a value does not have. Node
// documents some flags in their `--no-` form only, so `--warnings` is the opposite of
// `--no-warnings`. `negated` says that the command asks for the opposite of what `id` names.
function resolveFlag(spelling, flags) {
  if (!spelling.startsWith('--')) return flags.get(spelling);
  const flag = `--${spelling.slice(2).replaceAll('_', '-')}`;
  const direct = flags.get(flag);
  const opposite = direct ? undefined : findOpposite(flag, flags);
  const known = direct ?? (opposite?.value === true ? undefined : opposite);
  if (!known) return undefined;
  return {
    id: known.id,
    value: direct?.value,
    negated: isNegation(flag) !== isNegation(known.id.slice('cli:'.length)),
  };
}

// The one word that Node reads as two flags (src/node_options.cc,
// AddAlias("-pe", { "--print", "--eval" })): the code is the value of the second.
const PRINT_EVAL = '-pe';

// The options at the front of `words`, and the words from the first that is no option on. A flag
// that needs a value takes `=value` or the next word, which Node refuses when it looks like an
// option; `value` is null then, and where no word follows. A flag whose value is optional takes
// `=value` only. `unsure` is the word after a flag of which the snapshot does not say whether it
// takes the next word. `--prof-process` ends the options: Node reads it as `--prof-process --`.
export function readOptions(words, flags, from) {
  const found = [];
  /** @type {string | undefined} */
  let unsure;
  let at = 0;
  while (at < words.length && isOption(words[at].text)) {
    const { text } = words[at++];
    if (text === '--') break;
    if (text === PROF_PROCESS) {
      found.push({
        flag: text,
        id: resolveFlag(text, flags)?.id ?? null,
        from,
      });
      break;
    }
    const equals = text.startsWith('--') ? text.indexOf('=') : -1;
    const flag = equals === -1 ? text : text.slice(0, equals);
    const isPair = flag === PRINT_EVAL;
    if (isPair)
      found.push({ flag, id: resolveFlag('--print', flags)?.id ?? null, from });
    const known = resolveFlag(isPair ? '--eval' : flag, flags);
    const option = {
      flag,
      id: known?.id ?? null,
      ...(known?.negated && { negated: true }),
    };
    const next = words[at];
    if (equals !== -1) option.value = text.slice(equals + 1);
    else if (known?.value === 'unknown' && next && !isOption(next.text))
      unsure = next.text;
    else if (known?.value === true) {
      option.value = next && !isOption(next.text) ? next.text : null;
      if (option.value !== null) at++;
    }
    found.push({ ...option, from });
  }
  return { options: found, rest: words.slice(at), unsure };
}

// What the words after `node inspect` start (lib/internal/debugger/inspect.js,
// parseInteractiveArgs): its own `--port=<port>` first, then the flags of the process it debugs
// and the entry. There is no entry when it joins a process (`<host>:<port>`, `-p <pid>`), prints
// its help, or runs `--probe`, whose options are its own.
function readInspected(words, flags) {
  const own = /^--port=\d+$/.test(words[0]?.text ?? '')
    ? words.slice(1)
    : words;
  const { options, rest, unsure } = readOptions(own, flags, 'command');
  const [entry, ...after] = rest.map(({ text }) => text);
  const hasEntrylessFlag = options.some(({ flag }) =>
    ['-p', '-h', '--help', '--probe'].includes(flag),
  );
  if (
    entry === undefined ||
    hasEntrylessFlag ||
    /^[^:]+:\d+$/.test(words[0].text)
  )
    return {
      options: [],
      target: { mode: INSPECT },
      arguments: words.map(({ text }) => text),
    };
  return {
    options,
    unsure,
    target: { mode: INSPECT, entry },
    arguments: after,
  };
}

// What the words after `node` start: `entry`, the file, or `mode` when there is none, and both for
// `inspect`. `fed` says whether the command line gives Node a stdin.
export function readNodeCommand(words, flags, fed) {
  const { options, rest, unsure } = readOptions(words, flags, 'command');
  const read = { options, unsure };
  const ids = new Set(
    options
      .filter(({ negated }) => !negated)
      .map(({ flag, id }) => id ?? `cli:${flag}`),
  );
  const has = (spelling) => ids.has(`cli:${spelling}`);
  const findMode = (modes) =>
    modes.find(([, spellings]) => spellings.some(has))?.[0];
  const texts = rest.map(({ text }) => text);
  const strongest = findMode(MODES_OVER_INSPECT);
  if (!strongest && texts[0] === INSPECT) {
    const inspected = readInspected(rest.slice(1), flags);
    return { ...inspected, options: [...options, ...inspected.options] };
  }
  const mode = strongest ?? findMode(MODES);
  if (mode) return { ...read, target: { mode }, arguments: texts };
  const [entry, ...after] = texts;
  // Without an entry, `--interactive` starts the REPL also on a stdin that is no terminal.
  const idle = has('--interactive') ? 'repl' : null;
  if (entry === undefined)
    return {
      ...read,
      target: { mode: idle ?? (fed ? 'stdin' : 'repl') },
      arguments: [],
    };
  if (entry === '-')
    return { ...read, target: { mode: idle ?? 'stdin' }, arguments: after };
  return { ...read, target: { entry }, arguments: after };
}

// The words of a NODE_OPTIONS value: only a space splits, a double quote groups, and a backslash
// escapes inside the quotes. It is not shell syntax, so no shell parser reads it. `pieces` is the
// value in order: `{ text, unknown }`, where an unknown piece is an expansion as written. A word
// that holds one is unknown.
function splitNodeOptions(pieces) {
  const words = [];
  let quoted = false;
  let open = false;
  const add = (text, unknown) => {
    if (!open) words.push({ text: '', unknown: false });
    open = true;
    const word = words.at(-1);
    word.text += text;
    word.unknown ||= unknown;
  };
  const symbols = pieces.flatMap(({ text, unknown }) =>
    unknown
      ? [{ text, unknown }]
      : Array.from(text, (char) => ({ text: char })),
  );
  for (let at = 0; at < symbols.length; at++) {
    const { text, unknown = false } = symbols[at];
    if (unknown) add(text, true);
    else if (text === '\\' && quoted) {
      if (++at === symbols.length)
        return { error: 'NODE_OPTIONS ends in an escape' };
      add(symbols[at].text, symbols[at].unknown ?? false);
    } else if (text === ' ' && !quoted) open = false;
    else if (text === '"') quoted = !quoted;
    else add(text, false);
  }
  if (quoted) return { error: 'NODE_OPTIONS has a quote that does not end' };
  return { words };
}

// The options of a NODE_OPTIONS value, given in `pieces`, and its unknown words. An unknown word
// may be any number of flags, so the options go on after it; a word behind it that is no option may
// be the value of a flag in it, and is unknown too.
export function readNodeOptions(pieces, flags) {
  const { words, error } = splitNodeOptions(pieces);
  if (!words) return { options: [], unknown: [], error };
  const options = [];
  const unknown = [];
  let rest = words;
  let isBehind = false;
  while (rest.length > 0) {
    const [first] = rest;
    if (first.unknown || (isBehind && !isOption(first.text))) {
      unknown.push(first.text);
      rest = rest.slice(1);
      isBehind = true;
      continue;
    }
    const next = rest.findIndex((word) => word.unknown);
    const known = next === -1 ? rest : rest.slice(0, next);
    const read = readOptions(known, flags, 'NODE_OPTIONS');
    options.push(...read.options);
    if (read.rest.length > 0)
      return {
        options,
        unknown,
        error: `NODE_OPTIONS holds ${read.rest[0].text}, which is no option`,
      };
    rest = next === -1 ? [] : rest.slice(next);
  }
  return { options, unknown };
}
