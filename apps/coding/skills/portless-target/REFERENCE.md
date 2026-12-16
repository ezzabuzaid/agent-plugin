# Portless Target — Reference

The "why" behind each step, and how to find framework quirks by reading source.
Nothing here is repo-specific — confirm everything against the target repo with
`scripts/inspect.mjs` and by reading the files it points to.

## The core principle

Portless gives a child a stable `https://<name>.localhost` URL and injects a
generic `PORT` env var. It *also* knows how to inject framework-native flags
(`--port`, host, allowed-hosts) — **but only when it launches the framework
binary directly** (`portless myapp vite`). The moment you wrap the dev server in
a task runner (`portless --name myapp -- nx run app:dev`), portless sees `nx` and
can only set `PORT`. If the framework ignores `PORT` (Vite does) or hardcodes the
port/host in config, the assigned port and the proxy mapping diverge and nothing
loads.

So the job is always: **find the four levers in the framework's dev-server
config and wire them yourself, gated on the portless marker.**

1. **Port + bind interface** — bind to `process.env.PORT` on `127.0.0.1`. Portless
   dials the app at IPv4 `127.0.0.1` (verified in the CLI: proxy target + readiness
   probe + injected `HOST`), so `host: 'localhost'` is a trap — on macOS `localhost`
   resolves `::1` first and binds IPv6-only, and the proxy gets ECONNREFUSED while
   the dev server still prints "ready". Use `127.0.0.1`, not `localhost` or `true`.
2. **Host allow-list** — admit the `.localhost` host so the host-check doesn't 403.
3. **HMR / websocket** — point the client at the proxy (`:443`, `wss`).
4. **API proxy** — proxy the API path to the backend (same-origin mode), with
   `changeOrigin: false` (loopback target — rewriting Host can break auth).

