import { readFile } from 'node:fs/promises';
import { basename, extname } from 'node:path';

import {
  BeirQrels,
  JsonLinesQrels,
  JsonLinesRun,
  JsonQrels,
  type Qrels,
  type QrelsFormat,
  RefusedDataError,
  type Run,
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

/** The JSON Lines formats under the keys of `fields`; two roles of one format given one key is a RangeError. */
export function jsonLinesFormats(fields: Fields): {
  readonly qrels: JsonLinesQrels;
  readonly run: JsonLinesRun;
} {
  return {
    qrels: new JsonLinesQrels({
      query: fields['grades.query'],
      document: fields['grades.doc'],
      grade: fields['grades.grade'],
    }),
    run: new JsonLinesRun({
      query: fields['run.query'],
      documents: fields['run.list'],
      document: fields['run.doc'],
      score: fields['run.score'],
    }),
  };
}

async function text(path: string): Promise<string> {
  try {
    return await readFile(path, 'utf8');
  } catch (error) {
    if (!isErrno(error, 'ENOENT')) throw error;
    throw new RefusedError(`No file at ${path}.`, { cause: error });
  }
}

/**
 * The grades of `path`, read by its extension: `.jsonl` by `jsonLines`,
 * `.json` ranx's qrels JSON, `.tsv` BEIR's qrels TSV, any other TREC qrels
 * lines.
 */
export async function readQrels(
  path: string,
  jsonLines: JsonLinesQrels,
): Promise<Qrels> {
  const format: QrelsFormat =
    {
      '.jsonl': jsonLines,
      '.json': new JsonQrels(),
      '.tsv': new BeirQrels(),
    }[extname(path)] ?? new TrecQrels();
  const read = await text(path);
  try {
    return format.parse(read);
  } catch (error) {
    if (!(error instanceof RefusedDataError)) throw error;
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
 * The run of `path` under `name`, read by its extension: `.jsonl` by
 * `jsonLines`, any other TREC run lines, whose name column must be `name`.
 */
export async function readRun(
  { name, path }: { readonly name: string; readonly path: string },
  jsonLines: JsonLinesRun,
): Promise<Run> {
  const format: RunFormat =
    extname(path) === '.jsonl' ? jsonLines : new TrecRun();
  const read = await text(path);
  try {
    return format.parse(read, { name });
  } catch (error) {
    // The name comes from the command line, not from the file, so Run refuses
    // one that is not one word with a RangeError.
    if (!(error instanceof RefusedDataError || error instanceof RangeError)) {
      throw error;
    }
    throw new RefusedError(
      `${path}: ${error.message}${format instanceof TrecRun ? `; a TREC run's lines carry its name: pass NAME=${path} with that name` : ''}`,
      { cause: error },
    );
  }
}
