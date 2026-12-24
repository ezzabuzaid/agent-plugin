import assert from 'node:assert/strict';
import { test } from 'node:test';

import { staleFiles } from '@agent-plugin/coding-bundle';

import { options } from '../build.ts';

test('the committed bundle is what build.ts makes of the source', async () => {
  assert.deepEqual(
    await staleFiles(options),
    [],
    'stale: run npx nx run web-crawl:build',
  );
});