Gate on **`process.env.PORTLESS_URL`**, NOT `PORT`. Portless injects both into the
child, but `PORTLESS_URL` (the app's stable URL) exists *only* under portless,
whereas a stray `PORT` in someone's shell would wrongly flip a plain `nx run
app:dev` into portless mode (HMR forced to `wss://:443`, wrong dev port). Verified
in the portless CLI: the child spawn injects `PORT`, `PORTLESS_URL`, and
`__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS=.<tld>`. Two consequences: (a) env vars
flow through the `nx run` wrapper, but the `--port` *flag* is framework-detected
and skipped for `nx` — which is why you must read `PORT` in config; (b) for Vite
the host-allowlist is already handled by that injected env var.

## Finding framework quirks (read the config + the executor)

For each app: identify the dev-server framework, open its config, and locate
where each lever lives. Then check the Nx executor to see what it forwards.

| Framework | Port | Host allow-list | HMR / WS | API proxy |
|---|---|---|---|---|
| **Vite** | `server.port` (ignores `PORT` env) | `server.allowedHosts` (Vite ≥6 blocks unknown Host) | `server.ws.{clientPort,protocol}` (Vite 8 deprecates `server.hmr.{clientPort,protocol}`) | `server.proxy` |
| **Next.js** | `next dev -p` / `PORT` (Next *does* read `PORT`) | `allowedDevOrigins` (next.config, newer) | built-in over same origin | `next.config` `rewrites()` / route handlers |
| **Angular** | `serve` target `options.port` | `allowedHosts` (`@angular-devkit` ≥ a recent ver) | `--live-reload`/ws on host | `proxyConfig` (proxy.conf.json) |
| **webpack-dev-server** | `devServer.port` | `devServer.allowedHosts` | `devServer.client.webSocketURL` | `devServer.proxy` |
| **Node/Hono/Express backend** | reads `process.env.PORT` (usually already); bind `127.0.0.1` explicitly in dev (see below) | n/a | n/a | n/a (it's the proxy target) |

Then read the **Nx executor** for the serve target (`nx show project <app>
--json` → `targets.<serve>.executor`):
- Inferred Vite/Next/etc. targets come from an Nx plugin (`@nx/vite/plugin`,
  `@nx/next/plugin`) and **don't appear in `project.json`** — only `nx show`
  reveals them and the exact `nx run app:<target>` to wrap.
- A backend served by `@nx/js:node` just runs the built entry; note its
  `defaultConfiguration` and wrap the explicit one (`serve:development`).

## Why the other steps exist

**Pin the backend port.** Nx auto-loads each project's `.env`. If `.env` sets
`PORT` and portless injects a *different* assigned port, the override order is
fragile — the backend can bind one port while the proxy targets another (broken).
Pinning portless to `--app-port <P>` (matching `.env`) makes them agree, and
makes `http://localhost:<P>` a stable, TLS-free proxy target so the API hop never
re-enters the `:443` proxy (no hairpin, no CORS).

**Bind the backend to `127.0.0.1` explicitly (dev).** Node servers given no
hostname (`@hono/node-server` `serve()`, bare `listen(port)`) bind the
dual-stack wildcard (`::`). That stays *reachable*, but on macOS/BSD the
specific IPv4 address `127.0.0.1:<P>` remains free for any other local process
to bind (`SO_REUSEADDR` allows specific-over-wildcard) — and since both
portless and the Vite proxy dial IPv4 `127.0.0.1`, the squatter silently
captures **all** proxy traffic. This is not hypothetical: `python -m
http.server` defaults to port 8000 and tools (Codex.app previews) spawn and
respawn it. Symptom: every `/api/*` request 404s with a foreign error page
(Python's "Nothing matches the given URI" HTML, not your framework's JSON)
while both servers report healthy — a hijack, not an ECONNREFUSED. Fix at the
source: in dev, pass `hostname: '127.0.0.1'` (env-gated so containers keep the
wildcard). An exact-address listener can't be duplicated, so a would-be
squatter dies with `EADDRINUSE` instead of stealing traffic.

**`options.command` → `nx:noop` trap.** A target written as `{ "options": {
"command": "..." } }` *without* an explicit `executor` silently resolves to
`nx:noop` and does nothing. The top-level `{ "command": "..." }` shorthand
correctly expands to `nx:run-commands`. Always verify with `nx show project
<app> --json`.

**`--name X -- <cmd>` over positional `<name> <cmd>`.** `--name` explicitly
"bypasses subcommand dispatch"; `--` stops flag parsing so everything after goes
to the child verbatim. Unambiguous when a flag (e.g. `--app-port`) sits between
the name and the command.

## Networking decision, expanded

Prefer **same-origin** whenever the backend can serve the SPA, because it
reproduces production: in many self-hosted/single-host deploys one server serves
`/` (the built SPA) and `/api`, so the browser calls `/api` on its own origin.
The dev-server proxy recreates that (`/` → dev SPA + HMR, `/api` → backend), so
dev exercises the same request topology, cookies stay first-party, and there's no
CORS in the loop. Tell-tale that prod is same-origin: a catch-all static route in
the backend, and identical `FRONTEND_BASE_URL` / `BACKEND_BASE_URL`.

Go **cross-origin** only when prod genuinely splits the hosts. Then set the
frontend's API-base var to `portless get <backend-name>`, and admit the frontend
portless origin in both CORS `origin` and the auth lib's `trustedOrigins`. (Note:
a separate cross-origin path often still exists for an *embed/SDK* surface — don't
let that fool you into thinking the main app is cross-origin; check how the main
SPA is served.)

## Proxy mode, expanded

**One proxy, first starter wins.** Every `portless` command that finds no proxy
auto-starts one from its own environment (`PORTLESS_TLD`, `PORTLESS_HTTPS`,
`PORTLESS_UNPRIVILEGED`) or the settings persisted from the last start. A clean
stop keeps only the unprivileged mode: it resets TLS to off and the TLDs to
`localhost` (0.18.0 `resetProxyMarkers`), so an unprivileged proxy restarted
without `PORTLESS_HTTPS` serves plain HTTP (measured 2026-11-19). The saved TLDs
and TLS survive only an unclean exit, and an explicit `PORTLESS_TLD` replaces
them. A running proxy ignores the next command's proxy env. So if the backend target
starts the proxy with `.localhost` only, the frontend's `app.dev.<domain>`
route never gets served (the proxy refuses a hostname outside its TLDs: no TLS
certificate for it since 0.15.11, and 421 over plain HTTP since 0.15.12).
Identical proxy env on every target removes the race; Nx `targetDefaults`
keyed by the target name `portless` holds it once.

**Across repos, the running proxy's first TLD names everyone** (measured
2026-11-19, 0.18.0). A command that finds a proxy running checks only the
settings its env sets explicitly. If `PORTLESS_TLD` is set and the list differs
from the proxy's in any way, it exits 1 and prints `portless proxy stop` plus
the exact start command. With no `PORTLESS_TLD`, it registers under all of the
proxy's TLDs, and its `PORTLESS_URL`, the link it prints, uses the proxy's
first TLD. So while one repo's `dev.<domain>,localhost` proxy runs, every other
repo prints `<name>.dev.<domain>`. If that domain has a public wildcard record,
the link leaves the machine; `.localhost` still works. Pinning
`PORTLESS_TLD=localhost` in the other repos only trades that for an exit 1
against the custom proxy. Keep `PORTLESS_TLD` out unless the repo needs a real
domain, and don't install `portless service` with a custom domain first.

