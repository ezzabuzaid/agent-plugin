# Copies inside node-native

Code that does the same thing in two places stays copied until a third place
needs it (Rule of Three). Each copy is listed here. Until the third consumer
comes, a fix to one copy is made in both, and the commit names both files.

| Knowledge                                                                                                                                            | Source                                                                        | Copy                                              | What differs, and why                                                                                                                                                                                                                                                                                                  |
| ---------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A child that signals itself, waits until a file is written, prints `alive`, and gives up after ten seconds                                           | `catalog/diagnostic-report.mjs` `signalled`                                   | `catalog/heap-diagnostics.mjs` `signalled`        | The report row waits for a file named `report.*`, because its directory holds another folder; the snapshot row waits for any file. A third entry that starts such a child moves it into `catalog/support/child.mjs`.                                                                                                   |
| A temp folder given as a relative path (`TMPDIR` is `.`), for a package that listens on a Unix socket below it                                       | `catalog/broadcast-channel.mjs` `packaged`                                    | `catalog/watch.mjs` `watching`                    | The system refuses a socket path of more than about 100 bytes, which the temp folder of a probe run on macOS nearly fills. Each sets it on a child of its own kind. A third entry that starts such a package moves it into `catalog/support/`.                                                                         |
| A self-signed P-256 key and certificate for 127.0.0.1 and localhost (valid to 2036)                                                                  | `catalog/http2-client.mjs`                                                    | `catalog/ca-certificates.mjs`                     | Same fixture; a third entry that needs TLS moves it into `catalog/support/` as a TLS fixture.                                                                                                                                                                                                                          |
| What a `Console` prints, captured from a `Writable` instead of stdout                                                                                | `catalog/console-table.mjs` `printed(print)`                                  | `catalog/console-time.mjs` `logged(run)`          | `logged` awaits `run` and replaces every number with `N`, because its lines carry durations. A third entry that captures a Console moves the capture into `catalog/support/`.                                                                                                                                          |
| A recursive directory walk that calls `stat` on each entry                                                                                           | `catalog/fs-readdir-recursive.mjs` `walker` row, inline `async function walk` | `catalog/fs-readdir-recursive.mjs` `walkWithStat` | The `walker` seed must match the text of its own `idiom()`, so that walker is written inline; the symlink row needs the same walker and cannot reach a function declared inside another row. A third walker in the catalog moves it into `catalog/support/`.                                                           |
| The parser wasm of a bundle: `sh-wasm` and `sh-syntax/sync` swapped for modules that read the bundle's own `main.wasm`, with the `.wasm` file loader | `apps/coding/hooks/shell-guard/build.ts`                                      | `build.ts`                                        | The guard swaps `./sh-wasm.ts` and builds one entry; this swaps `./sh-wasm.mjs` and builds the four scripts, each with its header comment as a banner. The plugin is otherwise the same. A third bundle that reads shell text moves the plugin into `@agent-plugin/coding-bundle`.                                     |
| The signals that ask a process to stop: SIGINT, SIGTERM and SIGHUP                                                                                   | `scripts/src/on-node.mjs` `STOP_SIGNALS`                                      | `scripts/src/probe.mjs` `STOP_SIGNALS`            | Same list. `on-node` passes each signal on to the Node it started and ends the way that one ends; the probe aborts its run, kills the process groups of its children, removes its scratch folder and then ends by the signal. A third script that handles a stop moves the list into one module that all three import. |
| The row for a package that cannot be loaded: member `*`, claim `loads`, verdict `probe-error`                                                        | `scripts/src/probe.mjs`, the rows of `replaces`                               | `scripts/src/probe.mjs`, the rows of `commands`   | `replaces` imports the package; `commands` only finds its `bin` file. A third group that loads a package moves the row into one function (#11780).                                                                                                                                                                     |
| A JSON file whose top value is not an object is one `unread` row with the reason `the file is not an object`                                         | `scripts/src/starts/manifests.mjs` `parseObject` and `notAnObject`            | `scripts/src/starts/claude.mjs` `fileReader`      | `notAnObject` gives line 1 through `context.unread`; `fileReader` asks `refuser` for the line of the top value, and wraps its three readers, where the manifests call the two functions in each reader. A third reader of a JSON file moves it into `scripts/src/starts/tree.mjs`.                                     |

Extracted into `scripts/src/on-node.mjs` at the third consumer:

- `runOn`: probe.mjs and inventory.mjs each refused a Node other than the
  snapshot's (`refuseOffSurface`), and surface.mjs a Node other than the LTS.
  It runs the script on the Node it needs instead of refusing.

Extracted into `scripts/src/catalog.mjs` at the third consumer:

- `readCatalog`: copies were in surface.mjs, probe.mjs and the catalog's
  checks, now `check-catalog.mjs`.
- `parseSpec` and `memberOf`: the `<package>@<version>[/<subpath>]` grammar was
  known to probe.mjs (`nameOf`), inventory.mjs (a copy of it) and the catalog's
  checks (a validation pattern).

Extracted into `catalog/support/` at the third consumer:

- `inScratch` (scratch.mjs): a temp-tree helper copied into 9 fs entries.
- `served` (server.mjs): a local-server helper copied into 4 entries.
- `refused` (server.mjs): a target that refuses a connection, in 4 entries. fetch,
  websocket and port-reachable each had a copy; permission connected to port 1
  and relied on nothing listening there.
- `runTestFile` (node-test.mjs): a node:test runner copied into 6 entries.
- `run`, `output`, `esm` (child.mjs): child-process runners in 9 entries.
- `outcome`, `settled`, `failure` (outcome.mjs): a throw turned into a
  comparable value, about 34 copies; which part of the error a copy recorded
  became the `record` parameter. Helpers that also do something else (a
  timeout race, a disposal log, a child runner) stay in their entries.
- `verdict` (assertion.mjs): the assertion harness copied into the 5
  `assert-*` entries (AssertionError → `'fail'`).
