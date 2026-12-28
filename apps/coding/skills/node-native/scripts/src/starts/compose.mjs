// The services of a compose file.
import { argvText } from './commands.mjs';
import { Tree, isRecord } from './tree.mjs';

const form = 'compose';
// `$$` is a dollar sign; `$NAME` and `${NAME…}` are values of the environment Compose runs in.
const INTERPOLATION = /\$([${a-z_])/gi;

function interpolate(text) {
  let unknown = false;
  const value = text.replace(INTERPOLATION, (match, next) => {
    if (next === '$') return '$';
    unknown = true;
    return match;
  });
  return { text: value, unknown };
}

const isScalarValue = (value) =>
  ['string', 'number', 'boolean'].includes(typeof value);

export async function composeRows(context, file, text) {
  const { reader, unread } = context;
  const { data, tree } = Tree.yaml(text);
  const rows = [];
  const refuse = (path, reason, name) =>
    rows.push(
      unread({
        file,
        form,
        ...(name !== undefined && { name }),
        line: tree.line(path),
        ...(path.length > 0 && { command: tree.source(path) }),
        reason,
      }),
    );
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
        words = await splitString(reader, value);
        reason = `\`${key}\` is more than words, and Compose runs no shell`;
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

    const source = argvText({
      words: parts.flatMap(({ words }) => words),
      line: parts[0].line,
      written: parts.map(({ written }) => written).join('\n'),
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

async function splitString(reader, text) {
  try {
    return await reader.splitWords(text);
  } catch (error) {
    if (error.name === 'ShellSyntaxError') return null;
    throw error;
  }
}

// A map (`A: 1`) or a list (`- A=1`). A name with no value takes the value of the environment
// Compose runs in.
function readEnvironment(environment, refuse) {
  if (environment === undefined || environment === null) return [];
  const entry = (name, value) => {
    if (value === null || value === undefined)
      return [{ name, value: null, from: 'service' }];
    const { text, unknown } = interpolate(String(value));
    return [{ name, value: unknown ? null : text, from: 'service' }];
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
