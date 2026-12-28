// Runs a probe against a local server, so no probe leaves the machine.
// `server` is an http.Server the entry has set up (a request listener, an
// upgrade listener); it listens on a free port of 127.0.0.1, `call` gets the
// base URL (`<scheme>://127.0.0.1:<port>`), and the server and every
// connection to it close once `call` settles.
//
//   served(server, call, { scheme }) -> what `call` returns
//   refused(call, { scheme }) -> what `call` returns
//     The same with no server: `call` gets the base URL of a port that was free
//     a moment ago, so a connection to it is refused.
import { once } from 'node:events';
import { createServer } from 'node:net';

export async function served(server, call, { scheme = 'http' } = {}) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    return await call(`${scheme}://127.0.0.1:${server.address().port}`);
  } finally {
    server.closeAllConnections();
    server.close();
  }
}

export async function refused(call, { scheme = 'http' } = {}) {
  const server = createServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address();
  server.close();
  await once(server, 'close');
  return await call(`${scheme}://127.0.0.1:${port}`);
}
