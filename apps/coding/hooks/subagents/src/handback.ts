// The hand-back rules both named agents share: at most 300 words, and the path
// of the report it names. No package import.
import { expandHome, readText } from './files.ts';

export const HANDBACK_WORDS = 300;

/** Words as the hand-back check counts them: runs of non-space. */
export const wordCount = (text: string) =>
  text.split(/\s+/).filter(Boolean).length;

/** `line` cut to `words` words, ended with `ending` when cut. Each agent's hand-back uses it. */
export const cut = (line: string, words: number, ending = '…') => {
  const parts = line.split(/\s+/).filter(Boolean);
  return parts.length <= words
    ? line
    : `${parts.slice(0, words).join(' ')} ${ending}`;
};

/**
 * The hand-back's own problems and the report it names, read from disk.
 * `report` is undefined when the hand-back names no report or the file is
 * missing; the problems then say which.
 */
export async function handbackReport(
  message: string,
): Promise<{ problems: string[]; report: string | undefined }> {
  const problems: string[] = [];
  const words = wordCount(message);
  if (words > HANDBACK_WORDS)
    problems.push(
      `The hand-back has ${words} words; keep it to ${HANDBACK_WORDS} and leave the rest in the report.`,
    );
  // A path, not the tail of a URL (https://host/x.md): nothing word-like, a colon or a slash before it.
  const paths = [
    ...message.matchAll(/(?<![\w:/.~-])(?:~|\/)[^\s`'")\]]+\.md\b/g),
  ].map((match) => match[0]);
  // The report is the path after `Report:` (the line check-report prints), else
  // the last path named: an earlier one is a file the hand-back talks about.
  const labelled = message.match(
    /^Report:\s*((?:~|\/)[^\s`'")\]]+\.md)\b/m,
  )?.[1];
  const path = labelled ?? paths.at(-1);
  const report =
    path === undefined ? undefined : await readText(expandHome(path));
  if (report === undefined)
    problems.push(
      path === undefined
        ? 'The hand-back names no report file; write the report and name its path.'
        : `The report ${path} does not exist; write it, then hand back its path.`,
    );
  return { problems, report };
}
