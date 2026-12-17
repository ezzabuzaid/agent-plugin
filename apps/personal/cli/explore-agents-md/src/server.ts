import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import {
  type IncomingMessage,
  type Server,
  type ServerResponse,
  createServer,
} from 'node:http';
import { isAbsolute, join, relative, resolve } from 'node:path';

import { findAgentsMdFolders } from './agents-md.ts';
import { buildTree } from './file-tree.ts';
import { indexHooks } from './hooks.ts';
import { indexRules } from './rules.ts';
import { indexSkills, skillSources } from './skills.ts';

// The source (src/) and the bundle (dist/cli.mjs) are one folder below the project, and the plugin ships src/.
const EXPLORER_PATH = new URL('../src/explorer.html', import.meta.url);

export interface ServeOptions {
  /** The port to listen on; 0 takes a free one. */
  readonly port: number;
  /** The user's home: ~ in hook commands, ~/.agents/skills and the agents tab's labels. */
  readonly home: string;
  /** Claude Code's config folder (~/.claude, or CLAUDE_CONFIG_DIR): the user's skills, hooks, rules and plugins. */
  readonly claude: string;
  /** The project whose .claude holds the project's skills, hooks and rules. */
  readonly cwd: string;
  /** The roots the agents tab scans for CLAUDE.md and AGENTS.md. */
  readonly roots: readonly string[];
}

function isInside(root: string, path: string): boolean {
  const rel = relative(resolve(root), resolve(path));
  return !rel.startsWith('..') && !isAbsolute(rel);
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

/**
 * The web explorer: `explorer.html`, the four tabs' data under /api/skills,
 * /api/hooks, /api/agents and /api/rules (each scanned afresh per request),
 * and /api/tree, /api/file and /api/open-vscode for a path under the
 * scanned folders.
 */
export function serve(options: ServeOptions): Server {
  const { port, home, claude, cwd, roots } = options;
  // The folders /api/tree, /api/file and /api/open-vscode may reach.
  const safeRoots = [
    ...skillSources(home, claude, cwd).map((source) => source.path),
    claude,
    join(cwd, '.claude'),
    cwd,
    ...roots,
  ];
  const isPathSafe = (path: string) =>
    safeRoots.some((root) => isInside(root, path));

  const agents = async () =>
    (await findAgentsMdFolders(roots)).map((folder) => {
      const fromHome = relative(home, folder.root);
      return {
        kind: 'agent' as const,
        source:
          fromHome && !fromHome.startsWith('..') && !isAbsolute(fromHome)
            ? `~/${fromHome}`
            : folder.root,
        ...folder,
      };
    });

  const handle = async (req: IncomingMessage, res: ServerResponse) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const path = url.searchParams.get('path') ?? '';

    switch (url.pathname) {
      case '/api/skills': {
        sendJson(res, 200, await indexSkills(home, claude, cwd));
        return;
      }
      case '/api/hooks': {
        sendJson(res, 200, await indexHooks(home, claude, cwd));
        return;
      }
      case '/api/agents': {
        sendJson(res, 200, await agents());
        return;
      }
      case '/api/rules': {
        sendJson(res, 200, await indexRules(claude, cwd));
        return;
      }
      case '/api/tree': {
        const root = url.searchParams.get('root') ?? '';
        if (!root || !isPathSafe(root)) {
          sendJson(res, 403, { error: 'Forbidden path' });
          return;
        }
        sendJson(res, 200, await buildTree(root));
        return;
      }
      case '/api/open-vscode': {
        if (req.method !== 'POST') break;
        if (!path || !isPathSafe(path)) {
          sendJson(res, 403, { error: 'Forbidden path' });
          return;
        }
        execFile('code', ['--new-window', resolve(path)], (error) => {
          if (error) sendJson(res, 500, { error: error.message });
          else sendJson(res, 200, { ok: true });
        });
        return;
      }
      case '/api/file': {
        if (!path || !isPathSafe(path)) {
          res.writeHead(403, { 'Content-Type': 'text/plain' });
          res.end('Forbidden path');
          return;
        }
        try {
          const content = await readFile(path, 'utf8');
          res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end(content);
        } catch {
          res.writeHead(404, { 'Content-Type': 'text/plain' });
          res.end('File not found');
        }
        return;
      }
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(await readFile(EXPLORER_PATH, 'utf8'));
  };

  return createServer((req, res) => {
    handle(req, res).catch((error: unknown) => {
      if (!res.headersSent) {
        sendJson(res, 500, {
          error: Error.isError(error) ? error.message : String(error),
        });
      } else {
        res.destroy();
      }
    });
  }).listen(port, '127.0.0.1');
}