**Nx merge rule.** `targetDefaults` options merge into the project's options key
by key, and an object value from the project replaces the default's object
whole. Nx 24 reads a `"...": true` key inside the project's object as a spread
of the default at that position, as in JavaScript: keys after it win.

**Unprivileged vs privileged.**

| | Unprivileged (`PORTLESS_UNPRIVILEGED=1`, ≥0.15.13) | Privileged (default) |
|---|---|---|
| Who starts it | any process, including an agent with no TTY | a person typing a sudo password, each time it starts |
| Listens on | wildcard `0.0.0.0` / `::`, refuses non-loopback peers | `127.0.0.1` / `::1` |
| `/etc/hosts` | never written; run `sudo portless hosts sync` once for custom-domain names | auto-synced for every route |
| HTTPS | only with `PORTLESS_HTTPS=1` or `--https`; otherwise HTTP on :80 | on by default |
| Linux | needs `net.ipv4.ip_unprivileged_port_start` ≤ the port | sudo |

Since 0.15.13, a privileged start probes the bind before asking for sudo, and a
failed elevation exits 1 instead of silently moving to `:1355` (#528, #529).
`portless service install` takes the same mode and starts the proxy at boot.

**Changes since 0.15.5 that affect this skill**

- 0.18.0: one flag parser for every command, so an unknown flag exits 2 before
  anything runs. `--json` on `list`, `get` and `doctor`; `doctor --json` exits 1
  on a failed finding. Run-mode and proxy status lines go to stderr, so stdout
  carries only the app's output. Proxy options moved to `portless proxy --help`.
  `portless clean` asks for confirmation on a terminal and needs `--yes` otherwise.
  Commands refuse a state directory that another user owns or can write to.
- 0.17.0: `portless alias --upstream` routes an alias to an HTTP(S) service on
  loopback; `--tld` limits an alias to chosen TLDs; `worktree` options in
  `portless.json` for per-branch hostnames.
- 0.16.0: `portless compose` gives each published HTTP port of a Compose project
  a named route (database and cache ports keep their published port). Pooled
  upstream connections, so an SSE stream no longer blocks other requests.
- 0.15.12: `portless mcp` exposes routes, aliases, proxy control and doctor as
  MCP tools; misdirected hostnames get 421.
- 0.15.9: `--cloudflare` quick tunnels, route uptime in `portless list`.
- 0.15.7: the proxy no longer crashes with `ECONNRESET` when a backend restarts
  (watch-mode servers); child commands use the Node a version manager puts first
  on `PATH`; free ports are checked on every loopback and wildcard address.
- 0.15.6 / 0.15.8: Ctrl+C, a closed terminal or a crashed session stop the
  child's whole process tree; `portless prune` stops orphaned groups.

`portless.json` holds per-app settings only (`name`, `appPort`, `script`,
`worktree`), never proxy settings.

## Useful portless commands

| Command | Use |
|---|---|
| `portless --name <n> [--app-port P] -- <cmd>` | run a child under `n.<tld>` |
| `portless get <name> [--json]` | print a service's URL (cross-origin wiring) |
| `portless list [--json]` | active routes, ports, PIDs, uptime |
| `portless doctor [--json]` | health check; `--json` exits 1 on a failure |
| `portless proxy start --unprivileged --https [--tld …]` | start the proxy without sudo by hand |
| `portless proxy stop` | stop the proxy |
| `portless trust` | one-time CA install into the OS trust store (the OS may prompt) |
| `sudo portless hosts sync` | write `/etc/hosts` entries for the live routes (needed once for custom-domain names in unprivileged mode) |
| `portless service install` | run the proxy as an OS service, started at boot |
| `portless prune` | stop orphaned dev servers from crashed sessions |
| `portless mcp` | MCP server for agents (routes, aliases, proxy, doctor) |
| `nx run-many -t portless -p <fe> <be>` | start all wired apps on the shared proxy |
| `PORTLESS=0 nx run <app>:dev` | bypass portless for one run |
