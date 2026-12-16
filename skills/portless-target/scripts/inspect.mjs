#!/usr/bin/env node
// Portless-target research probe. Gathers the evidence the skill needs in one
// pass — real Nx targets/executors, dev-server config, how the frontend reaches
// the backend, the serving model, and the auth origin wiring — so the agent
// reads ONE report instead of issuing a dozen greps. It surfaces facts and
// points at the source files to read; it does NOT decide. Read the printed
// config + executor source to find framework quirks (see REFERENCE.md).
//
// Usage (from the monorepo root):
//   node inspect.mjs <app> [<app> ...]

import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const apps = process.argv.slice(2);
if (apps.length === 0) {
  console.error('usage: node inspect.mjs <app> [<app> ...]   (run from monorepo root)');
  process.exit(1);
}

const sh = (cmd, args) => {
  try {
    return execFileSync(cmd, args, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      maxBuffer: 64 * 1024 * 1024,
    }).trim();
  } catch (e) {
    return e.stdout?.toString().trim() ?? '';
  }
};

// execFileSync uses no shell, so regex strings are passed to grep verbatim.
const clip = (l) => (l.length > 200 ? l.slice(0, 200) + ' …' : l);
const grep = (pattern, path, max = 14) => {
  const out = sh('grep', [
    '-rEnI',
    '--exclude-dir=node_modules', '--exclude-dir=dist', '--exclude-dir=.nx',
    '--exclude-dir=coverage', '--exclude-dir=.vite', '--exclude-dir=build',
    '--exclude-dir=out', '--exclude-dir=.next', '--exclude-dir=test-output',
    '--include=*.ts', '--include=*.tsx', '--include=*.js',
    '--include=*.mjs', '--include=*.cjs', '--include=*.json',
    pattern, path,
  ]);
  if (!out) return '';
  return out.split('\n').slice(0, max).map((l) => '    ' + clip(l)).join('\n');
};

const banner = (t) => console.log(`\n${'═'.repeat(66)}\n${t}\n${'═'.repeat(66)}`);

banner('ENVIRONMENT');
const major = Number(process.versions.node.split('.')[0]);
console.log(`node: ${process.version} ${major >= 24 ? '(ok, ≥24)' : '(⚠ portless needs Node 24+)'}`);
const SKILL_PORTLESS = [0, 18, 0];
const portlessVersion = sh('portless', ['--version']);
const olderThanSkill = (v) => {
  const parts = v.split('.').map(Number);
  for (let i = 0; i < SKILL_PORTLESS.length; i++) {
    if ((parts[i] ?? 0) !== SKILL_PORTLESS[i]) return (parts[i] ?? 0) < SKILL_PORTLESS[i];
  }
  return false;
};
if (!portlessVersion) {
  console.log('portless: (not installed — npm i -g portless)');
} else {
  const note = olderThanSkill(portlessVersion)
    ? `(⚠ older than ${SKILL_PORTLESS.join('.')}: no --json, no strict flag parsing; unprivileged mode needs 0.15.13)`
    : '(ok)';
  console.log(`portless: ${portlessVersion} ${note}`);
  try {
    const doctor = JSON.parse(sh('portless', ['doctor', '--json']));
    console.log(`doctor: ${doctor.summary.failures} failures, ${doctor.summary.warnings} warnings`);
    for (const f of doctor.findings.filter((f) => f.status !== 'ok' && f.status !== 'info')) {
      console.log(`    ${f.status}: ${f.message}`);
    }
  } catch {
    console.log('doctor: (no JSON output — portless older than 0.18.0)');
  }
}

const proxyEnvByApp = new Map();

const CONFIG_FILES = [
  'vite.config.ts', 'vite.config.js', 'vite.config.mts', 'vite.config.mjs',
  'next.config.js', 'next.config.mjs', 'next.config.ts',
  'webpack.config.js', 'rsbuild.config.ts', 'angular.json', 'project.json',
];

const PROBES = {
  'PORT read (backend listens on this)': 'process\\.env\\.PORT|env\\.PORT|PORT \\?\\?',
  'API base URL resolution (how FE reaches BE)': 'VITE_API_URL|REACT_APP_API|NEXT_PUBLIC_API|API_URL|location\\.origin|baseUrl|baseURL',
  'SPA served by backend? (catch-all ⇒ same-origin)': "serveStatic|sendFile|express\\.static|fastifyStatic|index\\.html|get\\(['\"]\\*|notFound\\(",
  'CORS': 'cors\\(|Access-Control-Allow|allowedOrigins|allowOrigin',
  'Auth lib + origin/cookie constraints': 'betterAuth|better-auth|NextAuth|next-auth|lucia|@clerk|trustedOrigins|sameSite|crossSubDomain|cookieDomain',
};

