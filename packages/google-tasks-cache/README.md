# google-tasks-cache

The cache behind the [`google-tasks`](../../apps/personal/cli/google-tasks/src/cli.ts)
command: the tasks of the last sync in one SQLite database, and a search index of
them, by words and by meaning. The meaning half embeds with Qwen3-Embedding-8B
on OpenRouter; a search by words calls no model.

- `TasksDatabase`: the task lists and tasks as Google gave them.
  `replaceList(list, position, tasks)` keeps exactly those tasks of a list, and
  `found(ids)` gives the tasks with these ids. `indexed()` gives the text that
  the search reads.
- `TaskSearch`: the index of the tasks. `refresh()` brings it in step with the
  `TasksDatabase` and gives the count of the tasks with no vector.
  `keywords(words)` and `similar(text, limit)` do the same first, so they find a
  task that another version of the plugin synced, and give task ids, best first.
  `keywords` sends no text and needs no key. `similar` falls back to words, with a
  warning, when it cannot search by meaning. One process at a time works on an
  index. Meanwhile `keywords` reads the index as the last refresh left it, so the
  newest tasks can be missing; the others wait, at most 2 minutes, as `keywords`
  does when there is no index yet. `onBusy` says which.
- `openRouterApiKey(env)`: `OPENROUTER_API_KEY`, else the item of the OS keyring.
- `openRouterEmbeddingModel(apiKey)`: the model of the index. With no key, each
  call fails before any request.

In the directory that the caller names:

- `vectors.sqlite`: every vector that the model gave, by the model and the text.
  Every version of the plugin shares it, so a text is paid for once on a machine.
  Nothing removes an entry (about 8 KB). A vector of another width, with a
  number that is not finite, or of zeros is an error and does not go in. When the
  file fails, `refresh` and `similar` throw an error that names it. Then delete
  it: the index keeps the vectors that it holds, until it is built again, and the
  next refresh sends only the other texts.
- `search-<hash>.sqlite`: the index. When the file fails, it is deleted and built
  again from the vectors. An error of the model, of the question, of `tasks.db` or
  of the vector cache does not delete it. The hash is of what the file must
  hold, so versions of the plugin do not build one file again in turns. A command
  removes each other index that no command used for 14 days.

A change of the model id or of the dimensions embeds every task again.

```sh
npx nx run google-tasks-cache:typecheck
npx nx run google-tasks-cache:test
```

The tests make no network request.
