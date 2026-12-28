// The services of a compose file.
import { ShellSyntaxError } from '@zukhruf/shell';

import { argvText } from './commands.mjs';
import { Tree, UnreadableText, isRecord, refuser } from './tree.mjs';

const form = 'compose';
// `$$` is a dollar sign; `$NAME` and `${NAME…}` are values of the environment Compose runs in.
const VARIABLE = /\$(?:\{\w*|[a-z_]\w*)/gi;
const INTERPOLATION = new RegExp(`\\$\\$|${VARIABLE.source}`, 'gi');

// The text that the command gets, and the variables that Compose fills in there, as `$NAME` or
// `${NAME`.
function interpolate(text) {
  const filled = [];
  const value = text.replace(INTERPOLATION, (match) => {
    if (match === '$$') return '$';
    filled.push(match);
    return match;
  });
  return { text: value, filled };
}

const isScalarValue = (value) =>
  ['string', 'number', 'boolean'].includes(typeof value);

export async function composeRows(context, file, text) {
  const { reader } = context;
  const { data, tree } = Tree.yaml(text);
  const rows = [];
  const refusal = refuser(context, { file, form, tree });
  const refuse = (path, reason, name) => rows.push(refusal(path, reason, name));
  if (!isRecord(data)) {
    refuse([], 'the file is not a map');
    return rows;
  }
  const { services } = data;
  if (services === undefined || services === null) return rows;
  if (!isRecord(services)) {
    refuse(['services'], '`services` is not a map');
    return rows;
  }

  for (const [name, service] of Object.entries(services)) {
    const at = ['services', name];
    if (service === null) continue;
    if (!isRecord(service)) {
      refuse(at, 'the service is not a map', name);
      continue;
    }

    const parts = [];
    let readable = true;
    for (const key of ['entrypoint', 'command']) {
      const value = service[key];
      const path = [...at, key];
      if (value === undefined || value === null) continue;
      /** @type {string[] | null} */
      let words = null;
      let reason = `\`${key}\` is not a string or a list of strings`;
      if (typeof value === 'string') {
        reason = `\`${key}\` is more than words, and Compose runs no shell`;
        try {
          words = await reader.splitWords(value);
        } catch (error) {
          if (error instanceof UnreadableText) reason = error.message;
          else if (!(error instanceof ShellSyntaxError)) throw error;
        }
      } else if (Array.isArray(value) && value.every(isScalarValue))
        words = value.map(String);
      if (words === null) {
        refuse(path, reason, name);
        readable = false;
      } else if (words.length > 0)
        parts.push({
          words: words.map(interpolate),
          line: tree.line(path),
          written: typeof value === 'string' ? value.trim() : tree.source(path),
        });
    }
    if (!readable || parts.length === 0) continue;

    const words = parts.flatMap((part) => part.words);
    const filled = new Set(words.flatMap((word) => word.filled));
    const source = argvText({
      words: words.map((word) => word.text),
      line: parts[0].line,
      written: parts.map(({ written }) => written).join('\n'),
      // An escaped `$$NAME` beside a `$NAME` of the same command counts as filled in too.
      isGiven: (text) =>
        !(text.match(VARIABLE) ?? []).some((name) => filled.has(name)),
    });
    rows.push(
      ...(await reader.rows(source, {
        common: { file, form, name },
        env: readEnvironment(service.environment, (path, reason) =>
          refuse([...at, 'environment', ...path], reason, name),
        ),
        envFiles: readEnvFiles(service.env_file, () =>
          refuse([...at, 'env_file'], '`env_file` names no file', name),
        ),
      })),
    );
  }
  return rows;
}

// A map (`A: 1`) or a list (`- A=1`). A name with no value takes the value of the environment
// Compose runs in.
function readEnvironment(environment, refuse) {
  if (environment === undefined || environment === null) return [];
  const entry = (name, value) => {
    if (value === null || value === undefined)
      return [{ name, value: null, from: 'service' }];
    const { text, filled } = interpolate(String(value));
    return [{ name, value: filled.length > 0 ? null : text, from: 'service' }];
  };
  if (Array.isArray(environment))
    return environment.flatMap((item, index) => {
      if (typeof item !== 'string') {
        refuse([index], 'the variable is not a string');
        return [];
      }
      const equals = item.indexOf('=');
      return equals === -1
        ? entry(item, null)
        : entry(item.slice(0, equals), item.slice(equals + 1));
    });
  if (!isRecord(environment)) {
    refuse([], '`environment` is not a map or a list');
    return [];
  }
  return Object.entries(environment).flatMap(([name, value]) => {
    if (value === null || isScalarValue(value)) return entry(name, value);
    refuse([name], 'the value of the variable is not a string');
    return [];
  });
}

// One path, or a list of paths and `{ path }` maps.
function readEnvFiles(envFile, refuse) {
  if (envFile === undefined || envFile === null) return [];
  return [envFile].flat().flatMap((item) => {
    const path = isRecord(item) ? item.path : item;
    if (typeof path === 'string') return [path];
    refuse();
    return [];
  });
}
