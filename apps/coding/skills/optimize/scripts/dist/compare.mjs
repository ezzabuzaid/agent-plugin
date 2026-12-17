import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  atomicWrite
} from "./chunks/chunk-PWNZFKWE.mjs";
import {
  Heatmap,
  ManyToOneVerdicts,
  Note,
  Ratio,
  RiskAwareDecision,
  RunLog,
  RunPair,
  Scatter,
  SearchSpace,
  SearchSpaceError,
  StaleSweepError,
  Table,
  branches,
  caseIds,
  count,
  defaultRng,
  devCases,
  insertTestRead,
  label,
  pairTests,
  pairedComparison,
  quoted,
  readMeta,
  readQualityResponses,
  readResponses,
  readTestRead,
  ruleMeasures,
  signed,
  simultaneousNotation
} from "./chunks/chunk-3VQZQPFB.mjs";
import {
  Holm,
  IidBootstrap,
  LeastSquares,
  Linear,
  MissingError,
  PairedPermutation,
  PercentileInterval,
  RankDeficientError,
  SQLITE_CONSTRAINT_UNIQUE,
  mean,
  open,
  sqliteResultCode
} from "./chunks/chunk-LHMHTEBU.mjs";
import "./chunks/chunk-TBPU2GFV.mjs";
import "./chunks/chunk-JO3HUCP3.mjs";

// scripts/compare.ts
import { basename as basename2, dirname, extname, join as join2, resolve } from "node:path";
import { parseArgs } from "node:util";

// node_modules/@zukhruf/search-space/dist/analysis/main-effects.js
function mainEffects(space, responses, { level = 0.95 } = {}) {
  const all2 = branches(space.factors, "owners");
  const grouped = Map.groupBy(responses.map((response) => run(space, response)), ({ values }) => (
    // A configuration holds a value for every owner its levels choose, and two branches differ at an
    // owner, so it matches one branch.
    all2.findIndex((slots) => slots.every((slot2) => slot2.kind !== "fixed" || values.get(slot2.name) === slot2.value))
  ));
  return all2.flatMap((slots, index) => {
    const group = grouped.get(index);
    return group === void 0 ? [] : [fitBranch(slots, group, level)];
  });
}
function run(space, { configuration: configuration2, value: value3 }) {
  if (!Number.isFinite(value3))
    throw new RangeError(`The response of ${JSON.stringify(configuration2.values)} is ${value3}, not a finite number`);
  const checked = space.configuration(configuration2.values);
  return { values: new Map(Object.entries(checked.values)), value: value3 };
}
function fitBranch(slots, runs, level) {
  const branch = Object.fromEntries(slots.flatMap((slot2) => slot2.kind === "fixed" ? [[slot2.name, slot2.value]] : []));
  const coded = slots.flatMap((slot2) => {
    if (slot2.kind === "fixed" || slot2.kind === "levels" && slot2.values.length === 1)
      return [];
    const held2 = new Set(runs.map(({ values: values2 }) => values2.get(slot2.name)));
    const values = slot2.kind === "levels" ? slot2.values.filter((value3) => held2.has(value3)) : [...held2].filter((value3) => typeof value3 === "number").sort((a, b) => a - b);
    return [{ name: slot2.name, values }];
  });
  const constant = coded.filter(({ values }) => values.length < 2);
  if (constant.length > 0)
    throw new SearchSpaceError(`The runs of the branch ${JSON.stringify(branch)} hold one value of ${quoted(constant.map(({ name }) => name))}, so their effects cannot be separated from the mean; run at least two values of each factor.`);
  const factorOf = coded.flatMap(({ name, values }) => values.slice(1).map(() => name));
  const x = runs.map(({ values: row }) => [
    1,
    ...coded.flatMap(({ name, values }) => {
      const at = values.indexOf(row.get(name));
      const reference = values.length - 1;
      return values.slice(0, reference).map((_, column2) => at === reference ? -1 : at === column2 ? 1 : 0);
    })
  ]);
  const fit = fitModel(x, runs.map(({ value: value3 }) => value3), branch, factorOf);
  const estimate = (value3, standardError) => {
    const { low, high } = fit.interval(value3, standardError, level);
    return { estimate: value3, standardError, interval: { low, high } };
  };
  let column = 1;
  const factors = coded.map(({ name, values }) => {
    const first = column;
    const reference = values.length - 1;
    column += reference;
    const columns = Array.from({ length: reference }, (_, at) => first + at);
    const levels = values.slice(0, reference).map((value3, at) => ({
      value: value3,
      effect: estimate(fit.coefficients[first + at], fit.standardErrors[first + at])
    }));
    const sum = columns.reduce((total2, at) => total2 + fit.coefficients[at], 0);
    const variance = columns.reduce((total2, row) => total2 + columns.reduce((inner, at) => inner + fit.covariance[row][at], 0), 0);
    return {
      name,
      levels: [
        ...levels,
        {
          value: values[reference],
          effect: estimate(-sum, Math.sqrt(variance))
        }
      ]
    };
  });
  return {
    branch,
    mean: estimate(fit.coefficients[0], fit.standardErrors[0]),
    factors,
    residualDf: fit.residualDf
  };
}
function fitModel(x, y, branch, factorOf) {
  try {
    return new LeastSquares(x, y);
  } catch (error) {
    if (error instanceof RankDeficientError) {
      const aliased = [
        ...new Set(error.dependentColumns.map((column) => factorOf[column - 1]))
      ];
      throw new SearchSpaceError(`The runs of the branch ${JSON.stringify(branch)} cannot separate the effects of ${quoted(aliased)} from the effects of the factors declared before them; run a design that varies them independently, such as screening.`, { cause: error });
    }
    const parameters = x[0].length;
    if (error instanceof RangeError && x.length <= parameters)
      throw new RangeError(x.length === parameters ? `The ${x.length} runs of the branch ${JSON.stringify(branch)} estimate its ${parameters} parameters exactly and leave no residual degrees of freedom; replicate the design to estimate the standard errors.` : `The ${x.length} runs of the branch ${JSON.stringify(branch)} are fewer than its ${parameters} parameters; run at least ${parameters} configurations, such as a screening design, and replicate the design to estimate the standard errors.`, { cause: error });
    throw error;
  }
}

// scripts/compare-quality.ts
import { basename } from "node:path";

// node_modules/@zukhruf/evals/dist/report/page.js
var Page = class {
  title;
  sections;
  constructor(title, sections) {
    this.title = title;
    this.sections = sections;
  }
};

// node_modules/@zukhruf/evals/dist/report/data-tables.js
var plain = (text3) => ({ text: text3, tone: "neutral" });
var marks = {
  agree: { icon: "\u2713", label: "agrees" },
  near: { icon: "\u2248", label: "near" },
  disagree: { icon: "\u2717", label: "disagrees" },
  "only-expected": { icon: "\u2212", label: "only expected" },
  "only-actual": { icon: "+", label: "only actual" }
};
var tones = {
  good: "\u2713",
  bad: "\u2717",
  neutral: ""
};
var fixed = (value3) => Number.isNaN(value3) ? "\u2014" : value3.toFixed(3);
var kept = (interval) => interval === void 0 || interval.resamples === interval.nResamples ? "" : ` from ${count(interval.resamples)} of ${count(interval.nResamples)} resamples`;
var withEnds = (value3, ends) => ends === void 0 || Number.isNaN(ends.low) && Number.isNaN(ends.high) ? fixed(value3) : `${fixed(value3)} [${fixed(ends.low)}, ${fixed(ends.high)}]`;
var verdictCells = {
  better: { text: "better", tone: "good" },
  worse: { text: "worse", tone: "bad" },
  inconclusive: { text: "no difference", tone: "neutral" },
  untested: { text: "untested", tone: "neutral" }
};
var difference = ({ difference: { observed, low, high } }) => `${signed(observed)} [${signed(low)}, ${signed(high)}]`;
var total = (experiment, name) => fixed(experiment.total(name).ratio.quotient ?? Number.NaN);

// node_modules/@zukhruf/evals/dist/report/script.js
var script = `
const tip = document.getElementById('tip');
let shown = null;
function show(target) {
  const { title, rows } = JSON.parse(target.dataset.tip);
  const head = document.createElement('div');
  head.className = 'tip-title';
  head.textContent = title;
  tip.replaceChildren(head, ...rows.map(([value, label, series]) => {
    const row = document.createElement('div');
    row.className = 'tip-row';
    const swatch = document.createElement('span');
    swatch.className = 'tip-key';
    if (series) swatch.dataset.series = series;
    const strong = document.createElement('strong');
    strong.textContent = value;
    const text = document.createElement('span');
    text.textContent = label;
    row.append(swatch, strong, text);
    return row;
  }));
  tip.hidden = false;
  shown = target;
}
function place(x, y) {
  const { width, height } = tip.getBoundingClientRect();
  const left = Math.min(x + 14, innerWidth - width - 8);
  const top = y + 14 + height > innerHeight ? y - height - 14 : y + 14;
  tip.style.left = Math.max(8, left) + 'px';
  tip.style.top = Math.max(8, top) + 'px';
}
function hide() {
  tip.hidden = true;
  shown = null;
}
function track(event) {
  const target = event.target.closest?.('[data-tip]');
  if (!target) return hide();
  if (target !== shown) show(target);
  place(event.clientX, event.clientY);
}
document.addEventListener('pointermove', track);
document.addEventListener('pointerdown', track);
document.documentElement.addEventListener('pointerleave', hide);
document.addEventListener('focusin', (event) => {
  const target = event.target.closest?.('[data-tip]');
  if (!target) return;
  show(target);
  const box = target.getBoundingClientRect();
  place(box.left + box.width / 2, box.bottom);
});
document.addEventListener('focusout', hide);
`;

// node_modules/@zukhruf/evals/dist/report/styles.js
var dark = `
  --page: #101318; --raised: #171b21; --ink: #eef1f4; --ink-2: #b6bdc7; --muted: #8b93a0;
  --grid: #242931; --axis: #3a414b; --other: #4a515c;
  --good-ink: #0ca30c; --bad-ink: #e66767; --wash: rgba(255, 255, 255, 0.05); --ring: rgba(255, 255, 255, 0.12);
  --heat-lo: #18212d; --heat-hi: #86b6ef; --shadow: 0 8px 24px rgba(0, 0, 0, 0.5);
  --s0: #338ced; --s1: #e76624; --s2: #00a888; --s3: #d28e05; --s4: #e24d8b; --s5: #0aac23; --s6: #9887ef; --s7: #eb6263;
  color-scheme: dark;
`;
var styles = `
:root {
  --page: #ffffff;
  --raised: #f4f6f9;
  --ink: #10151c;
  --ink-2: #4a5361;
  --muted: #6c7481;
  --grid: #e6e9ee;
  --axis: #c3c9d2;
  --other: #c9ced6;
  --good-ink: #006300;
  --bad-ink: #b3261e;
  --wash: rgba(16, 21, 28, 0.05);
  --ring: rgba(16, 21, 28, 0.12);
  --heat-lo: #eef3fa;
  --heat-hi: #104281;
  --shadow: 0 8px 24px rgba(16, 21, 28, 0.14);
  --s0: #257de0; --s1: #f47230; --s2: #00b894; --s3: #f2a600; --s4: #ee7fac; --s5: #008a17; --s6: #6a4ce2; --s7: #ec4647;
  --sans: "IBM Plex Sans", system-ui, -apple-system, "Segoe UI", sans-serif;
  --mono: "IBM Plex Mono", ui-monospace, "SF Mono", Menlo, monospace;
}
@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) {${dark}}
}
:root[data-theme="dark"] {${dark}}
* { box-sizing: border-box; }
body { margin: 0; background: var(--page); color: var(--ink); font: 400 1rem/1.55 var(--sans); }
table { font: inherit; color: inherit; border-collapse: collapse; }
p, h1, h2, ul, figure { margin: 0; }
ul { padding: 0; list-style: none; }
:focus-visible { outline: 2px solid var(--s0); outline-offset: 2px; }
[data-series="0"] { --c: var(--s0); } [data-series="1"] { --c: var(--s1); } [data-series="2"] { --c: var(--s2); } [data-series="3"] { --c: var(--s3); }
[data-series="4"] { --c: var(--s4); } [data-series="5"] { --c: var(--s5); } [data-series="6"] { --c: var(--s6); } [data-series="7"] { --c: var(--s7); }
[data-series="other"] { --c: var(--other); }
[data-tone="good"] { color: var(--good-ink); }
[data-tone="bad"] { color: var(--bad-ink); }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.icon { font-family: var(--sans); margin-right: 0.25rem; }

.page {
  max-width: 64rem; margin: 0 auto; display: grid; grid-template-columns: minmax(0, 1fr); gap: 4rem;
  padding-block: 3.5rem 3rem;
  padding-left: max(16px, env(safe-area-inset-left, 0px));
  padding-right: max(16px, env(safe-area-inset-right, 0px));
}
h1 { font-size: clamp(2rem, 5vw, 3.25rem); line-height: 1.06; font-weight: 600; letter-spacing: -0.025em; text-wrap: balance; max-width: 24ch; }
.section { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1.5rem; border-top: 1px solid var(--grid); padding-top: 2.25rem; }
h2 { font-size: clamp(1.25rem, 2.6vw, 1.625rem); line-height: 1.25; font-weight: 600; letter-spacing: -0.015em; text-wrap: balance; max-width: 44rem; }
.note { color: var(--ink-2); max-width: 44rem; }
.chart { display: grid; grid-template-columns: minmax(0, 1fr); gap: 0.75rem; }
.legend { display: flex; flex-wrap: wrap; gap: 0.5rem 1.25rem; font-size: 0.8125rem; color: var(--ink-2); }
.legend li { display: inline-flex; align-items: center; gap: 0.5rem; }
.legend li::before { content: ""; width: 1rem; height: 2px; border-radius: 1px; background: var(--c); }

.bars { display: grid; grid-template-columns: minmax(7rem, 14rem) minmax(0, 1fr) minmax(9rem, auto); }
.bar-row, .bar-axis { display: grid; grid-column: 1 / -1; grid-template-columns: subgrid; align-items: center; }
.bar-row { border-radius: 4px; cursor: default; }
.bar-row:hover, .bar-row:focus-visible { background: var(--wash); }
.bar-name { font-size: 0.875rem; padding: 0 0.75rem 0 0.25rem; }
.bar-track {
  position: relative; height: 2.5rem;
  background-image: linear-gradient(to right, var(--grid) 1px, transparent 1px); background-size: 25% 100%;
  border-right: 1px solid var(--grid);
}
.bar { position: absolute; left: 0; top: 50%; translate: 0 -50%; height: 1.25rem; width: var(--x); background: var(--s0); border-radius: 0 4px 4px 0; }
.whisker { position: absolute; top: 50%; left: var(--a); width: calc(var(--b) - var(--a)); height: 0; border-top: 1.5px solid var(--ink); }
.whisker::before, .whisker::after { content: ""; position: absolute; top: -0.4375rem; height: 0.75rem; width: 1.5px; background: var(--ink); }
.whisker::before { left: 0; }
.whisker::after { right: 0; }
.bar-ref { position: absolute; top: 0; bottom: 0; left: var(--x); width: 1.5px; translate: -50% 0; background: var(--ink-2); }
.bar-value { padding-left: 0.75rem; font: 500 0.8125rem var(--mono); font-variant-numeric: tabular-nums; white-space: nowrap; }
.bar-value small { font-size: 0.75rem; color: var(--muted); font-weight: 400; }
.bar-ticks, .x-ticks, .ref-labels { position: relative; height: 1.5rem; font: 0.75rem var(--mono); color: var(--muted); }
.bar-ticks span, .x-ticks span, .ref-labels span { position: absolute; left: var(--x); translate: -50% 0; top: 0.25rem; white-space: nowrap; }
.ref-labels span { color: var(--ink-2); font-weight: 500; translate: calc(var(--x) * -1) 0; }
.x-ticks span:first-child { translate: 0 0; }
.x-ticks span:last-child:not(:first-child) { translate: -100% 0; }

.frame { display: grid; grid-template-columns: minmax(0, 1fr); gap: 0.25rem; padding-left: 2.75rem; }
.plot { position: relative; height: 16rem; margin: 0.75rem 0.75rem 0 0.75rem; }
.plot.square { height: auto; aspect-ratio: 1; }
.frame.square { max-width: 30rem; }
.plot svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
.gridline { position: absolute; left: -0.75rem; right: -0.75rem; top: var(--y); height: 1px; background: var(--grid); }
.gridline span { position: absolute; right: calc(100% + 0.5rem); top: 0; translate: 0 -50%; font: 0.75rem var(--mono); color: var(--muted); }
.vline { position: absolute; top: -0.75rem; bottom: -0.75rem; left: var(--x); width: 1px; background: var(--grid); }
.diagonal { stroke: var(--axis); stroke-width: 1.5; }
.diagonal-label { position: absolute; left: 1.5rem; bottom: 0.25rem; font: 0.75rem var(--mono); color: var(--muted); }
.axis-title { font-size: 0.75rem; color: var(--ink-2); }
.axis-title.x { text-align: right; margin-inline: 0.75rem; }
.line { fill: none; stroke: var(--c); stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
.ends-band { fill: var(--c); opacity: 0.12; }
.dot { position: absolute; left: var(--x); top: var(--y); width: 8px; height: 8px; translate: -50% -50%; border-radius: 50%; background: var(--c); box-shadow: 0 0 0 2px var(--page); pointer-events: none; }
.point { position: absolute; left: var(--x); top: var(--y); width: 24px; height: 24px; translate: -50% -50%; border-radius: 50%; cursor: default; }
.point::before { content: ""; position: absolute; inset: 8px; border-radius: 50%; background: var(--s0); box-shadow: 0 0 0 2px var(--page); }
.point:hover::before, .point:focus-visible::before { background: var(--ink); }
.step { position: absolute; top: 0; bottom: 0; left: var(--a); width: calc(var(--b) - var(--a)); }
.hair { position: absolute; top: 0; bottom: 0; left: var(--h); width: 1px; background: var(--ink-2); opacity: 0; }
.step:hover .hair, .step:focus-visible .hair { opacity: 0.6; }
.step:focus-visible { outline-offset: -2px; }
.x-ticks { margin-inline: 0.75rem; }

.heat-scroll, .table-scroll { overflow-x: auto; }
.heat-scroll, .table-scroll { position: relative; }
.heat { display: grid; grid-template-columns: minmax(10rem, 2fr) repeat(var(--cols), minmax(3rem, 1fr)); gap: 2px; min-width: calc(10rem + var(--cols) * 3.25rem); }
.heat-row { display: grid; grid-column: 1 / -1; grid-template-columns: subgrid; }
.heat-col { font-size: 0.75rem; line-height: 1.2; color: var(--ink-2); text-align: center; align-self: end; padding-bottom: 0.375rem; }
.heat-name { font: 0.75rem/1.35 var(--mono); color: var(--ink-2); padding: 0.375rem 0.75rem 0.375rem 0; align-self: center; }
.heat-cell { min-height: 2rem; border-radius: 2px; background: color-mix(in oklab, var(--heat-hi) calc(var(--v) * 100%), var(--heat-lo)); }
.heat-cell[data-missing] { background: var(--page); outline: 1px dashed var(--axis); outline-offset: -1px; }
.heat-cell:hover, .heat-cell:focus-visible { outline: 2px solid var(--ink); outline-offset: -2px; }
.scale { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; font: 0.75rem var(--mono); color: var(--muted); }
.scale-bar { width: 8rem; height: 0.5rem; border-radius: 2px; background: linear-gradient(in oklab to right, var(--heat-lo), var(--heat-hi)); outline: 1px solid var(--ring); outline-offset: -1px; }

table { width: 100%; font-size: 0.8125rem; }
th, td { text-align: right; padding: 0.5rem 0.75rem; border-bottom: 1px solid var(--grid); white-space: nowrap; font-variant-numeric: tabular-nums; }
th:first-child, td:first-child { text-align: left; white-space: normal; min-width: 10rem; }
tbody th { font-weight: 400; }
thead th { font-size: 0.75rem; font-weight: 500; color: var(--ink-2); background: var(--raised); }
.pairs-title { font-weight: 600; font-size: 0.9375rem; }
.pairs td, .pairs th { text-align: left; white-space: normal; vertical-align: top; }
.pairs code { font: 0.75rem var(--mono); }
.pairs td.mark { white-space: nowrap; font-weight: 500; }
.pairs [data-mark="agree"] .mark { color: var(--good-ink); }
.pairs [data-mark="near"] .mark { color: var(--ink-2); }
.pairs [data-mark="disagree"] .mark, .pairs [data-mark="only-expected"] .mark, .pairs [data-mark="only-actual"] .mark { color: var(--bad-ink); }

.tip {
  position: fixed; z-index: 20; pointer-events: none; max-width: 20rem;
  background: var(--page); color: var(--ink); border: 1px solid var(--ring); border-radius: 6px; box-shadow: var(--shadow);
  padding: 0.5rem 0.75rem; font-size: 0.75rem; display: grid; gap: 0.25rem;
}
.tip-title { color: var(--ink-2); font-weight: 500; margin-bottom: 0.125rem; }
.tip-row { display: grid; grid-template-columns: 0.75rem auto 1fr; align-items: center; gap: 0.5rem; }
.tip-row strong { font: 600 0.75rem var(--mono); font-variant-numeric: tabular-nums; }
.tip-row span:last-child { color: var(--ink-2); }
.tip-key { height: 2px; border-radius: 1px; background: var(--c, transparent); }

@media (max-width: 40rem) {
  .bars { grid-template-columns: minmax(0, 1fr) auto; }
  .bar-name { grid-column: 1 / -1; padding-top: 0.5rem; }
  .bar-axis > span:first-child { display: none; }
  .frame { padding-left: 2.25rem; }
}
@media (prefers-reduced-motion: no-preference) {
  .hair, .bar-row { transition: opacity 120ms ease, background-color 120ms ease; }
}
/* The tooltip hides with its hidden attribute; display: grid above would show it. */
.tip[hidden] { display: none; }
/* Labels come from pages and answers; long ones wrap at any character. */
h1, h2, .note, .bar-name, .legend li, .heat-name, .heat-col, th, td, .pairs-title { overflow-wrap: anywhere; }
`;

// node_modules/@zukhruf/evals/dist/report/html-renderer.js
var esc = (text3) => text3.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
var tip = (title, rows) => ` data-tip="${esc(JSON.stringify({ title, rows }))}"`;
var short = (value3) => String(Number(value3.toFixed(3)));
var percent = (share2) => `${(Math.min(1, Math.max(0, Number.isNaN(share2) ? 0 : share2)) * 100).toFixed(2)}%`;
var slot = (index) => index < 8 ? String(index) : "other";
function domain(values) {
  const known = values.filter((value3) => !Number.isNaN(value3));
  if (known.length === 0)
    return { low: 0, high: 1 };
  const min = Math.min(...known);
  const max = Math.max(...known);
  const low = min === max ? min - 0.5 : min;
  const high = min === max ? max + 0.5 : max;
  const power = 10 ** Math.floor(Math.log10((high - low) / 4));
  const unit = min >= 0 && max <= 1;
  for (const size of [1, 2, 2.5, 5, 10, 20]) {
    const step = size * power;
    const fromLow = Math.floor(low / step) * step;
    const fromHigh = Math.ceil(high / step) * step;
    const ends = [
      { low: fromLow, high: fromLow + 4 * step },
      { low: fromHigh - 4 * step, high: fromHigh }
    ].filter((end) => end.low <= low && end.high >= high);
    const inside = ends.find((end) => end.low >= 0 && end.high <= 1);
    const chosen2 = unit && inside !== void 0 ? inside : ends[0];
    if (chosen2 !== void 0)
      return chosen2;
  }
  return { low, high };
}
var ticks = ({ low, high }) => [0, 1, 2, 3, 4].map((step) => low + (high - low) * step / 4);
var share = ({ low, high }, value3) => (value3 - low) / (high - low);
var cell = ({ text: text3, tone }) => tone === "neutral" ? esc(text3) : `<span class="icon" aria-hidden="true">${tones[tone]}</span>${esc(text3)}<span class="sr"> (${tone})</span>`;
var HtmlRenderer = class {
  render(page) {
    const taken = /* @__PURE__ */ new Set(["tip"]);
    const unique = (id) => {
      let candidate = id;
      for (let repeat = 1; taken.has(candidate); repeat++)
        candidate = `${id}-${repeat}`;
      taken.add(candidate);
      return candidate;
    };
    const sections = page.sections.map((section) => `<section class="section" id="${esc(unique(section.id))}">
  <h2>${esc(section.claim)}</h2>
  ${section.primitives.map((primitive) => primitive.accept(this)).join("\n  ")}
</section>`).join("\n");
    return `<meta charset="utf-8">
<title>${esc(page.title)}</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&family=IBM+Plex+Sans:wght@400;500;600&display=swap">
<style>${styles}</style>
<main class="page">
<h1>${esc(page.title)}</h1>
${sections}
</main>
<div class="tip" id="tip" role="tooltip" hidden></div>
<script>${script}</script>
`;
  }
  table(table2) {
    return `<div class="table-scroll"><table class="data">
<thead><tr>${table2.columns.map((column) => `<th scope="col">${esc(column)}</th>`).join("")}</tr></thead>
<tbody>${table2.rows.map((row) => `<tr>${row.map((item, index) => index === 0 ? `<th scope="row" data-tone="${item.tone}">${cell(item)}</th>` : `<td data-tone="${item.tone}">${cell(item)}</td>`).join("")}</tr>`).join("")}</tbody>
</table></div>`;
  }
  bars(bars) {
    const at = (value3) => percent(share(bars.scale, value3));
    const refs = bars.marks.map(({ at: value3 }) => `<span class="bar-ref" style="--x:${at(value3)}"></span>`).join("");
    const rows = bars.bars.map(({ label: label2, value: value3, ends, tone }) => {
      const whisker = ends === void 0 ? "" : `<span class="whisker" style="--a:${at(ends.low)};--b:${at(ends.high)}"></span>`;
      const interval = ends === void 0 ? "" : ` <small>[${fixed(ends.low)}, ${fixed(ends.high)}]</small>`;
      const icon = tone === "neutral" ? "" : ` <span class="icon" aria-hidden="true">${tones[tone]}</span><span class="sr">(${tone})</span>`;
      const tipRows = [
        [withEnds(value3, ends), label2],
        ...bars.marks.map(({ label: mark, at: where2 }) => [
          short(where2),
          mark
        ])
      ];
      return `<div class="bar-row" tabindex="0"${tip(label2, tipRows)}>
  <span class="bar-name">${esc(label2)}</span>
  <span class="bar-track"><span class="bar" style="--x:${at(value3)}"></span>${whisker}${refs}</span>
  <span class="bar-value" data-tone="${tone}">${fixed(value3)}${interval}${icon}</span>
</div>`;
    }).join("");
    const axis = (className, items) => `<div class="bar-axis" aria-hidden="true"><span></span><span class="${className}">${items.join("")}</span><span></span></div>`;
    const markLabels = bars.marks.map(({ label: label2, at: value3 }) => axis("ref-labels", [
      `<span style="--x:${at(value3)}">${esc(label2)} ${short(value3)}</span>`
    ])).join("");
    const tickLabels = axis("bar-ticks", ticks(bars.scale).map((value3) => `<span style="--x:${at(value3)}">${short(value3)}</span>`));
    return `<figure class="chart">
<div class="bars">${markLabels}${rows}${tickLabels}</div>
${this.table(bars.table)}
</figure>`;
  }
  scatter(scatter) {
    const scale = domain(scatter.points.flatMap(({ x, y }) => [x, y]));
    const across = (value3) => percent(share(scale, value3));
    const down = (value3) => percent(1 - share(scale, value3));
    const grid = ticks(scale).map((value3) => `<div class="gridline" style="--y:${down(value3)}"><span>${short(value3)}</span></div><div class="vline" style="--x:${across(value3)}"></div>`).join("");
    const points = scatter.points.map(({ label: label2, x, y }) => `<span class="point" tabindex="0" style="--x:${across(x)};--y:${down(y)}"${tip(label2, [
      [fixed(x), scatter.x],
      [fixed(y), scatter.y]
    ])}></span>`).join("");
    return `<figure class="chart">
<div class="frame square">
  <p class="axis-title">${esc(scatter.y)} \u2191</p>
  <div class="plot square">
    ${grid}
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><line class="diagonal" x1="0" y1="100" x2="100" y2="0" vector-effect="non-scaling-stroke"/></svg>
    <span class="diagonal-label" aria-hidden="true">y = x</span>
    ${points}
  </div>
  <div class="x-ticks" aria-hidden="true">${ticks(scale).map((value3) => `<span style="--x:${across(value3)}">${short(value3)}</span>`).join("")}</div>
  <p class="axis-title x">${esc(scatter.x)} \u2192</p>
</div>
${this.table(scatter.table)}
</figure>`;
  }
  line(line) {
    const scale = domain(line.series.flatMap(({ values }) => values.flatMap(({ value: value3, ends }) => ends === void 0 ? [value3] : [value3, ends.low, ends.high])));
    const count2 = line.steps.length;
    const x = (index) => count2 === 1 ? 50 : index / (count2 - 1) * 100;
    const y = (value3) => (1 - share(scale, value3)) * 100;
    const coordinates = (points) => points.flatMap(([px, py], index) => Number.isNaN(py) ? [] : [
      `${Number.isNaN(points[index - 1]?.[1] ?? Number.NaN) ? "M" : "L"}${px.toFixed(2)} ${py.toFixed(2)}`
    ]).join(" ");
    const drawn = line.series.map(({ values }, index) => {
      const known = values.map(({ ends }) => ends === void 0 || Number.isNaN(ends.low) || Number.isNaN(ends.high) ? void 0 : ends);
      const areas = known.flatMap((ends, step) => {
        const next = known[step + 1];
        return ends === void 0 || next === void 0 ? [] : [
          `${coordinates([
            [x(step), y(ends.high)],
            [x(step + 1), y(next.high)],
            [x(step + 1), y(next.low)],
            [x(step), y(ends.low)]
          ])} Z`
        ];
      });
      const band = areas.length === 0 ? "" : `<path class="ends-band" d="${areas.join(" ")}"/>`;
      const path = `<path class="line" d="${coordinates(values.map(({ value: value3 }, step) => [
        x(step),
        y(value3)
      ]))}" vector-effect="non-scaling-stroke"/>`;
      return `<g data-series="${slot(index)}">${band}${path}</g>`;
    }).join("");
    const dots = line.series.flatMap(({ values }, index) => values.flatMap(({ value: value3 }, step) => Number.isNaN(value3) ? [] : [
      `<span class="dot" data-series="${slot(index)}" style="--x:${x(step).toFixed(2)}%;--y:${y(value3).toFixed(2)}%"></span>`
    ])).join("");
    const steps = line.steps.map((step, index) => {
      const from = index === 0 ? 0 : (x(index - 1) + x(index)) / 2;
      const to = index === count2 - 1 ? 100 : (x(index) + x(index + 1)) / 2;
      const rows = line.series.flatMap(({ label: label2, values }, series) => values.slice(index, index + 1).map(({ value: value3, ends }) => [
        withEnds(value3, ends),
        label2,
        slot(series)
      ]));
      const hair = (x(index) - from) / (to - from) * 100;
      return `<span class="step" tabindex="0" style="--a:${from.toFixed(2)}%;--b:${to.toFixed(2)}%"${tip(step, rows)}><span class="hair" style="--h:${hair.toFixed(2)}%"></span></span>`;
    }).join("");
    const grid = ticks(scale).map((value3) => `<div class="gridline" style="--y:${y(value3).toFixed(2)}%"><span>${short(value3)}</span></div>`).join("");
    const legend = line.series.length < 2 ? "" : `<ul class="legend">${line.series.map(({ label: label2 }, index) => `<li data-series="${slot(index)}">${esc(label2)}</li>`).join("")}</ul>`;
    return `<figure class="chart">
${legend}
<div class="frame">
  <div class="plot">
    ${grid}
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${drawn}</svg>
    ${dots}
    ${steps}
  </div>
  <div class="x-ticks" aria-hidden="true">${line.steps.map((step, index) => `<span style="--x:${x(index).toFixed(2)}%">${esc(step)}</span>`).join("")}</div>
</div>
${this.table(line.table)}
</figure>`;
  }
  heatmap(heatmap) {
    const head = `<div class="heat-row" aria-hidden="true"><span></span>${heatmap.columns.map((column) => `<span class="heat-col">${esc(column)}</span>`).join("")}</div>`;
    const rows = heatmap.rows.map((row, index) => `<div class="heat-row"><span class="heat-name">${esc(row)}</span>${heatmap.values.slice(index, index + 1).flat().map((value3, column) => {
      const name = heatmap.columns.slice(column, column + 1).join("");
      const tipRows = [[fixed(value3), name]];
      const tipAttribute = tip(row, tipRows);
      if (Number.isNaN(value3)) {
        return `<span class="heat-cell" data-missing tabindex="0"${tipAttribute}></span>`;
      }
      const shade = Math.min(1, Math.max(0, value3)).toFixed(3);
      return `<span class="heat-cell" tabindex="0" style="--v:${shade}"${tipAttribute}></span>`;
    }).join("")}</div>`).join("");
    return `<figure class="chart">
<div class="heat-scroll"><div class="heat" style="--cols:${heatmap.columns.length}">${head}${rows}</div></div>
<div class="scale" aria-hidden="true"><span>0</span><span class="scale-bar"></span><span>1</span></div>
${this.table(heatmap.table)}
</figure>`;
  }
  valuePairs(pairs) {
    const rows = pairs.pairs.map((pair2) => {
      const { icon, label: label2 } = marks[pair2.mark];
      const expected = pair2.mark === "only-actual" ? "" : esc(pair2.expected);
      const actual = pair2.mark === "only-expected" ? "" : esc(pair2.actual);
      return `<tr data-mark="${pair2.mark}"><th scope="row"><code>${esc(pair2.path)}</code></th><td>${expected}</td><td>${actual}</td><td class="mark"><span class="icon" aria-hidden="true">${icon}</span>${label2}</td></tr>`;
    }).join("");
    return `<figure class="chart">
<figcaption class="pairs-title">${esc(pairs.title)}</figcaption>
<div class="table-scroll"><table class="pairs">
<thead><tr><th scope="col">Path</th><th scope="col">Expected</th><th scope="col">Actual</th><th scope="col">Mark</th></tr></thead>
<tbody>${rows}</tbody>
</table></div>
</figure>`;
  }
  note(note) {
    return `<p class="note">${esc(note.text)}</p>`;
  }
};

