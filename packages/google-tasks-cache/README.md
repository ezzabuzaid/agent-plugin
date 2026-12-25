# google-tasks-cache

The cache behind the [`google-tasks`](../../apps/personal/cli/google-tasks/src/cli.ts)
command: the tasks of the last sync in one SQLite database, and a search index of
them, by words and by meaning. The meaning half embeds with Qwen3-Embedding-8B
on OpenRouter; a search by words calls no model.

- `TasksDatabase`: the task lists and tasks as Google gave them.
  `replaceList(list, position, tasks)` keeps exactly those tasks of a list, and
  `found(ids)` gives the tasks with these ids. `indexed()` gives the text that
  the search reads.
- `TaskSearch`: the index, `search.sqlite` in the directory that the caller
  names. `refresh()` embeds only what changed and gives the count of the tasks
  with no vector. `keywords(words)` and `similar(text, limit)` give task ids,
  best first; `similar` falls back to words, with a warning, when it cannot search
  by meaning.
- `openRouterApiKey(env)`: `OPENROUTER_API_KEY`, else the item of the OS keyring.
- `openRouterEmbeddingModel(apiKey)`: the model of the index. With no key, each
  call fails before any request.

The source identity `google-tasks`, the vectorizer name `tasks` and the model id
name the stored vectors: a change of one embeds every task again.

```sh
npx nx run google-tasks-cache:typecheck
npx nx run google-tasks-cache:test
```

The tests make no network request.
