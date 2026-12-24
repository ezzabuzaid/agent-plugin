import { hash } from 'node:crypto';
import {
  access,
  constants,
  mkdir,
  readFile,
  writeFile,
} from 'node:fs/promises';
import { dirname, join } from 'node:path';

import type { Article } from '@eltjs/sdk-web-article';
import { stringify } from 'yaml';

// The longest ending that a name gets here: a hash of eight digits and .md.
const ending = '.12345678.md'.length;
// The longest file name of ext4, APFS and NTFS, in bytes.
const segmentRoom = 255 - ending;
// macOS takes 1024 bytes for a full path; the rest is for the out folder.
const pathRoom = 900 - ending;

/** One Markdown file for each page, below the folder of its host. */
export class PageFiles {
  readonly #out: string;
  // The URL of each file of this run, by the file's name without case.
  readonly #owners = new Map<string, string>();

  constructor(out: string) {
    this.#out = out;
  }

  /** Writes the page and gives its file, relative to the out folder, with / between folders. */
  async save(url: string, article: Article): Promise<string> {
    const whole = fileName(new URL(url));
    const name = shortened(whole);
    const file =
      name === whole && (await this.#free(`${name}.md`, url))
        ? `${name}.md`
        : `${name}.${hash('sha256', url).slice(0, 8)}.md`;
    this.#owners.set(fold(file), url);
    const path = join(this.#out, file);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(
      path,
      `${opening(url)}${frontMatter({
        title: filled(article.title),
        author: filled(article.byline),
        published: filled(article.publishedTime),
      })}---\n\n${article.markdown}`,
    );
    return file;
  }

  /** Whether a failed save tells that no later page can be saved either. */
  async takesNone(error: unknown): Promise<boolean> {
    if (!Error.isError(error) || !('code' in error)) return false;
    if (error.code !== 'EACCES')
      return ['ENOSPC', 'EDQUOT', 'EROFS'].includes(String(error.code));
    // Only one file or folder below the out folder may refuse, too.
    try {
      await access(this.#out, constants.W_OK);
      return false;
    } catch {
      return true;
    }
  }

  // A file that holds another URL is taken: of this run, also when only case
  // tells the names apart, or of an earlier run into the same folder.
  async #free(file: string, url: string): Promise<boolean> {
    const owner = this.#owners.get(fold(file));
    if (owner !== undefined) return owner === url;
    try {
      const text = await readFile(join(this.#out, file), 'utf8');
      return text.startsWith(opening(url));
    } catch (error) {
      if (Error.isError(error) && 'code' in error && error.code === 'ENOENT')
        return true;
      throw error;
    }
  }
}

function opening(url: string) {
  return `---\n${frontMatter({ url })}`;
}

function frontMatter(fields: Readonly<Record<string, string | undefined>>) {
  // stringify leaves out an undefined field, but writes an empty mapping as {}.
  return Object.values(fields).every((value) => value === undefined)
    ? ''
    : stringify(fields, { lineWidth: 0 });
}

function filled(text: string | null | undefined): string | undefined {
  return text === null || text === '' ? undefined : text;
}

function fold(file: string) {
  return file.normalize('NFC').toUpperCase();
}

function fileName({ host, pathname, search }: URL): string {
  const folders = pathname.slice(1).split('/');
  const last = folders.pop();
  return [
    segment(host),
    // A folder never ends in .md, so it never has the name of a page's file.
    ...folders.map((folder) => segment(folder).replace(/\.md$/i, '$&_')),
    segment(`${last === undefined || last === '' ? 'index' : last}${search}`),
  ].join('/');
}

// Leaves out the last folders that do not fit.
function shortened(name: string): string {
  const segments = name.split('/');
  while (Buffer.byteLength(segments.join('/')) > pathRoom)
    segments.splice(-2, 1);
  return segments.join('/');
}

// One readable name that macOS, Linux and Windows accept: Windows refuses
// these characters, a device name, and a dot or a space at the end.
function segment(encoded: string): string {
  const name = decoded(encoded)
    .replace(/[<>:"/\\|?*\p{Cc}]/gu, '_')
    .replace(/^(?=(?:con|prn|aux|nul|com[\d¹²³]|lpt[\d¹²³])(?:\.|$))/i, '_');
  // encodeInto writes whole characters only.
  const { read } = new TextEncoder().encodeInto(
    name,
    new Uint8Array(segmentRoom),
  );
  return name.slice(0, read).replace(/[. ]+$|^$/, '_');
}

function decoded(encoded: string): string {
  try {
    return decodeURIComponent(encoded);
  } catch (error) {
    // Bytes that are not UTF-8, such as %E9, stay encoded.
    if (error instanceof URIError) return encoded;
    throw error;
  }
}
