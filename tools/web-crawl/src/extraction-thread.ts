import { once } from 'node:events';
import { type MessagePort, Worker, parentPort } from 'node:worker_threads';

import {
  type Article,
  type ArticlePage,
  Extraction,
  HTMLExtraction,
  MarkdownExtraction,
} from '@eltjs/sdk-web-article';

const extractions = {
  markdown: new MarkdownExtraction(),
  html: new HTMLExtraction(),
};
type Kind = keyof typeof extractions;
type Task = { readonly kind: Kind; readonly page: ArticlePage };
type Result = { readonly article: Article | null } | { readonly error: string };

/** Reads one page at a time in a worker, so that a page that takes minutes stops neither a signal nor the run. */
export class ExtractionThread {
  readonly #limit: number;
  #worker = start();

  /** limit is the longest time for one page, in milliseconds. */
  constructor(limit: number) {
    this.#limit = limit;
  }

  async extract(task: Task, signal: AbortSignal): Promise<Article | null> {
    const worker = this.#worker;
    const limit = AbortSignal.timeout(this.#limit);
    // The array that once() gives has no types.
    const answered = Promise.withResolvers<Result>();
    worker.once('message', answered.resolve);
    worker.ref();
    worker.postMessage(task);
    try {
      await once(worker, 'message', {
        signal: AbortSignal.any([signal, limit]),
      });
    } catch (error) {
      await worker.terminate();
      signal.throwIfAborted();
      this.#worker = start();
      if (!limit.aborted) throw error;
      throw new Error(
        `took longer than ${this.#limit / 1000} seconds to read`,
        { cause: error },
      );
    }
    worker.unref();
    const result = await answered.promise;
    if ('error' in result) throw new Error(result.error);
    return result.article;
  }
}

// The bundle is one file, so there this module's URL is the program's. Only a
// page that is being read keeps the process alive.
function start(): Worker {
  const worker = new Worker(new URL(import.meta.url));
  worker.unref();
  return worker;
}

/** One of elt's extractions, run in the thread. */
export class ThreadedExtraction extends Extraction {
  override readonly mediaTypes: readonly string[];
  readonly #kind: Kind;
  readonly #thread: ExtractionThread;

  constructor(kind: Kind, thread: ExtractionThread) {
    super();
    this.mediaTypes = extractions[kind].mediaTypes;
    this.#kind = kind;
    this.#thread = thread;
  }

  override extract(
    page: ArticlePage,
    signal: AbortSignal,
  ): Promise<Article | null> {
    return this.#thread.extract({ kind: this.#kind, page }, signal);
  }
}

const port = parentPort;
if (port !== null) port.on('message', (task: Task) => void answer(port, task));

async function answer(port: MessagePort, { kind, page }: Task) {
  // The other thread ends this one, so no signal aborts here.
  const { signal } = new AbortController();
  let result: Result;
  try {
    result = { article: await extractions[kind].extract(page, signal) };
  } catch (error) {
    // jsdom's own DOMException does not survive the way to the other thread.
    result = { error: Error.isError(error) ? error.message : String(error) };
  }
  port.postMessage(result);
}
