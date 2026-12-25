# umbrela

The relevance judge of the `memory-curator` skill's recall settings eval, as
[UMBRELA](https://github.com/castorini/umbrela) defines it. The eval's
[README](../../apps/personal/skills/memory-curator/eval/README.md) says how it
judges with it.

- `umbrelaPrompt(query, passage)`: UMBRELA's `qrel_zeroshot_bing` prompt with
  the query and the passage in place.
- `umbrelaGrade(answer)`: the TREC Deep Learning grade, 0 to 3, that UMBRELA's
  parser reads in a judge's answer, and whether it found one.

The prompt is a vendored file: [SOURCE.md](src/umbrela/SOURCE.md) names its
commit, and a test holds its SHA-256. The package calls no model; the eval does.
A second copy of the prompt is in the capricious repo:
[C27](../../docs/copied-code.md) says what to mirror.

```sh
npx nx run umbrela:typecheck
npx nx run umbrela:test
```
