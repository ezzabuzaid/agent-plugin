import { Command } from '@zukhruf/process';

/**
 * Runs `serve` of `cli` in `cwd`, with `cwd` as its only root, on a free port,
 * and resolves at the URL that it prints. The disposal stops the process.
 */
export async function serving({
  cli,
  home,
  cwd,
}: {
  readonly cli: string;
  readonly home: string;
  readonly cwd: string;
}) {
  const server = await new Command(
    process.execPath,
    [cli, 'serve', '--root', cwd],
    {
      name: `${cli} serve`,
      cwd,
      env: {
        ...process.env,
        HOME: home,
        PORT: '0',
        CLAUDE_CONFIG_DIR: undefined,
      },
      clock: globalThis,
    },
  ).start({
    ready: { line: /http:\/\/localhost:\d+$/ },
    stdin: 'ignore',
    stderr: 'inherit',
  });
  return {
    url: server.readyLine.slice(server.readyLine.indexOf('http://')),
    [Symbol.asyncDispose]: async () => server[Symbol.asyncDispose](),
  };
}
