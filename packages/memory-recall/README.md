# memory-recall

The search behind `memory recall`, a command of the
[`memory-curator`](../../apps/personal/skills/memory-curator/SKILL.md) skill: a
dense index and BM25 over memories, fused by reciprocal rank and reranked by a
cross-encoder. The models run on this machine; no search calls a remote model.

- `MemoryIndex.create(options)`: the dense index of every memory, one SQLite
  file. `refresh()` embeds only what changed and gives the count.
- `RecallSearch.over(options)`: a search built from one `RecallSettings`.
  `search(query, k)` gives the best memories with their scores.
- `matches(memory, filter)`: whether a `RecallFilter` reads the memory.
- `RECALL_DEFAULTS`: recall as it ships. The skill's
  [eval](../../apps/personal/skills/memory-curator/eval/README.md) compares
  other settings with it.

A memory is any object with a path, a project, a type, a name, a description and
a `text()`, and a result holds the object that the caller gave. The caller names
the index file and the folder of the models.

The source identity `memory-curator`, the vectorizer name `memories` and each
`modelId` name the stored vectors: a change of one embeds every memory again.

```sh
npx nx run memory-recall:typecheck
npx nx run memory-recall:test
```

The tests read the models from the skill's cache folder and download the ones
that are missing there (about 210 MB).
