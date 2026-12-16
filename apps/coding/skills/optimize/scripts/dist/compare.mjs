import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  Holm,
  IidBootstrap,
  LeastSquares,
  Linear,
  PairedPermutation,
  PercentileInterval,
  RankDeficientError,
  atomicWrite,
  mean
} from "./chunks/chunk-RJY3VGPS.mjs";
import {
  SearchSpace,
  SearchSpaceError,
  StaleSweepError,
  branches,
  defaultRng,
  label,
  quoted,
  readMeta,
  readResponses
} from "./chunks/chunk-ETBVO2VX.mjs";
import {
  MissingError,
  open
} from "./chunks/chunk-6LSHVSGL.mjs";
import "./chunks/chunk-TBPU2GFV.mjs";
import "./chunks/chunk-JO3HUCP3.mjs";

// scripts/compare.ts
import { resolve } from "node:path";
import { parseArgs } from "node:util";

// node_modules/@zukhruf/search-space/dist/analysis/main-effects.js
function mainEffects(space, responses, { level = 0.95 } = {}) {
  const all = branches(space.factors, "owners");
  const grouped = Map.groupBy(responses.map((response) => run(space, response)), ({ values }) => (
    // A configuration holds a value for every owner its levels choose, and two branches differ at an
    // owner, so it matches one branch.
    all.findIndex((slots) => slots.every((slot) => slot.kind !== "fixed" || values.get(slot.name) === slot.value))
  ));
  return all.flatMap((slots, index) => {
    const group = grouped.get(index);
    return group === void 0 ? [] : [fitBranch(slots, group, level)];
  });
}
function run(space, { configuration, value }) {
  if (!Number.isFinite(value))
    throw new RangeError(`The response of ${JSON.stringify(configuration.values)} is ${value}, not a finite number`);
  const checked = space.configuration(configuration.values);
  return { values: new Map(Object.entries(checked.values)), value };
}
function fitBranch(slots, runs, level) {
  const branch = Object.fromEntries(slots.flatMap((slot) => slot.kind === "fixed" ? [[slot.name, slot.value]] : []));
  const coded = slots.flatMap((slot) => {
    if (slot.kind === "fixed" || slot.kind === "levels" && slot.values.length === 1)
      return [];
    const held = new Set(runs.map(({ values: values2 }) => values2.get(slot.name)));
    const values = slot.kind === "levels" ? slot.values.filter((value) => held.has(value)) : [...held].filter((value) => typeof value === "number").sort((a, b) => a - b);
    return [{ name: slot.name, values }];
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
  const fit = fitModel(x, runs.map(({ value }) => value), branch, factorOf);
  const estimate = (value, standardError) => {
    const { low, high } = fit.interval(value, standardError, level);
    return { estimate: value, standardError, interval: { low, high } };
  };
  let column = 1;
  const factors = coded.map(({ name, values }) => {
    const first = column;
    const reference = values.length - 1;
    column += reference;
    const columns = Array.from({ length: reference }, (_, at) => first + at);
    const levels = values.slice(0, reference).map((value, at) => ({
      value,
      effect: estimate(fit.coefficients[first + at], fit.standardErrors[first + at])
    }));
    const sum = columns.reduce((total, at) => total + fit.coefficients[at], 0);
    const variance = columns.reduce((total, row) => total + columns.reduce((inner, at) => inner + fit.covariance[row][at], 0), 0);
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

// scripts/compare.ts
var usage = `Usage: node scripts/dist/compare.mjs [--db sweep.sqlite] [--seed 1] [--higher-is-better] [--json out.json]

Compares each variant of a sweep with its baseline, pairing them by replicate:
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

  --db PATH            the sweep's SQLite file (default sweep.sqlite)
  --seed N             seeds the bootstrap and the permutations (default 1)
  --higher-is-better   a larger response is better (default: lower)
  --json PATH          also write the rows and main effects as JSON
  -h, --help           print this help`;
var alpha = 0.05;
var RefusedError = class extends Error {
  name = "RefusedError";
};
var plain = ({ low, high }) => ({ low, high });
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
  return { meta, responses: readResponses(database) };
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
  const responseValues = (list) => list.map((response) => response.value);
  const summary = (configuration, list) => {
    const values = responseValues(list);
    return {
      configuration,
      label: label(list[0]?.values ?? {}, meta.baselineValues),
      n: values.length,
      median: median(values),
      medianCi: plain(bootstrap.interval(values, median, interval))
    };
  };
  const isGain = (ci) => higherIsBetter ? ci.isAbove(1) : ci.isBelow(1);
  const isLoss = (ci) => higherIsBetter ? ci.isBelow(1) : ci.isAbove(1);
  const baseline = summary(meta.baseline, baselineResponses);
  const variants = [...byConfiguration].filter(([configuration]) => configuration !== meta.baseline).map(([configuration, list]) => ({
    summary: summary(configuration, list),
    list,
    wrong: list.some((response) => response.output !== meta.oracle)
  })).toSorted((a, b) => a.summary.label.localeCompare(b.summary.label));
  if (meta.replicates === 1) {
    const baselineMedians = bootstrap.distribution(
      responseValues(baselineResponses),
      median
    );
    const rows2 = variants.map(({ summary: summary2, list, wrong }) => {
      const ratios = bootstrap.distribution(responseValues(list), median).map((value, at) => value / (baselineMedians[at] ?? Number.NaN));
      return {
        ...summary2,
        kind: "unpaired",
        ratio: summary2.median / baseline.median,
        ratioCi: plain(interval.of(ratios)),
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
      const value = baselineByReplicate.get(response.replicate);
      return value === void 0 ? [] : [{ baseline: value, variant: response.value }];
    });
    const ratioCi = bootstrap.interval(
      pairs,
      (resample) => median(resample.map((pair) => pair.variant)) / median(resample.map((pair) => pair.baseline)),
      interval
    );
    const test = permutation.test(
      pairs.map((pair) => pair.variant),
      pairs.map((pair) => pair.baseline),
      (x, y) => mean(x.map((value, i) => value - (y[i] ?? Number.NaN)))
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
      ratioCi: plain(ratioCi),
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
  ).map(({ branch, mean: mean2, residualDf, factors }) => ({
    branch,
    mean: mean2,
    residualDf,
    factors: factors.map(({ name, levels }) => ({
      name,
      levels: levels.map(({ value, effect }) => ({
        value,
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
var number = (value) => Number(value.toPrecision(4)).toString();
var range = ({ low, high }) => `${number(low)}\u2013${number(high)}`;
var probability = (value) => value < 1e-4 ? "<0.0001" : value.toFixed(4);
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
  return branches2.map(({ branch, mean: mean2, residualDf, factors }) => {
    const fixed = Object.entries(branch).map(([name, value]) => ` ${name}=${String(value)}`).join("");
    return [
      `Main effects${fixed === "" ? "" : ` of${fixed}`} (mean ${number(mean2.estimate)}, residual df ${String(residualDf)}):`,
      "",
      "| factor | level | effect | 95% CI | verdict |",
      "| --- | --- | --- | --- | --- |",
      ...factors.flatMap(
        ({ name, levels }) => levels.map(
          ({ value, effect, verdict }) => `| ${name} | ${String(value)} | ${number(effect.estimate)} | ${range(effect.interval)} | ${verdict} |`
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
async function main() {
  const { values: options } = parseArgs({
    options: {
      db: { type: "string", default: "sweep.sqlite" },
      seed: { type: "string", default: "1" },
      "higher-is-better": { type: "boolean", default: false },
      json: { type: "string" },
      help: { type: "boolean", short: "h" }
    }
  });
  if (options.help) {
    console.log(usage);
    return;
  }
  const seed = Number(options.seed);
  if (!Number.isSafeInteger(seed) || seed < 0) {
    console.error(
      `--seed must be a whole number of at least 0, not "${options.seed}".

${usage}`
    );
    process.exit(2);
  }
  const db = resolve(options.db);
  const higherIsBetter = options["higher-is-better"];
  const sweep = read(db);
  const { rows, notes } = compare(db, sweep, seed, higherIsBetter);
  const effects = fitEffects(sweep);
  console.log(markdown(rows));
  if (effects.kind === "fitted") {
    console.log(`
${effectsMarkdown(effects.branches)}`);
  }
  const allNotes = effects.kind === "unfit" ? [...notes, effects.reason] : notes;
  for (const note of allNotes) console.log(`
${note}`);
  if (options.json !== void 0) {
    const fitted = effects.kind === "fitted" ? { mainEffects: effects.branches } : {};
    await atomicWrite(
      options.json,
      `${JSON.stringify({ db, higherIsBetter, design: sweep.meta.design, rows, ...fitted, notes: allNotes }, null, 2)}
`,
      { clock: globalThis }
    );
  }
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
