import { extname } from 'node:path';

import { type Layout, modelOf } from './layout.ts';

/** Each file nothing else claimed is a model of its own, named after the file. */
export const singleFile: Layout = {
  name: 'single-file',
  async claim(found) {
    return {
      models: found.map((each) =>
        modelOf(
          each.name.slice(0, each.name.length - extname(each.name).length),
          [each],
        ),
      ),
      rest: [],
    };
  },
};
