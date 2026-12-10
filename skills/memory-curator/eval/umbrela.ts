/**
 * umbrela.ts — the relevance judge of the eval, as UMBRELA defines it.
 *
 * The prompt is read from the vendored qrel_zeroshot_bing.yaml (umbrela/SOURCE.md), so it stays
 * byte for byte; the grade parser is UMBRELA's parse_fewshot_response, ported pattern for pattern
 * (common_utils.py at e2c4e412). The grades are the TREC Deep Learning 0–3 passage scale.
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

// parse_fewshot_response's patterns, in its order (re.IGNORECASE | re.MULTILINE | re.DOTALL).
const patterns = [
  /"o"\s*[:-=]?\s*(0|1|2|3)/gims,
  /'o'\s*[:-=]?\s*(0|1|2|3)/gims,
  /o\s*[:-=]?\s*(0|1|2|3)/gims,
  /"overall_score"\s*[:-=]?\s*(0|1|2|3)/gims,
  /"overall"\s*[:-=]?\s*(0|1|2|3)/gims,
  /"overall score"\s*[:-=]?\s*(0|1|2|3)/gims,
  /"final score"\s*[:-=]?\s*(0|1|2|3)/gims,
  /final score\s*[:-=]?\s*(0|1|2|3)/gims,
  /final score is (0|1|2|3)/gims,
  /"final_score"\s*[:-=]?\s*(0|1|2|3)/gims,
  /"score"\s*[:-=]?\s*(0|1|2|3)/gims,
  /"o_score"\s*[:-=]?\s*(0|1|2|3)/gims,
  /output score is (0|1|2|3)/gims,
  /score is (0|1|2|3)/gims,
  /score of\s+(0|1|2|3)/gims,
  /assign(?:ing)?\s+(?:it\s+)?(?:a\s+)?score of\s+(0|1|2|3)/gims,
  /conclude(?:s|d)?\s+with\s+(?:a\s+)?score of\s+(0|1|2|3)/gims,
  /give(?:n)?\s+(?:it\s+)?(?:a\s+)?score of\s+(0|1|2|3)/gims,
  /i (?:would )?(?:give|assign)\s+(?:it\s+)?(?:a\s+)?score of\s+(0|1|2|3)/gims,
  /score:\s*(0|1|2|3)/gims,
  /[a-zA-Z]+\s+is\s+(0|1|2|3)\s/gims,
  /relevance category\s*[:-=]?\s*(0|1|2|3)/gims,
  /relevance category\s*[:-=]?\s*(0|1|2|3)/gims,
  /relevance category is (0|1|2|3)/gims,
  /it falls into the category (0|1|2|3)/gims,
  /category\s*(0|1|2|3)/gims,
  /relevance category (0|1|2|3)/gims,
  /relevance category for this passage would be (0|1|2|3)/gims,
  /the relevance category would be (0|1|2|3)/gims,
  /\n*(0|1|2|3)/gims,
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
