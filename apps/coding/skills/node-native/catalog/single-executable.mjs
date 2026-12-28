// Building a single executable application: `node --build-sea` against the older
// way, a preparation blob that postject injects into a copy of the node binary.
// Both sides follow the steps in the docs of v26.15.1 for Linux and macOS; macOS
// also needs codesign, which comes with the system. Windows has no probe.
//
// postject can also put a resource of any name into any binary; the row is only
// about the blob of Node. pkg and nexe were not compared, so they have no row.
import { execFile } from 'node:child_process';
import { copyFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { output } from './support/child.mjs';
import { inScratch } from './support/scratch.mjs';

const exec = promisify(execFile);
const macOS = process.platform === 'darwin';

// Builds an executable with `build`, in a temp folder that is removed with all
// its files, and returns what the executable prints about itself. `built` is the
// `output` of sea.json: the file that Node writes from that config.
const printed = (built, build) =>
  inScratch(
    {
      'main.js': `const { getAsset, isSea } = require('node:sea');
        console.log(JSON.stringify({ isSea: isSea(), args: process.argv.slice(2), asset: getAsset('note', 'utf8') }));`,
      'note.txt': 'from the asset',
      'sea.json': JSON.stringify({ main: 'main.js', output: built, assets: { note: 'note.txt' } }),
    },
    async (cwd) => {
      const app = join(cwd, 'app');
      await build({ cwd, app });
      if (macOS) await exec('codesign', ['--sign', '-', app]);
      const { stdout } = await exec(app, ['world'], { cwd });
      return JSON.parse(stdout);
    },
  );

export default {
  apis: ['cli:--build-sea'],
  reviewedAt: 'v26.15.1',
  commands: {
    'postject@1.0.0-alpha.6': {
      postject: {
        native: () => printed('app', ({ cwd }) => output(['--build-sea', 'sea.json'], { cwd })),
        package: ({ bin }) =>
          printed('app.blob', async ({ cwd, app }) => {
            await output(['--experimental-sea-config', 'sea.json'], { cwd });
            await copyFile(process.execPath, app);
            if (macOS) await exec('codesign', ['--remove-signature', app]);
            const segment = macOS ? ['--macho-segment-name', 'NODE_SEA'] : [];
            const fuse = ['--sentinel-fuse', 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2'];
            await output([bin(), app, 'NODE_SEA_BLOB', 'app.blob', ...fuse, ...segment], { cwd });
          }),
      },
    },
  },
};
