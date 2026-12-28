// Runs the inventory as a user does: a repository of files, a surface snapshot,
// a catalog folder, and e18e manifests served over HTTP.
import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

export const script = fileURLToPath(
  new URL('../src/inventory.mjs', import.meta.url),
);

const EMPTY = { mappings: {}, replacements: {} };
const NO_MANIFESTS = {
  native: EMPTY,
  'micro-utilities': EMPTY,
  preferred: EMPTY,
};

// git with none of the developer's config.
export const gitEnv = (home) => ({
  PATH: process.env.PATH,
  HOME: home,
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
});

export async function write(path, content) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, content);
}

export async function repoWith(dir, files) {
  for (const [path, content] of Object.entries(files))
    await write(join(dir, path), content);
  await promisify(execFile)('git', ['init', '-q', dir], { env: gitEnv(dir) });
}

/** Runs `inventory`, the source or a built copy of it, on `repo`. */
export async function runInventory(
  signal,
  repo,
  args,
  home,
  inventory = script,
) {
  const child = spawn(process.execPath, [inventory, repo, ...args], {
    env: gitEnv(home),
    signal,
    killSignal: 'SIGKILL',
  });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (chunk) => (stdout += chunk));
  child.stderr.on('data', (chunk) => (stderr += chunk));
  const [status] = await once(child, 'close');
  return { status, stderr, json: stdout ? JSON.parse(stdout) : null };
}

export async function listen(handler) {
  const server = createServer(handler);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return server;
}

/**
 * A run on the surface, the catalog and the manifests given, which `dir` holds
 * beside the repository. The surface is of this Node unless `node` says
 * otherwise.
 *
 * @param {AbortSignal} signal
 * @param {string} dir
 * @param {string} repo
 * @param {{ node?: string, apis?: Record<string, unknown>, entries?: Record<string, string>, manifests?: Record<string, unknown>, inventory?: string }} [options]
 */
export async function scan(
  signal,
  dir,
  repo,
  {
    node = process.version,
    apis = {},
    entries = {},
    manifests = NO_MANIFESTS,
    inventory,
  } = {},
) {
  await write(join(dir, 'surface.json'), JSON.stringify({ node, apis }));
  await mkdir(join(dir, 'catalog'), { recursive: true });
  for (const [id, source] of Object.entries(entries))
    await write(join(dir, 'catalog', `${id}.mjs`), source);
  const server = await listen((request, response) => {
    const body =
      manifests[request.url.match(/^\/manifests\/([\w-]+)\.json$/)?.[1]];
    if (!body) return response.writeHead(404).end();
    response
      .writeHead(200, { 'content-type': 'application/json' })
      .end(JSON.stringify(body));
  });
  try {
    const e18e = `http://127.0.0.1:${/** @type {import('node:net').AddressInfo} */ (server.address()).port}/manifests`;
    const args = [
      '--surface',
      join(dir, 'surface.json'),
      '--catalog',
      join(dir, 'catalog'),
      '--e18e',
      e18e,
    ];
    return await runInventory(signal, repo, args, dir, inventory);
  } finally {
    server.close();
  }
}

export function findWorkspace(json, path) {
  const found = json.workspaces.find((item) => item.path === path);
  if (!found)
    throw new Error(
      `no workspace ${path} in ${json.workspaces.map((item) => item.path).join(', ')}`,
    );
  return found;
}
