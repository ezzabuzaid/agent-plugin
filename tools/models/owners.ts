/** Where a program keeps its models, relative to a home folder. */
const ownerFolders: ReadonlyArray<readonly [string, string]> = [
  ['.omlx/', 'oMLX'],
  ['Library/Application Support/hex/', 'Hex'],
  ['models/handy/', 'Handy'],
  ['.cache/huggingface/hub/', 'Hugging Face'],
  ['.cache/huggingface/transformers-js/', 'transformers.js'],
  ['.cache/memory-curator/', 'memory-curator'],
  ['.ollama/', 'Ollama'],
  ['.lmstudio/', 'LM Studio'],
];

/** A home folder anywhere in a path: `/Users/<u>/`, `/home/<u>/` or `/root/`. */
const home = String.raw`(?:^|/)(?:(?:Users|home)/[^/]+|root)/`;

/** Matched ignoring case: a macOS volume ignores it, so `~/Models/handy` is the folder Handy calls `~/models/handy`. */
const ownerPatterns = ownerFolders.map(
  ([folder, owner]) =>
    [new RegExp(home + RegExp.escape(folder), 'i'), owner] as const,
);

const appBundle = /\/([^/]+)\.app\//;

/** The program that keeps the file at this path, or undefined when no rule knows it. */
export function ownerOf(path: string): string | undefined {
  const known = ownerPatterns.find(([pattern]) => pattern.test(path));
  return known?.[1] ?? appBundle.exec(path)?.[1];
}
