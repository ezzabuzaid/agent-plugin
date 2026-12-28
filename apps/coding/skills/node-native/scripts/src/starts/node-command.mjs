// Reads the words after `node`, and a NODE_OPTIONS value, by Node's own rules
// (src/node_options-inl.h, OptionsParser::Parse; src/node_options.cc, ParseNodeOptionsEnvVar).

// The surface ids of the options that say what Node runs in place of an entry file, the
// strongest first.
/** @type {[string, string[]][]} */
const MODES = [
  ['info', ['--version', '--help', '--v8-options', '--completion-bash']],
  ['sea', ['--build-sea', '--experimental-sea-config']],
  ['test', ['--test']],
  ['run', ['--run']],
  ['print', ['--print']],
  ['eval', ['--eval']],
  ['repl', ['--interactive']],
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
// takes the next word.
export function readOptions(words, flags, from) {
  const found = [];
  /** @type {string | undefined} */
  let unsure;
  let at = 0;
  while (at < words.length && isOption(words[at].text)) {
    const { text } = words[at++];
    if (text === '--') break;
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

// What the words after `node` start: `entry`, the file, or `mode` when there is none. `fed` says
// whether the command line gives Node a stdin.
export function readNodeCommand(words, flags, fed) {
  const { options, rest, unsure } = readOptions(words, flags, 'command');
  const read = { options, unsure };
  const ids = new Set(
    options
      .filter(({ negated }) => !negated)
      .map(({ flag, id }) => id ?? `cli:${flag}`),
  );
  const mode = MODES.find(([, spellings]) =>
    spellings.some((spelling) => ids.has(`cli:${spelling}`)),
  )?.[0];
  const texts = rest.map(({ text }) => text);
  if (mode) return { ...read, target: { mode }, arguments: texts };
  const [entry, ...after] = texts;
  if (entry === undefined)
    return { ...read, target: { mode: fed ? 'stdin' : 'repl' }, arguments: [] };
  if (entry === '-')
    return { ...read, target: { mode: 'stdin' }, arguments: after };
  return { ...read, target: { entry }, arguments: after };
}

// The words of a NODE_OPTIONS value: only a space splits, a double quote groups, and a backslash
// escapes inside the quotes. It is not shell syntax, so no shell parser reads it.
export function splitNodeOptions(value) {
  const words = [];
  let quoted = false;
  let open = false;
  for (let at = 0; at < value.length; at++) {
    let char = value[at];
    if (char === '\\' && quoted) {
      if (++at === value.length)
        return { error: 'NODE_OPTIONS ends in an escape' };
      char = value[at];
    } else if (char === ' ' && !quoted) {
      open = false;
      continue;
    } else if (char === '"') {
      quoted = !quoted;
      continue;
    }
    if (open) words.push(words.pop() + char);
    else words.push(char);
    open = true;
  }
  if (quoted) return { error: 'NODE_OPTIONS has a quote that does not end' };
  return { words };
}
