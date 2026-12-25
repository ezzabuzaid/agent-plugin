/**
 * umbrela.ts — the relevance judge of the eval, as UMBRELA defines it.
 *
 * The prompt is read from the vendored qrel_zeroshot_bing.yaml (umbrela/SOURCE.md), so it stays
 * byte for byte; the grade parser is UMBRELA's parse_fewshot_response, ported pattern for pattern
 * (common_utils.py at e2c4e412), each in a form that matches the same text. The grades are the
 * TREC Deep Learning 0–3 passage scale.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// The `prefix_user: |-` block of the YAML: every following line, less its two-space indent; `|-`
// keeps inner line breaks and drops the final one.
const template = (() => {
  const lines = readFileSync(
    join(import.meta.dirname, 'umbrela', 'qrel_zeroshot_bing.yaml'),
    'utf8',
  ).split('\n');
  const start = lines.indexOf('prefix_user: |-');
  if (start === -1)
    throw new Error('qrel_zeroshot_bing.yaml has no prefix_user block');
  return lines
    .slice(start + 1)
    .map((line) => line.slice(2))
    .join('\n')
    .replace(/\n+$/, '');
})();

/**
 * UMBRELA's prompt for one query and one passage, filled as Python's str.format fills it: in one
 * pass, so a placeholder inside an inserted text stays as it is, and with a function replacement,
 * so a "$" in the text is not a replacement pattern.
 */
export function umbrelaPrompt(query: string, passage: string): string {
  const slots = { query, passage };
  return template.replace(
    /\{(query|passage)\}/g,
    (_, slot: keyof typeof slots) => slots[slot],
  );
}

// parse_fewshot_response's patterns, in its order. Its re.MULTILINE and re.DOTALL change nothing:
// no pattern holds ^, $ or a dot. Its class [:-=] is the range from ":" to "=", so ";" and "<" too.
const patterns = [
  /"o"\s*(?:[:;<=]\s*)?([0-3])/gi,
  /'o'\s*(?:[:;<=]\s*)?([0-3])/gi,
  /o\s*(?:[:;<=]\s*)?([0-3])/gi,
  /"overall_score"\s*(?:[:;<=]\s*)?([0-3])/gi,
  /"overall"\s*(?:[:;<=]\s*)?([0-3])/gi,
  /"overall score"\s*(?:[:;<=]\s*)?([0-3])/gi,
  /"final score"\s*(?:[:;<=]\s*)?([0-3])/gi,
  /final score\s*(?:[:;<=]\s*)?([0-3])/gi,
  /final score is ([0-3])/gi,
  /"final_score"\s*(?:[:;<=]\s*)?([0-3])/gi,
  /"score"\s*(?:[:;<=]\s*)?([0-3])/gi,
  /"o_score"\s*(?:[:;<=]\s*)?([0-3])/gi,
  /output score is ([0-3])/gi,
  /score is ([0-3])/gi,
  /score of\s+([0-3])/gi,
  /assign(?:ing)?\s+(?:it\s+)?(?:a\s+)?score of\s+([0-3])/gi,
  /conclude[sd]?\s+with\s+(?:a\s+)?score of\s+([0-3])/gi,
  /given?\s+(?:it\s+)?(?:a\s+)?score of\s+([0-3])/gi,
  /i (?:would )?(?:give|assign)\s+(?:it\s+)?(?:a\s+)?score of\s+([0-3])/gi,
  /score:\s*([0-3])/gi,
  /[a-z]+\s+is\s+([0-3])\s/gi,
  /relevance category\s*(?:[:;<=]\s*)?([0-3])/gi,
  /relevance category\s*(?:[:;<=]\s*)?([0-3])/gi,
  /relevance category is ([0-3])/gi,
  /it falls into the category ([0-3])/gi,
  /category\s*([0-3])/gi,
  /relevance category ([0-3])/gi,
  /relevance category for this passage would be ([0-3])/gi,
  /the relevance category would be ([0-3])/gi,
  /\n*([0-3])/g,
];

/** A TREC DL grade, and whether UMBRELA's parser found one (its `valid_res`). */
export type UmbrelaGrade = {
  readonly grade: 0 | 1 | 2 | 3;
  readonly valid: boolean;
};

const grades = [0, 1, 2, 3] as const;

/** The grade in a judge's answer: the last match of the first pattern that matches, else 0, invalid. */
export function umbrelaGrade(answer: string): UmbrelaGrade {
  const response = answer.trim().toLowerCase();
  for (const pattern of patterns) {
    const digit = [...response.matchAll(pattern)].at(-1)?.[1];
    const grade = grades.find((candidate) => String(candidate) === digit);
    if (grade !== undefined) return { grade, valid: true };
  }
  return { grade: 0, valid: false };
}