// node_modules/markdown-table/index.js
function defaultStringLength(value3) {
  return value3.length;
}
function markdownTable(table2, options) {
  const settings = options || {};
  const align = (settings.align || []).concat();
  const stringLength = settings.stringLength || defaultStringLength;
  const alignments = [];
  const cellMatrix = [];
  const sizeMatrix = [];
  const longestCellByColumn = [];
  let mostCellsPerRow = 0;
  let rowIndex = -1;
  while (++rowIndex < table2.length) {
    const row2 = [];
    const sizes2 = [];
    let columnIndex2 = -1;
    if (table2[rowIndex].length > mostCellsPerRow) {
      mostCellsPerRow = table2[rowIndex].length;
    }
    while (++columnIndex2 < table2[rowIndex].length) {
      const cell2 = serialize(table2[rowIndex][columnIndex2]);
      if (settings.alignDelimiters !== false) {
        const size = stringLength(cell2);
        sizes2[columnIndex2] = size;
        if (longestCellByColumn[columnIndex2] === void 0 || size > longestCellByColumn[columnIndex2]) {
          longestCellByColumn[columnIndex2] = size;
        }
      }
      row2.push(cell2);
    }
    cellMatrix[rowIndex] = row2;
    sizeMatrix[rowIndex] = sizes2;
  }
  let columnIndex = -1;
  if (typeof align === "object" && "length" in align) {
    while (++columnIndex < mostCellsPerRow) {
      alignments[columnIndex] = toAlignment(align[columnIndex]);
    }
  } else {
    const code3 = toAlignment(align);
    while (++columnIndex < mostCellsPerRow) {
      alignments[columnIndex] = code3;
    }
  }
  columnIndex = -1;
  const row = [];
  const sizes = [];
  while (++columnIndex < mostCellsPerRow) {
    const code3 = alignments[columnIndex];
    let before = "";
    let after = "";
    if (code3 === 99) {
      before = ":";
      after = ":";
    } else if (code3 === 108) {
      before = ":";
    } else if (code3 === 114) {
      after = ":";
    }
    let size = settings.alignDelimiters === false ? 1 : Math.max(
      1,
      longestCellByColumn[columnIndex] - before.length - after.length
    );
    const cell2 = before + "-".repeat(size) + after;
    if (settings.alignDelimiters !== false) {
      size = before.length + size + after.length;
      if (size > longestCellByColumn[columnIndex]) {
        longestCellByColumn[columnIndex] = size;
      }
      sizes[columnIndex] = size;
    }
    row[columnIndex] = cell2;
  }
  cellMatrix.splice(1, 0, row);
  sizeMatrix.splice(1, 0, sizes);
  rowIndex = -1;
  const lines = [];
  while (++rowIndex < cellMatrix.length) {
    const row2 = cellMatrix[rowIndex];
    const sizes2 = sizeMatrix[rowIndex];
    const cellsInRow = settings.fillRows === false ? Math.max(1, cellMatrix[rowIndex === 1 ? 0 : rowIndex].length) : mostCellsPerRow;
    columnIndex = -1;
    const line = [];
    while (++columnIndex < cellsInRow) {
      const cell2 = row2[columnIndex] || "";
      let before = "";
      let after = "";
      if (settings.alignDelimiters !== false) {
        const size = longestCellByColumn[columnIndex] - (sizes2[columnIndex] || 0);
        const code3 = alignments[columnIndex];
        if (code3 === 114) {
          before = " ".repeat(size);
        } else if (code3 === 99) {
          const half = size / 2;
          if (size % 2) {
            before = " ".repeat(half + 0.5);
            after = " ".repeat(half - 0.5);
          } else {
            before = " ".repeat(half);
            after = before;
          }
        } else {
          after = " ".repeat(size);
        }
      }
      if (settings.delimiterStart !== false && !columnIndex) {
        line.push("|");
      }
      if (settings.padding !== false && // Don’t add the opening space if we’re not aligning and the cell is
      // empty: there will be a closing space.
      !(settings.alignDelimiters === false && cell2 === "") && (settings.delimiterStart !== false || columnIndex)) {
        line.push(" ");
      }
      if (settings.alignDelimiters !== false) {
        line.push(before);
      }
      line.push(cell2);
      if (settings.alignDelimiters !== false) {
        line.push(after);
      }
      if (settings.padding !== false) {
        line.push(" ");
      }
      if (settings.delimiterEnd !== false || columnIndex !== cellsInRow - 1) {
        line.push("|");
      }
    }
    lines.push(
      settings.delimiterEnd === false ? line.join("").replace(/ +$/, "") : line.join("")
    );
  }
  return lines.join("\n");
}
function serialize(value3) {
  return value3 === null || value3 === void 0 ? "" : String(value3);
}
function toAlignment(value3) {
  const code3 = typeof value3 === "string" ? value3.codePointAt(0) : 0;
  return code3 === 67 || code3 === 99 ? 99 : code3 === 76 || code3 === 108 ? 108 : code3 === 82 || code3 === 114 ? 114 : 0;
}

// node_modules/unist-util-is/lib/index.js
var convert = (
  // Note: overloads in JSDoc can’t yet use different `@template`s.
  /**
   * @type {(
   *   (<Condition extends string>(test: Condition) => (node: unknown, index?: number | null | undefined, parent?: Parent | null | undefined, context?: unknown) => node is Node & {type: Condition}) &
   *   (<Condition extends Props>(test: Condition) => (node: unknown, index?: number | null | undefined, parent?: Parent | null | undefined, context?: unknown) => node is Node & Condition) &
   *   (<Condition extends TestFunction>(test: Condition) => (node: unknown, index?: number | null | undefined, parent?: Parent | null | undefined, context?: unknown) => node is Node & Predicate<Condition, Node>) &
   *   ((test?: null | undefined) => (node?: unknown, index?: number | null | undefined, parent?: Parent | null | undefined, context?: unknown) => node is Node) &
   *   ((test?: Test) => Check)
   * )}
   */
  /**
   * @param {Test} [test]
   * @returns {Check}
   */
  (function(test) {
    if (test === null || test === void 0) {
      return ok;
    }
    if (typeof test === "function") {
      return castFactory(test);
    }
    if (typeof test === "object") {
      return Array.isArray(test) ? anyFactory(test) : (
        // Cast because `ReadonlyArray` goes into the above but `isArray`
        // narrows to `Array`.
        propertiesFactory(
          /** @type {Props} */
          test
        )
      );
    }
    if (typeof test === "string") {
      return typeFactory(test);
    }
    throw new Error("Expected function, string, or object as test");
  })
);
function anyFactory(tests3) {
  const checks = [];
  let index = -1;
  while (++index < tests3.length) {
    checks[index] = convert(tests3[index]);
  }
  return castFactory(any);
  function any(...parameters) {
    let index2 = -1;
    while (++index2 < checks.length) {
      if (checks[index2].apply(this, parameters)) return true;
    }
    return false;
  }
}
function propertiesFactory(check2) {
  const checkAsRecord = (
    /** @type {Record<string, unknown>} */
    check2
  );
  return castFactory(all2);
  function all2(node2) {
    const nodeAsRecord = (
      /** @type {Record<string, unknown>} */
      /** @type {unknown} */
      node2
    );
    let key;
    for (key in check2) {
      if (nodeAsRecord[key] !== checkAsRecord[key]) return false;
    }
    return true;
  }
}
function typeFactory(check2) {
  return castFactory(type);
  function type(node2) {
    return node2 && node2.type === check2;
  }
}
function castFactory(testFunction) {
  return check2;
  function check2(value3, index, parent) {
    return Boolean(
      looksLikeANode(value3) && testFunction.call(
        this,
        value3,
        typeof index === "number" ? index : void 0,
        parent || void 0
      )
    );
  }
}
function ok() {
  return true;
}
function looksLikeANode(value3) {
  return value3 !== null && typeof value3 === "object" && "type" in value3;
}

// node_modules/mdast-util-phrasing/lib/index.js
var phrasing = (
  /** @type {(node?: unknown) => node is Exclude<PhrasingContent, Html>} */
  convert([
    "break",
    "delete",
    "emphasis",
    // To do: next major: removed since footnotes were added to GFM.
    "footnote",
    "footnoteReference",
    "image",
    "imageReference",
    "inlineCode",
    // Enabled by `mdast-util-math`:
    "inlineMath",
    "link",
    "linkReference",
    // Enabled by `mdast-util-mdx`:
    "mdxJsxTextElement",
    // Enabled by `mdast-util-mdx`:
    "mdxTextExpression",
    "strong",
    "text",
    // Enabled by `mdast-util-directive`:
    "textDirective"
  ])
);

// node_modules/zwitch/index.js
var own = {}.hasOwnProperty;
function zwitch(key, options) {
  const settings = options || {};
  function one2(value3, ...parameters) {
    let fn = one2.invalid;
    const handlers = one2.handlers;
    if (value3 && own.call(value3, key)) {
      const id = String(value3[key]);
      fn = own.call(handlers, id) ? handlers[id] : one2.unknown;
    }
    if (fn) {
      return fn.call(this, value3, ...parameters);
    }
  }
  one2.handlers = settings.handlers || {};
  one2.invalid = settings.invalid;
  one2.unknown = settings.unknown;
  return one2;
}

// node_modules/mdast-util-to-markdown/lib/configure.js
var own2 = {}.hasOwnProperty;
function configure(base, extension) {
  let index = -1;
  let key;
  if (extension.extensions) {
    while (++index < extension.extensions.length) {
      configure(base, extension.extensions[index]);
    }
  }
  for (key in extension) {
    if (own2.call(extension, key)) {
      switch (key) {
        case "extensions": {
          break;
        }
        /* c8 ignore next 4 */
        case "unsafe": {
          list(base[key], extension[key]);
          break;
        }
        case "join": {
          list(base[key], extension[key]);
          break;
        }
        case "handlers": {
          map(base[key], extension[key]);
          break;
        }
        default: {
          base.options[key] = extension[key];
        }
      }
    }
  }
  return base;
}
function list(left, right) {
  if (right) {
    left.push(...right);
  }
}
function map(left, right) {
  if (right) {
    Object.assign(left, right);
  }
}

// node_modules/mdast-util-to-markdown/lib/handle/blockquote.js
function blockquote(node2, _, state, info) {
  const exit = state.enter("blockquote");
  const tracker = state.createTracker(info);
  tracker.move("> ");
  tracker.shift(2);
  const value3 = state.indentLines(
    state.containerFlow(node2, tracker.current()),
    map2
  );
  exit();
  return value3;
}
function map2(line, _, blank) {
  return ">" + (blank ? "" : " ") + line;
}

// node_modules/mdast-util-to-markdown/lib/util/pattern-in-scope.js
function patternInScope(stack, pattern) {
  return listInScope(stack, pattern.inConstruct, true) && !listInScope(stack, pattern.notInConstruct, false);
}
function listInScope(stack, list5, none2) {
  if (typeof list5 === "string") {
    list5 = [list5];
  }
  if (!list5 || list5.length === 0) {
    return none2;
  }
  let index = -1;
  while (++index < list5.length) {
    if (stack.includes(list5[index])) {
      return true;
    }
  }
  return false;
}

// node_modules/mdast-util-to-markdown/lib/handle/break.js
function hardBreak(_, _1, state, info) {
  let index = -1;
  while (++index < state.unsafe.length) {
    const pattern = state.unsafe[index];
    if (pattern.character === "\n" && !pattern.before && !pattern.after && patternInScope(state.stack, pattern)) {
      return /[\t ]/.test(info.before) ? "" : " ";
    }
  }
  return "\\\n";
}

// node_modules/longest-streak/index.js
function longestStreak(value3, substring) {
  const source = String(value3);
  let index = source.indexOf(substring);
  let expected = index;
  let count2 = 0;
  let max = 0;
  if (typeof substring !== "string") {
    throw new TypeError("Expected substring");
  }
  while (index !== -1) {
    if (index === expected) {
      if (++count2 > max) {
        max = count2;
      }
    } else {
      count2 = 1;
    }
    expected = index + substring.length;
    index = source.indexOf(substring, expected);
  }
  return max;
}

// node_modules/mdast-util-to-markdown/lib/util/format-code-as-indented.js
function formatCodeAsIndented(node2, state) {
  return Boolean(
    state.options.fences === false && node2.value && // If there’s no info…
    !node2.lang && // And there’s a non-whitespace character…
    /[^\n\r ]/.test(node2.value) && // And the value doesn’t start or end in a blank…
    !/^[\t ]*(?:[\n\r]|$)|(?:^|[\n\r])[\t ]*$/.test(node2.value)
  );
}

// node_modules/mdast-util-to-markdown/lib/util/check-fence.js
function checkFence(state) {
  const marker = state.options.fence || "`";
  if (marker !== "`" && marker !== "~") {
    throw new Error(
      "Cannot serialize code with `" + marker + "` for `options.fence`, expected `` ` `` or `~`"
    );
  }
  return marker;
}

// node_modules/mdast-util-to-markdown/lib/handle/code.js
function code(node2, _, state, info) {
  const marker = checkFence(state);
  const raw = node2.value || "";
  if (formatCodeAsIndented(node2, state)) {
    const exit2 = state.enter("codeIndented");
    const value4 = state.indentLines(raw, map3);
    exit2();
    return value4;
  }
  const tracker = state.createTracker(info);
  const sequence = marker.repeat(Math.max(longestStreak(raw, marker) + 1, 3));
  const exit = state.enter("codeFenced");
  const suffix = marker === "`" ? "GraveAccent" : "Tilde";
  let value3 = tracker.move(sequence);
  if (node2.lang) {
    const subexit = state.enter(`codeFencedLang${suffix}`);
    value3 += tracker.move(
      state.safe(node2.lang, {
        before: value3,
        after: " ",
        encode: ["`"],
        ...tracker.current()
      })
    );
    subexit();
  }
  if (node2.lang && node2.meta) {
    const subexit = state.enter(`codeFencedMeta${suffix}`);
    value3 += tracker.move(" ");
    value3 += tracker.move(
      state.safe(node2.meta, {
        before: value3,
        after: "\n",
        encode: ["`"],
        ...tracker.current()
      })
    );
    subexit();
  }
  value3 += tracker.move("\n");
  if (raw) {
    value3 += tracker.move(raw + "\n");
  }
  value3 += tracker.move(sequence);
  exit();
  return value3;
}
function map3(line, _, blank) {
  return (blank ? "" : "    ") + line;
}

// node_modules/mdast-util-to-markdown/lib/util/check-quote.js
function checkQuote(state) {
  const marker = state.options.quote || '"';
  if (marker !== '"' && marker !== "'") {
    throw new Error(
      "Cannot serialize title with `" + marker + "` for `options.quote`, expected `\"`, or `'`"
    );
  }
  return marker;
}

// node_modules/mdast-util-to-markdown/lib/handle/definition.js
function definition(node2, _, state, info) {
  const quote = checkQuote(state);
  const suffix = quote === '"' ? "Quote" : "Apostrophe";
  const exit = state.enter("definition");
  let subexit = state.enter("label");
  const tracker = state.createTracker(info);
  let value3 = tracker.move("[");
  value3 += tracker.move(
    state.safe(state.associationId(node2), {
      before: value3,
      after: "]",
      ...tracker.current()
    })
  );
  value3 += tracker.move("]: ");
  subexit();
  if (
    // If there’s no url, or…
    !node2.url || // If there are control characters, whitespace, or a leading `<`.
    /^<|[\0- \u007F]/.test(node2.url)
  ) {
    subexit = state.enter("destinationLiteral");
    value3 += tracker.move("<");
    value3 += tracker.move(
      state.safe(node2.url, { before: value3, after: ">", ...tracker.current() })
    );
    value3 += tracker.move(">");
  } else {
    subexit = state.enter("destinationRaw");
    value3 += tracker.move(
      state.safe(node2.url, {
        before: value3,
        after: node2.title ? " " : "\n",
        ...tracker.current()
      })
    );
  }
  subexit();
  if (node2.title) {
    subexit = state.enter(`title${suffix}`);
    value3 += tracker.move(" " + quote);
    value3 += tracker.move(
      state.safe(node2.title, {
        before: value3,
        after: quote,
        ...tracker.current()
      })
    );
    value3 += tracker.move(quote);
    subexit();
  }
  exit();
  return value3;
}

// node_modules/mdast-util-to-markdown/lib/util/check-emphasis.js
function checkEmphasis(state) {
  const marker = state.options.emphasis || "*";
  if (marker !== "*" && marker !== "_") {
    throw new Error(
      "Cannot serialize emphasis with `" + marker + "` for `options.emphasis`, expected `*`, or `_`"
    );
  }
  return marker;
}

