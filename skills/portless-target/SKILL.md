---
name: portless-target
user-invocable: true
argument-hint: '<frontend-app> <backend-app>  (or blank to discover)'
description: >
  Wire an Nx app (or a coupled frontend+backend pair) into a portless dev target
  so it runs behind stable https://<name>.localhost URLs. Researches the
  monorepo first by reading each app's real serve/build executor AND the
  framework's dev-server config source to find quirks (how the port/host/proxy/
  host-check are set), determines whether the backend serves the SPA
  (same-origin) or runs cross-origin, and reads the auth library's origin/cookie
  constraints — then adds the portless target(s), the dev-server PORT/proxy/HMR
  handling, and the env changes, and verifies. Use when asked to add portless to
  an app, create a portless target, or run apps under .localhost URLs, and also
  when asked to run, start or check an Nx app's existing portless target (then
  it skips the wiring and runs the existing-target path).
allowed-tools: Read Edit Write Bash Grep Glob
---

# Portless Target

Turn Nx app(s) into portless dev targets. Portless gives each dev server a
stable `https://<name>.localhost` URL: one HTTPS reverse proxy on `:443` (local
CA, auto-trusted) injects an auto-assigned `PORT` (4000–4999) into the child.
Requires **Node 24+**. Written against **portless 0.18.0**; `inspect.mjs` warns
on an older CLI.

**Research before wiring. Read source, don't assume** — the facts differ per
repo and framework. The dangerous assumption is "portless auto-injects framework
flags": it does *only* when it launches the framework binary directly. Wrapped
in a task runner (`nx run app:dev`), portless sees `nx`, not `vite`/`next`, and
injects only the generic `PORT` env var — so you must wire the dev server by
hand. The whole skill exists to find exactly where.

## The target already exists → run and verify, skip the wiring

When `nx show project <app> --json` already resolves `targets.portless` to
`nx:run-commands`, the request is to run it. Skip Phases 2–3 and do this:

1. **Run Phase 1's `inspect.mjs` anyway.** It prints each portless target's
   full `options.env`. Those values are the dev runtime environment: they
   override `.env`, they name the side services the app expects (for example a
   staging auth server instead of a local one), and a script or server you run
   outside the target needs them passed by hand. Read them before starting
   anything else.
2. **Preflight:** `portless doctor --json` and `portless list --json`. A live
   route for the app means its server is already up: reuse it, never `--force`.
3. **Audit the wiring against Phase 3** and report each deviation, for example a
   dev-server config gated on `PORT` instead of `PORTLESS_URL`, or `host: true`
   instead of `127.0.0.1`. Report; change nothing unless asked.
4. **Launch** each target with stdout and stderr in a log file, then run
   Phase 4 in full.

## Phase 1 — Research (one command, then read the sources it points to)

From the monorepo root:

```bash
node ~/.claude/skills/portless-target/scripts/inspect.mjs <frontend-app> <backend-app>
```

