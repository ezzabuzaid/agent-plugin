// The monthly report. Loads a large charting and PDF stack.
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

export function report() {
  const charts = require('./vendor/charts.cjs');
  return charts.render();
}