// node_modules/micromark-util-character/index.js
var asciiAlpha = regexCheck(/[A-Za-z]/);
var asciiAlphanumeric = regexCheck(/[\dA-Za-z]/);
var asciiAtext = regexCheck(/[#-'*+\--9=?A-Z^-~]/);
var asciiDigit = regexCheck(/\d/);
var asciiHexDigit = regexCheck(/[\dA-Fa-f]/);
var asciiPunctuation = regexCheck(/[!-/:-@[-`{-~]/);
function markdownLineEndingOrSpace(code3) {
  return code3 !== null && (code3 < 0 || code3 === 32);
}
var unicodePunctuation = regexCheck(new RegExp("\\p{P}|\\p{S}", "u"));
var unicodeWhitespace = regexCheck(/\s/);
function regexCheck(regex) {
  return check2;
  function check2(code3) {
    return code3 !== null && code3 > -1 && regex.test(String.fromCharCode(code3));
  }
}

// node_modules/micromark-util-classify-character/index.js
function classifyCharacter(code3) {
  if (code3 === null || markdownLineEndingOrSpace(code3) || unicodeWhitespace(code3)) {
    return 1;
  }
  if (unicodePunctuation(code3)) {
    return 2;
  }
}

// node_modules/mdast-util-to-markdown/lib/util/character.js
function firstCharacter(value3) {
  const code3 = value3.codePointAt(0);
  return code3 === void 0 ? "" : String.fromCodePoint(code3);
}
function lastCharacter(value3) {
  const code3 = value3.codePointAt(value3.length - 2);
  return code3 !== void 0 && code3 > 65535 ? value3.slice(-2) : value3.slice(-1);
}

// node_modules/mdast-util-to-markdown/lib/util/encode-character-reference.js
function encodeCharacterReference(code3) {
  return "&#x" + code3.toString(16).toUpperCase() + ";";
}

// node_modules/mdast-util-to-markdown/lib/util/encode-info.js
function encodeInfo(outside, inside, marker) {
  const outsideKind = classifyCharacter(outside);
  const insideKind = classifyCharacter(inside);
  if (outsideKind === void 0) {
    return insideKind === void 0 ? (
      // Letter inside:
      // we have to encode *both* letters for `_` as it is looser.
      // it already forms for `*` (and GFMs `~`).
      marker === "_" ? { inside: true, outside: true } : { inside: false, outside: false }
    ) : insideKind === 1 ? (
      // Whitespace inside: encode both (letter, whitespace).
      { inside: true, outside: true }
    ) : (
      // Punctuation inside: encode outer (letter)
      { inside: false, outside: true }
    );
  }
  if (outsideKind === 1) {
    return insideKind === void 0 ? (
      // Letter inside: already forms.
      { inside: false, outside: false }
    ) : insideKind === 1 ? (
      // Whitespace inside: encode both (whitespace).
      { inside: true, outside: true }
    ) : (
      // Punctuation inside: already forms.
      { inside: false, outside: false }
    );
  }
  return insideKind === void 0 ? (
    // Letter inside: already forms.
    { inside: false, outside: false }
  ) : insideKind === 1 ? (
    // Whitespace inside: encode inner (whitespace).
    { inside: true, outside: false }
  ) : (
    // Punctuation inside: already forms.
    { inside: false, outside: false }
  );
}

// node_modules/micromark-util-html-tag-name/index.js
var htmlBlockNames = [
  "address",
  "article",
  "aside",
  "base",
  "basefont",
  "blockquote",
  "body",
  "caption",
  "center",
  "col",
  "colgroup",
  "dd",
  "details",
  "dialog",
  "dir",
  "div",
  "dl",
  "dt",
  "fieldset",
  "figcaption",
  "figure",
  "footer",
  "form",
  "frame",
  "frameset",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "head",
  "header",
  "hr",
  "html",
  "iframe",
  "legend",
  "li",
  "link",
  "main",
  "menu",
  "menuitem",
  "nav",
  "noframes",
  "ol",
  "optgroup",
  "option",
  "p",
  "param",
  "search",
  "section",
  "summary",
  "table",
  "tbody",
  "td",
  "tfoot",
  "th",
  "thead",
  "title",
  "tr",
  "track",
  "ul"
];
var htmlRawNames = ["pre", "script", "style", "textarea"];

// node_modules/mdast-util-to-markdown/lib/util/html-kind.js
function htmlKind(value3) {
  let index = 0;
  let code3 = value3.charCodeAt(index);
  while (code3 === 9 || code3 === 32) {
    code3 = value3.charCodeAt(++index);
  }
  if (code3 !== 60) return;
  code3 = value3.charCodeAt(++index);
  if (code3 === 33) {
    code3 = value3.charCodeAt(++index);
    if (code3 === 45) return 2;
    if (code3 === 91) return 5;
    if (asciiAlpha(code3)) return 4;
    return;
  }
  if (code3 === 63) return 3;
  const closing = code3 === 47;
  if (closing) code3 = value3.charCodeAt(++index);
  if (!asciiAlpha(code3)) return;
  const start = index;
  while (code3 === 45 || asciiAlphanumeric(code3)) {
    code3 = value3.charCodeAt(++index);
  }
  const name = value3.slice(start, index).toLowerCase();
  if (!closing && code3 !== 47 && htmlRawNames.includes(name)) {
    return 1;
  }
  return htmlBlockNames.includes(name) ? 6 : 7;
}

// node_modules/mdast-util-to-markdown/lib/util/container-phrasing.js
var builtins = /* @__PURE__ */ new Map([
  ["*", false],
  ["_", true]
]);
function candidates(tokens, involved, runOf) {
  const related = /* @__PURE__ */ new Set();
  for (const token of tokens) {
    const siblings = runOf.get(token);
    if (siblings && token.attention && involved.some((d) => d.attention === token.attention)) {
      for (const sibling of siblings.tokens) {
        related.add(sibling.attention);
      }
    }
  }
  const ordered = [];
  for (const token of tokens) {
    if (token.attention && related.delete(token.attention)) {
      ordered.push(token.attention);
    }
  }
  ordered.reverse();
  return ordered;
}
function check(tokens, before, after) {
  const runs = [];
  const wrong = /* @__PURE__ */ new Map();
  const runOf = /* @__PURE__ */ new Map();
  let index = 0;
  while (index < tokens.length) {
    if (!tokens[index].attention) {
      index++;
      continue;
    }
    const marker = tokens[index].value.charAt(0);
    const strict = builtins.get(marker);
    let end = index + 1;
    while (end < tokens.length && tokens[end].attention && tokens[end].value.charAt(0) === marker) {
      end++;
    }
    const head = index ? tokens[index - 1].value : before;
    const previous = classifyCharacter(head.charCodeAt(head.length - 1));
    const next = classifyCharacter(
      (end < tokens.length ? tokens[end].value : after).charCodeAt(0)
    );
    const open2 = !next || next === 2 && Boolean(previous);
    const close = !previous || previous === 2 && Boolean(next);
    const run2 = {
      tokens: tokens.slice(index, end),
      markers: [],
      start: 0,
      end: 0,
      // Underscores are strict, they cannot open or close inside words.
      open: strict ? open2 && (Boolean(previous) || !close) : open2,
      close: strict ? close && (Boolean(next) || !open2) : close,
      // All builtins can split runs.
      split: strict !== void 0
    };
    for (const token of run2.tokens) {
      wrong.set(token, [...run2.tokens]);
      runOf.set(token, run2);
      let size = token.value.length;
      while (size--) run2.markers.push(token);
    }
    run2.end = run2.markers.length;
    runs.push(run2);
    index = end;
  }
  pair(runs, wrong);
  index = -1;
  while (++index < tokens.length) {
    const involved = wrong.get(tokens[index]);
    if (involved) return { attention: candidates(tokens, involved, runOf), index };
  }
}
function containerPhrasing(parent, state, info) {
  return serialize2(phrasing2(parent, state, info), info.before, info.after);
}
function encode(tokens, start) {
  const token = tokens[start ? 0 : tokens.length - 1];
  if (!token || token.attention) return;
  const character = start ? firstCharacter(token.value) : lastCharacter(token.value);
  const reference = encodeCharacterReference(
    /** @type {number} */
    character.codePointAt(0)
  );
  if (start) {
    token.value = reference + token.value.slice(character.length);
  } else {
    let value3 = token.value.slice(0, token.value.length - character.length);
    let escapes = 0;
    while (value3.charCodeAt(value3.length - 1 - escapes) === 92) {
      escapes++;
    }
    if (escapes % 2) value3 += "\\";
    token.value = value3 + reference;
  }
}
function improve(items, chosen2, mistake, before, after) {
  for (const attention3 of mistake.attention) {
    const current = chosen2.get(attention3) || attention3.sequences[0];
    for (const sequence of attention3.sequences) {
      if (sequence === current) continue;
      const trial = new Map(chosen2);
      trial.set(attention3, sequence);
      const tokens = render(items, trial, before, after);
      const next = check(tokens, before, after);
      if (!next || next.index > mistake.index) {
        return { chosen: trial, mistake: next, tokens };
      }
    }
  }
}
function pair(runs, wrong) {
  const openersByMarker = /* @__PURE__ */ new Map();
  for (const closer of runs) {
    const marker = closer.tokens[0].value.charAt(0);
    let openers = openersByMarker.get(marker);
    if (!openers) {
      openers = [];
      openersByMarker.set(marker, openers);
    }
    let open2 = closer.close ? openers.length : 0;
    while (open2-- && closer.start < closer.end) {
      const opener = openers[open2];
      const openerSize = opener.end - opener.start;
      const closerSize = closer.end - closer.start;
      if (closer.split ? (
        // The rule of 3, on the sizes that are left.
        (opener.close || closer.open) && closerSize % 3 && !((openerSize + closerSize) % 3)
      ) : (
        // Others pair whole runs of the same size.
        openerSize !== opener.markers.length || openerSize !== closerSize
      )) {
        continue;
      }
      const size = closer.split ? openerSize > 1 && closerSize > 1 ? 2 : 1 : closerSize;
      const opening = opener.markers.slice(opener.end - size, opener.end);
      const closing = closer.markers.slice(closer.start, closer.start + size);
      const openToken = opening[0];
      const closeToken = closing[0];
      if (
        // Whole sequences:
        // the markers of a sequence are next to each other,
        // so if the first and last marker are of one sequence of that size,
        // all markers are exactly that sequence.
        openToken === opening[size - 1] && openToken.value.length === size && closeToken === closing[size - 1] && closeToken.value.length === size && // Of the same attention, so its opening and closing sequence.
        openToken.attention === closeToken.attention
      ) {
        wrong.delete(openToken);
        wrong.delete(closeToken);
      } else {
        const involved = [.../* @__PURE__ */ new Set([...opening, ...closing])];
        for (const token of involved) {
          const list5 = wrong.get(token);
          if (list5) list5.push(...involved);
        }
      }
      opener.end -= size;
      closer.start += size;
      if (opener.start === opener.end) openers.splice(open2, 1);
      open2 = openers.length;
    }
    if (closer.open && closer.start < closer.end) openers.push(closer);
  }
}
function attentionSequences(type, markers, sizes) {
  if (markers.length === 0) {
    throw new Error(
      "Cannot serialize `" + type + "` as attention without markers, expected one or more markers"
    );
  }
  if (sizes.length === 0) {
    throw new Error(
      "Cannot serialize `" + type + "` as attention without sizes, expected one or more sizes"
    );
  }
  for (const size of sizes) {
    if (!Number.isSafeInteger(size) || size < 1) {
      throw new Error(
        "Cannot serialize `" + type + "` as attention with `" + size + "` as size, expected positive integer"
      );
    }
  }
  const sequences = [];
  for (const marker of markers) {
    if (marker.length !== 1) {
      throw new Error(
        "Cannot serialize `" + type + "` as attention with `" + marker + "` as marker, expected a single ascii character"
      );
    }
    if (!asciiPunctuation(marker.charCodeAt(0))) {
      throw new Error(
        "Cannot serialize `" + type + "` as attention with `" + marker + "` as marker, expected ascii punctuation"
      );
    }
    for (const size of sizes) {
      sequences.push(marker.repeat(size));
    }
  }
  return sequences;
}
function phrasing2(parent, state, info) {
  const indexStack = state.indexStack;
  const children = parent.children || [];
  const results = [];
  let index = -1;
  let before = info.before;
  indexStack.push(-1);
  let tracker = state.createTracker(info);
  while (++index < children.length) {
    const child = children[index];
    let after;
    indexStack[indexStack.length - 1] = index;
    if (index + 1 < children.length) {
      let handle3 = state.handle.handlers[children[index + 1].type];
      if (handle3 && handle3.peek) handle3 = handle3.peek;
      after = handle3 ? firstCharacter(
        handle3(children[index + 1], parent, state, {
          before: "",
          after: "",
          ...tracker.current()
        })
      ) : "";
    } else {
      after = info.after;
    }
    const previous = results[results.length - 1];
    if (typeof previous === "string" && (before === "\r" || before === "\n") && child.type === "html" && htmlKind(child.value) !== 7) {
      results[results.length - 1] = previous.replace(/(\r?\n|\r)$/, " ");
      before = " ";
      tracker = state.createTracker(info);
      tracker.move(serialize2(results, info.before, info.after));
    }
    const handle2 = state.handle.handlers[child.type];
    if (handle2 && handle2.attention) {
      const item = attentionItem(
        /** @type {PhrasingParents} */
        child,
        handle2.attention,
        state,
        tracker
      );
      if (!item) continue;
      results.push(item);
      before = lastCharacter(item.sequences[0]);
    } else {
      const value3 = state.handle(child, parent, state, {
        ...tracker.current(),
        after,
        before
      });
      if (!value3) continue;
      tracker.move(value3);
      results.push(value3);
      before = lastCharacter(value3);
    }
  }
  indexStack.pop();
  return results;
}
function attentionItem(node2, attention3, state, tracker) {
  const { construct, markers, sizes } = attention3(node2, state);
  const sequences = attentionSequences(node2.type, markers, sizes);
  const sequence = sequences[0];
  const exit = state.enter(construct);
  const inside = state.createTracker(tracker.current());
  inside.move(sequence);
  const children = phrasing2(node2, state, {
    ...inside.current(),
    before: sequence,
    after: sequence
  });
  exit();
  if (children.length === 0) return;
  tracker.move(sequence);
  tracker.move(serialize2(children, sequence, sequence));
  tracker.move(sequence);
  return { children, sequences };
}
function fix(items, chosen2, before, after) {
  let tokens = render(items, chosen2, before, after);
  let mistake = check(tokens, before, after);
  while (mistake) {
    const next = improve(items, chosen2, mistake, before, after);
    if (!next) return;
    chosen2 = next.chosen;
    tokens = next.tokens;
    mistake = next.mistake;
  }
  return tokens;
}
function guess(items, chosen2, before, after) {
  let previous = before;
  let index = -1;
  while (++index < items.length) {
    const item = items[index];
    if (typeof item === "string") {
      previous = "";
      continue;
    }
    const next = index === items.length - 1 ? after : "";
    const sequence = item.sequences.find(function(value3) {
      const marker = value3.charAt(0);
      return marker !== previous.charAt(0) && marker !== next.charAt(0) || items.length === 1 && builtins.has(marker) && value3.length > before.length;
    }) || item.sequences[0];
    if (sequence !== item.sequences[0]) chosen2.set(item, sequence);
    guess(item.children, chosen2, sequence, sequence);
    previous = sequence;
  }
}
function render(items, chosen2, before, after) {
  const tokens = [];
  let encodeAfter;
  let previous = lastCharacter(before);
  let index = -1;
  while (++index < items.length) {
    const item = items[index];
    if (typeof item === "string") {
      const token = { value: item, attention: void 0 };
      if (encodeAfter && encodeAfter === firstCharacter(item)) {
        encode([token], true);
      }
      encodeAfter = void 0;
      tokens.push(token);
      if (token.value) previous = lastCharacter(token.value);
      continue;
    }
    const sequence = chosen2.get(item) || item.sequences[0];
    const marker = sequence.charAt(0);
    const next = items[index + 1];
    const outsideBefore = previous;
    let outsideAfter = firstCharacter(
      next === void 0 ? after : typeof next === "string" ? next : chosen2.get(next) || next.sequences[0]
    );
    const inside = render(item.children, chosen2, sequence, sequence);
    let end = inside.length;
    while (end && inside[end - 1].value === "\\\n") end--;
    const breaks = inside.splice(end);
    if (breaks.length > 0) outsideAfter = "\\";
    if (inside.length === 0) {
      tokens.push(...breaks);
      previous = "\n";
      continue;
    }
    const head = inside[0].value;
    const open2 = encodeInfo(
      outsideBefore.charCodeAt(outsideBefore.length - 1),
      head.charCodeAt(0),
      marker
    );
    if (open2.inside) encode(inside, true);
    const tail = lastCharacter(inside[inside.length - 1].value);
    const close = encodeInfo(
      outsideAfter.charCodeAt(0),
      tail.charCodeAt(tail.length - 1),
      marker
    );
    if (close.inside) encode(inside, false);
    if (open2.outside && outsideBefore !== "\n" && outsideBefore !== "\r") {
      encode(tokens, false);
    }
    if (close.outside) encodeAfter = outsideAfter;
    tokens.push(
      { value: sequence, attention: item },
      ...inside,
      { value: sequence, attention: item },
      ...breaks
    );
    previous = breaks.length > 0 ? "\n" : sequence.charAt(sequence.length - 1);
  }
  return tokens;
}
function serialize2(items, before, after) {
  const guessed = /* @__PURE__ */ new Map();
  guess(items, guessed, before, after);
  const tokens = (
    // Start from guesses (based on the preferred sequences).
    (guessed.size > 0 ? fix(items, guessed, before, after) : void 0) || // If stuck, start from the preferred sequences instead.
    fix(items, /* @__PURE__ */ new Map(), before, after) || // If stuck again, use the preferred sequences as they are.
    render(items, /* @__PURE__ */ new Map(), before, after)
  );
  let result = "";
  for (const token of tokens) result += token.value;
  return result;
}

// node_modules/mdast-util-to-markdown/lib/handle/emphasis.js
emphasis.attention = attention;
emphasis.peek = peek;
function emphasis(node2, _, state, info) {
  const exit = state.enter("phrasing");
  const item = attentionItem(node2, attention, state, state.createTracker(info));
  const value3 = item ? serialize2([item], info.before, info.after) : "";
  exit();
  return value3;
}
function attention(_, state) {
  const marker = checkEmphasis(state);
  return {
    construct: "emphasis",
    markers: marker === "*" ? ["*", "_"] : ["_", "*"],
    sizes: [1]
  };
}
function peek(_, _1, state) {
  return state.options.emphasis || "*";
}

// node_modules/unist-util-visit-parents/lib/color.node.js
function color(d) {
  return "\x1B[33m" + d + "\x1B[39m";
}

// node_modules/unist-util-visit-parents/lib/index.js
var empty = [];
var CONTINUE = true;
var EXIT = false;
var SKIP = "skip";
function visitParents(tree, testOrEnterOrVisitors, enterOrVisitorsOrReverse, reverse) {
  if (!tree || typeof tree !== "object") {
    throw new Error("Unexpected value `" + tree + "` for `tree`, expected node");
  }
  let preorder = true;
  let check2;
  let visitors;
  let enter;
  let exit;
  if (typeof enterOrVisitorsOrReverse === "function" || enterOrVisitorsOrReverse && typeof enterOrVisitorsOrReverse === "object") {
    check2 = /** @type {Test} */
    testOrEnterOrVisitors;
    visitors = enterOrVisitorsOrReverse;
    if (reverse) preorder = false;
  } else {
    visitors = /** @type {Visitors | Visitor} */
    testOrEnterOrVisitors;
    if (enterOrVisitorsOrReverse) preorder = false;
  }
  if (typeof visitors === "function") {
    enter = visitors;
  } else if (visitors && typeof visitors === "object") {
    if (visitors.enter === null || visitors.enter === void 0) {
    } else if (typeof visitors.enter === "function") {
      enter = visitors.enter;
    } else {
      throw new Error(
        "Unexpected value `" + visitors.enter + "` for `visitors.enter`, expected optional visitor"
      );
    }
    if (typeof visitors.exit === "function") {
      exit = visitors.exit;
    } else {
      throw new Error(
        "Unexpected value `" + visitors.exit + "` for `visitors.exit`, expected visitor (pass a visitor directly if you only want an enter visitor)"
      );
    }
  } else {
    throw new Error(
      "Unexpected value `" + visitors + "` for `enter` or `visitors`, expected visitor or object with visitors"
    );
  }
  const is2 = convert(check2);
  const step = preorder ? 1 : -1;
  factory(tree, void 0, [])();
  function factory(node2, index, parents) {
    const value3 = (
      /** @type {Record<string, unknown>} */
      node2 && typeof node2 === "object" ? node2 : {}
    );
    if (typeof value3.type === "string") {
      const name = (
        // `hast`
        typeof value3.tagName === "string" ? value3.tagName : (
          // `xast`
          typeof value3.name === "string" ? value3.name : void 0
        )
      );
      Object.defineProperty(visit2, "name", {
        value: "node (" + color(node2.type + (name ? "<" + name + ">" : "")) + ")"
      });
    }
    return visit2;
    function visit2() {
      const matches = !check2 || is2(node2, index, parents[parents.length - 1] || void 0);
      let result = empty;
      if (enter && matches) {
        result = toResult(enter(node2, parents, index));
        if (result[0] === EXIT) {
          return result;
        }
      }
      if ("children" in node2 && node2.children) {
        const nodeAsParent = (
          /** @type {UnistParent} */
          node2
        );
        if (nodeAsParent.children && result[0] !== SKIP) {
          let offset = (preorder ? -1 : nodeAsParent.children.length) + step;
          const grandparents = [...parents, nodeAsParent];
          while (offset > -1 && offset < nodeAsParent.children.length) {
            const child = nodeAsParent.children[offset];
            const subresult = factory(child, offset, grandparents)();
            if (subresult[0] === EXIT) {
              return subresult;
            }
            offset = typeof subresult[1] === "number" ? subresult[1] : offset + step;
          }
        }
      }
      if (exit && matches) {
        const exitResult = toResult(exit(node2, parents, index));
        if (exitResult[0] === SKIP) {
          throw new Error(
            "Unexpected value `" + exitResult[0] + "` from `exit`, expected `CONTINUE`, `EXIT`, index, or nothing"
          );
        }
        if (exitResult[0] === EXIT || typeof exitResult[1] === "number") {
          return exitResult;
        }
      }
      return result;
    }
  }
}
function toResult(value3) {
  if (Array.isArray(value3)) {
    return value3;
  }
  if (typeof value3 === "number") {
    return [CONTINUE, value3];
  }
  return value3 === null || value3 === void 0 ? empty : [value3];
}

// node_modules/unist-util-visit/lib/index.js
function visit(tree, testOrEnterOrVisitors, enterOrVisitorsOrReverse, maybeReverse) {
  let check2;
  let visitors;
  let reverse;
  if (typeof enterOrVisitorsOrReverse === "function" || enterOrVisitorsOrReverse && typeof enterOrVisitorsOrReverse === "object") {
    check2 = /** @type {Test} */
    testOrEnterOrVisitors;
    visitors = enterOrVisitorsOrReverse;
    reverse = maybeReverse;
  } else {
    visitors = /** @type {Visitor | Visitors} */
    testOrEnterOrVisitors;
    reverse = enterOrVisitorsOrReverse;
  }
  if (typeof visitors === "function") {
    visitParents(tree, check2, wrap(visitors), reverse);
  } else {
    visitParents(tree, check2, wrapVisitors(visitors), reverse);
  }
}
function wrapVisitors(visitors) {
  if (!visitors || typeof visitors !== "object") return visitors;
  return {
    enter: typeof visitors.enter === "function" ? wrap(visitors.enter) : visitors.enter,
    exit: typeof visitors.exit === "function" ? wrap(visitors.exit) : visitors.exit
  };
}
function wrap(visitor) {
  return overload;
  function overload(node2, parents, index) {
    return visitor(node2, index, parents[parents.length - 1]);
  }
}

// node_modules/mdast-util-to-string/lib/index.js
var emptyOptions = {};
function toString(value3, options) {
  const settings = options || emptyOptions;
  const includeImageAlt = typeof settings.includeImageAlt === "boolean" ? settings.includeImageAlt : true;
  const includeHtml = typeof settings.includeHtml === "boolean" ? settings.includeHtml : true;
  return one(value3, includeImageAlt, includeHtml);
}
function one(value3, includeImageAlt, includeHtml) {
  if (node(value3)) {
    if ("value" in value3) {
      return value3.type === "html" && !includeHtml ? "" : value3.value;
    }
    if (includeImageAlt && "alt" in value3 && value3.alt) {
      return value3.alt;
    }
    if ("children" in value3) {
      return all(value3.children, includeImageAlt, includeHtml);
    }
  }
  if (Array.isArray(value3)) {
    return all(value3, includeImageAlt, includeHtml);
  }
  return "";
}
function all(values, includeImageAlt, includeHtml) {
  const result = [];
  let index = -1;
  while (++index < values.length) {
    result[index] = one(values[index], includeImageAlt, includeHtml);
  }
  return result.join("");
}
function node(value3) {
  return Boolean(value3 && typeof value3 === "object");
}

// node_modules/mdast-util-to-markdown/lib/util/format-heading-as-setext.js
function formatHeadingAsSetext(node2, state) {
  let literalWithBreak = false;
  visit(node2, function(node3) {
    if ("value" in node3 && /\r?\n|\r/.test(node3.value) || node3.type === "break") {
      literalWithBreak = true;
      return EXIT;
    }
  });
  return Boolean(
    (!node2.depth || node2.depth < 3) && toString(node2) && (state.options.setext || literalWithBreak)
  );
}

// node_modules/mdast-util-to-markdown/lib/handle/heading.js
function heading(node2, _, state, info) {
  const rank = Math.max(Math.min(6, node2.depth || 1), 1);
  const tracker = state.createTracker(info);
  if (formatHeadingAsSetext(node2, state)) {
    const exit2 = state.enter("headingSetext");
    const subexit2 = state.enter("phrasing");
    const value4 = state.containerPhrasing(node2, {
      ...tracker.current(),
      before: "\n",
      after: "\n"
    });
    subexit2();
    exit2();
    return value4 + "\n" + (rank === 1 ? "=" : "-").repeat(
      // The whole size…
      value4.length - // Minus the position of the character after the last EOL (or
      // 0 if there is none)…
      (Math.max(value4.lastIndexOf("\r"), value4.lastIndexOf("\n")) + 1)
    );
  }
  const sequence = "#".repeat(rank);
  const exit = state.enter("headingAtx");
  const subexit = state.enter("phrasing");
  tracker.move(sequence + " ");
  let value3 = state.containerPhrasing(node2, {
    before: "# ",
    after: "\n",
    ...tracker.current()
  });
  const head = value3.charCodeAt(0);
  if (head === 9 || head === 32) {
    value3 = encodeCharacterReference(head) + value3.slice(1);
  }
  value3 = value3 ? sequence + " " + value3 : sequence;
  if (state.options.closeAtx) {
    value3 += " " + sequence;
  }
  subexit();
  exit();
  return value3;
}

// node_modules/mdast-util-to-markdown/lib/handle/html.js
html.peek = htmlPeek;
function html(node2) {
  return node2.value || "";
}
function htmlPeek() {
  return "<";
}

// node_modules/mdast-util-to-markdown/lib/handle/image.js
image.peek = imagePeek;
function image(node2, _, state, info) {
  const quote = checkQuote(state);
  const suffix = quote === '"' ? "Quote" : "Apostrophe";
  const exit = state.enter("image");
  let subexit = state.enter("label");
  const tracker = state.createTracker(info);
  let value3 = tracker.move("![");
  value3 += tracker.move(
    state.safe(node2.alt, { before: value3, after: "]", ...tracker.current() })
  );
  value3 += tracker.move("](");
  subexit();
  if (
    // If there’s no url but there is a title…
    !node2.url && node2.title || // If there are control characters, whitespace, or a leading `<`.
    /^<|[\0- \u007F]/.test(node2.url)
  ) {
    subexit = state.enter("destinationLiteral");
    value3 += tracker.move("<");
    value3 += tracker.move(
      state.safe(node2.url, { before: value3, after: ">", ...tracker.current() })
    );
    value3 += tracker.move(">");
  } else {
    subexit = state.enter("destinationRaw");
    value3 += tracker.move(
      state.safe(node2.url, {
        before: value3,
        after: node2.title ? " " : ")",
        ...tracker.current()
      })
    );
  }
  subexit();
  if (node2.title) {
    subexit = state.enter(`title${suffix}`);
    value3 += tracker.move(" " + quote);
    value3 += tracker.move(
      state.safe(node2.title, {
        before: value3,
        after: quote,
        ...tracker.current()
      })
    );
    value3 += tracker.move(quote);
    subexit();
  }
  value3 += tracker.move(")");
  exit();
  return value3;
}
function imagePeek() {
  return "!";
}

// node_modules/mdast-util-to-markdown/lib/handle/image-reference.js
imageReference.peek = imageReferencePeek;
function imageReference(node2, _, state, info) {
  const type = node2.referenceType;
  const exit = state.enter("imageReference");
  let subexit = state.enter("label");
  const tracker = state.createTracker(info);
  let value3 = tracker.move("![");
  const alt = state.safe(node2.alt, {
    before: value3,
    after: "]",
    ...tracker.current()
  });
  value3 += tracker.move(alt + "][");
  subexit();
  const stack = state.stack;
  state.stack = stack.filter(function(d) {
    return d !== "phrasing";
  });
  subexit = state.enter("reference");
  const reference = state.safe(state.associationId(node2), {
    before: value3,
    after: "]",
    ...tracker.current()
  });
  subexit();
  state.stack = stack;
  exit();
  if (type === "full" || !alt || alt !== reference) {
    value3 += tracker.move(reference + "]");
  } else if (type === "shortcut") {
    value3 = value3.slice(0, -1);
  } else {
    value3 += tracker.move("]");
  }
  return value3;
}
function imageReferencePeek() {
  return "!";
}

// node_modules/mdast-util-to-markdown/lib/handle/inline-code.js
inlineCode.peek = inlineCodePeek;
function inlineCode(node2, _, state) {
  let value3 = node2.value || "";
  let sequence = "`";
  let index = -1;
  while (new RegExp("(^|[^`])" + sequence + "([^`]|$)").test(value3)) {
    sequence += "`";
  }
  if (/[^\n\r ]/.test(value3) && (/^[\n\r ]/.test(value3) && /[\n\r ]$/.test(value3) || /^`|`$/.test(value3))) {
    value3 = " " + value3 + " ";
  }
  while (++index < state.unsafe.length) {
    const pattern = state.unsafe[index];
    const expression = state.compilePattern(pattern);
    if (!pattern.atBreak) continue;
    let match;
    while (match = expression.exec(value3)) {
      let position = match.index;
      if (value3.charCodeAt(position) === 10 && value3.charCodeAt(position - 1) === 13) {
        position--;
      }
      value3 = value3.slice(0, position) + " " + value3.slice(match.index + 1);
    }
  }
  return sequence + value3 + sequence;
}
function inlineCodePeek() {
  return "`";
}

// node_modules/mdast-util-to-markdown/lib/util/format-link-as-autolink.js
function formatLinkAsAutolink(node2, state) {
  const raw = toString(node2);
  return Boolean(
    !state.options.resourceLink && // If there’s a url…
    node2.url && // And there’s no title…
    !node2.title && // And the content of `node` is a single text node…
    node2.children && node2.children.length === 1 && node2.children[0].type === "text" && // And if the url is the same as the content…
    (raw === node2.url || "mailto:" + raw === node2.url) && // And that starts w/ a protocol…
    /^[a-z][+\-.a-z]+:/i.test(node2.url) && // And that doesn’t contain ASCII control codes (character escapes and
    // references don’t work), space, or angle brackets…
    !/[\0- <>\u007F]/.test(node2.url)
  );
}

// node_modules/mdast-util-to-markdown/lib/handle/link.js
link.peek = linkPeek;
function link(node2, _, state, info) {
  const quote = checkQuote(state);
  const suffix = quote === '"' ? "Quote" : "Apostrophe";
  const tracker = state.createTracker(info);
  if (formatLinkAsAutolink(node2, state)) {
    const stack = state.stack;
    state.stack = stack.filter(function(d) {
      return d !== "phrasing";
    });
    const exit2 = state.enter("autolink");
    let value4 = tracker.move("<");
    value4 += tracker.move(
      state.containerPhrasing(node2, {
        before: value4,
        after: ">",
        ...tracker.current()
      })
    );
    value4 += tracker.move(">");
    exit2();
    state.stack = stack;
    return value4;
  }
  const exit = state.enter("link");
  let subexit = state.enter("label");
  let value3 = tracker.move("[");
  const text3 = state.containerPhrasing(node2, {
    before: value3,
    after: "](",
    ...tracker.current()
  });
  value3 += tracker.move(text3);
  subexit();
  value3 += tracker.move("](");
  const enclose = /^<|[\0- \u007F]/.test(node2.url);
  const last = info.before.charAt(info.before.length - 1);
  let title = node2.title || void 0;
  if (!title && !enclose && (last === "\n" || last === "\r")) {
    let index = 0;
    while (index < text3.length && text3.charCodeAt(index) !== 93) {
      index += text3.charCodeAt(index) === 92 ? 2 : 1;
    }
    if (text3.charCodeAt(index + 1) === 58) title = "";
  }
  if (
    // If there’s no url but there is a title…
    !node2.url && typeof title === "string" || // If there are control characters or whitespace.
    enclose
  ) {
    subexit = state.enter("destinationLiteral");
    value3 += tracker.move("<");
    value3 += tracker.move(
      state.safe(node2.url, { before: value3, after: ">", ...tracker.current() })
    );
    value3 += tracker.move(">");
  } else {
    subexit = state.enter("destinationRaw");
    value3 += tracker.move(
      state.safe(node2.url, {
        before: value3,
        after: typeof title === "string" ? " " : ")",
        ...tracker.current()
      })
    );
  }
  subexit();
  if (typeof title === "string") {
    subexit = state.enter(`title${suffix}`);
    value3 += tracker.move(" " + quote);
    value3 += tracker.move(
      state.safe(title, {
        before: value3,
        after: quote,
        ...tracker.current()
      })
    );
    value3 += tracker.move(quote);
    subexit();
  }
  value3 += tracker.move(")");
  exit();
  return value3;
}
function linkPeek(node2, _, state) {
  return formatLinkAsAutolink(node2, state) ? "<" : "[";
}

// node_modules/mdast-util-to-markdown/lib/handle/link-reference.js
linkReference.peek = linkReferencePeek;
function linkReference(node2, _, state, info) {
  const type = node2.referenceType;
  const exit = state.enter("linkReference");
  let subexit = state.enter("label");
  const tracker = state.createTracker(info);
  let value3 = tracker.move("[");
  const text3 = state.containerPhrasing(node2, {
    before: value3,
    after: "]",
    ...tracker.current()
  });
  value3 += tracker.move(text3 + "][");
  subexit();
  const stack = state.stack;
  state.stack = stack.filter(function(d) {
    return d !== "phrasing";
  });
  subexit = state.enter("reference");
  const reference = state.safe(state.associationId(node2), {
    before: value3,
    after: "]",
    ...tracker.current()
  });
  subexit();
  state.stack = stack;
  exit();
  if (type === "full" || !text3 || text3 !== reference) {
    value3 += tracker.move(reference + "]");
  } else if (type === "shortcut") {
    value3 = value3.slice(0, -1);
  } else {
    value3 += tracker.move("]");
  }
  return value3;
}
function linkReferencePeek() {
  return "[";
}

// node_modules/mdast-util-to-markdown/lib/util/check-bullet.js
function checkBullet(state) {
  const marker = state.options.bullet || "*";
  if (marker !== "*" && marker !== "+" && marker !== "-") {
    throw new Error(
      "Cannot serialize items with `" + marker + "` for `options.bullet`, expected `*`, `+`, or `-`"
    );
  }
  return marker;
}

// node_modules/mdast-util-to-markdown/lib/util/check-bullet-other.js
function checkBulletOther(state) {
  const bullet = checkBullet(state);
  const bulletOther = state.options.bulletOther;
  if (!bulletOther) {
    return bullet === "*" ? "-" : "*";
  }
  if (bulletOther !== "*" && bulletOther !== "+" && bulletOther !== "-") {
    throw new Error(
      "Cannot serialize items with `" + bulletOther + "` for `options.bulletOther`, expected `*`, `+`, or `-`"
    );
  }
  if (bulletOther === bullet) {
    throw new Error(
      "Expected `bullet` (`" + bullet + "`) and `bulletOther` (`" + bulletOther + "`) to be different"
    );
  }
  return bulletOther;
}

// node_modules/mdast-util-to-markdown/lib/util/check-bullet-ordered.js
function checkBulletOrdered(state) {
  const marker = state.options.bulletOrdered || ".";
  if (marker !== "." && marker !== ")") {
    throw new Error(
      "Cannot serialize items with `" + marker + "` for `options.bulletOrdered`, expected `.` or `)`"
    );
  }
  return marker;
}

// node_modules/mdast-util-to-markdown/lib/util/check-rule.js
function checkRule(state) {
  const marker = state.options.rule || "*";
  if (marker !== "*" && marker !== "-" && marker !== "_") {
    throw new Error(
      "Cannot serialize rules with `" + marker + "` for `options.rule`, expected `*`, `-`, or `_`"
    );
  }
  return marker;
}

// node_modules/mdast-util-to-markdown/lib/handle/list.js
function list2(node2, parent, state, info) {
  const exit = state.enter("list");
  const bulletCurrent = state.bulletCurrent;
  let bullet = node2.ordered ? checkBulletOrdered(state) : checkBullet(state);
  const bulletOther = node2.ordered ? bullet === "." ? ")" : "." : checkBulletOther(state);
  let useDifferentMarker = parent && state.bulletLastUsed ? bullet === state.bulletLastUsed : false;
  if (!node2.ordered) {
    const firstListItem = node2.children ? node2.children[0] : void 0;
    if (
      // Bullet could be used as a thematic break marker:
      (bullet === "*" || bullet === "-") && // Empty first list item:
      firstListItem && (!firstListItem.children || !firstListItem.children[0]) && // Directly in two other list items:
      state.stack[state.stack.length - 1] === "list" && state.stack[state.stack.length - 2] === "listItem" && state.stack[state.stack.length - 3] === "list" && state.stack[state.stack.length - 4] === "listItem" && // That are each the first child.
      state.indexStack[state.indexStack.length - 1] === 0 && state.indexStack[state.indexStack.length - 2] === 0 && state.indexStack[state.indexStack.length - 3] === 0
    ) {
      useDifferentMarker = true;
    }
    if (checkRule(state) === bullet && firstListItem) {
      let index = -1;
      while (++index < node2.children.length) {
        const item = node2.children[index];
        if (item && item.type === "listItem" && item.children && item.children[0] && item.children[0].type === "thematicBreak") {
          useDifferentMarker = true;
          break;
        }
      }
    }
  }
  if (useDifferentMarker) {
    bullet = bulletOther;
  }
  state.bulletCurrent = bullet;
  const value3 = state.containerFlow(node2, info);
  state.bulletLastUsed = bullet;
  state.bulletCurrent = bulletCurrent;
  exit();
  return value3;
}

// node_modules/mdast-util-to-markdown/lib/util/check-list-item-indent.js
function checkListItemIndent(state) {
  const style = state.options.listItemIndent || "one";
  if (style !== "tab" && style !== "one" && style !== "mixed") {
    throw new Error(
      "Cannot serialize items with `" + style + "` for `options.listItemIndent`, expected `tab`, `one`, or `mixed`"
    );
  }
  return style;
}

// node_modules/mdast-util-to-markdown/lib/handle/list-item.js
function listItem(node2, parent, state, info) {
  const listItemIndent = checkListItemIndent(state);
  let bullet = state.bulletCurrent || checkBullet(state);
  if (parent && parent.type === "list" && parent.ordered) {
    bullet = (typeof parent.start === "number" && parent.start > -1 ? parent.start : 1) + (state.options.incrementListMarker === false ? 0 : parent.children.indexOf(node2)) + bullet;
  }
  let size = bullet.length + 1;
  if (listItemIndent === "tab" || listItemIndent === "mixed" && (parent && parent.type === "list" && parent.spread || node2.spread)) {
    size = Math.ceil(size / 4) * 4;
  }
  const tracker = state.createTracker(info);
  tracker.move(bullet + " ".repeat(size - bullet.length));
  tracker.shift(size);
  const exit = state.enter("listItem");
  const value3 = state.indentLines(
    state.containerFlow(node2, tracker.current()),
    map4
  );
  exit();
  return value3;
  function map4(line, index, blank) {
    if (index) {
      return (blank ? "" : " ".repeat(size)) + line;
    }
    return (blank ? bullet : bullet + " ".repeat(size - bullet.length)) + line;
  }
}

// node_modules/mdast-util-to-markdown/lib/handle/paragraph.js
function paragraph(node2, _, state, info) {
  const exit = state.enter("paragraph");
  const subexit = state.enter("phrasing");
  const value3 = state.containerPhrasing(node2, info);
  subexit();
  exit();
  return value3;
}

// node_modules/mdast-util-to-markdown/lib/handle/root.js
function root(node2, _, state, info) {
  const hasPhrasing = node2.children.some(function(d) {
    return phrasing(d);
  });
  if (!hasPhrasing) return state.containerFlow(node2, info);
  const exit = state.enter("phrasing");
  const value3 = state.containerPhrasing(node2, info);
  exit();
  return value3;
}

// node_modules/mdast-util-to-markdown/lib/util/check-strong.js
function checkStrong(state) {
  const marker = state.options.strong || "*";
  if (marker !== "*" && marker !== "_") {
    throw new Error(
      "Cannot serialize strong with `" + marker + "` for `options.strong`, expected `*`, or `_`"
    );
  }
  return marker;
}

// node_modules/mdast-util-to-markdown/lib/handle/strong.js
strong.attention = attention2;
strong.peek = peek2;
function strong(node2, _, state, info) {
  const exit = state.enter("phrasing");
  const item = attentionItem(node2, attention2, state, state.createTracker(info));
  const value3 = item ? serialize2([item], info.before, info.after) : "";
  exit();
  return value3;
}
function attention2(_, state) {
  const marker = checkStrong(state);
  return {
    construct: "strong",
    markers: marker === "*" ? ["*", "_"] : ["_", "*"],
    sizes: [2]
  };
}
function peek2(_, _1, state) {
  return state.options.strong || "*";
}

// node_modules/mdast-util-to-markdown/lib/handle/text.js
function text(node2, parent, state, info) {
  const siblings = parent ? parent.children : [];
  const index = state.indexStack[state.indexStack.length - 1];
  return state.safe(node2.value, {
    ...info,
    afterNode: siblings[index + 1],
    beforeNode: siblings[index - 1]
  });
}

// node_modules/mdast-util-to-markdown/lib/util/check-rule-repetition.js
function checkRuleRepetition(state) {
  const repetition = state.options.ruleRepetition || 3;
  if (repetition < 3) {
    throw new Error(
      "Cannot serialize rules with repetition `" + repetition + "` for `options.ruleRepetition`, expected `3` or more"
    );
  }
  return repetition;
}

// node_modules/mdast-util-to-markdown/lib/handle/thematic-break.js
function thematicBreak(_, _1, state) {
  const value3 = (checkRule(state) + (state.options.ruleSpaces ? " " : "")).repeat(checkRuleRepetition(state));
  return state.options.ruleSpaces ? value3.slice(0, -1) : value3;
}

// node_modules/mdast-util-to-markdown/lib/handle/index.js
var handle = {
  blockquote,
  break: hardBreak,
  code,
  definition,
  emphasis,
  hardBreak,
  heading,
  html,
  image,
  imageReference,
  inlineCode,
  link,
  linkReference,
  list: list2,
  listItem,
  paragraph,
  root,
  strong,
  text,
  thematicBreak
};

// node_modules/mdast-util-to-markdown/lib/join.js
var join = [joinDefaults];
function joinDefaults(left, right, parent, state) {
  if (right.type === "code" && formatCodeAsIndented(right, state) && (left.type === "list" || left.type === right.type && formatCodeAsIndented(left, state))) {
    return false;
  }
  if ("spread" in parent && typeof parent.spread === "boolean") {
    if (parent.spread) return 1;
    if (left.type === "html") {
      const kind = htmlKind(left.value);
      if (kind === void 0 || kind === 6 || kind === 7) return 1;
    }
    if (left.type === "blockquote" && right.type === "blockquote") return 1;
    if ((left.type === "definition" || left.type === "paragraph") && right.type === "list" && (right.ordered && typeof right.start === "number" && right.start !== 1 || right.children.length > 0 && right.children[0].children.length === 0)) {
      return 1;
    }
    if (left.type === "paragraph" && right.type === "thematicBreak" && checkRule(state) === "-" && !state.options.ruleSpaces) {
      return 1;
    }
    let tail = left;
    while ((tail.type === "blockquote" || tail.type === "list" || tail.type === "listItem") && tail.children.length > 0) {
      tail = tail.children[tail.children.length - 1];
    }
    if (tail.type !== "definition" && tail.type !== "paragraph") return 0;
    if (right.type === "code" && formatCodeAsIndented(right, state)) return 1;
    if (right.type === "html") {
      const kind = htmlKind(right.value);
      if (kind === void 0 || kind === 7) return 1;
    }
    if ((left.type === "paragraph" || left !== tail) && (right.type === "definition" || right.type === "heading" && formatHeadingAsSetext(right, state) || right.type === "paragraph")) {
      return 1;
    }
    return 0;
  }
}

// node_modules/mdast-util-to-markdown/lib/unsafe.js
var fullPhrasingSpans = [
  "autolink",
  "destinationLiteral",
  "destinationRaw",
  "reference",
  "titleQuote",
  "titleApostrophe"
];
var unsafe = [
  { character: "	", after: "[\\r\\n]", inConstruct: "phrasing" },
  { character: "	", before: "[\\r\\n]", inConstruct: "phrasing" },
  {
    character: "	",
    inConstruct: ["codeFencedLangGraveAccent", "codeFencedLangTilde"]
  },
  {
    character: "\r",
    inConstruct: [
      "codeFencedLangGraveAccent",
      "codeFencedLangTilde",
      "codeFencedMetaGraveAccent",
      "codeFencedMetaTilde",
      "destinationLiteral",
      "headingAtx"
    ]
  },
  {
    character: "\n",
    inConstruct: [
      "codeFencedLangGraveAccent",
      "codeFencedLangTilde",
      "codeFencedMetaGraveAccent",
      "codeFencedMetaTilde",
      "destinationLiteral",
      "headingAtx"
    ]
  },
  { character: "\r", before: "[\\r\\n]", inConstruct: "phrasing" },
  { character: "\r", after: "\\r", inConstruct: "phrasing" },
  { character: "\n", before: "\\n", inConstruct: "phrasing" },
  { character: "\n", after: "[\\r\\n]", inConstruct: "phrasing" },
  { character: " ", after: "[\\r\\n]", inConstruct: "phrasing" },
  { character: " ", before: "[\\r\\n]", inConstruct: "phrasing" },
  {
    character: " ",
    inConstruct: ["codeFencedLangGraveAccent", "codeFencedLangTilde"]
  },
  // An exclamation mark can start an image, if it is followed by a link or
  // a link reference.
  {
    character: "!",
    after: "\\[",
    inConstruct: "phrasing",
    notInConstruct: fullPhrasingSpans
  },
  // A quote can break out of a title.
  { character: '"', inConstruct: "titleQuote" },
  // A number sign could start an ATX heading if it starts a line.
  { atBreak: true, character: "#" },
  { character: "#", inConstruct: "headingAtx", after: "(?:[\r\n]|$)" },
  // Dollar sign and percentage are not used in markdown.
  // An ampersand could start a character reference.
  // Labels match on their source.
  {
    character: "&",
    after: "[#A-Za-z]",
    inConstruct: [
      "codeFencedLangGraveAccent",
      "codeFencedLangTilde",
      "codeFencedMetaGraveAccent",
      "codeFencedMetaTilde",
      "destinationLiteral",
      "destinationRaw",
      "phrasing",
      "titleApostrophe",
      "titleQuote"
    ]
  },
  // An apostrophe can break out of a title.
  { character: "'", inConstruct: "titleApostrophe" },
  // A left paren could break out of a destination raw.
  { character: "(", inConstruct: "destinationRaw" },
  // A left paren followed by `]` could make something into a link or image.
  {
    before: "\\]",
    character: "(",
    inConstruct: "phrasing",
    notInConstruct: fullPhrasingSpans
  },
  // A right paren could start a list item or break out of a destination
  // raw.
  { atBreak: true, before: "\\d+", character: ")" },
  { character: ")", inConstruct: "destinationRaw" },
  // An asterisk can start thematic breaks, list items, emphasis, strong.
  { atBreak: true, character: "*", after: "(?:[ 	\r\n*])" },
  { character: "*", inConstruct: "phrasing", notInConstruct: fullPhrasingSpans },
  // A plus sign could start a list item.
  { atBreak: true, character: "+", after: "(?:[ 	\r\n])" },
  // A dash can start thematic breaks, list items, and setext heading
  // underlines.
  { atBreak: true, character: "-", after: "(?:[ 	\r\n-])" },
  // A dot could start a list item.
  { atBreak: true, before: "\\d+", character: ".", after: "(?:[ 	\r\n]|$)" },
  // Slash, colon, and semicolon are not used in markdown for constructs.
  // A less than can start html (flow or text) or an autolink.
  // HTML could start with an exclamation mark (declaration, cdata, comment),
  // slash (closing tag), question mark (instruction), or a letter (tag).
  // An autolink also starts with a letter.
  // It could break out of a destination literal,
  // or start one at the start of a destination raw.
  { atBreak: true, character: "<", after: "[!/?A-Za-z]" },
  {
    character: "<",
    after: "[!/?A-Za-z]",
    inConstruct: "phrasing",
    notInConstruct: fullPhrasingSpans
  },
  { character: "<", inConstruct: "destinationLiteral" },
  { character: "<", before: "[( ]", inConstruct: "destinationRaw" },
  // An equals to can start setext heading underlines.
  { atBreak: true, character: "=" },
  // A greater than can start block quotes and it can break out of a
  // destination literal.
  { atBreak: true, character: ">" },
  { character: ">", inConstruct: "destinationLiteral" },
  // Question mark and at sign are not used in markdown for constructs.
  // A left bracket can start definitions, references, labels,
  { atBreak: true, character: "[" },
  { character: "[", inConstruct: "phrasing", notInConstruct: fullPhrasingSpans },
  { character: "[", inConstruct: ["label", "reference"] },
  // A backslash can start an escape (when followed by punctuation) or a
  // hard break (when followed by an eol).
  // Note: typical escapes are handled in `safe`!
  { character: "\\", after: "[\\r\\n]", inConstruct: "phrasing" },
  // A right bracket can exit labels.
  { character: "]", inConstruct: ["label", "reference"] },
  // Caret is not used in markdown for constructs.
  // An underscore can start emphasis, strong, or a thematic break.
  { atBreak: true, character: "_" },
  { character: "_", inConstruct: "phrasing", notInConstruct: fullPhrasingSpans },
  // A grave accent can start code (fenced or text), or it can break out of
  // a grave accent code fence.
  { atBreak: true, character: "`" },
  {
    character: "`",
    inConstruct: ["codeFencedLangGraveAccent", "codeFencedMetaGraveAccent"]
  },
  { character: "`", inConstruct: "phrasing", notInConstruct: fullPhrasingSpans },
  // Left brace, vertical bar, right brace are not used in markdown for
  // constructs.
  // A tilde can start code (fenced).
  { atBreak: true, character: "~" },
  { character: "<", inConstruct: "autolink" },
  { character: ">", inConstruct: "autolink" },
  { character: "\x7F", inConstruct: "autolink" }
];
var code2 = -1;
while (++code2 < 33) {
  unsafe.push({ character: String.fromCharCode(code2), inConstruct: "autolink" });
}

// node_modules/character-entities/index.js
var characterEntities = {
  AElig: "\xC6",
  AMP: "&",
  Aacute: "\xC1",
  Abreve: "\u0102",
  Acirc: "\xC2",
  Acy: "\u0410",
  Afr: "\u{1D504}",
  Agrave: "\xC0",
  Alpha: "\u0391",
  Amacr: "\u0100",
  And: "\u2A53",
  Aogon: "\u0104",
  Aopf: "\u{1D538}",
  ApplyFunction: "\u2061",
  Aring: "\xC5",
  Ascr: "\u{1D49C}",
  Assign: "\u2254",
  Atilde: "\xC3",
  Auml: "\xC4",
  Backslash: "\u2216",
  Barv: "\u2AE7",
  Barwed: "\u2306",
  Bcy: "\u0411",
  Because: "\u2235",
  Bernoullis: "\u212C",
  Beta: "\u0392",
  Bfr: "\u{1D505}",
  Bopf: "\u{1D539}",
  Breve: "\u02D8",
  Bscr: "\u212C",
  Bumpeq: "\u224E",
  CHcy: "\u0427",
  COPY: "\xA9",
  Cacute: "\u0106",
  Cap: "\u22D2",
  CapitalDifferentialD: "\u2145",
  Cayleys: "\u212D",
  Ccaron: "\u010C",
  Ccedil: "\xC7",
  Ccirc: "\u0108",
  Cconint: "\u2230",
  Cdot: "\u010A",
  Cedilla: "\xB8",
  CenterDot: "\xB7",
  Cfr: "\u212D",
  Chi: "\u03A7",
  CircleDot: "\u2299",
  CircleMinus: "\u2296",
  CirclePlus: "\u2295",
  CircleTimes: "\u2297",
  ClockwiseContourIntegral: "\u2232",
  CloseCurlyDoubleQuote: "\u201D",
  CloseCurlyQuote: "\u2019",
  Colon: "\u2237",
  Colone: "\u2A74",
  Congruent: "\u2261",
  Conint: "\u222F",
  ContourIntegral: "\u222E",
  Copf: "\u2102",
  Coproduct: "\u2210",
  CounterClockwiseContourIntegral: "\u2233",
  Cross: "\u2A2F",
  Cscr: "\u{1D49E}",
  Cup: "\u22D3",
  CupCap: "\u224D",
  DD: "\u2145",
  DDotrahd: "\u2911",
  DJcy: "\u0402",
  DScy: "\u0405",
  DZcy: "\u040F",
  Dagger: "\u2021",
  Darr: "\u21A1",
  Dashv: "\u2AE4",
  Dcaron: "\u010E",
  Dcy: "\u0414",
  Del: "\u2207",
  Delta: "\u0394",
  Dfr: "\u{1D507}",
  DiacriticalAcute: "\xB4",
  DiacriticalDot: "\u02D9",
  DiacriticalDoubleAcute: "\u02DD",
  DiacriticalGrave: "`",
  DiacriticalTilde: "\u02DC",
  Diamond: "\u22C4",
  DifferentialD: "\u2146",
  Dopf: "\u{1D53B}",
  Dot: "\xA8",
  DotDot: "\u20DC",
  DotEqual: "\u2250",
  DoubleContourIntegral: "\u222F",
  DoubleDot: "\xA8",
  DoubleDownArrow: "\u21D3",
  DoubleLeftArrow: "\u21D0",
  DoubleLeftRightArrow: "\u21D4",
  DoubleLeftTee: "\u2AE4",
  DoubleLongLeftArrow: "\u27F8",
  DoubleLongLeftRightArrow: "\u27FA",
  DoubleLongRightArrow: "\u27F9",
  DoubleRightArrow: "\u21D2",
  DoubleRightTee: "\u22A8",
  DoubleUpArrow: "\u21D1",
  DoubleUpDownArrow: "\u21D5",
  DoubleVerticalBar: "\u2225",
  DownArrow: "\u2193",
  DownArrowBar: "\u2913",
  DownArrowUpArrow: "\u21F5",
  DownBreve: "\u0311",
  DownLeftRightVector: "\u2950",
  DownLeftTeeVector: "\u295E",
  DownLeftVector: "\u21BD",
  DownLeftVectorBar: "\u2956",
  DownRightTeeVector: "\u295F",
  DownRightVector: "\u21C1",
  DownRightVectorBar: "\u2957",
  DownTee: "\u22A4",
  DownTeeArrow: "\u21A7",
  Downarrow: "\u21D3",
  Dscr: "\u{1D49F}",
  Dstrok: "\u0110",
  ENG: "\u014A",
  ETH: "\xD0",
  Eacute: "\xC9",
  Ecaron: "\u011A",
  Ecirc: "\xCA",
  Ecy: "\u042D",
  Edot: "\u0116",
  Efr: "\u{1D508}",
  Egrave: "\xC8",
  Element: "\u2208",
  Emacr: "\u0112",
  EmptySmallSquare: "\u25FB",
  EmptyVerySmallSquare: "\u25AB",
  Eogon: "\u0118",
  Eopf: "\u{1D53C}",
  Epsilon: "\u0395",
  Equal: "\u2A75",
  EqualTilde: "\u2242",
  Equilibrium: "\u21CC",
  Escr: "\u2130",
  Esim: "\u2A73",
  Eta: "\u0397",
  Euml: "\xCB",
  Exists: "\u2203",
  ExponentialE: "\u2147",
  Fcy: "\u0424",
  Ffr: "\u{1D509}",
  FilledSmallSquare: "\u25FC",
  FilledVerySmallSquare: "\u25AA",
  Fopf: "\u{1D53D}",
  ForAll: "\u2200",
  Fouriertrf: "\u2131",
  Fscr: "\u2131",
  GJcy: "\u0403",
  GT: ">",
  Gamma: "\u0393",
  Gammad: "\u03DC",
  Gbreve: "\u011E",
  Gcedil: "\u0122",
  Gcirc: "\u011C",
  Gcy: "\u0413",
  Gdot: "\u0120",
  Gfr: "\u{1D50A}",
  Gg: "\u22D9",
  Gopf: "\u{1D53E}",
  GreaterEqual: "\u2265",
  GreaterEqualLess: "\u22DB",
  GreaterFullEqual: "\u2267",
  GreaterGreater: "\u2AA2",
  GreaterLess: "\u2277",
  GreaterSlantEqual: "\u2A7E",
  GreaterTilde: "\u2273",
  Gscr: "\u{1D4A2}",
  Gt: "\u226B",
  HARDcy: "\u042A",
  Hacek: "\u02C7",
  Hat: "^",
  Hcirc: "\u0124",
  Hfr: "\u210C",
  HilbertSpace: "\u210B",
  Hopf: "\u210D",
  HorizontalLine: "\u2500",
  Hscr: "\u210B",
  Hstrok: "\u0126",
  HumpDownHump: "\u224E",
  HumpEqual: "\u224F",
  IEcy: "\u0415",
  IJlig: "\u0132",
  IOcy: "\u0401",
  Iacute: "\xCD",
  Icirc: "\xCE",
  Icy: "\u0418",
  Idot: "\u0130",
  Ifr: "\u2111",
  Igrave: "\xCC",
  Im: "\u2111",
  Imacr: "\u012A",
  ImaginaryI: "\u2148",
  Implies: "\u21D2",
  Int: "\u222C",
  Integral: "\u222B",
  Intersection: "\u22C2",
  InvisibleComma: "\u2063",
  InvisibleTimes: "\u2062",
  Iogon: "\u012E",
  Iopf: "\u{1D540}",
  Iota: "\u0399",
  Iscr: "\u2110",
  Itilde: "\u0128",
  Iukcy: "\u0406",
  Iuml: "\xCF",
  Jcirc: "\u0134",
  Jcy: "\u0419",
  Jfr: "\u{1D50D}",
  Jopf: "\u{1D541}",
  Jscr: "\u{1D4A5}",
  Jsercy: "\u0408",
  Jukcy: "\u0404",
  KHcy: "\u0425",
  KJcy: "\u040C",
  Kappa: "\u039A",
  Kcedil: "\u0136",
  Kcy: "\u041A",
  Kfr: "\u{1D50E}",
  Kopf: "\u{1D542}",
  Kscr: "\u{1D4A6}",
  LJcy: "\u0409",
  LT: "<",
  Lacute: "\u0139",
  Lambda: "\u039B",
  Lang: "\u27EA",
  Laplacetrf: "\u2112",
  Larr: "\u219E",
  Lcaron: "\u013D",
  Lcedil: "\u013B",
  Lcy: "\u041B",
  LeftAngleBracket: "\u27E8",
  LeftArrow: "\u2190",
  LeftArrowBar: "\u21E4",
  LeftArrowRightArrow: "\u21C6",
  LeftCeiling: "\u2308",
  LeftDoubleBracket: "\u27E6",
  LeftDownTeeVector: "\u2961",
  LeftDownVector: "\u21C3",
  LeftDownVectorBar: "\u2959",
  LeftFloor: "\u230A",
  LeftRightArrow: "\u2194",
  LeftRightVector: "\u294E",
  LeftTee: "\u22A3",
  LeftTeeArrow: "\u21A4",
  LeftTeeVector: "\u295A",
  LeftTriangle: "\u22B2",
  LeftTriangleBar: "\u29CF",
  LeftTriangleEqual: "\u22B4",
  LeftUpDownVector: "\u2951",
  LeftUpTeeVector: "\u2960",
  LeftUpVector: "\u21BF",
  LeftUpVectorBar: "\u2958",
  LeftVector: "\u21BC",
  LeftVectorBar: "\u2952",
  Leftarrow: "\u21D0",
  Leftrightarrow: "\u21D4",
  LessEqualGreater: "\u22DA",
  LessFullEqual: "\u2266",
  LessGreater: "\u2276",
  LessLess: "\u2AA1",
  LessSlantEqual: "\u2A7D",
  LessTilde: "\u2272",
  Lfr: "\u{1D50F}",
  Ll: "\u22D8",
  Lleftarrow: "\u21DA",
  Lmidot: "\u013F",
  LongLeftArrow: "\u27F5",
  LongLeftRightArrow: "\u27F7",
  LongRightArrow: "\u27F6",
  Longleftarrow: "\u27F8",
  Longleftrightarrow: "\u27FA",
  Longrightarrow: "\u27F9",
  Lopf: "\u{1D543}",
  LowerLeftArrow: "\u2199",
  LowerRightArrow: "\u2198",
  Lscr: "\u2112",
  Lsh: "\u21B0",
  Lstrok: "\u0141",
  Lt: "\u226A",
  Map: "\u2905",
  Mcy: "\u041C",
  MediumSpace: "\u205F",
  Mellintrf: "\u2133",
  Mfr: "\u{1D510}",
  MinusPlus: "\u2213",
  Mopf: "\u{1D544}",
  Mscr: "\u2133",
  Mu: "\u039C",
  NJcy: "\u040A",
  Nacute: "\u0143",
  Ncaron: "\u0147",
  Ncedil: "\u0145",
  Ncy: "\u041D",
  NegativeMediumSpace: "\u200B",
  NegativeThickSpace: "\u200B",
  NegativeThinSpace: "\u200B",
  NegativeVeryThinSpace: "\u200B",
  NestedGreaterGreater: "\u226B",
  NestedLessLess: "\u226A",
  NewLine: "\n",
  Nfr: "\u{1D511}",
  NoBreak: "\u2060",
  NonBreakingSpace: "\xA0",
  Nopf: "\u2115",
  Not: "\u2AEC",
  NotCongruent: "\u2262",
  NotCupCap: "\u226D",
  NotDoubleVerticalBar: "\u2226",
  NotElement: "\u2209",
  NotEqual: "\u2260",
  NotEqualTilde: "\u2242\u0338",
  NotExists: "\u2204",
  NotGreater: "\u226F",
  NotGreaterEqual: "\u2271",
  NotGreaterFullEqual: "\u2267\u0338",
  NotGreaterGreater: "\u226B\u0338",
  NotGreaterLess: "\u2279",
  NotGreaterSlantEqual: "\u2A7E\u0338",
  NotGreaterTilde: "\u2275",
  NotHumpDownHump: "\u224E\u0338",
  NotHumpEqual: "\u224F\u0338",
  NotLeftTriangle: "\u22EA",
  NotLeftTriangleBar: "\u29CF\u0338",
  NotLeftTriangleEqual: "\u22EC",
  NotLess: "\u226E",
  NotLessEqual: "\u2270",
  NotLessGreater: "\u2278",
  NotLessLess: "\u226A\u0338",
  NotLessSlantEqual: "\u2A7D\u0338",
  NotLessTilde: "\u2274",
  NotNestedGreaterGreater: "\u2AA2\u0338",
  NotNestedLessLess: "\u2AA1\u0338",
  NotPrecedes: "\u2280",
  NotPrecedesEqual: "\u2AAF\u0338",
  NotPrecedesSlantEqual: "\u22E0",
  NotReverseElement: "\u220C",
  NotRightTriangle: "\u22EB",
  NotRightTriangleBar: "\u29D0\u0338",
  NotRightTriangleEqual: "\u22ED",
  NotSquareSubset: "\u228F\u0338",
  NotSquareSubsetEqual: "\u22E2",
  NotSquareSuperset: "\u2290\u0338",
  NotSquareSupersetEqual: "\u22E3",
  NotSubset: "\u2282\u20D2",
  NotSubsetEqual: "\u2288",
  NotSucceeds: "\u2281",
  NotSucceedsEqual: "\u2AB0\u0338",
  NotSucceedsSlantEqual: "\u22E1",
  NotSucceedsTilde: "\u227F\u0338",
  NotSuperset: "\u2283\u20D2",
  NotSupersetEqual: "\u2289",
  NotTilde: "\u2241",
  NotTildeEqual: "\u2244",
  NotTildeFullEqual: "\u2247",
  NotTildeTilde: "\u2249",
  NotVerticalBar: "\u2224",
  Nscr: "\u{1D4A9}",
  Ntilde: "\xD1",
  Nu: "\u039D",
  OElig: "\u0152",
  Oacute: "\xD3",
  Ocirc: "\xD4",
  Ocy: "\u041E",
  Odblac: "\u0150",
  Ofr: "\u{1D512}",
  Ograve: "\xD2",
  Omacr: "\u014C",
  Omega: "\u03A9",
  Omicron: "\u039F",
  Oopf: "\u{1D546}",
  OpenCurlyDoubleQuote: "\u201C",
  OpenCurlyQuote: "\u2018",
  Or: "\u2A54",
  Oscr: "\u{1D4AA}",
  Oslash: "\xD8",
  Otilde: "\xD5",
  Otimes: "\u2A37",
  Ouml: "\xD6",
  OverBar: "\u203E",
  OverBrace: "\u23DE",
  OverBracket: "\u23B4",
  OverParenthesis: "\u23DC",
  PartialD: "\u2202",
  Pcy: "\u041F",
  Pfr: "\u{1D513}",
  Phi: "\u03A6",
  Pi: "\u03A0",
  PlusMinus: "\xB1",
  Poincareplane: "\u210C",
  Popf: "\u2119",
  Pr: "\u2ABB",
  Precedes: "\u227A",
  PrecedesEqual: "\u2AAF",
  PrecedesSlantEqual: "\u227C",
  PrecedesTilde: "\u227E",
  Prime: "\u2033",
  Product: "\u220F",
  Proportion: "\u2237",
  Proportional: "\u221D",
  Pscr: "\u{1D4AB}",
  Psi: "\u03A8",
  QUOT: '"',
  Qfr: "\u{1D514}",
  Qopf: "\u211A",
  Qscr: "\u{1D4AC}",
  RBarr: "\u2910",
  REG: "\xAE",
  Racute: "\u0154",
  Rang: "\u27EB",
  Rarr: "\u21A0",
  Rarrtl: "\u2916",
  Rcaron: "\u0158",
  Rcedil: "\u0156",
  Rcy: "\u0420",
  Re: "\u211C",
  ReverseElement: "\u220B",
  ReverseEquilibrium: "\u21CB",
  ReverseUpEquilibrium: "\u296F",
  Rfr: "\u211C",
  Rho: "\u03A1",
  RightAngleBracket: "\u27E9",
  RightArrow: "\u2192",
  RightArrowBar: "\u21E5",
  RightArrowLeftArrow: "\u21C4",
  RightCeiling: "\u2309",
  RightDoubleBracket: "\u27E7",
  RightDownTeeVector: "\u295D",
  RightDownVector: "\u21C2",
  RightDownVectorBar: "\u2955",
  RightFloor: "\u230B",
  RightTee: "\u22A2",
  RightTeeArrow: "\u21A6",
  RightTeeVector: "\u295B",
  RightTriangle: "\u22B3",
  RightTriangleBar: "\u29D0",
  RightTriangleEqual: "\u22B5",
  RightUpDownVector: "\u294F",
  RightUpTeeVector: "\u295C",
  RightUpVector: "\u21BE",
  RightUpVectorBar: "\u2954",
  RightVector: "\u21C0",
  RightVectorBar: "\u2953",
  Rightarrow: "\u21D2",
  Ropf: "\u211D",
  RoundImplies: "\u2970",
  Rrightarrow: "\u21DB",
  Rscr: "\u211B",
  Rsh: "\u21B1",
  RuleDelayed: "\u29F4",
  SHCHcy: "\u0429",
  SHcy: "\u0428",
  SOFTcy: "\u042C",
  Sacute: "\u015A",
  Sc: "\u2ABC",
  Scaron: "\u0160",
  Scedil: "\u015E",
  Scirc: "\u015C",
  Scy: "\u0421",
  Sfr: "\u{1D516}",
  ShortDownArrow: "\u2193",
  ShortLeftArrow: "\u2190",
  ShortRightArrow: "\u2192",
  ShortUpArrow: "\u2191",
  Sigma: "\u03A3",
  SmallCircle: "\u2218",
  Sopf: "\u{1D54A}",
  Sqrt: "\u221A",
  Square: "\u25A1",
  SquareIntersection: "\u2293",
  SquareSubset: "\u228F",
  SquareSubsetEqual: "\u2291",
  SquareSuperset: "\u2290",
  SquareSupersetEqual: "\u2292",
  SquareUnion: "\u2294",
  Sscr: "\u{1D4AE}",
  Star: "\u22C6",
  Sub: "\u22D0",
  Subset: "\u22D0",
  SubsetEqual: "\u2286",
  Succeeds: "\u227B",
  SucceedsEqual: "\u2AB0",
  SucceedsSlantEqual: "\u227D",
  SucceedsTilde: "\u227F",
  SuchThat: "\u220B",
  Sum: "\u2211",
  Sup: "\u22D1",
  Superset: "\u2283",
  SupersetEqual: "\u2287",
  Supset: "\u22D1",
  THORN: "\xDE",
  TRADE: "\u2122",
  TSHcy: "\u040B",
  TScy: "\u0426",
  Tab: "	",
  Tau: "\u03A4",
  Tcaron: "\u0164",
  Tcedil: "\u0162",
  Tcy: "\u0422",
  Tfr: "\u{1D517}",
  Therefore: "\u2234",
  Theta: "\u0398",
  ThickSpace: "\u205F\u200A",
  ThinSpace: "\u2009",
  Tilde: "\u223C",
  TildeEqual: "\u2243",
  TildeFullEqual: "\u2245",
  TildeTilde: "\u2248",
  Topf: "\u{1D54B}",
  TripleDot: "\u20DB",
  Tscr: "\u{1D4AF}",
  Tstrok: "\u0166",
  Uacute: "\xDA",
  Uarr: "\u219F",
  Uarrocir: "\u2949",
  Ubrcy: "\u040E",
  Ubreve: "\u016C",
  Ucirc: "\xDB",
  Ucy: "\u0423",
  Udblac: "\u0170",
  Ufr: "\u{1D518}",
  Ugrave: "\xD9",
  Umacr: "\u016A",
  UnderBar: "_",
  UnderBrace: "\u23DF",
  UnderBracket: "\u23B5",
  UnderParenthesis: "\u23DD",
  Union: "\u22C3",
  UnionPlus: "\u228E",
  Uogon: "\u0172",
  Uopf: "\u{1D54C}",
  UpArrow: "\u2191",
  UpArrowBar: "\u2912",
  UpArrowDownArrow: "\u21C5",
  UpDownArrow: "\u2195",
  UpEquilibrium: "\u296E",
  UpTee: "\u22A5",
  UpTeeArrow: "\u21A5",
  Uparrow: "\u21D1",
  Updownarrow: "\u21D5",
  UpperLeftArrow: "\u2196",
  UpperRightArrow: "\u2197",
  Upsi: "\u03D2",
  Upsilon: "\u03A5",
  Uring: "\u016E",
  Uscr: "\u{1D4B0}",
  Utilde: "\u0168",
  Uuml: "\xDC",
  VDash: "\u22AB",
  Vbar: "\u2AEB",
  Vcy: "\u0412",
  Vdash: "\u22A9",
  Vdashl: "\u2AE6",
  Vee: "\u22C1",
  Verbar: "\u2016",
  Vert: "\u2016",
  VerticalBar: "\u2223",
  VerticalLine: "|",
  VerticalSeparator: "\u2758",
  VerticalTilde: "\u2240",
  VeryThinSpace: "\u200A",
  Vfr: "\u{1D519}",
  Vopf: "\u{1D54D}",
  Vscr: "\u{1D4B1}",
  Vvdash: "\u22AA",
  Wcirc: "\u0174",
  Wedge: "\u22C0",
  Wfr: "\u{1D51A}",
  Wopf: "\u{1D54E}",
  Wscr: "\u{1D4B2}",
  Xfr: "\u{1D51B}",
  Xi: "\u039E",
  Xopf: "\u{1D54F}",
  Xscr: "\u{1D4B3}",
  YAcy: "\u042F",
  YIcy: "\u0407",
  YUcy: "\u042E",
  Yacute: "\xDD",
  Ycirc: "\u0176",
  Ycy: "\u042B",
  Yfr: "\u{1D51C}",
  Yopf: "\u{1D550}",
  Yscr: "\u{1D4B4}",
  Yuml: "\u0178",
  ZHcy: "\u0416",
  Zacute: "\u0179",
  Zcaron: "\u017D",
  Zcy: "\u0417",
  Zdot: "\u017B",
  ZeroWidthSpace: "\u200B",
  Zeta: "\u0396",
  Zfr: "\u2128",
  Zopf: "\u2124",
  Zscr: "\u{1D4B5}",
  aacute: "\xE1",
  abreve: "\u0103",
  ac: "\u223E",
  acE: "\u223E\u0333",
  acd: "\u223F",
  acirc: "\xE2",
  acute: "\xB4",
  acy: "\u0430",
  aelig: "\xE6",
  af: "\u2061",
  afr: "\u{1D51E}",
  agrave: "\xE0",
  alefsym: "\u2135",
  aleph: "\u2135",
  alpha: "\u03B1",
  amacr: "\u0101",
  amalg: "\u2A3F",
  amp: "&",
  and: "\u2227",
  andand: "\u2A55",
  andd: "\u2A5C",
  andslope: "\u2A58",
  andv: "\u2A5A",
  ang: "\u2220",
  ange: "\u29A4",
  angle: "\u2220",
  angmsd: "\u2221",
  angmsdaa: "\u29A8",
  angmsdab: "\u29A9",
  angmsdac: "\u29AA",
  angmsdad: "\u29AB",
  angmsdae: "\u29AC",
  angmsdaf: "\u29AD",
  angmsdag: "\u29AE",
  angmsdah: "\u29AF",
  angrt: "\u221F",
  angrtvb: "\u22BE",
  angrtvbd: "\u299D",
  angsph: "\u2222",
  angst: "\xC5",
  angzarr: "\u237C",
  aogon: "\u0105",
  aopf: "\u{1D552}",
  ap: "\u2248",
  apE: "\u2A70",
  apacir: "\u2A6F",
  ape: "\u224A",
  apid: "\u224B",
  apos: "'",
  approx: "\u2248",
  approxeq: "\u224A",
  aring: "\xE5",
  ascr: "\u{1D4B6}",
  ast: "*",
  asymp: "\u2248",
  asympeq: "\u224D",
  atilde: "\xE3",
  auml: "\xE4",
  awconint: "\u2233",
  awint: "\u2A11",
  bNot: "\u2AED",
  backcong: "\u224C",
  backepsilon: "\u03F6",
  backprime: "\u2035",
  backsim: "\u223D",
  backsimeq: "\u22CD",
  barvee: "\u22BD",
  barwed: "\u2305",
  barwedge: "\u2305",
  bbrk: "\u23B5",
  bbrktbrk: "\u23B6",
  bcong: "\u224C",
  bcy: "\u0431",
  bdquo: "\u201E",
  becaus: "\u2235",
  because: "\u2235",
  bemptyv: "\u29B0",
  bepsi: "\u03F6",
  bernou: "\u212C",
  beta: "\u03B2",
  beth: "\u2136",
  between: "\u226C",
  bfr: "\u{1D51F}",
  bigcap: "\u22C2",
  bigcirc: "\u25EF",
  bigcup: "\u22C3",
  bigodot: "\u2A00",
  bigoplus: "\u2A01",
  bigotimes: "\u2A02",
  bigsqcup: "\u2A06",
  bigstar: "\u2605",
  bigtriangledown: "\u25BD",
  bigtriangleup: "\u25B3",
  biguplus: "\u2A04",
  bigvee: "\u22C1",
  bigwedge: "\u22C0",
  bkarow: "\u290D",
  blacklozenge: "\u29EB",
  blacksquare: "\u25AA",
  blacktriangle: "\u25B4",
  blacktriangledown: "\u25BE",
  blacktriangleleft: "\u25C2",
  blacktriangleright: "\u25B8",
  blank: "\u2423",
  blk12: "\u2592",
  blk14: "\u2591",
  blk34: "\u2593",
  block: "\u2588",
  bne: "=\u20E5",
  bnequiv: "\u2261\u20E5",
  bnot: "\u2310",
  bopf: "\u{1D553}",
  bot: "\u22A5",
  bottom: "\u22A5",
  bowtie: "\u22C8",
  boxDL: "\u2557",
  boxDR: "\u2554",
  boxDl: "\u2556",
  boxDr: "\u2553",
  boxH: "\u2550",
  boxHD: "\u2566",
  boxHU: "\u2569",
  boxHd: "\u2564",
  boxHu: "\u2567",
  boxUL: "\u255D",
  boxUR: "\u255A",
  boxUl: "\u255C",
  boxUr: "\u2559",
  boxV: "\u2551",
  boxVH: "\u256C",
  boxVL: "\u2563",
  boxVR: "\u2560",
  boxVh: "\u256B",
  boxVl: "\u2562",
  boxVr: "\u255F",
  boxbox: "\u29C9",
  boxdL: "\u2555",
  boxdR: "\u2552",
  boxdl: "\u2510",
  boxdr: "\u250C",
  boxh: "\u2500",
  boxhD: "\u2565",
  boxhU: "\u2568",
  boxhd: "\u252C",
  boxhu: "\u2534",
  boxminus: "\u229F",
  boxplus: "\u229E",
  boxtimes: "\u22A0",
  boxuL: "\u255B",
  boxuR: "\u2558",
  boxul: "\u2518",
  boxur: "\u2514",
  boxv: "\u2502",
  boxvH: "\u256A",
  boxvL: "\u2561",
  boxvR: "\u255E",
  boxvh: "\u253C",
  boxvl: "\u2524",
  boxvr: "\u251C",
  bprime: "\u2035",
  breve: "\u02D8",
  brvbar: "\xA6",
  bscr: "\u{1D4B7}",
  bsemi: "\u204F",
  bsim: "\u223D",
  bsime: "\u22CD",
  bsol: "\\",
  bsolb: "\u29C5",
  bsolhsub: "\u27C8",
  bull: "\u2022",
  bullet: "\u2022",
  bump: "\u224E",
  bumpE: "\u2AAE",
  bumpe: "\u224F",
  bumpeq: "\u224F",
  cacute: "\u0107",
  cap: "\u2229",
  capand: "\u2A44",
  capbrcup: "\u2A49",
  capcap: "\u2A4B",
  capcup: "\u2A47",
  capdot: "\u2A40",
  caps: "\u2229\uFE00",
  caret: "\u2041",
  caron: "\u02C7",
  ccaps: "\u2A4D",
  ccaron: "\u010D",
  ccedil: "\xE7",
  ccirc: "\u0109",
  ccups: "\u2A4C",
  ccupssm: "\u2A50",
  cdot: "\u010B",
  cedil: "\xB8",
  cemptyv: "\u29B2",
  cent: "\xA2",
  centerdot: "\xB7",
  cfr: "\u{1D520}",
  chcy: "\u0447",
  check: "\u2713",
  checkmark: "\u2713",
  chi: "\u03C7",
  cir: "\u25CB",
  cirE: "\u29C3",
  circ: "\u02C6",
  circeq: "\u2257",
  circlearrowleft: "\u21BA",
  circlearrowright: "\u21BB",
  circledR: "\xAE",
  circledS: "\u24C8",
  circledast: "\u229B",
  circledcirc: "\u229A",
  circleddash: "\u229D",
  cire: "\u2257",
  cirfnint: "\u2A10",
  cirmid: "\u2AEF",
  cirscir: "\u29C2",
  clubs: "\u2663",
  clubsuit: "\u2663",
  colon: ":",
  colone: "\u2254",
  coloneq: "\u2254",
  comma: ",",
  commat: "@",
  comp: "\u2201",
  compfn: "\u2218",
  complement: "\u2201",
  complexes: "\u2102",
  cong: "\u2245",
  congdot: "\u2A6D",
  conint: "\u222E",
  copf: "\u{1D554}",
  coprod: "\u2210",
  copy: "\xA9",
  copysr: "\u2117",
  crarr: "\u21B5",
  cross: "\u2717",
  cscr: "\u{1D4B8}",
  csub: "\u2ACF",
  csube: "\u2AD1",
  csup: "\u2AD0",
  csupe: "\u2AD2",
  ctdot: "\u22EF",
  cudarrl: "\u2938",
  cudarrr: "\u2935",
  cuepr: "\u22DE",
  cuesc: "\u22DF",
  cularr: "\u21B6",
  cularrp: "\u293D",
  cup: "\u222A",
  cupbrcap: "\u2A48",
  cupcap: "\u2A46",
  cupcup: "\u2A4A",
  cupdot: "\u228D",
  cupor: "\u2A45",
  cups: "\u222A\uFE00",
  curarr: "\u21B7",
  curarrm: "\u293C",
  curlyeqprec: "\u22DE",
  curlyeqsucc: "\u22DF",
  curlyvee: "\u22CE",
  curlywedge: "\u22CF",
  curren: "\xA4",
  curvearrowleft: "\u21B6",
  curvearrowright: "\u21B7",
  cuvee: "\u22CE",
  cuwed: "\u22CF",
  cwconint: "\u2232",
  cwint: "\u2231",
  cylcty: "\u232D",
  dArr: "\u21D3",
  dHar: "\u2965",
  dagger: "\u2020",
  daleth: "\u2138",
  darr: "\u2193",
  dash: "\u2010",
  dashv: "\u22A3",
  dbkarow: "\u290F",
  dblac: "\u02DD",
  dcaron: "\u010F",
  dcy: "\u0434",
  dd: "\u2146",
  ddagger: "\u2021",
  ddarr: "\u21CA",
  ddotseq: "\u2A77",
  deg: "\xB0",
  delta: "\u03B4",
  demptyv: "\u29B1",
  dfisht: "\u297F",
  dfr: "\u{1D521}",
  dharl: "\u21C3",
  dharr: "\u21C2",
  diam: "\u22C4",
  diamond: "\u22C4",
  diamondsuit: "\u2666",
  diams: "\u2666",
  die: "\xA8",
  digamma: "\u03DD",
  disin: "\u22F2",
  div: "\xF7",
  divide: "\xF7",
  divideontimes: "\u22C7",
  divonx: "\u22C7",
  djcy: "\u0452",
  dlcorn: "\u231E",
  dlcrop: "\u230D",
  dollar: "$",
  dopf: "\u{1D555}",
  dot: "\u02D9",
  doteq: "\u2250",
  doteqdot: "\u2251",
  dotminus: "\u2238",
  dotplus: "\u2214",
  dotsquare: "\u22A1",
  doublebarwedge: "\u2306",
  downarrow: "\u2193",
  downdownarrows: "\u21CA",
  downharpoonleft: "\u21C3",
  downharpoonright: "\u21C2",
  drbkarow: "\u2910",
  drcorn: "\u231F",
  drcrop: "\u230C",
  dscr: "\u{1D4B9}",
  dscy: "\u0455",
  dsol: "\u29F6",
  dstrok: "\u0111",
  dtdot: "\u22F1",
  dtri: "\u25BF",
  dtrif: "\u25BE",
  duarr: "\u21F5",
  duhar: "\u296F",
  dwangle: "\u29A6",
  dzcy: "\u045F",
  dzigrarr: "\u27FF",
  eDDot: "\u2A77",
  eDot: "\u2251",
  eacute: "\xE9",
  easter: "\u2A6E",
  ecaron: "\u011B",
  ecir: "\u2256",
  ecirc: "\xEA",
  ecolon: "\u2255",
  ecy: "\u044D",
  edot: "\u0117",
  ee: "\u2147",
  efDot: "\u2252",
  efr: "\u{1D522}",
  eg: "\u2A9A",
  egrave: "\xE8",
  egs: "\u2A96",
  egsdot: "\u2A98",
  el: "\u2A99",
  elinters: "\u23E7",
  ell: "\u2113",
  els: "\u2A95",
  elsdot: "\u2A97",
  emacr: "\u0113",
  empty: "\u2205",
  emptyset: "\u2205",
  emptyv: "\u2205",
  emsp13: "\u2004",
  emsp14: "\u2005",
  emsp: "\u2003",
  eng: "\u014B",
  ensp: "\u2002",
  eogon: "\u0119",
  eopf: "\u{1D556}",
  epar: "\u22D5",
  eparsl: "\u29E3",
  eplus: "\u2A71",
  epsi: "\u03B5",
  epsilon: "\u03B5",
  epsiv: "\u03F5",
  eqcirc: "\u2256",
  eqcolon: "\u2255",
  eqsim: "\u2242",
  eqslantgtr: "\u2A96",
  eqslantless: "\u2A95",
  equals: "=",
  equest: "\u225F",
  equiv: "\u2261",
  equivDD: "\u2A78",
  eqvparsl: "\u29E5",
  erDot: "\u2253",
  erarr: "\u2971",
  escr: "\u212F",
  esdot: "\u2250",
  esim: "\u2242",
  eta: "\u03B7",
  eth: "\xF0",
  euml: "\xEB",
  euro: "\u20AC",
  excl: "!",
  exist: "\u2203",
  expectation: "\u2130",
  exponentiale: "\u2147",
  fallingdotseq: "\u2252",
  fcy: "\u0444",
  female: "\u2640",
  ffilig: "\uFB03",
  fflig: "\uFB00",
  ffllig: "\uFB04",
  ffr: "\u{1D523}",
  filig: "\uFB01",
  fjlig: "fj",
  flat: "\u266D",
  fllig: "\uFB02",
  fltns: "\u25B1",
  fnof: "\u0192",
  fopf: "\u{1D557}",
  forall: "\u2200",
  fork: "\u22D4",
  forkv: "\u2AD9",
  fpartint: "\u2A0D",
  frac12: "\xBD",
  frac13: "\u2153",
  frac14: "\xBC",
  frac15: "\u2155",
  frac16: "\u2159",
  frac18: "\u215B",
  frac23: "\u2154",
  frac25: "\u2156",
  frac34: "\xBE",
  frac35: "\u2157",
  frac38: "\u215C",
  frac45: "\u2158",
  frac56: "\u215A",
  frac58: "\u215D",
  frac78: "\u215E",
  frasl: "\u2044",
  frown: "\u2322",
  fscr: "\u{1D4BB}",
  gE: "\u2267",
  gEl: "\u2A8C",
  gacute: "\u01F5",
  gamma: "\u03B3",
  gammad: "\u03DD",
  gap: "\u2A86",
  gbreve: "\u011F",
  gcirc: "\u011D",
  gcy: "\u0433",
  gdot: "\u0121",
  ge: "\u2265",
  gel: "\u22DB",
  geq: "\u2265",
  geqq: "\u2267",
  geqslant: "\u2A7E",
  ges: "\u2A7E",
  gescc: "\u2AA9",
  gesdot: "\u2A80",
  gesdoto: "\u2A82",
  gesdotol: "\u2A84",
  gesl: "\u22DB\uFE00",
  gesles: "\u2A94",
  gfr: "\u{1D524}",
  gg: "\u226B",
  ggg: "\u22D9",
  gimel: "\u2137",
  gjcy: "\u0453",
  gl: "\u2277",
  glE: "\u2A92",
  gla: "\u2AA5",
  glj: "\u2AA4",
  gnE: "\u2269",
  gnap: "\u2A8A",
  gnapprox: "\u2A8A",
  gne: "\u2A88",
  gneq: "\u2A88",
  gneqq: "\u2269",
  gnsim: "\u22E7",
  gopf: "\u{1D558}",
  grave: "`",
  gscr: "\u210A",
  gsim: "\u2273",
  gsime: "\u2A8E",
  gsiml: "\u2A90",
  gt: ">",
  gtcc: "\u2AA7",
  gtcir: "\u2A7A",
  gtdot: "\u22D7",
  gtlPar: "\u2995",
  gtquest: "\u2A7C",
  gtrapprox: "\u2A86",
  gtrarr: "\u2978",
  gtrdot: "\u22D7",
  gtreqless: "\u22DB",
  gtreqqless: "\u2A8C",
  gtrless: "\u2277",
  gtrsim: "\u2273",
  gvertneqq: "\u2269\uFE00",
  gvnE: "\u2269\uFE00",
  hArr: "\u21D4",
  hairsp: "\u200A",
  half: "\xBD",
  hamilt: "\u210B",
  hardcy: "\u044A",
  harr: "\u2194",
  harrcir: "\u2948",
  harrw: "\u21AD",
  hbar: "\u210F",
  hcirc: "\u0125",
  hearts: "\u2665",
  heartsuit: "\u2665",
  hellip: "\u2026",
  hercon: "\u22B9",
  hfr: "\u{1D525}",
  hksearow: "\u2925",
  hkswarow: "\u2926",
  hoarr: "\u21FF",
  homtht: "\u223B",
  hookleftarrow: "\u21A9",
  hookrightarrow: "\u21AA",
  hopf: "\u{1D559}",
  horbar: "\u2015",
  hscr: "\u{1D4BD}",
  hslash: "\u210F",
  hstrok: "\u0127",
  hybull: "\u2043",
  hyphen: "\u2010",
  iacute: "\xED",
  ic: "\u2063",
  icirc: "\xEE",
  icy: "\u0438",
  iecy: "\u0435",
  iexcl: "\xA1",
  iff: "\u21D4",
  ifr: "\u{1D526}",
  igrave: "\xEC",
  ii: "\u2148",
  iiiint: "\u2A0C",
  iiint: "\u222D",
  iinfin: "\u29DC",
  iiota: "\u2129",
  ijlig: "\u0133",
  imacr: "\u012B",
  image: "\u2111",
  imagline: "\u2110",
  imagpart: "\u2111",
  imath: "\u0131",
  imof: "\u22B7",
  imped: "\u01B5",
  in: "\u2208",
  incare: "\u2105",
  infin: "\u221E",
  infintie: "\u29DD",
  inodot: "\u0131",
  int: "\u222B",
  intcal: "\u22BA",
  integers: "\u2124",
  intercal: "\u22BA",
  intlarhk: "\u2A17",
  intprod: "\u2A3C",
  iocy: "\u0451",
  iogon: "\u012F",
  iopf: "\u{1D55A}",
  iota: "\u03B9",
  iprod: "\u2A3C",
  iquest: "\xBF",
  iscr: "\u{1D4BE}",
  isin: "\u2208",
  isinE: "\u22F9",
  isindot: "\u22F5",
  isins: "\u22F4",
  isinsv: "\u22F3",
  isinv: "\u2208",
  it: "\u2062",
  itilde: "\u0129",
  iukcy: "\u0456",
  iuml: "\xEF",
  jcirc: "\u0135",
  jcy: "\u0439",
  jfr: "\u{1D527}",
  jmath: "\u0237",
  jopf: "\u{1D55B}",
  jscr: "\u{1D4BF}",
  jsercy: "\u0458",
  jukcy: "\u0454",
  kappa: "\u03BA",
  kappav: "\u03F0",
  kcedil: "\u0137",
  kcy: "\u043A",
  kfr: "\u{1D528}",
  kgreen: "\u0138",
  khcy: "\u0445",
  kjcy: "\u045C",
  kopf: "\u{1D55C}",
  kscr: "\u{1D4C0}",
  lAarr: "\u21DA",
  lArr: "\u21D0",
  lAtail: "\u291B",
  lBarr: "\u290E",
  lE: "\u2266",
  lEg: "\u2A8B",
  lHar: "\u2962",
  lacute: "\u013A",
  laemptyv: "\u29B4",
  lagran: "\u2112",
  lambda: "\u03BB",
  lang: "\u27E8",
  langd: "\u2991",
  langle: "\u27E8",
  lap: "\u2A85",
  laquo: "\xAB",
  larr: "\u2190",
  larrb: "\u21E4",
  larrbfs: "\u291F",
  larrfs: "\u291D",
  larrhk: "\u21A9",
  larrlp: "\u21AB",
  larrpl: "\u2939",
  larrsim: "\u2973",
  larrtl: "\u21A2",
  lat: "\u2AAB",
  latail: "\u2919",
  late: "\u2AAD",
  lates: "\u2AAD\uFE00",
  lbarr: "\u290C",
  lbbrk: "\u2772",
  lbrace: "{",
  lbrack: "[",
  lbrke: "\u298B",
  lbrksld: "\u298F",
  lbrkslu: "\u298D",
  lcaron: "\u013E",
  lcedil: "\u013C",
  lceil: "\u2308",
  lcub: "{",
  lcy: "\u043B",
  ldca: "\u2936",
  ldquo: "\u201C",
  ldquor: "\u201E",
  ldrdhar: "\u2967",
  ldrushar: "\u294B",
  ldsh: "\u21B2",
  le: "\u2264",
  leftarrow: "\u2190",
  leftarrowtail: "\u21A2",
  leftharpoondown: "\u21BD",
  leftharpoonup: "\u21BC",
  leftleftarrows: "\u21C7",
  leftrightarrow: "\u2194",
  leftrightarrows: "\u21C6",
  leftrightharpoons: "\u21CB",
  leftrightsquigarrow: "\u21AD",
  leftthreetimes: "\u22CB",
  leg: "\u22DA",
  leq: "\u2264",
  leqq: "\u2266",
  leqslant: "\u2A7D",
  les: "\u2A7D",
  lescc: "\u2AA8",
  lesdot: "\u2A7F",
  lesdoto: "\u2A81",
  lesdotor: "\u2A83",
  lesg: "\u22DA\uFE00",
  lesges: "\u2A93",
  lessapprox: "\u2A85",
  lessdot: "\u22D6",
  lesseqgtr: "\u22DA",
  lesseqqgtr: "\u2A8B",
  lessgtr: "\u2276",
  lesssim: "\u2272",
  lfisht: "\u297C",
  lfloor: "\u230A",
  lfr: "\u{1D529}",
  lg: "\u2276",
  lgE: "\u2A91",
  lhard: "\u21BD",
  lharu: "\u21BC",
  lharul: "\u296A",
  lhblk: "\u2584",
  ljcy: "\u0459",
  ll: "\u226A",
  llarr: "\u21C7",
  llcorner: "\u231E",
  llhard: "\u296B",
  lltri: "\u25FA",
  lmidot: "\u0140",
  lmoust: "\u23B0",
  lmoustache: "\u23B0",
  lnE: "\u2268",
  lnap: "\u2A89",
  lnapprox: "\u2A89",
  lne: "\u2A87",
  lneq: "\u2A87",
  lneqq: "\u2268",
  lnsim: "\u22E6",
  loang: "\u27EC",
  loarr: "\u21FD",
  lobrk: "\u27E6",
  longleftarrow: "\u27F5",
  longleftrightarrow: "\u27F7",
  longmapsto: "\u27FC",
  longrightarrow: "\u27F6",
  looparrowleft: "\u21AB",
  looparrowright: "\u21AC",
  lopar: "\u2985",
  lopf: "\u{1D55D}",
  loplus: "\u2A2D",
  lotimes: "\u2A34",
  lowast: "\u2217",
  lowbar: "_",
  loz: "\u25CA",
  lozenge: "\u25CA",
  lozf: "\u29EB",
  lpar: "(",
  lparlt: "\u2993",
  lrarr: "\u21C6",
  lrcorner: "\u231F",
  lrhar: "\u21CB",
  lrhard: "\u296D",
  lrm: "\u200E",
  lrtri: "\u22BF",
  lsaquo: "\u2039",
  lscr: "\u{1D4C1}",
  lsh: "\u21B0",
  lsim: "\u2272",
  lsime: "\u2A8D",
  lsimg: "\u2A8F",
  lsqb: "[",
  lsquo: "\u2018",
  lsquor: "\u201A",
  lstrok: "\u0142",
  lt: "<",
  ltcc: "\u2AA6",
  ltcir: "\u2A79",
  ltdot: "\u22D6",
  lthree: "\u22CB",
  ltimes: "\u22C9",
  ltlarr: "\u2976",
  ltquest: "\u2A7B",
  ltrPar: "\u2996",
  ltri: "\u25C3",
  ltrie: "\u22B4",
  ltrif: "\u25C2",
  lurdshar: "\u294A",
  luruhar: "\u2966",
  lvertneqq: "\u2268\uFE00",
  lvnE: "\u2268\uFE00",
  mDDot: "\u223A",
  macr: "\xAF",
  male: "\u2642",
  malt: "\u2720",
  maltese: "\u2720",
  map: "\u21A6",
  mapsto: "\u21A6",
  mapstodown: "\u21A7",
  mapstoleft: "\u21A4",
  mapstoup: "\u21A5",
  marker: "\u25AE",
  mcomma: "\u2A29",
  mcy: "\u043C",
  mdash: "\u2014",
  measuredangle: "\u2221",
  mfr: "\u{1D52A}",
  mho: "\u2127",
  micro: "\xB5",
  mid: "\u2223",
  midast: "*",
  midcir: "\u2AF0",
  middot: "\xB7",
  minus: "\u2212",
  minusb: "\u229F",
  minusd: "\u2238",
  minusdu: "\u2A2A",
  mlcp: "\u2ADB",
  mldr: "\u2026",
  mnplus: "\u2213",
  models: "\u22A7",
  mopf: "\u{1D55E}",
  mp: "\u2213",
  mscr: "\u{1D4C2}",
  mstpos: "\u223E",
  mu: "\u03BC",
  multimap: "\u22B8",
  mumap: "\u22B8",
  nGg: "\u22D9\u0338",
  nGt: "\u226B\u20D2",
  nGtv: "\u226B\u0338",
  nLeftarrow: "\u21CD",
  nLeftrightarrow: "\u21CE",
  nLl: "\u22D8\u0338",
  nLt: "\u226A\u20D2",
  nLtv: "\u226A\u0338",
  nRightarrow: "\u21CF",
  nVDash: "\u22AF",
  nVdash: "\u22AE",
  nabla: "\u2207",
  nacute: "\u0144",
  nang: "\u2220\u20D2",
  nap: "\u2249",
  napE: "\u2A70\u0338",
  napid: "\u224B\u0338",
  napos: "\u0149",
  napprox: "\u2249",
  natur: "\u266E",
  natural: "\u266E",
  naturals: "\u2115",
  nbsp: "\xA0",
  nbump: "\u224E\u0338",
  nbumpe: "\u224F\u0338",
  ncap: "\u2A43",
  ncaron: "\u0148",
  ncedil: "\u0146",
  ncong: "\u2247",
  ncongdot: "\u2A6D\u0338",
  ncup: "\u2A42",
  ncy: "\u043D",
  ndash: "\u2013",
  ne: "\u2260",
  neArr: "\u21D7",
  nearhk: "\u2924",
  nearr: "\u2197",
  nearrow: "\u2197",
  nedot: "\u2250\u0338",
  nequiv: "\u2262",
  nesear: "\u2928",
  nesim: "\u2242\u0338",
  nexist: "\u2204",
  nexists: "\u2204",
  nfr: "\u{1D52B}",
  ngE: "\u2267\u0338",
  nge: "\u2271",
  ngeq: "\u2271",
  ngeqq: "\u2267\u0338",
  ngeqslant: "\u2A7E\u0338",
  nges: "\u2A7E\u0338",
  ngsim: "\u2275",
  ngt: "\u226F",
  ngtr: "\u226F",
  nhArr: "\u21CE",
  nharr: "\u21AE",
  nhpar: "\u2AF2",
  ni: "\u220B",
  nis: "\u22FC",
  nisd: "\u22FA",
  niv: "\u220B",
  njcy: "\u045A",
  nlArr: "\u21CD",
  nlE: "\u2266\u0338",
  nlarr: "\u219A",
  nldr: "\u2025",
  nle: "\u2270",
  nleftarrow: "\u219A",
  nleftrightarrow: "\u21AE",
  nleq: "\u2270",
  nleqq: "\u2266\u0338",
  nleqslant: "\u2A7D\u0338",
  nles: "\u2A7D\u0338",
  nless: "\u226E",
  nlsim: "\u2274",
  nlt: "\u226E",
  nltri: "\u22EA",
  nltrie: "\u22EC",
  nmid: "\u2224",
  nopf: "\u{1D55F}",
  not: "\xAC",
  notin: "\u2209",
  notinE: "\u22F9\u0338",
  notindot: "\u22F5\u0338",
  notinva: "\u2209",
  notinvb: "\u22F7",
  notinvc: "\u22F6",
  notni: "\u220C",
  notniva: "\u220C",
  notnivb: "\u22FE",
  notnivc: "\u22FD",
  npar: "\u2226",
  nparallel: "\u2226",
  nparsl: "\u2AFD\u20E5",
  npart: "\u2202\u0338",
  npolint: "\u2A14",
  npr: "\u2280",
  nprcue: "\u22E0",
  npre: "\u2AAF\u0338",
  nprec: "\u2280",
  npreceq: "\u2AAF\u0338",
  nrArr: "\u21CF",
  nrarr: "\u219B",
  nrarrc: "\u2933\u0338",
  nrarrw: "\u219D\u0338",
  nrightarrow: "\u219B",
  nrtri: "\u22EB",
  nrtrie: "\u22ED",
  nsc: "\u2281",
  nsccue: "\u22E1",
  nsce: "\u2AB0\u0338",
  nscr: "\u{1D4C3}",
  nshortmid: "\u2224",
  nshortparallel: "\u2226",
  nsim: "\u2241",
  nsime: "\u2244",
  nsimeq: "\u2244",
  nsmid: "\u2224",
  nspar: "\u2226",
  nsqsube: "\u22E2",
  nsqsupe: "\u22E3",
  nsub: "\u2284",
  nsubE: "\u2AC5\u0338",
  nsube: "\u2288",
  nsubset: "\u2282\u20D2",
  nsubseteq: "\u2288",
  nsubseteqq: "\u2AC5\u0338",
  nsucc: "\u2281",
  nsucceq: "\u2AB0\u0338",
  nsup: "\u2285",
  nsupE: "\u2AC6\u0338",
  nsupe: "\u2289",
  nsupset: "\u2283\u20D2",
  nsupseteq: "\u2289",
  nsupseteqq: "\u2AC6\u0338",
  ntgl: "\u2279",
  ntilde: "\xF1",
  ntlg: "\u2278",
  ntriangleleft: "\u22EA",
  ntrianglelefteq: "\u22EC",
  ntriangleright: "\u22EB",
  ntrianglerighteq: "\u22ED",
  nu: "\u03BD",
  num: "#",
  numero: "\u2116",
  numsp: "\u2007",
  nvDash: "\u22AD",
  nvHarr: "\u2904",
  nvap: "\u224D\u20D2",
  nvdash: "\u22AC",
  nvge: "\u2265\u20D2",
  nvgt: ">\u20D2",
  nvinfin: "\u29DE",
  nvlArr: "\u2902",
  nvle: "\u2264\u20D2",
  nvlt: "<\u20D2",
  nvltrie: "\u22B4\u20D2",
  nvrArr: "\u2903",
  nvrtrie: "\u22B5\u20D2",
  nvsim: "\u223C\u20D2",
  nwArr: "\u21D6",
  nwarhk: "\u2923",
  nwarr: "\u2196",
  nwarrow: "\u2196",
  nwnear: "\u2927",
  oS: "\u24C8",
  oacute: "\xF3",
  oast: "\u229B",
  ocir: "\u229A",
  ocirc: "\xF4",
  ocy: "\u043E",
  odash: "\u229D",
  odblac: "\u0151",
  odiv: "\u2A38",
  odot: "\u2299",
  odsold: "\u29BC",
  oelig: "\u0153",
  ofcir: "\u29BF",
  ofr: "\u{1D52C}",
  ogon: "\u02DB",
  ograve: "\xF2",
  ogt: "\u29C1",
  ohbar: "\u29B5",
  ohm: "\u03A9",
  oint: "\u222E",
  olarr: "\u21BA",
  olcir: "\u29BE",
  olcross: "\u29BB",
  oline: "\u203E",
  olt: "\u29C0",
  omacr: "\u014D",
  omega: "\u03C9",
  omicron: "\u03BF",
  omid: "\u29B6",
  ominus: "\u2296",
  oopf: "\u{1D560}",
  opar: "\u29B7",
  operp: "\u29B9",
  oplus: "\u2295",
  or: "\u2228",
  orarr: "\u21BB",
  ord: "\u2A5D",
  order: "\u2134",
  orderof: "\u2134",
  ordf: "\xAA",
  ordm: "\xBA",
  origof: "\u22B6",
  oror: "\u2A56",
  orslope: "\u2A57",
  orv: "\u2A5B",
  oscr: "\u2134",
  oslash: "\xF8",
  osol: "\u2298",
  otilde: "\xF5",
  otimes: "\u2297",
  otimesas: "\u2A36",
  ouml: "\xF6",
  ovbar: "\u233D",
  par: "\u2225",
  para: "\xB6",
  parallel: "\u2225",
  parsim: "\u2AF3",
  parsl: "\u2AFD",
  part: "\u2202",
  pcy: "\u043F",
  percnt: "%",
  period: ".",
  permil: "\u2030",
  perp: "\u22A5",
  pertenk: "\u2031",
  pfr: "\u{1D52D}",
  phi: "\u03C6",
  phiv: "\u03D5",
  phmmat: "\u2133",
  phone: "\u260E",
  pi: "\u03C0",
  pitchfork: "\u22D4",
  piv: "\u03D6",
  planck: "\u210F",
  planckh: "\u210E",
  plankv: "\u210F",
  plus: "+",
  plusacir: "\u2A23",
  plusb: "\u229E",
  pluscir: "\u2A22",
  plusdo: "\u2214",
  plusdu: "\u2A25",
  pluse: "\u2A72",
  plusmn: "\xB1",
  plussim: "\u2A26",
  plustwo: "\u2A27",
  pm: "\xB1",
  pointint: "\u2A15",
  popf: "\u{1D561}",
  pound: "\xA3",
  pr: "\u227A",
  prE: "\u2AB3",
  prap: "\u2AB7",
  prcue: "\u227C",
  pre: "\u2AAF",
  prec: "\u227A",
  precapprox: "\u2AB7",
  preccurlyeq: "\u227C",
  preceq: "\u2AAF",
  precnapprox: "\u2AB9",
  precneqq: "\u2AB5",
  precnsim: "\u22E8",
  precsim: "\u227E",
  prime: "\u2032",
  primes: "\u2119",
  prnE: "\u2AB5",
  prnap: "\u2AB9",
  prnsim: "\u22E8",
  prod: "\u220F",
  profalar: "\u232E",
  profline: "\u2312",
  profsurf: "\u2313",
  prop: "\u221D",
  propto: "\u221D",
  prsim: "\u227E",
  prurel: "\u22B0",
  pscr: "\u{1D4C5}",
  psi: "\u03C8",
  puncsp: "\u2008",
  qfr: "\u{1D52E}",
  qint: "\u2A0C",
  qopf: "\u{1D562}",
  qprime: "\u2057",
  qscr: "\u{1D4C6}",
  quaternions: "\u210D",
  quatint: "\u2A16",
  quest: "?",
  questeq: "\u225F",
  quot: '"',
  rAarr: "\u21DB",
  rArr: "\u21D2",
  rAtail: "\u291C",
  rBarr: "\u290F",
  rHar: "\u2964",
  race: "\u223D\u0331",
  racute: "\u0155",
  radic: "\u221A",
  raemptyv: "\u29B3",
  rang: "\u27E9",
  rangd: "\u2992",
  range: "\u29A5",
  rangle: "\u27E9",
  raquo: "\xBB",
  rarr: "\u2192",
  rarrap: "\u2975",
  rarrb: "\u21E5",
  rarrbfs: "\u2920",
  rarrc: "\u2933",
  rarrfs: "\u291E",
  rarrhk: "\u21AA",
  rarrlp: "\u21AC",
  rarrpl: "\u2945",
  rarrsim: "\u2974",
  rarrtl: "\u21A3",
  rarrw: "\u219D",
  ratail: "\u291A",
  ratio: "\u2236",
  rationals: "\u211A",
  rbarr: "\u290D",
  rbbrk: "\u2773",
  rbrace: "}",
  rbrack: "]",
  rbrke: "\u298C",
  rbrksld: "\u298E",
  rbrkslu: "\u2990",
  rcaron: "\u0159",
  rcedil: "\u0157",
  rceil: "\u2309",
  rcub: "}",
  rcy: "\u0440",
  rdca: "\u2937",
  rdldhar: "\u2969",
  rdquo: "\u201D",
  rdquor: "\u201D",
  rdsh: "\u21B3",
  real: "\u211C",
  realine: "\u211B",
  realpart: "\u211C",
  reals: "\u211D",
  rect: "\u25AD",
  reg: "\xAE",
  rfisht: "\u297D",
  rfloor: "\u230B",
  rfr: "\u{1D52F}",
  rhard: "\u21C1",
  rharu: "\u21C0",
  rharul: "\u296C",
  rho: "\u03C1",
  rhov: "\u03F1",
  rightarrow: "\u2192",
  rightarrowtail: "\u21A3",
  rightharpoondown: "\u21C1",
  rightharpoonup: "\u21C0",
  rightleftarrows: "\u21C4",
  rightleftharpoons: "\u21CC",
  rightrightarrows: "\u21C9",
  rightsquigarrow: "\u219D",
  rightthreetimes: "\u22CC",
  ring: "\u02DA",
  risingdotseq: "\u2253",
  rlarr: "\u21C4",
  rlhar: "\u21CC",
  rlm: "\u200F",
  rmoust: "\u23B1",
  rmoustache: "\u23B1",
  rnmid: "\u2AEE",
  roang: "\u27ED",
  roarr: "\u21FE",
  robrk: "\u27E7",
  ropar: "\u2986",
  ropf: "\u{1D563}",
  roplus: "\u2A2E",
  rotimes: "\u2A35",
  rpar: ")",
  rpargt: "\u2994",
  rppolint: "\u2A12",
  rrarr: "\u21C9",
  rsaquo: "\u203A",
  rscr: "\u{1D4C7}",
  rsh: "\u21B1",
  rsqb: "]",
  rsquo: "\u2019",
  rsquor: "\u2019",
  rthree: "\u22CC",
  rtimes: "\u22CA",
  rtri: "\u25B9",
  rtrie: "\u22B5",
  rtrif: "\u25B8",
  rtriltri: "\u29CE",
  ruluhar: "\u2968",
  rx: "\u211E",
  sacute: "\u015B",
  sbquo: "\u201A",
  sc: "\u227B",
  scE: "\u2AB4",
  scap: "\u2AB8",
  scaron: "\u0161",
  sccue: "\u227D",
  sce: "\u2AB0",
  scedil: "\u015F",
  scirc: "\u015D",
  scnE: "\u2AB6",
  scnap: "\u2ABA",
  scnsim: "\u22E9",
  scpolint: "\u2A13",
  scsim: "\u227F",
  scy: "\u0441",
  sdot: "\u22C5",
  sdotb: "\u22A1",
  sdote: "\u2A66",
  seArr: "\u21D8",
  searhk: "\u2925",
  searr: "\u2198",
  searrow: "\u2198",
  sect: "\xA7",
  semi: ";",
  seswar: "\u2929",
  setminus: "\u2216",
  setmn: "\u2216",
  sext: "\u2736",
  sfr: "\u{1D530}",
  sfrown: "\u2322",
  sharp: "\u266F",
  shchcy: "\u0449",
  shcy: "\u0448",
  shortmid: "\u2223",
  shortparallel: "\u2225",
  shy: "\xAD",
  sigma: "\u03C3",
  sigmaf: "\u03C2",
  sigmav: "\u03C2",
  sim: "\u223C",
  simdot: "\u2A6A",
  sime: "\u2243",
  simeq: "\u2243",
  simg: "\u2A9E",
  simgE: "\u2AA0",
  siml: "\u2A9D",
  simlE: "\u2A9F",
  simne: "\u2246",
  simplus: "\u2A24",
  simrarr: "\u2972",
  slarr: "\u2190",
  smallsetminus: "\u2216",
  smashp: "\u2A33",
  smeparsl: "\u29E4",
  smid: "\u2223",
  smile: "\u2323",
  smt: "\u2AAA",
  smte: "\u2AAC",
  smtes: "\u2AAC\uFE00",
  softcy: "\u044C",
  sol: "/",
  solb: "\u29C4",
  solbar: "\u233F",
  sopf: "\u{1D564}",
  spades: "\u2660",
  spadesuit: "\u2660",
  spar: "\u2225",
  sqcap: "\u2293",
  sqcaps: "\u2293\uFE00",
  sqcup: "\u2294",
  sqcups: "\u2294\uFE00",
  sqsub: "\u228F",
  sqsube: "\u2291",
  sqsubset: "\u228F",
  sqsubseteq: "\u2291",
  sqsup: "\u2290",
  sqsupe: "\u2292",
  sqsupset: "\u2290",
  sqsupseteq: "\u2292",
  squ: "\u25A1",
  square: "\u25A1",
  squarf: "\u25AA",
  squf: "\u25AA",
  srarr: "\u2192",
  sscr: "\u{1D4C8}",
  ssetmn: "\u2216",
  ssmile: "\u2323",
  sstarf: "\u22C6",
  star: "\u2606",
  starf: "\u2605",
  straightepsilon: "\u03F5",
  straightphi: "\u03D5",
  strns: "\xAF",
  sub: "\u2282",
  subE: "\u2AC5",
  subdot: "\u2ABD",
  sube: "\u2286",
  subedot: "\u2AC3",
  submult: "\u2AC1",
  subnE: "\u2ACB",
  subne: "\u228A",
  subplus: "\u2ABF",
  subrarr: "\u2979",
  subset: "\u2282",
  subseteq: "\u2286",
  subseteqq: "\u2AC5",
  subsetneq: "\u228A",
  subsetneqq: "\u2ACB",
  subsim: "\u2AC7",
  subsub: "\u2AD5",
  subsup: "\u2AD3",
  succ: "\u227B",
  succapprox: "\u2AB8",
  succcurlyeq: "\u227D",
  succeq: "\u2AB0",
  succnapprox: "\u2ABA",
  succneqq: "\u2AB6",
  succnsim: "\u22E9",
  succsim: "\u227F",
  sum: "\u2211",
  sung: "\u266A",
  sup1: "\xB9",
  sup2: "\xB2",
  sup3: "\xB3",
  sup: "\u2283",
  supE: "\u2AC6",
  supdot: "\u2ABE",
  supdsub: "\u2AD8",
  supe: "\u2287",
  supedot: "\u2AC4",
  suphsol: "\u27C9",
  suphsub: "\u2AD7",
  suplarr: "\u297B",
  supmult: "\u2AC2",
  supnE: "\u2ACC",
  supne: "\u228B",
  supplus: "\u2AC0",
  supset: "\u2283",
  supseteq: "\u2287",
  supseteqq: "\u2AC6",
  supsetneq: "\u228B",
  supsetneqq: "\u2ACC",
  supsim: "\u2AC8",
  supsub: "\u2AD4",
  supsup: "\u2AD6",
  swArr: "\u21D9",
  swarhk: "\u2926",
  swarr: "\u2199",
  swarrow: "\u2199",
  swnwar: "\u292A",
  szlig: "\xDF",
  target: "\u2316",
  tau: "\u03C4",
  tbrk: "\u23B4",
  tcaron: "\u0165",
  tcedil: "\u0163",
  tcy: "\u0442",
  tdot: "\u20DB",
  telrec: "\u2315",
  tfr: "\u{1D531}",
  there4: "\u2234",
  therefore: "\u2234",
  theta: "\u03B8",
  thetasym: "\u03D1",
  thetav: "\u03D1",
  thickapprox: "\u2248",
  thicksim: "\u223C",
  thinsp: "\u2009",
  thkap: "\u2248",
  thksim: "\u223C",
  thorn: "\xFE",
  tilde: "\u02DC",
  times: "\xD7",
  timesb: "\u22A0",
  timesbar: "\u2A31",
  timesd: "\u2A30",
  tint: "\u222D",
  toea: "\u2928",
  top: "\u22A4",
  topbot: "\u2336",
  topcir: "\u2AF1",
  topf: "\u{1D565}",
  topfork: "\u2ADA",
  tosa: "\u2929",
  tprime: "\u2034",
  trade: "\u2122",
  triangle: "\u25B5",
  triangledown: "\u25BF",
  triangleleft: "\u25C3",
  trianglelefteq: "\u22B4",
  triangleq: "\u225C",
  triangleright: "\u25B9",
  trianglerighteq: "\u22B5",
  tridot: "\u25EC",
  trie: "\u225C",
  triminus: "\u2A3A",
  triplus: "\u2A39",
  trisb: "\u29CD",
  tritime: "\u2A3B",
  trpezium: "\u23E2",
  tscr: "\u{1D4C9}",
  tscy: "\u0446",
  tshcy: "\u045B",
  tstrok: "\u0167",
  twixt: "\u226C",
  twoheadleftarrow: "\u219E",
  twoheadrightarrow: "\u21A0",
  uArr: "\u21D1",
  uHar: "\u2963",
  uacute: "\xFA",
  uarr: "\u2191",
  ubrcy: "\u045E",
  ubreve: "\u016D",
  ucirc: "\xFB",
  ucy: "\u0443",
  udarr: "\u21C5",
  udblac: "\u0171",
  udhar: "\u296E",
  ufisht: "\u297E",
  ufr: "\u{1D532}",
  ugrave: "\xF9",
  uharl: "\u21BF",
  uharr: "\u21BE",
  uhblk: "\u2580",
  ulcorn: "\u231C",
  ulcorner: "\u231C",
  ulcrop: "\u230F",
  ultri: "\u25F8",
  umacr: "\u016B",
  uml: "\xA8",
  uogon: "\u0173",
  uopf: "\u{1D566}",
  uparrow: "\u2191",
  updownarrow: "\u2195",
  upharpoonleft: "\u21BF",
  upharpoonright: "\u21BE",
  uplus: "\u228E",
  upsi: "\u03C5",
  upsih: "\u03D2",
  upsilon: "\u03C5",
  upuparrows: "\u21C8",
  urcorn: "\u231D",
  urcorner: "\u231D",
  urcrop: "\u230E",
  uring: "\u016F",
  urtri: "\u25F9",
  uscr: "\u{1D4CA}",
  utdot: "\u22F0",
  utilde: "\u0169",
  utri: "\u25B5",
  utrif: "\u25B4",
  uuarr: "\u21C8",
  uuml: "\xFC",
  uwangle: "\u29A7",
  vArr: "\u21D5",
  vBar: "\u2AE8",
  vBarv: "\u2AE9",
  vDash: "\u22A8",
  vangrt: "\u299C",
  varepsilon: "\u03F5",
  varkappa: "\u03F0",
  varnothing: "\u2205",
  varphi: "\u03D5",
  varpi: "\u03D6",
  varpropto: "\u221D",
  varr: "\u2195",
  varrho: "\u03F1",
  varsigma: "\u03C2",
  varsubsetneq: "\u228A\uFE00",
  varsubsetneqq: "\u2ACB\uFE00",
  varsupsetneq: "\u228B\uFE00",
  varsupsetneqq: "\u2ACC\uFE00",
  vartheta: "\u03D1",
  vartriangleleft: "\u22B2",
  vartriangleright: "\u22B3",
  vcy: "\u0432",
  vdash: "\u22A2",
  vee: "\u2228",
  veebar: "\u22BB",
  veeeq: "\u225A",
  vellip: "\u22EE",
  verbar: "|",
  vert: "|",
  vfr: "\u{1D533}",
  vltri: "\u22B2",
  vnsub: "\u2282\u20D2",
  vnsup: "\u2283\u20D2",
  vopf: "\u{1D567}",
  vprop: "\u221D",
  vrtri: "\u22B3",
  vscr: "\u{1D4CB}",
  vsubnE: "\u2ACB\uFE00",
  vsubne: "\u228A\uFE00",
  vsupnE: "\u2ACC\uFE00",
  vsupne: "\u228B\uFE00",
  vzigzag: "\u299A",
  wcirc: "\u0175",
  wedbar: "\u2A5F",
  wedge: "\u2227",
  wedgeq: "\u2259",
  weierp: "\u2118",
  wfr: "\u{1D534}",
  wopf: "\u{1D568}",
  wp: "\u2118",
  wr: "\u2240",
  wreath: "\u2240",
  wscr: "\u{1D4CC}",
  xcap: "\u22C2",
  xcirc: "\u25EF",
  xcup: "\u22C3",
  xdtri: "\u25BD",
  xfr: "\u{1D535}",
  xhArr: "\u27FA",
  xharr: "\u27F7",
  xi: "\u03BE",
  xlArr: "\u27F8",
  xlarr: "\u27F5",
  xmap: "\u27FC",
  xnis: "\u22FB",
  xodot: "\u2A00",
  xopf: "\u{1D569}",
  xoplus: "\u2A01",
  xotime: "\u2A02",
  xrArr: "\u27F9",
  xrarr: "\u27F6",
  xscr: "\u{1D4CD}",
  xsqcup: "\u2A06",
  xuplus: "\u2A04",
  xutri: "\u25B3",
  xvee: "\u22C1",
  xwedge: "\u22C0",
  yacute: "\xFD",
  yacy: "\u044F",
  ycirc: "\u0177",
  ycy: "\u044B",
  yen: "\xA5",
  yfr: "\u{1D536}",
  yicy: "\u0457",
  yopf: "\u{1D56A}",
  yscr: "\u{1D4CE}",
  yucy: "\u044E",
  yuml: "\xFF",
  zacute: "\u017A",
  zcaron: "\u017E",
  zcy: "\u0437",
  zdot: "\u017C",
  zeetrf: "\u2128",
  zeta: "\u03B6",
  zfr: "\u{1D537}",
  zhcy: "\u0436",
  zigrarr: "\u21DD",
  zopf: "\u{1D56B}",
  zscr: "\u{1D4CF}",
  zwj: "\u200D",
  zwnj: "\u200C"
};

// node_modules/decode-named-character-reference/index.js
var own3 = {}.hasOwnProperty;
function decodeNamedCharacterReference(value3) {
  return own3.call(characterEntities, value3) ? characterEntities[value3] : false;
}

// node_modules/micromark-util-decode-numeric-character-reference/index.js
function decodeNumericCharacterReference(value3, base) {
  const code3 = Number.parseInt(value3, base);
  if (
    // C0 except for HT, LF, FF, CR, space.
    code3 < 9 || code3 === 11 || code3 > 13 && code3 < 32 || // Control character (DEL) of C0, and C1 controls.
    code3 > 126 && code3 < 160 || // Lone high surrogates and low surrogates.
    code3 > 55295 && code3 < 57344 || // Noncharacters.
    code3 > 64975 && code3 < 65008 || /* eslint-disable no-bitwise */
    (code3 & 65535) === 65535 || (code3 & 65535) === 65534 || /* eslint-enable no-bitwise */
    // Out of range
    code3 > 1114111
  ) {
    return "\uFFFD";
  }
  return String.fromCodePoint(code3);
}

// node_modules/micromark-util-decode-string/index.js
var characterEscapeOrReference = /\\([!-/:-@[-`{-~])|&(#(?:\d{1,7}|x[\da-f]{1,6})|[\da-z]{1,31});/gi;
function decodeString(value3) {
  return value3.replace(characterEscapeOrReference, decode);
}
function decode($0, $1, $2) {
  if ($1) {
    return $1;
  }
  const head = $2.charCodeAt(0);
  if (head === 35) {
    const head2 = $2.charCodeAt(1);
    const hex = head2 === 120 || head2 === 88;
    return decodeNumericCharacterReference($2.slice(hex ? 2 : 1), hex ? 16 : 10);
  }
  return decodeNamedCharacterReference($2) || $0;
}

// node_modules/mdast-util-to-markdown/lib/util/association.js
function association(node2) {
  if (node2.label || !node2.identifier) {
    return node2.label || "";
  }
  return decodeString(node2.identifier);
}

// node_modules/mdast-util-to-markdown/lib/util/compile-pattern.js
function compilePattern(pattern) {
  if (!pattern._compiled) {
    const before = (pattern.atBreak ? "[\\r\\n][\\t ]*" : "") + (pattern.before ? "(?:" + pattern.before + ")" : "");
    pattern._compiled = new RegExp(
      (pattern.beforeNode ? "^" : before ? "(" + before + ")" : "") + (/[$()*+.?[\\\]^{|}]/.test(pattern.character) ? "\\" : "") + pattern.character + (pattern.afterNode ? "$" : pattern.after ? "(?=" + pattern.after + ")" : ""),
      pattern.unicode ? "gu" : "g"
    );
  }
  return pattern._compiled;
}

// node_modules/mdast-util-to-markdown/lib/util/container-flow.js
function containerFlow(parent, state, info) {
  const indexStack = state.indexStack;
  const children = parent.children || [];
  const tracker = state.createTracker(info);
  const results = [];
  let index = -1;
  indexStack.push(-1);
  while (++index < children.length) {
    const child = children[index];
    indexStack[indexStack.length - 1] = index;
    results.push(
      tracker.move(
        state.handle(child, parent, state, {
          before: "\n",
          after: "\n",
          ...tracker.current()
        })
      )
    );
    if (child.type !== "list") {
      state.bulletLastUsed = void 0;
    }
    if (index < children.length - 1) {
      results.push(
        tracker.move(between(child, children[index + 1], parent, state))
      );
    }
  }
  indexStack.pop();
  return results.join("");
}
function between(left, right, parent, state) {
  let index = state.join.length;
  while (index--) {
    const result = state.join[index](left, right, parent, state);
    if (result === true || result === 1) {
      break;
    }
    if (typeof result === "number") {
      return "\n".repeat(1 + result);
    }
    if (result === false) {
      return "\n\n<!---->\n\n";
    }
  }
  return "\n\n";
}

// node_modules/mdast-util-to-markdown/lib/util/indent-lines.js
var eol = /\r?\n|\r/g;
function indentLines(value3, map4) {
  const result = [];
  let start = 0;
  let line = 0;
  let match;
  while (match = eol.exec(value3)) {
    one2(value3.slice(start, match.index));
    result.push(match[0]);
    start = match.index + match[0].length;
    line++;
  }
  one2(value3.slice(start));
  return result.join("");
  function one2(value4) {
    result.push(map4(value4, line, !value4));
  }
}

// node_modules/mdast-util-to-markdown/lib/util/safe.js
var own4 = {}.hasOwnProperty;
function safe(state, input, config) {
  const value3 = (config.before || "") + (input || "") + (config.after || "");
  const positions = [];
  const result = [];
  const infos = {};
  const percentEncode = state.stack.includes("autolink");
  const offset = config.before ? config.before.length : 0;
  const end = value3.length - (config.after ? config.after.length : 0);
  let index = -1;
  while (++index < state.unsafe.length) {
    const pattern = state.unsafe[index];
    if (!patternInScope(state.stack, pattern) || !nodeInScope(pattern.beforeNode, config.beforeNode) || !nodeInScope(pattern.afterNode, config.afterNode)) {
      continue;
    }
    const expression = state.compilePattern(pattern);
    const from = pattern.beforeNode ? offset : 0;
    const subject = value3.slice(from, pattern.afterNode ? end : void 0);
    let match;
    while (match = expression.exec(subject)) {
      const before = Boolean(pattern.before || pattern.atBreak);
      const after = Boolean(pattern.after);
      const character = match.index + (before ? match[1].length : 0);
      const position = from + character;
      expression.lastIndex = Math.max(character, match.index + 1);
      if (own4.call(infos, position)) {
        if (infos[position].before && !before) {
          infos[position].before = false;
        }
        if (infos[position].after && !after) {
          infos[position].after = false;
        }
      } else {
        positions.push(position);
        infos[position] = { before, after };
      }
    }
  }
  positions.sort(numerical);
  let start = offset;
  index = -1;
  while (++index < positions.length) {
    const position = positions[index];
    if (position < start || position >= end) {
      continue;
    }
    if (value3.charAt(position) === "_" && // Preceded by an unescaped character that is not punctuation or whitespace:
    position > 0 && classifyCharacter(value3.charCodeAt(position - 1)) === void 0 && !own4.call(infos, position - 1) && // Characters next to attention markers can become character references
    // later, turning `a` into `&#x61;`, so those do not count.
    !(position - 1 === offset && /[*_]/.test(value3.charAt(offset - 1)))) {
      let sequenceEnd = position + 1;
      while (sequenceEnd < end && value3.charAt(sequenceEnd) === "_") {
        sequenceEnd++;
      }
      const skip = sequenceEnd - position - 1;
      if (
        // All underscores in the run are unsafe positions, so they can be
        // skipped.
        positions[index + skip] === sequenceEnd - 1 && // Rest as above.
        sequenceEnd < value3.length && classifyCharacter(value3.charCodeAt(sequenceEnd)) === void 0 && !own4.call(infos, sequenceEnd) && !(sequenceEnd === end - 1 && /[*_]/.test(value3.charAt(end)))
      ) {
        index += skip;
        continue;
      }
    }
    if (position + 1 < end && positions[index + 1] === position + 1 && infos[position].after && !infos[position + 1].before && !infos[position + 1].after || position - 1 >= offset && positions[index - 1] === position - 1 && infos[position].before && !infos[position - 1].before && !infos[position - 1].after) {
      continue;
    }
    if (start !== position) {
      const slice = value3.slice(start, position);
      result.push(percentEncode ? slice : escapeBackslashes(slice, "\\"));
    }
    start = position + 1;
    if (percentEncode) {
      result.push(
        "%" + value3.charCodeAt(position).toString(16).toUpperCase().padStart(2, "0")
      );
    } else if (/[!-/:-@[-`{-~]/.test(value3.charAt(position)) && (!config.encode || !config.encode.includes(value3.charAt(position)))) {
      result.push("\\" + value3.charAt(position));
    } else {
      result.push(encodeCharacterReference(value3.charCodeAt(position)));
    }
  }
  const rest = value3.slice(start, end);
  result.push(percentEncode ? rest : escapeBackslashes(rest, config.after));
  return result.join("");
}
function nodeInScope(types, node2) {
  if (!types) return true;
  if (!node2) return false;
  return typeof types === "string" ? types === node2.type : types.includes(node2.type);
}
function numerical(a, b) {
  return a - b;
}
function escapeBackslashes(value3, after) {
  const expression = /\\(?=[!-/:-@[-`{-~])/g;
  const positions = [];
  const results = [];
  const whole = value3 + after;
  let index = -1;
  let start = 0;
  let match;
  while (match = expression.exec(whole)) {
    positions.push(match.index);
  }
  while (++index < positions.length) {
    if (start !== positions[index]) {
      results.push(value3.slice(start, positions[index]));
    }
    results.push("\\");
    start = positions[index];
  }
  results.push(value3.slice(start));
  return results.join("");
}

// node_modules/mdast-util-to-markdown/lib/util/track.js
function track(config) {
  const options = config || {};
  const now = options.now || {};
  let lineShift = options.lineShift || 0;
  let line = now.line || 1;
  let column = now.column || 1;
  return { move, current, shift };
  function current() {
    return { now: { line, column }, lineShift };
  }
  function shift(value3) {
    lineShift += value3;
  }
  function move(input) {
    const value3 = input || "";
    const chunks = value3.split(/\r?\n|\r/g);
    const tail = chunks[chunks.length - 1];
    line += chunks.length - 1;
    column = chunks.length === 1 ? column + tail.length : 1 + tail.length + lineShift;
    return value3;
  }
}

// node_modules/mdast-util-to-markdown/lib/index.js
function toMarkdown(tree, options) {
  const settings = options || {};
  const state = {
    associationId: association,
    bulletCurrent: void 0,
    bulletLastUsed: void 0,
    containerPhrasing: containerPhrasingBound,
    containerFlow: containerFlowBound,
    createTracker: track,
    compilePattern,
    enter,
    // @ts-expect-error: GFM / frontmatter are typed in `mdast` but not defined
    // here.
    handlers: { ...handle },
    // @ts-expect-error: add `handle` in a second.
    handle: void 0,
    indentLines,
    indexStack: [],
    join: [...join],
    options: {},
    safe: safeBound,
    stack: [],
    unsafe: [...unsafe]
  };
  configure(state, settings);
  if (state.options.tightDefinitions) {
    state.join.push(joinDefinition);
  }
  state.handle = zwitch("type", {
    invalid,
    unknown,
    handlers: state.handlers
  });
  let result = state.handle(
    phrasing(tree) ? { type: "root", children: [tree] } : tree,
    void 0,
    state,
    { before: "\n", after: "\n", now: { line: 1, column: 1 }, lineShift: 0 }
  );
  if (result && result.charCodeAt(result.length - 1) !== 10 && result.charCodeAt(result.length - 1) !== 13) {
    result += "\n";
  }
  return result;
  function enter(name) {
    state.stack.push(name);
    return exit;
    function exit() {
      state.stack.pop();
    }
  }
}
function invalid(value3) {
  throw new Error("Cannot handle value `" + value3 + "`, expected node");
}
function unknown(value3) {
  const node2 = (
    /** @type {Nodes} */
    value3
  );
  throw new Error("Cannot handle unknown node `" + node2.type + "`");
}
function joinDefinition(left, right) {
  if (left.type === "definition" && left.type === right.type) {
    return 0;
  }
}
function containerPhrasingBound(parent, info) {
  return containerPhrasing(parent, this, info);
}
function containerFlowBound(parent, info) {
  return containerFlow(parent, this, info);
}
function safeBound(value3, config) {
  return safe(this, value3, config);
}

// node_modules/mdast-util-gfm-table/lib/index.js
function gfmTableToMarkdown(options) {
  const settings = options || {};
  const {
    tableCellPadding: padding,
    tablePipeAlign: alignDelimiters,
    stringLength
  } = settings;
  const around = padding ? " " : "|";
  return {
    handlers: {
      inlineCode: inlineCodeWithTable,
      table: handleTable,
      tableCell: handleTableCell,
      tableRow: handleTableRow
    },
    join: [joinTable],
    unsafe: [
      { character: "\r", inConstruct: "tableCell" },
      { character: "\n", inConstruct: "tableCell" },
      // A pipe, when followed by a tab or space (padding), or a dash or colon
      // (unpadded delimiter row), could result in a table.
      { atBreak: true, character: "|", after: "[	 :-]" },
      // A pipe in a cell must be encoded.
      { character: "|", inConstruct: "tableCell" },
      // A colon must be followed by a dash, in which case it could start a
      // delimiter row.
      { atBreak: true, character: ":", after: "-" },
      // A delimiter row can also start with a dash, when followed by more
      // dashes, a colon, or a pipe.
      // This is a stricter version than the built in check for lists, thematic
      // breaks, and setex heading underlines though:
      // <https://github.com/syntax-tree/mdast-util-to-markdown/blob/51a2038/lib/unsafe.js#L57>
      { atBreak: true, character: "-", after: "[:|-]" }
    ]
  };
  function handleTable(node2, _, state, info) {
    const matrix = handleTableAsData(node2, state, info);
    const head = matrix[0];
    if (head) {
      let columns = node2.align ? node2.align.length : 0;
      let index = -1;
      if (!columns) {
        while (++index < matrix.length) {
          if (matrix[index].length > columns) columns = matrix[index].length;
        }
      }
      while (head.length < columns) head.push("");
    }
    return serializeData(matrix, node2.align);
  }
  function handleTableRow(node2, _, state, info) {
    const row = handleTableRowAsData(node2, state, info);
    const value3 = serializeData([row]);
    return value3.slice(0, value3.indexOf("\n"));
  }
  function handleTableCell(node2, _, state, info) {
    const exit = state.enter("tableCell");
    const subexit = state.enter("phrasing");
    const value3 = state.containerPhrasing(node2, {
      ...info,
      before: around,
      after: around
    });
    subexit();
    exit();
    return value3;
  }
  function serializeData(matrix, align) {
    return markdownTable(matrix, {
      align,
      alignDelimiters,
      fillRows: false,
      padding,
      stringLength
    });
  }
  function handleTableAsData(node2, state, info) {
    const { children } = node2;
    let index = -1;
    const result = [];
    const subexit = state.enter("table");
    while (++index < children.length) {
      result[index] = handleTableRowAsData(children[index], state, info);
    }
    subexit();
    return result;
  }
  function handleTableRowAsData(node2, state, info) {
    const { children } = node2;
    let index = -1;
    const result = [];
    const subexit = state.enter("tableRow");
    while (++index < children.length) {
      result[index] = handleTableCell(children[index], node2, state, info);
    }
    subexit();
    return result;
  }
  function inlineCodeWithTable(node2, parent, state) {
    const value3 = handle.inlineCode(node2, parent, state);
    if (!state.stack.includes("tableCell")) return value3;
    const result = [];
    let start = 0;
    let index = value3.indexOf("|");
    while (index !== -1) {
      let before = index;
      while (before > start && value3.charCodeAt(before - 1) === 92) {
        before--;
      }
      result.push(value3.slice(start, index));
      if ((index - before) % 2 === 0) result.push("\\");
      start = index;
      index = value3.indexOf("|", index + 1);
    }
    result.push(value3.slice(start));
    return result.join("");
  }
}
function joinTable(left, right, parent, state) {
  if (left.type === "table" && parent.type === "listItem" && parent.spread === false && (right.type === "definition" || right.type === "heading" && formatHeadingAsSetext2(right, state) || right.type === "paragraph" || right.type === "table")) {
    return 1;
  }
}
function formatHeadingAsSetext2(node2, state) {
  let literalWithBreak = false;
  visit(node2, function(node3) {
    if (node3.type === "break" || "value" in node3 && /\r?\n|\r/.test(node3.value)) {
      literalWithBreak = true;
      return EXIT;
    }
  });
  return Boolean(
    (!node2.depth || node2.depth < 3) && toString(node2) && (state.options.setext || literalWithBreak)
  );
}

// node_modules/@zukhruf/evals/dist/report/markdown-renderer.js
var text2 = (value3) => ({ type: "text", value: value3 });
var table = ({ columns, rows }) => ({
  type: "table",
  children: [columns, ...rows].map((cells2) => ({
    type: "tableRow",
    children: cells2.map((cell2) => ({
      type: "tableCell",
      children: [text2(cell2)]
    }))
  }))
});
var write = (...nodes) => toMarkdown({ type: "root", children: nodes }, { extensions: [gfmTableToMarkdown()] }).trimEnd();
var MarkdownRenderer = class {
  render(page) {
    return `${[
      write({ type: "heading", depth: 1, children: [text2(page.title)] }),
      ...page.sections.flatMap((section) => [
        write({ type: "heading", depth: 2, children: [text2(section.claim)] }),
        ...section.primitives.map((primitive) => primitive.accept(this))
      ])
    ].join("\n\n")}
`;
  }
  table(source) {
    return write(table({
      columns: source.columns,
      rows: source.rows.map((cells2) => cells2.map((cell2) => cell2.tone === "neutral" ? cell2.text : `${tones[cell2.tone]} ${cell2.text}`))
    }));
  }
  bars(bars) {
    return this.table(bars.table);
  }
  scatter(scatter) {
    return this.table(scatter.table);
  }
  line(line) {
    return this.table(line.table);
  }
  heatmap(heatmap) {
    return this.table(heatmap.table);
  }
  valuePairs(pairs) {
    return write({
      type: "paragraph",
      children: [{ type: "strong", children: [text2(pairs.title)] }]
    }, table({
      columns: ["Path", "Expected", "Actual", "Mark"],
      rows: pairs.pairs.map((pair2) => {
        const { icon, label: label2 } = marks[pair2.mark];
        return [
          pair2.path,
          pair2.mark === "only-actual" ? "" : pair2.expected,
          pair2.mark === "only-expected" ? "" : pair2.actual,
          `${icon} ${label2}`
        ];
      })
    }));
  }
  note(note) {
    return write({ type: "paragraph", children: [text2(note.text)] });
  }
};

// node_modules/@zukhruf/evals/dist/report/part.js
var none = {
  value: Number.NaN,
  ends: { low: Number.NaN, high: Number.NaN },
  interval: void 0
};

// node_modules/@zukhruf/evals/dist/report/summary.js
var list3 = new Intl.ListFormat("en", { type: "conjunction" });

// node_modules/@zukhruf/evals/dist/report/slices.js
var byKey = new Intl.Collator("en", { numeric: true }).compare;
var list4 = new Intl.ListFormat("en", { type: "conjunction" });

// node_modules/@zukhruf/evals/dist/report/latency.js
var linear = new Linear();

// node_modules/@zukhruf/evals/dist/report/cost.js
var { format: dollars } = new Intl.NumberFormat("en", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 4
});

// node_modules/@zukhruf/evals/dist/report/throughput.js
var { format: rate } = new Intl.NumberFormat("en", {
  maximumFractionDigits: 1
});

// node_modules/@zukhruf/evals/dist/report/verdicts.js
var corrected = (family) => family > 1 ? `, corrected for ${count(family)} changes` : "";
var scores = (size) => size === 1 ? "the other score is" : `the other ${count(size)} scores are`;
var differenceIn = (entry) => `${signed(entry.verdict.difference.observed)}, simultaneous ${simultaneousNotation(entry.simultaneous)}`;
var ledOf = ({ primary, family }, { baseline, change }) => {
  const { name } = primary.verdict;
  if (primary.result === "untested")
    return `${name} is untested: no resample gave it a whole in both runs`;
  if (primary.result === "inconclusive")
    return `No difference beyond chance on ${name}${corrected(family)} (${differenceIn(primary)})`;
  return `${change} is ${primary.result} than ${baseline} beyond chance on ${name}${corrected(family)}: ${differenceIn(primary)}`;
};
var claimOf = (verdicts, labels2) => {
  const led = ledOf(verdicts, labels2);
  const { secondaries } = verdicts;
  if (secondaries.length === 0)
    return led;
  const having = (result) => verdicts.secondaries.filter((entry) => entry.result === result).length;
  const untested = having("untested");
  if (untested === secondaries.length)
    return `${led}; ${scores(secondaries.length)} untested`;
  if (verdicts.gate === "closed") {
    const why = `the primary score ${verdicts.primary.result === "worse" ? "is worse" : "did not pass"}`;
    if (untested === 0)
      return `${led}; ${scores(secondaries.length)} not beyond chance: ${why}`;
    return `${led}; of the other ${count(secondaries.length)} scores, ${count(secondaries.length - untested)} not beyond chance and ${count(untested)} untested: ${why}`;
  }
  const tally = untested === 0 ? `${count(having("better"))} better and ${count(having("worse"))} worse` : `${count(having("better"))} better, ${count(having("worse"))} worse and ${count(untested)} untested`;
  const others = `${count(secondaries.length)} ${secondaries.length === 1 ? "score" : "scores"}`;
  return `${led}; of the other ${others}, ${tally}`;
};
var Verdicts = class {
  id = "verdicts";
  claim;
  primitives;
  constructor(pair2, { verdicts }) {
    const ids = [pair2.baseline.info.id, pair2.change.info.id];
    if (ids[0] !== verdicts.baseline || ids[1] !== verdicts.change)
      throw new RangeError(`The pair compares "${ids[1]}" with "${ids[0]}", and the verdicts compare "${verdicts.change}" with "${verdicts.baseline}"`);
    const baseline = pair2.baseline.experiment();
    const change = pair2.change.experiment();
    const row = (entry) => {
      const { name } = entry.verdict;
      return [
        plain(name),
        plain(total(baseline, name)),
        plain(total(change, name)),
        ..."adjusted" in entry ? [
          plain(`${difference(entry.verdict)}${kept(entry.verdict)}`),
          plain(fixed(entry.verdict.p)),
          plain(fixed(entry.adjusted)),
          plain(simultaneousNotation(entry.simultaneous))
        ] : [plain("\u2014"), plain("\u2014"), plain("\u2014"), plain("\u2014")],
        verdictCells[entry.result]
      ];
    };
    this.claim = claimOf(verdicts, {
      baseline: pair2.baseline.info.label,
      change: pair2.change.info.label
    });
    this.primitives = [
      new Table([
        "score",
        "baseline",
        "change",
        "difference, marginal interval",
        "p",
        "adjusted p",
        "simultaneous interval",
        "verdict"
      ], [row(verdicts.primary), ...verdicts.secondaries.map(row)])
    ];
  }
};

// node_modules/@zukhruf/evals/dist/report/all-pairs.js
var conjunction = new Intl.ListFormat("en", { type: "conjunction" });

// node_modules/@zukhruf/evals/dist/report/tests-moved.js
var tests = (size) => `${count(size)} ${size === 1 ? "test" : "tests"}`;
var value = (epochs, name) => {
  if (!epochs.gives(name))
    return void 0;
  const mean3 = epochs.mean(name);
  return mean3.whole === 0 ? void 0 : mean3.value;
};
var better = ({ move, score }) => move * (score.higherIsBetter ? 1 : -1) > 0;
var TestsMoved = class _TestsMoved {
  id = "tests-moved";
  claim;
  primitives;
  constructor(pair2, { scores: scores2, widest }) {
    if (!Number.isInteger(widest) || widest < 1)
      throw new RangeError(`A TestsMoved section shows a positive whole number of rows, not ${widest}`);
    const baseline = pair2.baseline.experiment();
    const change = pair2.change.experiment();
    for (const { name } of scores2) {
      baseline.total(name);
      change.total(name);
    }
    const paired = pairTests(baseline, change, "A run pair");
    const rows = scores2.map((score) => ({
      score,
      pointed: paired.flatMap(({ id, ...epochs }) => {
        const before = value(epochs.baseline, score.name);
        const after = value(epochs.change, score.name);
        if (before === void 0 || after === void 0)
          return [];
        return [
          {
            test: id,
            score,
            baseline: before,
            change: after,
            move: after - before
          }
        ];
      })
    }));
    const [head] = rows;
    if (head === void 0)
      throw new RangeError("A TestsMoved section needs a score to show");
    const moved = rows.flatMap(({ pointed }) => pointed.filter(({ move }) => move !== 0)).toSorted((a, b) => Math.abs(b.move) - Math.abs(a.move));
    this.claim = _TestsMoved.#claim(head.score.name, head.pointed, moved.filter(({ score }) => score.name === head.score.name));
    this.primitives = [
      // Each scatter carries the table of its points, which a reader of
      // Markdown reads in its place (ADR 0011).
      ...rows.map(({ score, pointed }) => {
        const x = `${score.name} \xB7 ${pair2.baseline.info.label}`;
        const y = `${score.name} \xB7 ${pair2.change.info.label}`;
        return new Scatter({
          x,
          y,
          points: pointed.map(({ test, baseline: baseline2, change: change2 }) => ({
            label: test,
            x: baseline2,
            y: change2
          })),
          table: new Table(["test", x, y], pointed.map(({ test, baseline: baseline2, change: change2 }) => [
            plain(test),
            plain(fixed(baseline2)),
            plain(fixed(change2))
          ]))
        });
      }),
      moved.length === 0 ? new Note("No test moved") : new Table(["test", "score", "baseline", "change", "moved"], moved.slice(0, widest).map(({ test, score, baseline: before, change: after, move }) => [
        plain(test),
        plain(score.name),
        plain(fixed(before)),
        plain(fixed(after)),
        plain(signed(move))
      ]))
    ];
  }
  static #claim(score, pointed, moved) {
    if (pointed.length === 0)
      return `No test has a value of ${score} in both runs`;
    const [most] = moved;
    if (most === void 0)
      return pointed.length === 1 ? `No test moved on ${score}; the one test gives the same value in both runs` : `No test moved on ${score}; the ${count(pointed.length)} tests give the same value in both runs`;
    const up = moved.filter(better).length;
    return `${count(moved.length)} of ${tests(pointed.length)} moved on ${score}, ${count(up)} better and ${count(moved.length - up)} worse; ${most.test} moved most, from ${fixed(most.baseline)} to ${fixed(most.change)}`;
  }
};

// node_modules/@zukhruf/evals/dist/report/test-scores.js
var value2 = (epochs, name) => {
  if (!epochs.gives(name))
    return Number.NaN;
  const mean3 = epochs.mean(name);
  return mean3.whole === 0 ? Number.NaN : mean3.value;
};
var tests2 = (size) => `${count(size)} ${size === 1 ? "test" : "tests"}`;
var TestScores = class _TestScores {
  id = "test-scores";
  claim;
  primitives;
  constructor(pair2, { score }) {
    const baseline = pair2.baseline.experiment();
    const change = pair2.change.experiment();
    baseline.total(score);
    change.total(score);
    const scored = pairTests(baseline, change, "A run pair").map(({ id, ...epochs }) => {
      const before = value2(epochs.baseline, score);
      const after = value2(epochs.change, score);
      return {
        test: id,
        baseline: before,
        change: after,
        gain: after - before
      };
    });
    const rows = [
      ...scored.filter(({ gain }) => !Number.isNaN(gain)).toSorted((a, b) => b.gain - a.gain || a.test.localeCompare(b.test)),
      ...scored.filter(({ gain }) => Number.isNaN(gain)).toSorted((a, b) => a.test.localeCompare(b.test))
    ];
    const columns = [pair2.baseline.info.label, pair2.change.info.label];
    this.claim = _TestScores.#claim(score, pair2.baseline.info.label, pair2.change.info.label, rows);
    this.primitives = [
      new Heatmap({
        rows: rows.map(({ test }) => test),
        columns,
        values: rows.map(({ baseline: before, change: after }) => [
          before,
          after
        ]),
        table: new Table(["test", ...columns, "moved"], rows.map(({ test, baseline: before, change: after, gain }) => [
          plain(test),
          plain(fixed(before)),
          plain(fixed(after)),
          plain(Number.isNaN(gain) ? "\u2014" : signed(gain))
        ]))
      })
    ];
  }
  static #claim(score, baseline, change, rows) {
    const valued = rows.filter(({ gain }) => !Number.isNaN(gain));
    const missing = rows.length - valued.length;
    const without = missing === 0 ? "" : `; ${tests2(missing)} ${missing === 1 ? "has" : "have"} no value in both runs`;
    if (valued.length === 0)
      return `No test has a value of ${score} in both runs`;
    const up = valued.filter(({ gain }) => gain > 0).length;
    const down = valued.filter(({ gain }) => gain < 0).length;
    return `${change} scores higher than ${baseline} on ${score} on ${count(up)} of ${tests2(valued.length)}, lower on ${count(down)} and the same on ${count(valued.length - up - down)}${without}`;
  }
};

// scripts/format.ts
var number = (value3) => Number(value3.toPrecision(4)).toString();
var signed2 = (value3) => `${value3 > 0 ? "+" : ""}${number(value3)}`;
var range = ({ low, high }) => `${number(low)}\u2013${number(high)}`;
var probability = (value3) => value3 < 1e-4 ? "<0.0001" : value3.toFixed(4);
var RefusedError = class extends Error {
  name = "RefusedError";
};

// scripts/compare-quality.ts
function samples(runs) {
  return runs.flatMap((run2) => {
    const cases = /* @__PURE__ */ new Map();
    for (const [measure2, scores2] of run2.scores) {
      for (const [id, value3] of scores2) {
        cases.getOrInsertComputed(id, () => /* @__PURE__ */ new Map()).set(measure2, new Ratio(value3, 1));
      }
    }
    return [...cases].map(([id, ratios]) => ({
      test: id,
      epoch: run2.replicate,
      case: { weight: 1 },
      scorecard: { ratios },
      metadata: {},
      outcome: "answered",
      answer: null
    }));
  });
}
function configuration(meta, runs) {
  const [first] = runs;
  const name = label(first.values, meta.baselineValues);
  const createdAt = new Date(
    runs.map(({ at }) => at).toSorted()[0] ?? first.at
  );
  const log = new RunLog(
    { id: name, label: name, createdAt },
    samples(runs)
  );
  return {
    id: first.configuration,
    values: first.values,
    runs: runs.length,
    log,
    identified: { id: name, experiment: log.experiment() }
  };
}
var mean2 = ({ identified }, measure2) => identified.experiment.total(measure2).ratio.quotient;
function compareQuality(db, meta, responses, seed) {
  const configurations = [
    ...Map.groupBy(responses, (response) => response.configuration)
  ].flatMap(([, runs]) => {
    const [first, ...rest] = runs;
    return first === void 0 ? [] : [configuration(meta, [first, ...rest])];
  });
  const baseline = configurations.find(({ id }) => id === meta.baseline);
  if (baseline === void 0) {
    throw new RefusedError(`${db} holds no run of the baseline yet.`);
  }
  const [head, ...tail] = configurations.filter(({ id }) => id !== meta.baseline).toSorted((a, b) => a.log.info.label.localeCompare(b.log.info.label));
  if (head === void 0) {
    throw new RefusedError(`${db} holds no run of a variant yet.`);
  }
  const changes = [head, ...tail];
  const score = (name) => {
    const found = meta.measures.find((measure2) => measure2.name === name);
    if (found === void 0) {
      throw new TypeError(`${db} stores no direction of ${name}.`);
    }
    return found;
  };
  const [primary, ...secondaries] = ruleMeasures(meta.rule);
  if (primary === void 0) {
    throw new RefusedError(`The rule ${db} stores names no measure.`);
  }
  const comparison = pairedComparison(seed);
  const verdicts = new ManyToOneVerdicts({
    primary: score(primary),
    secondaries: secondaries.map(score),
    comparison
  }).verdicts({
    baseline: baseline.identified,
    changes: [head.identified, ...tail.map(({ identified }) => identified)]
  });
  const decision = new RiskAwareDecision({
    rule: meta.rule,
    measures: meta.measures,
    comparison
  });
  const decisions = changes.map((change) => {
    try {
      return decision.decide({
        baseline: baseline.identified,
        change: change.identified
      });
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      throw new RefusedError(
        `The rule ${db} stores cannot decide ${change.log.info.label}: ${error.message}.`
      );
    }
  });
  const direction = score(primary).higherIsBetter ? 1 : -1;
  const value3 = (one2) => (mean2(one2, primary) ?? Number.NaN) * direction;
  const best = changes.reduce(
    (a, b) => value3(b) > value3(a) ? b : a,
    baseline
  );
  const ships = (at) => decisions[at]?.decision === "ship" ? 1 : 0;
  const [winner = head, ...others] = changes.map((change, at) => ({ change, ships: ships(at), value: value3(change) })).toSorted((a, b) => b.ships - a.ships || b.value - a.value).map(({ change }) => change);
  return {
    baseline,
    changes,
    verdicts,
    decisions,
    ranked: [winner, ...others],
    best: { label: best.log.info.label, values: best.values }
  };
}
function restricted(responses, cases) {
  return responses.map((response) => ({
    ...response,
    scores: new Map(
      [...response.scores].map(([measure2, scores2]) => [
        measure2,
        new Map([...scores2].filter(([id]) => cases.includes(id)))
      ])
    )
  }));
}
var status = (outcome) => outcome === void 0 || outcome.status === "untested" ? "untested" : `${signed2(outcome.difference)} ${outcome.status}`;
function decisionsMarkdown({ baseline, changes, decisions }, meta) {
  const measures = ruleMeasures(meta.rule);
  const cell2 = (value3) => value3 === void 0 ? "\u2014" : number(value3);
  return [
    `| configuration | n | ${measures.join(" | ")} | decision |`,
    `| --- | --- | ${measures.map(() => "---").join(" | ")} | --- |`,
    `| ${baseline.log.info.label} | ${baseline.runs} | ${measures.map((measure2) => cell2(mean2(baseline, measure2))).join(" | ")} | \u2014 |`,
    ...changes.map((change, at) => {
      const decided = decisions[at];
      const outcomes = measures.map(
        (measure2) => status(
          decided?.measures.find((outcome) => outcome.measure === measure2)
        )
      );
      return `| ${change.log.info.label} | ${change.runs} | ${outcomes.join(" | ")} | ${decided?.decision ?? "\u2014"} |`;
    })
  ].join("\n");
}
var verdictCells2 = (entry) => entry.result === "untested" ? [entry.verdict.name, "\u2014", "\u2014", "\u2014", "untested"] : [
  entry.verdict.name,
  signed2(entry.verdict.difference.observed),
  simultaneousNotation(entry.simultaneous),
  probability(entry.adjusted),
  entry.result
];
function verdictsMarkdown({ verdicts }) {
  return [
    "| configuration | measure | difference | simultaneous interval | adjusted p | verdict |",
    "| --- | --- | --- | --- | --- | --- |",
    ...verdicts.flatMap(
      (change) => [change.primary, ...change.secondaries].map(
        (entry) => `| ${change.change} | ${verdictCells2(entry).join(" | ")} |`
      )
    )
  ].join("\n");
}
function reportPage(db, { baseline, changes, verdicts }, meta) {
  const names = ruleMeasures(meta.rule);
  const scores2 = names.map((name) => {
    const found = meta.measures.find((measure2) => measure2.name === name);
    return { name, higherIsBetter: found?.higherIsBetter !== false };
  });
  const page = new Page(
    `${basename(db)}: each variant against ${baseline.log.info.label}`,
    changes.flatMap((change, at) => {
      const pair2 = new RunPair(baseline.log, change.log);
      const changeVerdicts = verdicts[at];
      return [
        ...changeVerdicts === void 0 ? [] : [new Verdicts(pair2, { verdicts: changeVerdicts })],
        new TestsMoved(pair2, { scores: scores2, widest: 20 }),
        ...names.map((score) => new TestScores(pair2, { score }))
      ];
    })
  );
  return {
    html: new HtmlRenderer().render(page),
    markdown: new MarkdownRenderer().render(page)
  };
}

// scripts/edge.ts
var isRange = (factor) => !Array.isArray(factor);
function declaration(factors, name) {
  for (const [declared, factor] of Object.entries(factors)) {
    if (declared === name) return factor;
    if (isRange(factor)) continue;
    for (const level of factor) {
      const found = level.factors && declaration(level.factors, name);
      if (found !== void 0) return found;
    }
  }
  return void 0;
}
function extrapolated(value3, neighbour, ran, factor) {
  const positive = ran.every((other) => other > 0);
  const next = positive ? value3 * (value3 / neighbour) : value3 + (value3 - neighbour);
  const whole = factor !== void 0 && isRange(factor) ? factor.type === "int" : ran.every(Number.isInteger);
  if (!whole) return next;
  const rounded = Math.round(next);
  const moved = rounded === value3 ? value3 + Math.sign(value3 - neighbour) : rounded;
  return positive && moved < 1 ? void 0 : moved;
}
function nextValue(value3, side, ran, factor) {
  const beyond = (other) => side === "largest" ? other > value3 : other < value3;
  if (factor !== void 0 && !isRange(factor)) {
    const [unrun] = factor.map((level) => level.value).filter(
      (other) => typeof other === "number" && beyond(other) && !ran.includes(other)
    ).toSorted((a, b) => Math.abs(a - value3) - Math.abs(b - value3));
    if (unrun !== void 0) return { next: unrun, declared: "unrun level" };
  }
  const neighbour = side === "largest" ? ran.at(-2) : ran[1];
  const next = extrapolated(value3, neighbour ?? value3, ran, factor);
  if (next === void 0) return { declared: "none" };
  const inRange = factor !== void 0 && isRange(factor) && next >= factor.low && next <= factor.high;
  return { next, declared: inRange ? "in range" : "outside" };
}
function edges(factors, ran, best) {
  return Object.entries(best.values).flatMap(([name, value3]) => {
    if (typeof value3 !== "number") return [];
    const taken = ran.flatMap(
      (values) => name in values ? [values[name]] : []
    );
    const numbers = taken.filter((one2) => typeof one2 === "number");
    if (numbers.length !== taken.length) return [];
    const sorted = [...new Set(numbers)].toSorted((a, b) => a - b);
    if (sorted.length < 2) return [];
    let side;
    if (value3 === sorted[0]) {
      side = "smallest";
    } else if (value3 === sorted.at(-1)) {
      side = "largest";
    } else {
      return [];
    }
    return [
      {
        factor: name,
        configuration: best.label,
        value: value3,
        side,
        ...nextValue(value3, side, sorted, declaration(factors, name))
      }
    ];
  });
}
var where = {
  "unrun level": ", a declared level that did not run",
  "in range": "",
  outside: ", outside the declared levels: add it to the factor"
};
function edgeLine(edge) {
  const at = `edge: the best configuration, ${edge.configuration}, has ${edge.factor}=${edge.value}, the ${edge.side} ${edge.factor} that ran`;
  return edge.declared === "none" ? `${at}; no whole number above 0 lies below it.` : `${at}; next to try: ${edge.factor}=${number(edge.next)}${where[edge.declared]}.`;
}

// scripts/compare.ts
var usage = `Usage: node scripts/dist/compare.mjs [--db sweep.sqlite] [--seed 1] [--higher-is-better] [--json out.json] [--report PATH] [--test]

A timing sweep: compares each variant with its baseline, pairing them by replicate:
median and 95% bootstrap CI (2000 resamples), ratio of medians to the
baseline and its CI, paired permutation p of the mean paired difference (the
sign-flip test: exact up to 13 pairs, else 9999 resamples) and the smallest
p it can reach, Holm-adjusted p across the variants, and a verdict:

  WRONG ANSWER   an output differs from the baseline's (the oracle)
  unpaired       one replicate: no pairing, so a ratio CI only
  underpowered   the smallest reachable p is above the variant's Holm level
  gain | loss    the ratio CI is wholly on the better | worse side of 1 and
                 the Holm-adjusted p is at most 0.05: a gain | loss needs both
  noise          none of the above

A screening sweep also gets a table of main effects: how far each level of
each factor moves the response from the mean, fitted on every run, with its
95% t interval, and a verdict:

  matters        the interval excludes 0
  noise          the interval holds 0

A quality sweep: pairs each variant with the baseline case by case, the
replicates of a case averaged. One table gives each variant's decision under
the rule the sweep stored (RiskAwareDecision of @zukhruf/evals, Spotify's
risk-aware rule): each success measure won | lost | neutral, each guardrail
safe | lost | neutral against its margin, each secondary reported, with the
mean difference from the baseline, and

  ship           a success measure won (or the rule has none), every
                 guardrail is safe and no success measure lost
  dont-ship      otherwise

Another gives each measure's verdict, the variants one family
(ManyToOneVerdicts: the rule's first measure is primary and gates the
others): the difference, its simultaneous interval, the adjusted p and
better | worse | inconclusive | untested. Both use 10000 paired bootstrap
and permutation resamples. compare also writes a report page of each
variant's verdicts and each case's scores as PATH.html and PATH.md.

A quality sweep whose experiment exports a split decides on its dev cases
only (every case the split does not hold out): the tables, the edge and the
report page. It names the dev winner and the runner-up: the variants that
ship before those that do not, then by the mean of the rule's first measure
in its direction. compare --test then scores the test cases once, for the
dev winner and the runner-up against the baseline, under the same rule, and
records in the db that the test split was read: a second --test is refused,
as the next decision needs fresh cases.

Both kinds flag an edge: when the best configuration (timing: the best
median that is not a WRONG ANSWER; quality: the best mean of the rule's
first measure) holds the smallest or largest value of a numeric factor that
ran in this sweep, compare names the factor and the next value to try.

  --db PATH            the sweep's SQLite file (default sweep.sqlite)
  --seed N             seeds the bootstrap and the permutations (default 1)
  --higher-is-better   timing: a larger response is better (default: lower);
                       a quality sweep reads each measure's direction
  --json PATH          also write the rows (quality: the decisions and
                       verdicts), main effects and edges as JSON
  --report PATH        quality: the report page, PATH.html and PATH.md
                       (default: <db name>-report beside the db)
  --test               quality with a split: score the test cases once, for
                       the dev winner and the runner-up; once the sweep has
                       finished
  -h, --help           print this help`;
var alpha = 0.05;
var plain2 = ({ low, high }) => ({ low, high });
function openSweep(db) {
  try {
    return open(db, { readOnly: true });
  } catch (error) {
    if (error instanceof MissingError) {
      throw new RefusedError(`No sweep database at ${db}.`);
    }
    throw error;
  }
}
function read(db) {
  using database = openSweep(db);
  const meta = readMeta(database, db);
  if (meta === void 0) {
    throw new RefusedError(`${db} holds no sweep yet.`);
  }
  return meta.kind === "timing" ? { kind: "timing", meta, responses: readResponses(database) } : {
    kind: "quality",
    meta,
    responses: readQualityResponses(database),
    testRead: readTestRead(database)
  };
}
function compare(db, { meta, responses }, seed, higherIsBetter) {
  const byConfiguration = Map.groupBy(
    responses,
    (response) => response.configuration
  );
  const baselineResponses = byConfiguration.get(meta.baseline) ?? [];
  if (baselineResponses.length === 0) {
    throw new RefusedError(`${db} holds no run of the baseline yet.`);
  }
  if (baselineResponses.some((response) => response.output !== meta.oracle)) {
    throw new RefusedError(
      `The baseline's output differs between its runs in ${db}, so it is no oracle: freeze what varies (step 4) and sweep again.`
    );
  }
  const random = defaultRng(seed);
  const randomIndex = (n) => random.integers(0, n, 1)[0] ?? Number.NaN;
  const median = (values) => new Linear().of(
    values.toSorted((a, b) => a - b),
    0.5
  );
  const bootstrap = new IidBootstrap({ nResamples: 2e3, randomIndex });
  const interval = new PercentileInterval({
    low: alpha / 2,
    high: 1 - alpha / 2,
    method: new Linear()
  });
  const permutation = new PairedPermutation({ nResamples: 9999, randomIndex });
  const responseValues = (list5) => list5.map((response) => response.value);
  const summary = (configuration2, list5) => {
    const values = responseValues(list5);
    return {
      configuration: configuration2,
      label: label(list5[0]?.values ?? {}, meta.baselineValues),
      n: values.length,
      median: median(values),
      medianCi: plain2(bootstrap.interval(values, median, interval))
    };
  };
  const isGain = (ci) => higherIsBetter ? ci.isAbove(1) : ci.isBelow(1);
  const isLoss = (ci) => higherIsBetter ? ci.isBelow(1) : ci.isAbove(1);
  const baseline = summary(meta.baseline, baselineResponses);
  const variants = [...byConfiguration].filter(([configuration2]) => configuration2 !== meta.baseline).map(([configuration2, list5]) => ({
    summary: summary(configuration2, list5),
    list: list5,
    wrong: list5.some((response) => response.output !== meta.oracle)
  })).toSorted((a, b) => a.summary.label.localeCompare(b.summary.label));
  if (meta.replicates === 1) {
    const baselineMedians = bootstrap.distribution(
      responseValues(baselineResponses),
      median
    );
    const rows2 = variants.map(({ summary: summary2, list: list5, wrong }) => {
      const ratios = bootstrap.distribution(responseValues(list5), median).map((value3, at) => value3 / (baselineMedians[at] ?? Number.NaN));
      return {
        ...summary2,
        kind: "unpaired",
        ratio: summary2.median / baseline.median,
        ratioCi: plain2(interval.of(ratios)),
        verdict: wrong ? "WRONG ANSWER" : "unpaired"
      };
    });
    return {
      rows: [{ ...baseline, kind: "baseline" }, ...rows2],
      notes: [
        ...unfinished(db, responses.length, meta.runs),
        "One replicate per configuration: there is no pairing unit, so no permutation p. The ratio CI divides the bootstrap medians of the variant by the baseline\u2019s, item by item; with one run per side it is a point, so it gives no verdict."
      ]
    };
  }
  const baselineByReplicate = new Map(
    baselineResponses.map((response) => [response.replicate, response.value])
  );
  const tested = variants.map((variant) => {
    const pairs = variant.list.flatMap((response) => {
      const value3 = baselineByReplicate.get(response.replicate);
      return value3 === void 0 ? [] : [{ baseline: value3, variant: response.value }];
    });
    const ratioCi = bootstrap.interval(
      pairs,
      (resample) => median(resample.map((pair2) => pair2.variant)) / median(resample.map((pair2) => pair2.baseline)),
      interval
    );
    const test = permutation.test(
      pairs.map((pair2) => pair2.variant),
      pairs.map((pair2) => pair2.baseline),
      (x, y) => mean(x.map((value3, i) => value3 - (y[i] ?? Number.NaN)))
    );
    return { ...variant, ratioCi, test };
  });
  const ps = tested.map(({ test }) => test.p);
  const holmPs = new Holm().adjust(ps);
  const rank = new Map(
    ps.map((p, at) => ({ p, at })).toSorted((a, b) => a.p - b.p).map(({ at }, position) => [at, position])
  );
  const rows = tested.map(({ summary: summary2, wrong, ratioCi, test }, at) => {
    const holmLevel = alpha / (ps.length - (rank.get(at) ?? 0));
    const holmP = holmPs[at] ?? Number.NaN;
    const pairedVerdict = () => {
      if (wrong) return "WRONG ANSWER";
      if (test.smallestP > holmLevel) return "underpowered";
      if (holmP > alpha) return "noise";
      if (isGain(ratioCi)) return "gain";
      if (isLoss(ratioCi)) return "loss";
      return "noise";
    };
    return {
      ...summary2,
      kind: "paired",
      ratio: summary2.median / baseline.median,
      ratioCi: plain2(ratioCi),
      test: {
        p: test.p,
        holmP,
        holmLevel,
        smallestP: test.smallestP
      },
      verdict: pairedVerdict()
    };
  });
  return {
    rows: [{ ...baseline, kind: "baseline" }, ...rows],
    notes: unfinished(db, responses.length, meta.runs)
  };
}
function screened({ meta, responses }) {
  const space = new SearchSpace(meta.factors, { bans: meta.bans });
  return mainEffects(
    space,
    responses.map((response) => ({
      configuration: space.configuration(response.values),
      value: response.value
    })),
    { level: 1 - alpha }
  ).map(({ branch, mean: mean3, residualDf, factors }) => ({
    branch,
    mean: mean3,
    residualDf,
    factors: factors.map(({ name, levels }) => ({
      name,
      levels: levels.map(({ value: value3, effect }) => ({
        value: value3,
        effect,
        verdict: effect.interval.low > 0 || effect.interval.high < 0 ? "matters" : "noise"
      }))
    }))
  }));
}
function fitEffects(sweep) {
  if (sweep.meta.design !== "screening") return { kind: "not screened" };
  const wrong = sweep.responses.filter(
    (response) => response.output !== sweep.meta.oracle
  );
  if (wrong.length > 0)
    return {
      kind: "unfit",
      reason: `No main effects: ${wrong.length} of ${sweep.responses.length} runs give a WRONG ANSWER; fix what breaks the oracle, then sweep again.`
    };
  try {
    return { kind: "fitted", branches: screened(sweep) };
  } catch (error) {
    if (!(error instanceof RangeError || error instanceof SearchSpaceError)) {
      throw error;
    }
    return { kind: "unfit", reason: `No main effects: ${error.message}` };
  }
}
function unfinished(db, done, runs) {
  return done < runs ? [`${done} of ${runs} runs are in ${db}: the sweep has not finished.`] : [];
}
function cells(row) {
  const head = [row.label, row.n, number(row.median), range(row.medianCi)];
  switch (row.kind) {
    case "baseline": {
      return [...head, "1", "\u2014", "\u2014", "\u2014", "\u2014", "\u2014"];
    }
    case "unpaired": {
      return [
        ...head,
        number(row.ratio),
        range(row.ratioCi),
        "\u2014",
        "\u2014",
        "\u2014",
        row.verdict
      ];
    }
    case "paired": {
      return [
        ...head,
        number(row.ratio),
        range(row.ratioCi),
        probability(row.test.p),
        probability(row.test.holmP),
        probability(row.test.smallestP),
        row.verdict
      ];
    }
  }
}
function effectsMarkdown(branches2) {
  return branches2.map(({ branch, mean: mean3, residualDf, factors }) => {
    const fixed2 = Object.entries(branch).map(([name, value3]) => ` ${name}=${String(value3)}`).join("");
    return [
      `Main effects${fixed2 === "" ? "" : ` of${fixed2}`} (mean ${number(mean3.estimate)}, residual df ${String(residualDf)}):`,
      "",
      "| factor | level | effect | 95% CI | verdict |",
      "| --- | --- | --- | --- | --- |",
      ...factors.flatMap(
        ({ name, levels }) => levels.map(
          ({ value: value3, effect, verdict }) => `| ${name} | ${String(value3)} | ${number(effect.estimate)} | ${range(effect.interval)} | ${verdict} |`
        )
      )
    ].join("\n");
  }).join("\n\n");
}
function markdown(rows) {
  return [
    "| configuration | n | median | 95% CI | ratio | ratio 95% CI | p | Holm p | smallest p | verdict |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    ...rows.map((row) => `| ${cells(row).join(" | ")} |`)
  ].join("\n");
}
var ranValues = (responses) => [
  ...Map.groupBy(responses, (response) => response.configuration).values()
].flatMap(([first]) => first === void 0 ? [] : [first.values]);
function timingEdges({ meta, responses }, rows, higherIsBetter) {
  const direction = higherIsBetter ? 1 : -1;
  const [best] = rows.filter((row) => row.kind === "baseline" || row.verdict !== "WRONG ANSWER").toSorted((a, b) => direction * (b.median - a.median));
  const values = responses.find(
    (response) => response.configuration === best?.configuration
  )?.values;
  return best === void 0 || values === void 0 ? [] : edges(meta.factors, ranValues(responses), { label: best.label, values });
}
async function timing(db, sweep, seed, higherIsBetter, json) {
  const { rows, notes } = compare(db, sweep, seed, higherIsBetter);
  const effects = fitEffects(sweep);
  const edged = timingEdges(sweep, rows, higherIsBetter);
  console.log(markdown(rows));
  if (effects.kind === "fitted") {
    console.log(`
${effectsMarkdown(effects.branches)}`);
  }
  const allNotes = effects.kind === "unfit" ? [...notes, effects.reason] : notes;
  for (const note of allNotes) console.log(`
${note}`);
  for (const edge of edged) console.log(`
${edgeLine(edge)}`);
  if (json !== void 0) {
    const fitted = effects.kind === "fitted" ? { mainEffects: effects.branches } : {};
    await atomicWrite(
      json,
      `${JSON.stringify({ db, higherIsBetter, design: sweep.meta.design, rows, ...fitted, notes: allNotes, edges: edged }, null, 2)}
`,
      { clock: globalThis }
    );
  }
}
var sweptCases = (responses) => responses[0] === void 0 ? [] : caseIds(responses[0].scores);
var chosen = ({ ranked }) => ranked.slice(0, 2);
var labels = (comparison) => chosen(comparison).map(({ log }) => log.info.label);
function chosenJson(comparison) {
  const [winner, runnerUp] = labels(comparison);
  return { winner, ...runnerUp !== void 0 && { runnerUp } };
}
var held = (split, responses) => ({
  split,
  dev: devCases(split, sweptCases(responses))
});
function splitNotes(comparison, { split, dev }, testRead) {
  const [winner, runnerUp] = labels(comparison);
  const named = runnerUp === void 0 ? `${winner}` : `${winner} and ${runnerUp}`;
  return [
    `dev: decided on ${dev.length} dev cases; ${split.test.length} test cases are held out. dev winner: ${winner}${runnerUp === void 0 ? "" : `; runner-up: ${runnerUp}`}.`,
    testRead === void 0 ? `next: compare --test scores the ${split.test.length} test cases once, for ${named}.` : `test: the test split was read at ${testRead.at} for ${testRead.configurations.join(" and ")}; it is spent: the next decision needs fresh cases.`
  ];
}
async function quality(db, { meta, responses, testRead }, seed, json, report) {
  const cases = meta.split && held(meta.split, responses);
  const compared = compareQuality(
    db,
    meta,
    cases === void 0 ? responses : restricted(responses, cases.dev),
    seed
  );
  const edged = edges(meta.factors, ranValues(responses), compared.best);
  const notes = [
    ...unfinished(db, responses.length, meta.runs),
    ...cases === void 0 ? [] : splitNotes(compared, cases, testRead)
  ];
  const page = reportPage(db, compared, meta);
  const html2 = `${report}.html`;
  const markdownPage = `${report}.md`;
  await atomicWrite(html2, page.html, { clock: globalThis });
  await atomicWrite(markdownPage, page.markdown, { clock: globalThis });
  console.log(decisionsMarkdown(compared, meta));
  console.log(`
${verdictsMarkdown(compared)}`);
  for (const note of notes) console.log(`
${note}`);
  for (const edge of edged) console.log(`
${edgeLine(edge)}`);
  console.log(`
report: ${html2} and ${markdownPage}`);
  if (json !== void 0) {
    const splitJson = cases && {
      split: { dev: cases.dev, test: cases.split.test },
      chosen: chosenJson(compared),
      ...testRead && { testRead }
    };
    await atomicWrite(
      json,
      `${JSON.stringify(
        {
          db,
          kind: "quality",
          design: meta.design,
          rule: meta.rule,
          measures: meta.measures,
          ...splitJson,
          decisions: compared.decisions,
          verdicts: compared.verdicts,
          notes,
          edges: edged,
          report: { html: html2, markdown: markdownPage }
        },
        null,
        2
      )}
`,
      { clock: globalThis }
    );
  }
}
function spend(db, read2) {
  using database = open(db);
  try {
    insertTestRead(database, read2);
  } catch (error) {
    if (sqliteResultCode(error)?.extendedCode !== SQLITE_CONSTRAINT_UNIQUE) {
      throw error;
    }
    const spent = readTestRead(database);
    throw new RefusedError(
      `The test split is spent${spent === void 0 ? "" : `: it was read at ${spent.at} for ${spent.configurations.join(" and ")}`}; the next decision needs fresh cases.`
    );
  }
}
async function qualityTest(db, { meta, responses }, split, seed, json) {
  if (responses.length < meta.runs) {
    throw new RefusedError(
      `${responses.length} of ${meta.runs} runs are in ${db}: the sweep has not finished, and the test split is read once. Finish the sweep, then run --test.`
    );
  }
  const { dev } = held(split, responses);
  const decided = compareQuality(db, meta, restricted(responses, dev), seed);
  const scored = /* @__PURE__ */ new Set([
    meta.baseline,
    ...chosen(decided).map(({ id }) => id)
  ]);
  const tested = compareQuality(
    db,
    meta,
    restricted(
      responses.filter(({ configuration: configuration2 }) => scored.has(configuration2)),
      split.test
    ),
    seed
  );
  const read2 = {
    at: (/* @__PURE__ */ new Date()).toISOString(),
    configurations: labels(decided)
  };
  spend(db, read2);
  console.log(decisionsMarkdown(tested, meta));
  console.log(`
${verdictsMarkdown(tested)}`);
  console.log(
    `
test: ${split.test.length} test cases, read once at ${read2.at} for ${read2.configurations.join(" and ")}; the test split is now spent: the next decision needs fresh cases.`
  );
  if (json !== void 0) {
    await atomicWrite(
      json,
      `${JSON.stringify(
        {
          db,
          kind: "quality",
          design: meta.design,
          rule: meta.rule,
          measures: meta.measures,
          split: { dev, test: split.test },
          chosen: chosenJson(decided),
          testRead: read2,
          decisions: tested.decisions,
          verdicts: tested.verdicts
        },
        null,
        2
      )}
`,
      { clock: globalThis }
    );
  }
}
function misuse(message) {
  console.error(`${message}

${usage}`);
  process.exit(2);
}
async function main() {
  const { values: options } = parseArgs({
    options: {
      db: { type: "string", default: "sweep.sqlite" },
      seed: { type: "string", default: "1" },
      "higher-is-better": { type: "boolean", default: false },
      json: { type: "string" },
      report: { type: "string" },
      test: { type: "boolean", default: false },
      help: { type: "boolean", short: "h" }
    }
  });
  if (options.help) {
    console.log(usage);
    return;
  }
  const seed = Number(options.seed);
  if (!Number.isSafeInteger(seed) || seed < 0) {
    misuse(
      `--seed must be a whole number of at least 0, not "${options.seed}".`
    );
  }
  const db = resolve(options.db);
  const sweep = read(db);
  if (sweep.kind === "timing") {
    if (options.report !== void 0) {
      misuse(
        `--report writes the page of a quality sweep; ${db} holds a timing sweep.`
      );
    }
    if (options.test) {
      misuse(
        `--test scores the test split of a quality sweep; ${db} holds a timing sweep.`
      );
    }
    await timing(db, sweep, seed, options["higher-is-better"], options.json);
    return;
  }
  if (options["higher-is-better"]) {
    misuse(
      `--higher-is-better is of a timing sweep; ${db} holds a quality sweep, which reads each measure's direction from the measures it stored.`
    );
  }
  if (options.test) {
    const { split } = sweep.meta;
    if (split === void 0) {
      misuse(
        `--test scores the test split, and ${db} holds a sweep whose experiment exports no split.`
      );
    }
    if (options.report !== void 0) {
      misuse(
        "--report writes the page of the dev cases; --test prints the decisions on the test cases."
      );
    }
    await qualityTest(db, sweep, split, seed, options.json);
    return;
  }
  await quality(
    db,
    sweep,
    seed,
    options.json,
    resolve(
      options.report ?? join2(dirname(db), `${basename2(db, extname(db))}-report`)
    )
  );
}
try {
  await main();
} catch (error) {
  if (!(error instanceof RefusedError || error instanceof StaleSweepError)) {
    throw error;
  }
  console.error(error.message);
  process.exit(1);
}