It prints, per app: real targets + executors (the source of truth — inferred
targets like Vite's `dev` never appear in `project.json`), the dev-server/build
config files, how the frontend resolves its API base, whether the backend serves
the SPA, CORS, the auth lib's origin/cookie config, and env keys. It also prints
the portless version and `doctor` findings, each existing portless target's
resolved env (marking keys that no `.env` file sets), and a warning when the
targets' proxy env differs.

Then **open each dev-server config it lists and read it** for the quirks (see
[REFERENCE.md](REFERENCE.md) → "Finding framework quirks"):
- Where is the port set? Is it hardcoded or read from `process.env.PORT`?
- Is there a Host allow-list (Vite `allowedHosts`, Next `allowedDevOrigins`)?
- Is there already a `proxy`? An HMR/websocket config?
- Does the Nx executor pass flags/env through to the framework, or swallow them?

## Phase 2 — Decide networking

- **Backend serves the SPA (same-origin in prod) → same-origin (preferred).**
  Browser sees one origin; the dev server proxies `/api` to the backend; the
  frontend's API base becomes `location.origin`-relative. No CORS in the dev loop.
- **Separate origins in prod → cross-origin.** Point the frontend's API base at
  the backend's portless URL (`portless get <backend-name>`); ensure backend CORS
  + auth `trustedOrigins` admit the frontend's portless origin.

## Phase 3 — Wire (same-origin path)

Let `P` = backend's existing `.env` PORT, `proj` = a project handle (e.g. repo name).

1. **Pin the backend port** so the proxy target is stable *and* equals `.env`
   `PORT` (kills the Nx-dotenv-vs-portless `PORT` clobber): pass `--app-port P`.
2. **Add a `portless` target** to each `project.json`. Use the **top-level
   `command` shorthand** (NOT `options.command` — that silently resolves to
   `nx:noop`), and the `--name X -- <cmd>` form (robust when a flag sits between
   name and command):
   ```jsonc
   // frontend
   "portless": { "command": "portless --name frontend.<proj> -- nx run <fe>:dev" }
   // backend (use the explicit serve config, e.g. :development)
   "portless": { "command": "portless --name backend.<proj> --app-port P -- nx run <be>:serve:development" }
   ```
3. **Dev-server config** — gate on `process.env.PORTLESS_URL` (the marker portless
   injects ONLY when it launched the child — verified in the CLI source; unlike
   `PORT` it can't be set by a stray shell env), and read `PORT` for the value.
   Vite example:
   ```ts
   const underPortless = Boolean(process.env.PORTLESS_URL);
   server: {
     port: underPortless ? Number(process.env.PORT) || 5173 : 5173,
     host: underPortless ? '127.0.0.1' : 'localhost', // portless dials 127.0.0.1; 'localhost' may bind ::1-only and break the proxy
     allowedHosts: ['.localhost', /* keep existing */],
     ws: underPortless ? { clientPort: 443, protocol: 'wss' } : undefined, // not server.hmr: Vite 8 deprecates hmr.clientPort/protocol
     proxy: { '/api': { target: 'http://127.0.0.1:P', changeOrigin: false, ws: true } },
   },
   ```
   `changeOrigin: false` — the target is loopback (not the portless proxy), so
   don't rewrite the Host the backend sees; rewriting it can break auth
   cookie/origin derivation. For Vite, portless ALSO injects
   `__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS=.<tld>` via env (which flows through
   `nx run`), so `allowedHosts` there is belt-and-suspenders. For other
   frameworks apply the same levers wherever they live (REFERENCE.md): bind to
   `PORT`, allow the `.localhost` host, point HMR/WS at the proxy, proxy the API.
4. **Env:** frontend API-base var emptied → same-origin; backend keeps `PORT=P`
   and binds `127.0.0.1` explicitly in dev — a dual-stack wildcard bind leaves
   the IPv4 address the proxy dials free for stray local servers to capture
   (REFERENCE.md); set auth env per below.
5. **Proxy env, once for every target.** One proxy serves the whole machine, and
   the first target that auto-starts it fixes its settings (TLDs, HTTPS,
   privilege mode). Every `portless` target in the repo must carry the same
   `PORTLESS_*` proxy env, or start order decides which hostnames work. In Nx,
   set it once in `nx.json`:
   ```jsonc
   "targetDefaults": {
     "portless": {
       "options": {
         "env": {
           "PORTLESS_UNPRIVILEGED": "1", // no sudo: agents can start the proxy without a TTY
           "PORTLESS_HTTPS": "1"         // a stopped unprivileged proxy restarts on plain HTTP without it
         }
       }
     }
   }
   ```
   Leave `PORTLESS_TLD` out unless the repo needs a real dev domain (Auth
   constraints, below). `localhost` is already the default, and a TLD you set
   replaces the TLD list the last proxy saved, which another repo may need.
   A target with its own `options.env` replaces that default unless its env
   starts with `"...": true` (Nx 24 object spread; keys after `"..."` win).
   Confirm with `nx show project <app> --json` → `targets.portless.options.env`.
   Unprivileged mode (≥0.15.13) binds the wildcard address, which macOS grants
   a non-root process below 1024, and refuses every non-loopback peer. It never
   writes `/etc/hosts`: `.localhost` names still resolve in browsers, but a
   custom-domain name needs the one-time `sudo portless hosts sync` from Phase 4.
   On Linux it needs `net.ipv4.ip_unprivileged_port_start` ≤ 443 and exits 1
   with the `sysctl` command otherwise. Leave `PORTLESS_UNPRIVILEGED` out only
   when the user prefers the privileged proxy: then every proxy start needs
   sudo, and with no TTY it exits 1 with `Proxy is not running and no TTY is
   available for sudo`.

## Auth constraints (load-bearing — read the auth lib's config to get these right)

Read the auth library's actual config; the names differ but the rules don't:
- **baseURL** (better-auth `baseURL`, NextAuth `AUTH_URL`/`NEXTAUTH_URL`, Lucia
  origin) must be the **browser-facing origin** — the *frontend* portless URL in
  same-origin mode, not the backend's. It's one value; optimize for the portless
  path.
- **trustedOrigins / allowed origins** (better-auth `trustedOrigins`, NextAuth
  `trustHost`/CSRF) must include the frontend portless origin or POST/login is
  CSRF-rejected. Keep the plain-dev origin too.
- **Cookies** that are host-only follow the browser origin; the same-origin proxy
  keeps them first-party. Note any `sameSite`/`crossSubDomain`/`cookieDomain` the
  config sets — cross-subdomain modes change what origins share a session.
- **Real dev domain** when a strict OAuth provider (Google, Apple) or a deployed
  auth server must accept the origin: they reject `.localhost`. Use a domain you
  own as the TLD, `PORTLESS_TLD=dev.<domain>,localhost` →
  `https://<name>.dev.<domain>` (the first TLD becomes `PORTLESS_URL`), and
  admit that exact origin in the auth server's allow-list and callback URLs.
  Pin the browser-facing URL in the target env (for example the app URL the
  backend validates), because `.env` files usually hold the plain-dev value.

## Phase 4 — Verify

- [ ] `nx show project <app> --json` → `portless` resolved to `nx:run-commands`
      (not `nx:noop`), and every app's `targets.portless.options.env` carries
      the same `PORTLESS_*` keys (`inspect.mjs` flags a mismatch).
- [ ] Exit codes tell failures apart (≥0.18.0): `2` = a misspelled or unknown
      flag, rejected before anything runs; `1` = the proxy could not start.
- [ ] `portless doctor --json`: exits 1 on a failed finding. If it reports the
      CA as untrusted, hand the user `portless trust` (the OS may prompt).
- [ ] Custom-domain TLD under unprivileged mode: once the routes are live, hand
      the user `sudo portless hosts sync` (one time; it writes portless's
      managed block for the current routes, which the unprivileged proxy then
      leaves alone). Until then the name resolves through public DNS.
- [ ] Readiness: wait for HTTP 200 through the proxy, not for the route in
      `portless list`. The proxy answers 404 `No app registered` (JSON for
      non-HTML clients) while the app starts, and `curl -s` exits 0 on a 404:
      use `curl --fail`. Before the hosts entry exists, pin the name with
      `--resolve <host>:443:127.0.0.1`.

**Readiness is not verification.** A 200 on `/` says the dev server answers;
it says nothing about HMR or sign-in. Report "up" after readiness and
"verified" only after the checks below pass. Run every check against the origin
the user will browse, `PORTLESS_URL` (the first TLD), never the dev server's raw
port: with HMR pointed at `:443`, the raw port fails its websocket by design,
so errors seen there are not evidence of anything.

- [ ] **HMR (Vite):** read the token from the client, then upgrade with the
      page's `Origin`. Vite skips its token check when `Origin` is absent, so
      without the header every request gets 101 and the check proves nothing.
      ```sh
      H=https://<host>
      T=$(curl -s --fail "$H/@vite/client" | grep -oE 'wsToken = "[^"]*"' | cut -d'"' -f2)
      curl -s -i --http1.1 -N --max-time 4 -H "Origin: $H" \
        -H 'Connection: Upgrade' -H 'Upgrade: websocket' -H 'Sec-WebSocket-Version: 13' \
        -H 'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==' -H 'Sec-WebSocket-Protocol: vite-hmr' \
        "$H/?token=$T" | head -1
      ```
      Pass: `101 Switching Protocols`. Control: `?token=wrong` must get `400`.
- [ ] **Sign-in:** send the auth server the request the browser sends to start
      sign-in, with `Origin` set to the origin you will hand out, and confirm it
      accepts it (better-auth answers `INVALID_CALLBACK_URL` for an untrusted
      origin). When a target serves several TLDs, only the origin the auth
      server trusts can sign in, even though every TLD returns 200 on `/`.
- [ ] Any streamed `/api` call flows through the proxy.
- [ ] **Stop what you started** when verification ends, or tell the user the
      exact stop step. Stop a target by sending SIGINT to its `portless`
      process: since 0.15.6 portless waits for the child's process tree and
      kills what remains. `portless proxy stop` is not a per-app stop: it
      stops the shared proxy for every app on the machine.

See [REFERENCE.md](REFERENCE.md) for the per-framework quirk catalog and the
rationale behind every step.
