---
name: test-speed
description: Finds what makes a test suite slow and fixes it one test case at a time, measuring on the host where the tests run with community tools (the Nx profile in Perfetto, JUnit times, hyperfine, psrecord, docker events). Use when a suite or CI run is slow, a test sits at its timeout, a test passes alone but fails in the full run, a remote Docker engine (DOCKER_CONTEXT) makes tests slower, or someone asks to make tests faster or to find the bottleneck. Not for one test that gives a wrong result: that is mattpocock-skills:diagnosing-bugs.
---

# Test Speed

Outcome: the suite is faster by a change that a measurement proved, every gap you saw is filed, and the numbers are in a record, not only in the chat. The commands are in [references/TOOLS.md](references/TOOLS.md), the traps in [references/PITFALLS.md](references/PITFALLS.md), and Ezz's words behind each rule in [references/RULINGS.md](references/RULINGS.md).

## Rules

- **Measure on the host where the tests run.** The engine (a remote Docker host) is seen only through the Docker CLI from that host, and only when host data points at it. Install nothing on the engine host to measure. Exception: an A/B of test code that does not depend on the host (CPU-bound work) may run on a quiet machine of its own, such as the engine host's own checkout, when the host is loaded; the target's timings still come from the host.
- **A cause is a hypothesis until a measurement of that component confirms it.** Name the component, watch it, then claim it.
- **A time that equals a limit is a symptom.** 300.0 s means "never finished"; the cost is unknown until the hang is gone.
- **Wall time minus CPU time is waiting.** When the gap is large, more cores cannot help; only shorter waits can.
- **Alone versus together.** A case that passes alone and fails in the full run points at something shared.
- **Record the conditions of every run:** commit, engine, link (`ping`), machine load (`sysctl -n vm.loadavg`). Other sessions on the same machine change the numbers.
- **One test case at a time, then bubble up.** Work on one case alone, where the loop takes seconds. After its fix works, find every case that shares the cause (the same helper, fixture or tool) and run those, then the file. Then jump to a completely different case.
- **One change, the same case, measure again.** A full-suite run is for the gate before a commit, batched across fixes, not for each change.
- **Parallelize everything.** Tests inside a file run concurrently (`describe(…, { concurrency: true })`); a child process runs through an async call (`promisify(execFile)`), since `spawnSync` and `execSync` hold the event loop; cases stop sharing fixed names, ports or one store.
- **Native tool features first, and no test hooks.** Use what the tool already does (OpenTofu's plugin cache locks itself) before a hand-built lock or mirror, and arrange each case in its own body, never in a before or after hook.
- **Community tools first.** Write a script only for a step that no tool does, and say which.

## The loop

Copy this into your response and tick it off:

```
- [ ] 1. Pick one case from data: the slowest or a failing case in the last run's JUnit (no new full run needed)
- [ ] 2. Run it alone (the runner's name filter), conditions recorded
- [ ] 3. What it waits on: CPU (time_cpu vs wall), network (ping, a timed copy), a limit (time = timeout), contention (alone vs together)
- [ ] 4. Which component: watch it (psrecord, --cpu-prof, docker events/stats, the tool's own debug log)
- [ ] 5. One change; the case alone again; numbers in the record
- [ ] 6. Bubble up: every case with the same cause, then the file
- [ ] 7. Jump to a completely different case (back to 1); gaps filed where their fix belongs
- [ ] 8. Before a commit: the gate (the full affected run), batched across fixes; its JUnit is the next data
```

## Floors

Two numbers bound how fast the suite can get without changing what it does:

- **The CPU floor:** the run's CPU time divided by the cores that run the tests. 28 CPU-minutes on 14 cores cannot finish in under 2 minutes.
- **The file floor:** the slowest test file. plain node:test runs a file's top-level tests and suites one after another, even when each suite sets its own `concurrency`, so a file costs the sum of its top-level parts unless they sit inside one suite with `{ concurrency: true }`; under the @zukhruf/nx test runner (since zukhruf 54d56c96, ADR 0026) the top-level tests of each file run at the same time, and it starts Node's default number of files (since 4a7a22db, until a machine-wide limit, #6828), so there a file costs its slowest test or its shared-state waits (probed on Node 26.13.1; zukhruf 8c1dbb65).

Say both when a target (such as "one minute") is below them: then the tests must do less work, run concurrently inside files, or run on more cores.

## Next

A case that fails for a reason other than time goes to mattpocock-skills:diagnosing-bugs. A change to a test goes through coding:write-test's gate.
