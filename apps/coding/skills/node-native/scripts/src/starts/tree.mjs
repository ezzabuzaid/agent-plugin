// A JSON or YAML text as plain data, with the line of each value. JSON.parse says whether a
// text is JSON and what it holds; JSON is also YAML 1.2, so `yaml` gives the lines of both.
import {
  LineCounter,
  Scalar,
  isAlias,
  isMap,
  isScalar,
  isSeq,
  parseDocument,
} from 'yaml';

/** A text that is not in its language, with the line its parser names. */
export class UnreadableText extends Error {
  constructor(message, line, options) {
    super(message, options);
    this.line = line;
  }
}

/**
 * @param {unknown} value
 * @returns {value is Record<string, any>}
 */
export const isRecord = (value) =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Makes the function that refuses a value of one file: it gives the `unread` row of that value, with
 * its line and, below the root, the value as written.
 */
export const refuser =
  ({ unread }, { file, form, tree }) =>
  (path, reason, name) =>
    unread({
      file,
      form,
      ...(name !== undefined && { name }),
      line: tree.line(path),
      ...(path.length > 0 && { command: tree.source(path) }),
      reason,
    });

export class Tree {
  #document;
  #lines = new LineCounter();
  #text;

  constructor(text) {
    this.#text = text;
    this.#document = parseDocument(text, {
      lineCounter: this.#lines,
      merge: true,
      uniqueKeys: false,
    });
  }

  static json(text) {
    let data;
    try {
      data = JSON.parse(text);
    } catch (error) {
      throw new UnreadableText(`not JSON: ${error.message}`, 1, {
        cause: error,
      });
    }
    return { data, tree: new Tree(text) };
  }

  static yaml(text) {
    const tree = new Tree(text);
    const [error] = tree.#document.errors;
    if (error)
      throw new UnreadableText(
        `not YAML: ${error.message.split('\n')[0]}`,
        error.linePos?.[0].line ?? 1,
        { cause: error },
      );
    try {
      return { data: tree.#document.toJS(), tree };
    } catch (cause) {
      // An alias with no anchor, or aliases that expand past yaml's limit.
      if (cause instanceof ReferenceError)
        throw new UnreadableText(`not YAML: ${cause.message}`, 1, { cause });
      throw cause;
    }
  }

  #resolve(node) {
    return isAlias(node) ? node.resolve(this.#document) : node;
  }

  // The pair of a key in a map: its own, or the one that a merge key (`<<: *base`) brings in.
  #pair(map, key) {
    const keyed = map.items.filter((item) => isScalar(item.key));
    const own = keyed.findLast(
      (item) => String(item.key.value) === String(key),
    );
    if (own) return own;
    return keyed
      .filter((item) => item.key.source === '<<')
      .map((item) => this.#resolve(item.value))
      .flatMap((merged) => (isSeq(merged) ? merged.items : [merged]))
      .map((item) => this.#resolve(item))
      .filter((item) => isMap(item))
      .map((item) => this.#pair(item, key))
      .find((pair) => pair !== undefined);
  }

  // The node at a path of keys and indexes, and the line it starts on: the line of its key in a
  // map.
  #find(path) {
    let node = this.#document.contents;
    let line = 1;
    for (const key of path) {
      const parent = this.#resolve(node);
      if (isMap(parent)) {
        const pair = this.#pair(parent, key);
        if (!pair) return { node: null, line };
        line = this.#startLine(pair.key) ?? line;
        node = pair.value;
      } else if (isSeq(parent)) {
        node = parent.items[key];
        line = this.#startLine(node) ?? line;
      } else return { node: null, line };
    }
    return { node, line };
  }

  #startLine(node) {
    const start = node?.range?.[0];
    return start === undefined ? undefined : this.#lines.linePos(start).line;
  }

  line(path) {
    return this.#find(path).line;
  }

  // The line of each line of a string: a literal block (`|`) keeps the lines of the file, below
  // its header. Any other string is on the line it starts on.
  mapLines(path) {
    const { node, line } = this.#find(path);
    if (isScalar(node) && node.type === Scalar.BLOCK_LITERAL) {
      const header = this.#startLine(node) ?? line;
      return (index) => header + 1 + index;
    }
    return () => line;
  }

  // The value as the file writes it.
  source(path) {
    const { node } = this.#find(path);
    const range = node?.range;
    return range ? this.#text.slice(range[0], range[1]).trimEnd() : '';
  }
}
