import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);
import {
  SearchSpace,
  SearchSpaceError,
  branches,
  nth,
  quoted
} from "./chunks/chunk-3F5APJQF.mjs";
import {
  RefusedError,
  compareQuality,
  decisionsMarkdown,
  number,
  probability,
  range,
  reportPage,
  restricted,
  verdictsMarkdown
} from "./chunks/chunk-XFQ3PIA4.mjs";
import {
  atomicWrite
} from "./chunks/chunk-6UWLNWOV.mjs";
import {
  StaleSweepError,
  caseIds,
  defaultRng,
  devCases,
  insertTestRead,
  label,
  readMeta,
  readQualityResponses,
  readResponses,
  readTestRead
} from "./chunks/chunk-PEPZWU6E.mjs";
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
} from "./chunks/chunk-2MJB5N7L.mjs";
import "./chunks/chunk-TBPU2GFV.mjs";
import "./chunks/chunk-JO3HUCP3.mjs";

// scripts/compare.ts
import { basename, dirname, extname, join, resolve } from "node:path";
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
    const held2 = new Set(runs.map(({ values: values2 }) => values2.get(slot.name)));
    const values = slot.kind === "levels" ? slot.values.filter((value) => held2.has(value)) : [...held2].filter((value) => typeof value === "number").sort((a, b) => a - b);
    return [{ name: slot.name, values }];
  });
  const constant = coded.filter(({ values }) => values.length < 2);
  if (constant.length > 0)
    throw new SearchSpaceError(`The runs of the branch ${JSON.stringify(branch)} hold one value of ${quoted(constant.map(({ name }) => name))}, so their effects cannot be separated from the mean; run at least two values of each factor.`);
  const factorOf = coded.flatMap(({ name, values }) => values.slice(1).map(() => name));
  const x = runs.map(({ values: row }) => [
    1,
    ...coded.flatMap(({ name, values }) => {
      const held2 = row.get(name);
      const at = values.findIndex((value) => value === held2);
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
      effect: estimate(nth(fit.coefficients, first + at), nth(fit.standardErrors, first + at))
    }));
    const sum = columns.reduce((total, at) => total + nth(fit.coefficients, at), 0);
    const variance = columns.reduce((total, row) => total + columns.reduce((inner, at) => inner + nth(nth(fit.covariance, row), at), 0), 0);
    return {
      name,
      levels: [
        ...levels,
        {
          value: nth(values, reference),
          effect: estimate(-sum, Math.sqrt(variance))
        }
      ]
    };
  });
  return {
    branch,
    mean: estimate(nth(fit.coefficients, 0), nth(fit.standardErrors, 0)),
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
        ...new Set(error.dependentColumns.map((column) => nth(factorOf, column - 1)))
      ];
      throw new SearchSpaceError(`The runs of the branch ${JSON.stringify(branch)} cannot separate the effects of ${quoted(aliased)} from the effects of the factors declared before them; run a design that varies them independently, such as screening.`, { cause: error });
    }
    const parameters = nth(x, 0).length;
    if (error instanceof RangeError && x.length <= parameters)
      throw new RangeError(x.length === parameters ? `The ${x.length} runs of the branch ${JSON.stringify(branch)} estimate its ${parameters} parameters exactly and leave no residual degrees of freedom; replicate the design to estimate the standard errors.` : `The ${x.length} runs of the branch ${JSON.stringify(branch)} are fewer than its ${parameters} parameters; run at least ${parameters} configurations, such as a screening design, and replicate the design to estimate the standard errors.`, { cause: error });
    throw error;
  }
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
function extrapolated(value, neighbour, ran, factor) {
  const positive = ran.every((other) => other > 0);
  const next = positive ? value * (value / neighbour) : value + (value - neighbour);
  const whole = factor !== void 0 && isRange(factor) ? factor.type === "int" : ran.every(Number.isInteger);
  if (!whole) return next;
  const rounded = Math.round(next);
  const moved = rounded === value ? value + Math.sign(value - neighbour) : rounded;
  return positive && moved < 1 ? void 0 : moved;
}
function nextValue(value, side, ran, factor) {
  const beyond = (other) => side === "largest" ? other > value : other < value;
  if (factor !== void 0 && !isRange(factor)) {
    const [unrun] = factor.map((level) => level.value).filter(
      (other) => typeof other === "number" && beyond(other) && !ran.includes(other)
    ).toSorted((a, b) => Math.abs(a - value) - Math.abs(b - value));
    if (unrun !== void 0) return { next: unrun, declared: "unrun level" };
  }
  const neighbour = side === "largest" ? ran.at(-2) : ran[1];
  const next = extrapolated(value, neighbour ?? value, ran, factor);
  if (next === void 0) return { declared: "none" };
  const inRange = factor !== void 0 && isRange(factor) && next >= factor.low && next <= factor.high;
  return { next, declared: inRange ? "in range" : "outside" };
}
function edges(factors, ran, best) {
  return Object.entries(best.values).flatMap(([name, value]) => {
    if (typeof value !== "number") return [];
    const taken = ran.flatMap(
      (values) => name in values ? [values[name]] : []
    );
    const numbers = taken.filter((one) => typeof one === "number");
    if (numbers.length !== taken.length) return [];
    const sorted = [...new Set(numbers)].toSorted((a, b) => a - b);
    if (sorted.length < 2) return [];
    let side;
    if (value === sorted[0]) {
      side = "smallest";
    } else if (value === sorted.at(-1)) {
      side = "largest";
    } else {
      return [];
    }
    return [
      {
        factor: name,
        configuration: best.label,
        value,
        side,
        ...nextValue(value, side, sorted, declaration(factors, name))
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
function chosen({
  ranked: [winner, ...others]
}) {
  return [winner, ...others.slice(0, 1)];
}
function labels(comparison) {
  const [winner, ...others] = chosen(comparison);
  return [winner.log.info.label, ...others.map(({ log }) => log.info.label)];
}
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
  const named = runnerUp === void 0 ? winner : `${winner} and ${runnerUp}`;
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
  const html = `${report}.html`;
  const markdownPage = `${report}.md`;
  await atomicWrite(html, page.html, { clock: globalThis });
  await atomicWrite(markdownPage, page.markdown, { clock: globalThis });
  console.log(decisionsMarkdown(compared, meta));
  console.log(`
${verdictsMarkdown(compared)}`);
  for (const note of notes) console.log(`
${note}`);
  for (const edge of edged) console.log(`
${edgeLine(edge)}`);
  console.log(`
report: ${html} and ${markdownPage}`);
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
          report: { html, markdown: markdownPage }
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
      responses.filter(({ configuration }) => scored.has(configuration)),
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
      options.report ?? join(dirname(db), `${basename(db, extname(db))}-report`)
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
