# Vite Browser-Console Forwarding

Read this reference only when a Vite application is present and the user
selected browser forwarding.

## Inspect first

Verify the installed Vite version and the actual application `vite.config.*`.
Read the installed `ServerOptions` type or source before assuming
`server.forwardConsole` exists. Do not copy a current-docs option into an older
Vite installation.

## Configuration

The smallest explicit configuration is:

```ts
export default defineConfig({
  server: {
    forwardConsole: true,
  },
});
```

In versions that support the object form:

```ts
server: {
  forwardConsole: {
    unhandledErrors: true,
    logLevels: ['warn', 'error'],
  },
},
```

`true` forwards uncaught errors, unhandled promise rejections,
`console.error`, and `console.warn`. Use the object only when the user wants
different levels.

Vite may enable forwarding automatically when it detects an AI coding agent.
The decision is made once, at server start, from environment markers; read the
resolver in the installed `dist/node` chunk to see which ones (`CLAUDECODE`,
`CURSOR_TRACE_ID`, `CODEX_*`, `AI_AGENT`, and others). A server the human
started in their own terminal carries none of them, so check the live process
environment before claiming forwarding is active. Configure it explicitly so
the behavior stops depending on who launched the server.

In the object form `logLevels` defaults to an empty list, so
`{ unhandledErrors: true }` alone forwards no console output. Leave `debug`
out unless asked: Vite's own client reports its connection and HMR activity
through `console.debug`, and forwarding it echoes that chatter into the
transcript.

## Boundaries

- This is a development-server feature, not production renderer telemetry.
- It forwards browser events to the Vite server console; it does not persist
  them. Lines arrive as `[vite] (client) [console.<level>] message`, and
  uncaught errors and rejections as `[Unhandled error]` /
  `[Unhandled rejection]` with stacks resolved through the module graph.
  Format specifiers are applied and objects are JSON-serialized.
- A `tee` transcript is still needed when the agent cannot read that console or
  the events must survive process exit.
- If structured client logging already transports the same messages, avoid
  forwarding noisy `info`, `log`, or `debug` levels without a concrete need.

## Verification

With the real Vite target running, trigger one controlled browser warning and
one controlled unhandled error. Raise the error from application source (a
temporary `throw` in a component, removed afterward), not from a DevTools
snippet or an injected script: code outside the module graph has no source
map, so its stack arrives without file and line and the source-map check
cannot pass. Confirm both arrive in the Vite console with source-mapped file
and line information, then remove the temporary fault.

Official reference:
<https://vite.dev/config/server-options#server-forwardconsole>

