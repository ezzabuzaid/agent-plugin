import { mkdir, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isMainThread } from 'node:worker_threads';

import { Shutdown } from '@zukhruf/shutdown';

import {
  type Command,
  type SiteCommand,
  UsageError,
  parseCommand,
  scope,
  usage,
} from './command.ts';
import { PageFiles } from './page-files.ts';
import { Report, type Saved, line } from './report.ts';
import { type Read, type Unread, Web } from './web.ts';

// In the bundle, the thread that reads the pages runs this file too.
if (isMainThread) {
  using shutdown = new Shutdown();
  try {
    const command = parseCommand(process.argv.slice(2));
    process.exitCode = (await run(command, shutdown.signal)) ? 0 : 1;
  } catch (error) {
    if (!(error instanceof UsageError)) throw error;
    console.error(`${error.message}\n\n${usage}`);
    process.exitCode = 2;
  }
}

/** Tells whether the run succeeded. A termination signal stops the run, not its report. */
async function run(command: Command, signal: AbortSignal): Promise<boolean> {
  const { out } = command;
  const full = new AbortController();
  const stop = AbortSignal.any([signal, full.signal]);
  const web = new Web(stop, command.delay, globalThis);
  const files = new PageFiles(out);
  const report = new Report();
  using _progress = setInterval(() => console.error(report.progress()), 30_000);

  if (command.mode === 'page') {
    await prepare(out);
    for await (const visit of web.pages(command.start)) {
      const page = await keep(visit, files, full);
      report.add(page);
      console.log(line(page, out));
    }
  } else {
    const include = scope(command);
    await prepare(out);
    // Two crawls in one folder would mix their pages.
    if ((await readdir(out)).length > 0)
      throw new UsageError(`${out} is not empty`);
    try {
      for await (const visit of web.site(command.start, include))
        report.add(await keep(visit, files, full));
    } finally {
      console.log(report.summary({ out, stopped: stop.aborted }));
      await writeList(command, report);
    }
  }
  full.signal.throwIfAborted();
  return report.succeeded;
}

/** Saves the page that was read. An error that every later page would meet too aborts full. */
async function keep<Other extends { readonly state: string }>(
  visit: Read | Other,
  files: PageFiles,
  full: AbortController,
): Promise<Saved | Unread | Other> {
  if (!isRead(visit)) return visit;
  const { url, article } = visit;
  try {
    const { omitted, free } = article;
    const file = await files.save(url, article);
    return { state: 'saved', url, file, omitted, free };
  } catch (error) {
    if (await files.takesNone(error)) full.abort(error);
    return {
      state: 'failed',
      url,
      reason: Error.isError(error) ? error.message : String(error),
    };
  }
}

function isRead(visit: { readonly state: string }): visit is Read {
  return visit.state === 'read';
}

async function writeList(
  { start, include, delay, out }: SiteCommand,
  { pages }: Report,
): Promise<void> {
  await writeFile(
    join(out, 'web-crawl.json'),
    `${JSON.stringify({ start, include, delay, pages }, null, 2)}\n`,
  );
  console.log(`Full list: ${out}/web-crawl.json`);
}

async function prepare(out: string): Promise<void> {
  try {
    await mkdir(out, { recursive: true });
  } catch (error) {
    if (
      Error.isError(error) &&
      'code' in error &&
      (error.code === 'EEXIST' || error.code === 'ENOTDIR')
    )
      throw new UsageError(`${out} is not a folder`, { cause: error });
    throw error;
  }
}
