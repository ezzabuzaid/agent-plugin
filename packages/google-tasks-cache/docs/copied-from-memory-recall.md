# Copied from memory-recall (Rule of Three, strike 2)

Made on 2026-12-28 for agent-plugin #10562. The backlog item that waits for a third place is #11907.

| Source in `packages/memory-recall/src` | Copy in `packages/google-tasks-cache/src/search` |
| -------------------------------------- | ------------------------------------------------ |
| `index-files.ts`                       | `index-files.ts`                                 |
| `vector-cache.ts`                      | `vector-cache.ts`                                |

The same knowledge: the vectors are in one SQLite file that every plugin version shares, which takes only checked vectors and gives its errors its own name, and the index around them is a file for each declaration, which is deleted and built again when the file fails, in a refresh or in a read, and goes when no process used it for 14 days.

What changed in the copies, and why:

- The index files are `search-<hash>.sqlite`. In place of the `flights` folder there is a `search-<hash>.lock` folder of `@zukhruf/mutex` (`index-lock.ts`, which is not a copy). Recalls that start at once share one refresh. A search of tasks cannot: the refresh that it would join can have read `tasks.db` before the last `sync`.
- The table of the vectors has the dimensions in its name, because the model id of the tasks does not name them.
- The error of a damaged vector cache says that the vectors are paid for.
- `open` allows extensions, because the keyword search loads the native scoring of `@zukhruf/retrieval`.
- `isFileError` and `vectorChecks` are exported: a search by words also reads the index without its lock, and the query goes to the same remote model as the tasks, so its vector is checked too.

Mirror each fix in both copies, and name both files in the commit. A third place that needs this extracts it, and the three places then use the extracted code.
