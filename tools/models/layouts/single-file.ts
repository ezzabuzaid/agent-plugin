import { dirname, extname } from 'node:path';

import { isOnnxExternalData, onnxGraphName } from '../formats/onnx.ts';
import { type Found, type Layout, modelOf } from './layout.ts';

/**
 * The graph an ONNX external-data file belongs to: the `.onnx` file of its stem in the same folder, else the only
 * `.onnx` file there.
 */
function graphOf(data: Found, graphs: readonly Found[]): Found | undefined {
  const folder = dirname(data.file.path);
  const named = onnxGraphName(data.name);
  const inFolder = graphs.filter(
    (each) => dirname(each.file.path) === folder && each.name.endsWith('.onnx'),
  );
  return (
    inFolder.find((each) => each.name === named) ??
    (inFolder.length === 1 ? inFolder[0] : undefined)
  );
}

/**
 * Each file nothing else claimed is a model of its own, named after the file; an ONNX external-data file joins the
 * model of its graph.
 */
export const singleFile: Layout = {
  name: 'single-file',
  async claim(found) {
    const graphs = found.filter((each) => !isOnnxExternalData(each.name));
    const joined = new Map<Found, Found[]>(graphs.map((each) => [each, []]));
    for (const data of found.filter((each) => isOnnxExternalData(each.name))) {
      const graph = graphOf(data, graphs);
      if (graph === undefined) {
        joined.set(data, []);
      } else {
        joined.get(graph)?.push(data);
      }
    }
    return {
      models: [...joined].map(([each, data]) =>
        modelOf(
          each.name.slice(0, each.name.length - extname(each.name).length),
          [each, ...data],
        ),
      ),
      rest: [],
    };
  },
};
