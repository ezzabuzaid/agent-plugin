import type { FormatName, Model, WeightFile } from '../report.ts';

/** A weight file and the name it goes by: the alias of the link that names it, else its own. */
export interface Found {
  file: WeightFile;
  name: string;
}

export type Claimed = Omit<Model, 'owner' | 'servedBy'>;

export interface Claim {
  models: Claimed[];
  rest: Found[];
}

export interface Layout {
  name: string;
  claim(found: readonly Found[]): Promise<Claim>;
}

/** One model of these files; its format is the one that holds the most bytes. */
export function modelOf(id: string, found: readonly Found[]): Claimed {
  const files = found.map(({ file }) => file);
  const bytesOf = new Map<FormatName, number>();
  for (const file of files) {
    bytesOf.set(file.format, (bytesOf.get(file.format) ?? 0) + file.bytes);
  }
  const [format] = [...bytesOf].reduce((most, entry) =>
    entry[1] > most[1] ? entry : most,
  );
  return {
    id,
    format,
    bytes: files.reduce((total, file) => total + file.bytes, 0),
    files,
  };
}

/** `org--repo`, as Hugging Face names a repo's folder, back to `org/repo`. */
export function repoId(folderName: string): string {
  return folderName.replace('--', '/');
}