for (const app of apps) {
  banner(`APP: ${app}`);
  let proj;
  try {
    proj = JSON.parse(sh('npx', ['nx', 'show', 'project', app, '--json']));
  } catch {
    console.log('  ⚠ `nx show project` failed — not an Nx project, or run from the workspace root.');
    continue;
  }
  const root = proj.root ?? proj.sourceRoot ?? '.';
  console.log(`root: ${root}`);

  console.log('\n— REAL TARGETS (source of truth; inferred targets appear ONLY here, not in project.json) —');
  for (const [name, t] of Object.entries(proj.targets ?? {})) {
    const cfg = t.defaultConfiguration ? ` default=${t.defaultConfiguration}` : '';
    const cmd = t.options?.command ? `  cmd="${t.options.command}"` : '';
    console.log(`    ${name.padEnd(14)} ${(t.executor ?? '?')}${cfg}${cmd}`);
  }

  const portlessTarget = proj.targets?.portless;
  if (portlessTarget) {
    const targetEnv = portlessTarget.options?.env ?? {};
    const proxyEnv = Object.fromEntries(
      Object.entries(targetEnv)
        .filter(([key]) => key.startsWith('PORTLESS_'))
        .sort(([a], [b]) => a.localeCompare(b)),
    );
    proxyEnvByApp.set(app, proxyEnv);
    console.log(`\n— PORTLESS PROXY ENV (resolved, must match on every portless target) —\n    ${JSON.stringify(proxyEnv)}`);

    const dotenvKeys = new Set();
    for (const n of ['.env', '.env.local', '.local.env']) {
      if (!existsSync(join(root, n))) continue;
      for (const line of readFileSync(join(root, n), 'utf8').split('\n')) {
        const m = line.match(/^\s*([A-Z0-9_]+)\s*=/);
        if (m) dotenvKeys.add(m[1]);
      }
    }
    const appEnv = Object.entries(targetEnv).filter(([key]) => !key.startsWith('PORTLESS_'));
    console.log('\n— PORTLESS TARGET ENV (the dev runtime env: overrides .env; a run outside the target needs these) —');
    if (appEnv.length === 0) console.log('    (none beyond the proxy env)');
    for (const [key, value] of appEnv) {
      const note = dotenvKeys.has(key) ? 'overrides .env' : 'not in .env: only the target sets this';
      console.log(`    ${key}=${value}   (${note})`);
    }
  }

  console.log('\n— DEV-SERVER / BUILD CONFIG (READ these for port/host/proxy/allowedHosts/ws/hmr quirks) —');
  for (const f of CONFIG_FILES) {
    const p = join(root, f);
    if (!existsSync(p)) continue;
    console.log(`  • ${p}`);
    const lines = grep('(server *:|devServer|[^A-Za-z]port[^A-Za-z]|host *:|proxy|allowedHosts|[^A-Za-z]ws *:|hmr|basePath|base *:)', p, 30);
    if (lines) console.log(lines);
    // Vite 8 marks server.hmr.{clientPort,protocol} @deprecated (use server.ws),
    // and typescript-eslint's no-deprecated fails on them.
    if (f.startsWith('vite.config') && grep('(clientPort|protocol) *:', p) && grep('hmr *:', p))
      console.log('    ⚠ server.hmr.{clientPort,protocol} is deprecated in Vite 8: move them to server.ws');
  }

  for (const [label, pat] of Object.entries(PROBES)) {
    console.log(`\n— ${label} —`);
    const hits = grep(pat, root);
    // grep exits 1 with no output when nothing matches the pattern.
    if (hits) console.log(hits);
    else console.log('    (none found)');
  }

  console.log('\n— ENV FILES (keys only, values redacted) —');
  let any = false;
  for (const n of readdirSync(root)) {
    if (n !== '.env' && !n.startsWith('.env.')) continue;
    any = true;
    console.log(`  • ${join(root, n)}`);
    for (const line of readFileSync(join(root, n), 'utf8').split('\n')) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=/);
      if (m) console.log(`      ${m[1]}=…`);
    }
  }
  if (!any) console.log('    (none)');
}

const distinctProxyEnvs = new Set([...proxyEnvByApp.values()].map((env) => JSON.stringify(env)));
if (distinctProxyEnvs.size > 1) {
  banner('⚠ PORTLESS PROXY ENV DIFFERS BETWEEN TARGETS');
  for (const [app, env] of proxyEnvByApp) console.log(`  ${app.padEnd(24)} ${JSON.stringify(env)}`);
  console.log('  The first target to auto-start the proxy decides its TLDs and mode. Put the env in nx.json targetDefaults.portless.');
}

banner('DECIDE (reason from the evidence above — do not assume)');
console.log(`  • Same-origin if the backend serves the SPA (catch-all static route). Else cross-origin.
  • Pin the backend port (--app-port = its .env PORT) so the proxy target is stable AND matches .env
    (avoids the Nx-dotenv-vs-portless PORT clobber).
  • READ each dev-server config + its Nx executor wiring: a task-runner-wrapped dev server
    (e.g. \`nx run app:dev\`) bypasses portless's framework auto-detection, so YOU must wire
    PORT / host / proxy / host-allowlist / HMR by hand. Find WHERE by reading the config source.
  • Auth: set baseURL to the BROWSER-facing origin; add the frontend's portless origin to the auth
    lib's trustedOrigins/allowed-origins, or login is CSRF-rejected. Strict OAuth providers reject
    .localhost: use PORTLESS_TLD=dev.<your-domain>,localhost.
  • Proxy env (PORTLESS_UNPRIVILEGED=1, PORTLESS_HTTPS=1) goes once in nx.json
    targetDefaults.portless; a target with its own env starts it with "...": true.
    Set PORTLESS_TLD only for a real dev domain: a set TLD replaces the TLDs another repo saved.`);
