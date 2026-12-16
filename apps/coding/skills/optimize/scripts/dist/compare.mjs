import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  Holm,
  IidBootstrap,
  Linear,
  PairedPermutation,
  PercentileInterval,
  atomicWrite,
  mean
} from "./chunks/chunk-BB3YOAUA.mjs";
import {
  defaultRng,
  label,
  readMeta,
  readResponses
} from "./chunks/chunk-A4EB3VJZ.mjs";
import {
  MissingError,
  open
} from "./chunks/chunk-6LSHVSGL.mjs";
import "./chunks/chunk-JO3HUCP3.mjs";

// scripts/compare.ts
import { resolve } from "node:path";
import { parseArgs } from "node:util";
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

  --db PATH            the sweep's SQLite file (default sweep.sqlite)
  --seed N             seeds the bootstrap and the permutations (default 1)
  --higher-is-better   a larger response is better (default: lower)
  --json PATH          also write the rows as JSON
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
function compare(db, seed, higherIsBetter) {
  using database = openSweep(db);
  const meta = readMeta(database);
  if (meta === void 0) {
    throw new RefusedError(`${db} holds no sweep yet.`);
  }
  const responses = readResponses(database);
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
  const { rows, notes } = compare(db, seed, higherIsBetter);
  console.log(markdown(rows));
  for (const note of notes) console.log(`
${note}`);
  if (options.json !== void 0) {
    await atomicWrite(
      options.json,
      `${JSON.stringify({ db, higherIsBetter, rows, notes }, null, 2)}
`,
      { clock: globalThis }
    );
  }
}
try {
  await main();
} catch (error) {
  if (!(error instanceof RefusedError)) throw error;
  console.error(error.message);
  process.exit(1);
}
