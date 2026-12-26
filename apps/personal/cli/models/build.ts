// The personal plugin installs from git with no node_modules, so `models` (bin/models) runs from committed
// bundles: dist/cli.mjs is src/cli.ts with its packages inside, and dist/probe.mjs is src/host.ts alone, the
// probe the caller sends to each host and runs there. dist/walker.mjs is the walker of @zukhruf/model-discovery:
// its DiskWalk starts `walker` with its own module's extension from the folder of that module, which in a bundle
// is the bundle's folder, so the walker sits beside cli.mjs and probe.mjs, and the caller sends it with the probe.
// None has a package that loads native files: ssh2 requires cpu-features inside a try and runs without it, and
// cpu-features builds its native file only with install scripts, which the repo does not allow (package.json
// `allowScripts`), so it stays out of the bundle.
import {
  REQUIRE_SHIM,
  bundleCommand,
  bundleOptions,
} from '@agent-plugin/coding-bundle';

const cli = {
  // ssh2 and its dependencies are CommonJS and require Node built-ins.
  ...bundleOptions(
    {
      root: import.meta.dirname,
      entry: new URL('src/cli.ts', import.meta.url).pathname,
      outfile: new URL('dist/cli.mjs', import.meta.url).pathname,
    },
    [REQUIRE_SHIM],
  ),
  external: ['cpu-features'],
  // ssh2 reads __dirname when it loads, which an ES module does not have. It makes two paths of it that this program
  // never opens: pagent.exe, which only its agent for Windows starts, and the folder of a wasm file that it holds inline.
  define: { __dirname: 'import.meta.dirname' },
};

const probe = bundleOptions({
  root: import.meta.dirname,
  entry: new URL('src/host.ts', import.meta.url).pathname,
  outfile: new URL('dist/probe.mjs', import.meta.url).pathname,
});

const walker = bundleOptions({
  root: import.meta.dirname,
  entry: '@zukhruf/model-discovery/walker',
  outfile: new URL('dist/walker.mjs', import.meta.url).pathname,
});

if (import.meta.main) await bundleCommand(cli, probe, walker);
