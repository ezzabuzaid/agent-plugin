// A local Node mirror for the tests of the scripts that run themselves on
// another Node. It serves, the way nodejs.org/dist does, one release whose
// `node` is a small script that stands in for that Node.
import { execFile } from 'node:child_process';
import { hash } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { promisify } from 'node:util';

import { TemporaryFiles } from '@zukhruf/fs';

// The release the mirror lists. get-node takes the .tar.gz of so old a
// release, never the .tar.xz, so one archive is enough.
export const RELEASE = 'v0.12.0';

/**
 * The stand-in answers `--version` with `says`. Any other run prints its
 * arguments as a JSON array, then runs the statement `ends`.
 *
 * @param {{ says?: string, ends: string }} standIn
 */
export async function nodeMirror({ says = RELEASE, ends }) {
  await using stack = new AsyncDisposableStack();
  const dir = stack.use(await new TemporaryFiles().directory('node-mirror-'));
  const name = `node-${RELEASE}-${process.platform}-${process.arch}`;
  const archive = join(dir.path, `${name}.tar.gz`);
  await mkdir(join(dir.path, name, 'bin'), { recursive: true });
  await writeFile(
    join(dir.path, name, 'bin', 'node'),
    `#!${process.execPath}
const args = process.argv.slice(2);
if (args[0] === '--version') console.log(${JSON.stringify(says)});
else {
  console.log(JSON.stringify(args));
  ${ends}
}
`,
    { mode: 0o755 },
  );
  await promisify(execFile)('tar', ['-czf', archive, '-C', dir.path, name]);
  const bytes = await readFile(archive);
  /** @type {Map<string, string | Buffer>} */
  const files = new Map();
  files.set(
    '/index.json',
    JSON.stringify([{ version: RELEASE, lts: 'Fixture', npm: '1.0.0' }]),
  );
  files.set(
    `/${RELEASE}/SHASUMS256.txt`,
    `${hash('sha256', bytes)}  ${name}.tar.gz\n`,
  );
  files.set(`/${RELEASE}/${name}.tar.gz`, bytes);

  const server = createServer((request, response) => {
    const body = files.get(request.url ?? '');
    if (body === undefined) response.writeHead(404).end();
    else response.end(body);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  stack.defer(() => {
    server.close();
    server.closeAllConnections();
  });
  const { port } = /** @type {import('node:net').AddressInfo} */ (
    server.address()
  );
  const resources = stack.move();
  return {
    url: `http://127.0.0.1:${port}`,
    [Symbol.asyncDispose]: () => resources.disposeAsync(),
  };
}
