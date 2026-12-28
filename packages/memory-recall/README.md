# memory-recall

The search behind `memory recall`, a command of the
[`memory-curator`](../../apps/personal/skills/memory-curator/SKILL.md) skill: a
dense index and BM25 over memories, fused by reciprocal rank and reranked by a
cross-encoder. The models run on this machine; no search calls a remote model.

- `MemoryIndex.create(options)`: the dense index of every memory, one SQLite
  file in the folder that the caller names. `refresh()` sends the model only the
  texts that the vector cache lacks, and gives the count.
- `RecallSearch.over(options)`: a search built from one `RecallSettings`.
  `search(query, k)` gives the best memories with their scores.
- `matches(memory, filter)`: whether a `RecallFilter` reads the memory.
- `RECALL_DEFAULTS`: recall as it ships. The skill's
  [eval](../../apps/personal/skills/memory-curator/eval/README.md) compares
  other settings with it.

A memory is any object with a path, a project, a type, a name, a description and
a `text()`, and a result holds the object that the caller gave. The caller names
the folder of the index files, the file of the vectors and the folder of the
models.

## The vectors are kept, the index is not

A vector takes long to compute and never goes bad. All the rest of the index
takes about 1 second to build for 3,100 memories. So they are in different files.

- **The vector cache**, one SQLite file that every version of the plugin shares
  (`src/vector-cache.ts`, on the cache of `@zukhruf/model-middleware`). The key
  is the model, with its precision and prefixes, and the text. The first vector
  that is written for a key stays. Nothing removes an entry: a changed memory
  leaves its old vector there, about 4 KB. A vector of another width, with a
  number that is not finite, or of zeros is an error and does not go in. When the
  file fails, also in the middle of a refresh, `refresh()` throws an error that
  names it. Then delete it: the index keeps the vectors that it holds, until it is
  built again, and the next refresh computes only the others.
- **The index file**, `recall-<hash>.sqlite` (`src/index-files.ts`). When the file
  fails, it is deleted and built again from the vector cache. When it fails again,
  the error names it. An error of the model or of the vector cache does not delete
  it.

Processes that refresh one index at once share one refresh. When the process that
runs it is stopped, one of the others runs it again, from the vectors that are in
the cache.

A session runs the plugin version that it started with, so several versions use
one index folder at the same time, and elt refuses a file that has a table with
rows that its declaration does not have (agent-plugin #10562). The hash is of the
statements of elt's `warehouse` and of what this package declares, so versions
with different declarations do not build one file again in turns. The hash does
not see the tables of `@eltjs/vectorizer` and `@zukhruf/checkpoint`. Two versions
that differ only there build the file again at each change of turn, and embed
nothing.

A refresh removes each other index that no process used for 14 days, as Playwright
removes the browsers that no install uses. The modification time marks the use.

[google-tasks-cache](../google-tasks-cache/docs/copied-from-memory-recall.md) has
a copy of both files. Make each fix in both.

```sh
npx nx run memory-recall:typecheck
npx nx run memory-recall:test
```

The tests read the models from the skill's cache folder and download the ones
that are missing there (about 210 MB).
