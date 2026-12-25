import { readFileSync } from 'node:fs';
import {
  type IncomingMessage,
  type Server,
  type ServerResponse,
  createServer,
} from 'node:http';
import { text } from 'node:stream/consumers';

import { API_BASE, accessToken } from './google-api.ts';

// The page from src/ and from the bundle's dist/main.mjs: the plugin ships src/explorer.html as it is.
const EXPLORER_PATH = new URL('../src/explorer.html', import.meta.url);

/**
 * The web explorer: `explorer.html`, and a proxy of the Google Tasks API
 * under `/api/tasks/` that signs each call with the ADC token.
 */
export function serve(options: {
  readonly directory: string;
  readonly port: number;
  readonly onListening: (url: string) => void;
}): Server {
  const { directory, port, onListening } = options;
  const handle = async (req: IncomingMessage, res: ServerResponse) => {
    const url = new URL(req.url ?? '/', `http://localhost:${port}`);

    // Proxy Google Tasks API calls with ADC token
    if (url.pathname.startsWith('/api/tasks/')) {
      try {
        const apiPath = url.pathname.replace('/api/tasks', '');
        const apiUrl = `${API_BASE}${apiPath}${url.search}`;
        const method = req.method ?? 'GET';
        const headers: Record<string, string> = {
          Authorization: `Bearer ${accessToken(directory)}`,
        };

        let body: string | undefined;
        if (method === 'PATCH' || method === 'POST') {
          headers['Content-Type'] = 'application/json';
          body = await text(req);
        }

        const apiRes = await fetch(apiUrl, {
          method,
          headers,
          body,
        });

        const responseText = await apiRes.text();
        if (!apiRes.ok) {
          console.error(
            `[proxy] ${method} ${apiPath} → ${apiRes.status}: ${responseText.slice(0, 200)}`,
          );
        }
        res.writeHead(apiRes.status, { 'Content-Type': 'application/json' });
        res.end(responseText);
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: String(err) }));
      }
      return;
    }

    const html = readFileSync(EXPLORER_PATH, 'utf8');
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(html);
  };
  const server = createServer((req, res) => {
    handle(req, res).catch((error: unknown) => {
      res.writeHead(500, { 'Content-Type': 'text/plain' });
      res.end(String(error));
    });
  });

  server.listen(port, () => onListening(`http://localhost:${port}`));
  return server;
}
