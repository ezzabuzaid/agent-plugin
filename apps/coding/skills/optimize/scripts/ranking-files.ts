import { readFile } from 'node:fs/promises';
import { basename, extname } from 'node:path';

import {
  BeirQrels,
  JsonQrels,
  Qrels,
  type QrelsFormat,
  Run,
  type RunFormat,
  TrecQrels,
  TrecRun,
} from '@zukhruf/evals/ranking';
import { isErrno } from '@zukhruf/fs';

import { RefusedError } from './format.ts';

/**
 * The keys of the fields of the JSON Lines files, by role: a grades line holds
 * a query, a document and its grade; a run line holds a query and its list of
 * documents, each with a document and a score.
 */
export type Fields = {
  readonly 'grades.query': string;
  readonly 'grades.doc': string;
  readonly 'grades.grade': string;
  readonly 'run.query': string;
  readonly 'run.list': string;
  readonly 'run.doc': string;
  readonly 'run.score': string;
};

export const defaultFields: Fields = {
  'grades.query': 'query',
  'grades.doc': 'ref',
  'grades.grade': 'grade',
  'run.query': 'query',
  'run.list': 'top',
  'run.doc': 'ref',
  'run.score': 'score',
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

type Row = { readonly line: number; readonly fields: Record<string, unknown> };

function* rows(text: string): Generator<Row> {
  for (const [index, source] of text.split('\n').entries()) {
    if (source.trim() === '') continue;
    const line = index + 1;
    let value: unknown;
    try {
      value = JSON.parse(source);
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
      throw new SyntaxError(`Line ${line} is not JSON: ${error.message}`, {
        cause: error,
      });
    }
    if (!isRecord(value)) {
      throw new TypeError(`Line ${line} is not a JSON object`);
    }
    yield { line, fields: value };
  }
}

/** A query or document id: a string, or a number as JSON writes an id. */
function id(fields: Record<string, unknown>, key: string, line: number) {
  const value = fields[key];
  if (typeof value === 'string' && value !== '') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  throw new TypeError(
    `Line ${line}: "${key}" is a string or a number, not ${JSON.stringify(value)}`,
  );
}

/** Grades as JSON Lines, a `{ query, doc, grade }` line for each judged pair, under the keys of `fields`. */
class JsonLinesGrades implements Pick<QrelsFormat, 'parse'> {
  readonly #fields: Fields;

  constructor(fields: Fields) {
    this.#fields = fields;
  }

  parse(text: string): Qrels {
    const {
      'grades.query': query,
      'grades.doc': doc,
      'grades.grade': grade,
    } = this.#fields;
    const grades = new Map<string, Map<string, number>>();
    for (const { line, fields } of rows(text)) {
      const document = id(fields, doc, line);
      const value = fields[grade];
      // trec_eval, pytrec_eval and ranx read a grade as a whole number.
      if (typeof value !== 'number' || !Number.isInteger(value)) {
        throw new TypeError(
          `Line ${line}: "${grade}" is a whole number, not ${JSON.stringify(value)}`,
        );
      }
      const judged = grades.getOrInsertComputed(
        id(fields, query, line),
        () => new Map(),
      );
      // pytrec_eval refuses a pair graded twice.
      if (judged.has(document)) {
        throw new RangeError(
          `Line ${line} grades the document "${document}" of its query a second time`,
        );
      }
      judged.set(document, value);
    }
    if (grades.size === 0) throw new RangeError('The file holds no grade');
    return new Qrels(grades);
  }
}

/** A run as JSON Lines, a `{ query, list: [{ doc, score }] }` line for each query, under the keys of `fields`. */
class JsonLinesRun implements Pick<RunFormat, 'parse'> {
  readonly #fields: Fields;

  constructor(fields: Fields) {
    this.#fields = fields;
  }

  parse(text: string, { name }: { readonly name: string }): Run {
    const {
      'run.query': query,
      'run.list': list,
      'run.doc': doc,
      'run.score': score,
    } = this.#fields;
    const documents = new Map<string, { id: string; score: number }[]>();
    for (const { line, fields } of rows(text)) {
      const queryId = id(fields, query, line);
      if (documents.has(queryId)) {
        throw new RangeError(
          `Line ${line} lists the query "${queryId}" a second time`,
        );
      }
      const ranked = fields[list];
      if (!Array.isArray(ranked)) {
        throw new TypeError(
          `Line ${line}: "${list}" is a list of { "${doc}", "${score}" }, not ${JSON.stringify(ranked)}`,
        );
      }
      documents.set(
        queryId,
        ranked.map((entry: unknown) => {
          if (!isRecord(entry)) {
            throw new TypeError(
              `Line ${line}: an entry of "${list}" is an object, not ${JSON.stringify(entry)}`,
            );
          }
          const value = entry[score];
          if (typeof value !== 'number') {
            throw new TypeError(
              `Line ${line}: "${score}" is a number, not ${JSON.stringify(value)}`,
            );
          }
          return { id: id(entry, doc, line), score: value };
        }),
      );
    }
    return new Run(documents, { name });
  }
}

const malformed = (
  error: unknown,
): error is RangeError | TypeError | SyntaxError =>
  error instanceof RangeError ||
  error instanceof TypeError ||
  error instanceof SyntaxError;

async function text(path: string): Promise<string> {
  try {
    return await readFile(path, 'utf8');
  } catch (error) {
    if (!isErrno(error, 'ENOENT')) throw error;
    throw new RefusedError(`No file at ${path}.`, { cause: error });
  }
}

/**
 * The grades of `path`, read by its extension: `.jsonl` JSON Lines under the
 * keys of `fields`, `.json` ranx's qrels JSON, `.tsv` BEIR's qrels TSV, any
 * other TREC qrels lines.
 */
export async function readQrels(path: string, fields: Fields): Promise<Qrels> {
  const format: Pick<QrelsFormat, 'parse'> =
    {
      '.jsonl': new JsonLinesGrades(fields),
      '.json': new JsonQrels(),
      '.tsv': new BeirQrels(),
    }[extname(path)] ?? new TrecQrels();
  const read = await text(path);
  try {
    return format.parse(read);
  } catch (error) {
    if (!malformed(error)) throw error;
    throw new RefusedError(`${path}: ${error.message}`, { cause: error });
  }
}

/** A run argument: `NAME=PATH`, or a PATH whose name is its file name without the extension. */
export function runArgument(argument: string): {
  readonly name: string;
  readonly path: string;
} {
  const at = argument.indexOf('=');
  if (at > 0) {
    return { name: argument.slice(0, at), path: argument.slice(at + 1) };
  }
  return { name: basename(argument, extname(argument)), path: argument };
}

/**
 * The run of `path` under `name`, read by its extension: `.jsonl` JSON Lines
 * under the keys of `fields`, any other TREC run lines, whose name column
 * must be `name`.
 */
export async function readRun(
  { name, path }: { readonly name: string; readonly path: string },
  fields: Fields,
): Promise<Run> {
  const format: Pick<RunFormat, 'parse'> =
    extname(path) === '.jsonl' ? new JsonLinesRun(fields) : new TrecRun();
  const read = await text(path);
  try {
    return format.parse(read, { name });
  } catch (error) {
    if (!malformed(error)) throw error;
    throw new RefusedError(
      `${path}: ${error.message}${format instanceof TrecRun ? `; a TREC run's lines carry its name: pass NAME=${path} with that name` : ''}`,
      { cause: error },
    );
  }
}
