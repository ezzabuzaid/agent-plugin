// Checks the catalog against the surface snapshot, so an entry that names a
// missing API or a row that cannot be probed fails before any refresh runs.
// The `catalog:check` target runs it on the committed catalog.
//
//   node check-catalog.mjs [--catalog <dir>] [--surface <path>]
//
// Exit 0: every check passes. Exit 1: problems, on stderr under the check that
// found them. Exit 2: a read or an import failed, or an entry's shape stopped
// a check; reason on stderr.
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

import {
  memberOf,
  parseSpec,
  pinnedSpecs,
  readCatalog,
} from './scripts/src/catalog.mjs';

const skill = import.meta.dirname;
const VERSION = /^v(\d+)\.(\d+)\.(\d+)$/;
const LINT_STATES = ['on', 'failed', 'off', 'unmeasured'];
const versioned = (spec) =>
  typeof spec === 'string' && Boolean(parseSpec(spec)?.version);
const isText = (value) => typeof value === 'string' && value.trim() !== '';

const newer = (a, b) => {
  const [x, y] = [
    a.match(VERSION).slice(1).map(Number),
    b.match(VERSION).slice(1).map(Number),
  ];
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
};

const lintRows = (entries) =>
  entries.flatMap(({ id, entry }) =>
    Object.entries(entry.lint ?? {}).map(([name, row]) => ({
      id,
      entry,
      row,
      where: `${id} lint ${name}`,
    })),
  );

// The `<package>@<version>` pins of an entry, as the probe installs them.
const pinsOf = (entry) =>
  Object.values(pinnedSpecs(entry))
    .flat()
    .flatMap((spec) => {
      const parsed = parseSpec(spec ?? '');
      return parsed?.version
        ? [{ name: parsed.name, version: parsed.version }]
        : [];
    });

const rowsOf = (entry) =>
  [
    ...Object.values(entry.replaces ?? {}),
    ...Object.values(entry.commands ?? {}),
    entry.idioms ?? {},
    entry.spellings ?? {},
    entry.features ?? {},
  ].flatMap((rows) => Object.keys(rows));

const featureRows = (entries) =>
  entries.flatMap(({ id, entry }) =>
    Object.entries(entry.features ?? {}).map(([key, row]) => ({
      api: `cli:${memberOf(key)}`,
      row,
      where: `${id} features ${key}`,
    })),
  );

const spellingRows = (entries) =>
  entries.flatMap(({ id, entry }) =>
    Object.entries(entry.spellings ?? {}).map(([key, row]) => ({
      id,
      spelling: memberOf(key),
      row,
      where: `${id} spellings ${key}`,
    })),
  );

// Each check takes the catalog and returns its problems.
const checks = {
  'the catalog has entries': ({ entries }) =>
    entries.length > 0 ? [] : ['catalog/ holds no entry modules'],

  'every entry names APIs the surface has and a review no newer than the surface':
    ({ entries, surface }) =>
      entries.flatMap(({ id, entry }) => [
        ...(Array.isArray(entry.apis) && entry.apis.length > 0
          ? []
          : [`${id}: no apis`]),
        ...(entry.apis ?? [])
          .filter((api) => !(api in surface.apis))
          .map((api) => `${id}: ${api} is not in surface.json`),
        ...(VERSION.test(entry.reviewedAt ?? '')
          ? newer(entry.reviewedAt, surface.node) > 0
            ? [
                `${id}: reviewedAt ${entry.reviewedAt} is newer than the surface ${surface.node}`,
              ]
            : []
          : [`${id}: reviewedAt ${entry.reviewedAt} is not a release`]),
      ]),

  'no entry recommends an API Node itself deprecated or marked legacy': ({
    entries,
    surface,
  }) =>
    entries.flatMap(({ id, entry }) =>
      (entry.apis ?? [])
        .filter((api) => [0, 3].includes(surface.apis[api]?.stability))
        .map(
          (api) => `${id}: ${api} has stability ${surface.apis[api].stability}`,
        ),
    ),

  'every entry claims at least one replacement a probe can check': ({
    entries,
  }) =>
    entries
      .filter(({ entry }) => rowsOf(entry).length === 0)
      .map(({ id }) => id),

  'every commands key is <package>@<version>': ({ entries }) =>
    entries.flatMap(({ id, entry }) =>
      Object.keys(entry.commands ?? {})
        .filter((spec) => !versioned(spec) || parseSpec(spec)?.subpath)
        .map((spec) => `${id} commands ${spec}`),
    ),

  'the catalog names one version of each package': ({ entries }) =>
    [
      ...Map.groupBy(
        entries.flatMap(({ id, entry }) =>
          pinsOf(entry).map((pin) => ({ id, ...pin })),
        ),
        ({ name }) => name,
      ),
    ]
      .filter(([, pins]) => new Set(pins.map((pin) => pin.version)).size > 1)
      .map(([name, pins]) => {
        const uses = new Set(pins.map((pin) => `${pin.version} in ${pin.id}`));
        return `${name}: ${[...uses].join(', ')}`;
      }),

  'every feature carries on() and off(), says its effect, and is neither a gap nor an improvement':
    ({ entries }) =>
      featureRows(entries).flatMap(({ where, row }) => [
        ...['on', 'off']
          .filter((side) => typeof row[side] !== 'function')
          .map((side) => `${where}: no ${side}()`),
        ...(isText(row.effect)
          ? []
          : [`${where}: effect does not say what the feature changes`]),
        ...['gap', 'improves']
          .filter((claim) => claim in row)
          .map((claim) => `${where}: a feature has no ${claim}`),
      ]),

  'every feature is a flag or variable the surface has': ({
    entries,
    surface,
  }) =>
    featureRows(entries)
      .filter(({ api }) => !(api in surface.apis))
      .map(({ api, where }) => `${where}: ${api} is not in surface.json`),

  'every spelling says what to write now, in words or null when nothing takes its place, and the same in each of its rows':
    ({ entries }) => [
      ...spellingRows(entries)
        .filter(({ row }) => row.now !== null && !isText(row.now))
        .map(({ where }) => `${where}: now is not a text or null`),
      ...[
        ...Map.groupBy(
          spellingRows(entries),
          ({ id, spelling }) => `${id} spellings ${spelling}`,
        ),
      ]
        .filter(([, rows]) => new Set(rows.map(({ row }) => row.now)).size > 1)
        .map(([where]) => `${where}: its rows say different things in now`),
    ],

  'every spelling is in one entry': ({ entries }) =>
    [...Map.groupBy(spellingRows(entries), ({ spelling }) => spelling)]
      .map(([spelling, rows]) => ({
        spelling,
        ids: [...new Set(rows.map(({ id }) => id))],
      }))
      .filter(({ ids }) => ids.length > 1)
      .map(({ spelling, ids }) => `${spelling}: ${ids.join(', ')}`),

  'every replaced member, idiom, command and spelling carries both sides of its probe, every gap says what is missing, every improvement what Node does better, and no row is both':
    ({ entries }) =>
      entries
        .flatMap(({ id, entry }) => [
          ...Object.entries(entry.replaces ?? {}).flatMap(([spec, members]) => [
            ...(versioned(spec)
              ? []
              : [
                  {
                    where: `${id} ${spec}`,
                    problem: 'is not <package>@<version>[/<subpath>]',
                  },
                ]),
            ...Object.entries(members).map(([key, row]) =>
              /^[\w$]+$/.test(memberOf(key))
                ? { where: `${id} ${spec} ${key}`, row, side: 'package' }
                : {
                    where: `${id} ${spec} ${key}`,
                    problem: 'is not <member> or <member>: <case>',
                  },
            ),
          ]),
          ...Object.entries(entry.idioms ?? {}).map(([name, row]) => ({
            where: `${id} idioms ${name}`,
            row,
            side: 'idiom',
          })),
          ...Object.entries(entry.commands ?? {}).flatMap(([spec, members]) =>
            Object.entries(members).map(([key, row]) => ({
              where: `${id} commands ${spec} ${key}`,
              row,
              side: 'package',
            })),
          ),
          ...Object.entries(entry.spellings ?? {}).map(([key, row]) => ({
            where: `${id} spellings ${key}`,
            row,
            side: 'old',
          })),
        ])
        .flatMap((item) => {
          if ('problem' in item) return [`${item.where} ${item.problem}`];
          const { where, row, side } = item;
          return [
            ...(typeof row.native === 'function'
              ? []
              : [`${where}: no native()`]),
            ...(typeof row[side] === 'function'
              ? []
              : [`${where}: no ${side}()`]),
            ...('gap' in row && !isText(row.gap)
              ? [`${where}: gap does not say what is missing`]
              : []),
            ...('improves' in row && !isText(row.improves)
              ? [`${where}: improves does not say what Node does better`]
              : []),
            ...('gap' in row && 'improves' in row
              ? [
                  `${where}: is a gap and an improvement; it is one or the other`,
                ]
              : []),
          ];
        }),

  'every idiom seed finds the idiom it describes and not the native code that replaces it':
    ({ entries }) =>
      entries.flatMap(({ id, entry }) =>
        Object.entries(entry.idioms ?? {})
          .filter(([, row]) => 'seed' in row)
          .flatMap(([name, row]) => {
            let seed;
            try {
              seed = new RegExp(row.seed);
            } catch (error) {
              return [
                `${id} ${name}: seed does not compile (${error.message})`,
              ];
            }
            return [
              ...(seed.test(String(row.idiom))
                ? []
                : [`${id} ${name}: seed does not match its idiom()`]),
              ...(seed.test(String(row.native))
                ? [`${id} ${name}: seed also matches its native()`]
                : []),
            ];
          }),
      ),

  'flags and env an entry needs are CLI flags and string variables': ({
    entries,
  }) =>
    entries.flatMap(({ id, entry }) => [
      ...(entry.flags ?? [])
        .filter((flag) => !/^--[\w-]+(?:=.*)?$/.test(flag))
        .map((flag) => `${id}: flag ${flag}`),
      ...Object.entries(entry.env ?? {})
        .filter(
          ([name, value]) =>
            !/^[A-Z_][A-Z0-9_]*$/.test(name) || typeof value !== 'string',
        )
        .map(([name]) => `${id}: env ${name}`),
    ]),

  'every lint row names the eslint and plugin versions, the rule, and code the rule reports':
    ({ entries }) =>
      lintRows(entries).flatMap(({ where, row }) => [
        ...(/^\d+\.\d+\.\d+$/.test(row.eslint ?? '')
          ? []
          : [`${where}: eslint is not a version`]),
        ...(versioned(row.plugin)
          ? []
          : [`${where}: plugin is not <package>@<version>`]),
        ...(/^(?:@[^/]+|[^@/][^/]*)\/.+$/.test(row.rule ?? '')
          ? []
          : [`${where}: rule is not <plugin>/<rule>`]),
        ...(isText(row.code) ? [] : [`${where}: no code`]),
      ]),

  'the file of a lint row is a name': ({ entries }) =>
    lintRows(entries)
      .filter(({ row }) => 'file' in row && !isText(row.file))
      .map(({ where }) => `${where}: file is empty or no string`),

  'the parser of a lint row is <package>@<version>[/<subpath>]': ({
    entries,
  }) =>
    lintRows(entries)
      .filter(({ row }) => 'parser' in row && !versioned(row.parser))
      .map(
        ({ where }) =>
          `${where}: parser is not <package>@<version>[/<subpath>]`,
      ),

  'the export of a lint row is a name': ({ entries }) =>
    lintRows(entries)
      .filter(({ row }) => 'export' in row && !isText(row.export))
      .map(({ where }) => `${where}: export is empty or no string`),

  'every lint row says one thing about its rule: on in a config, failed on real code, off for a reason, or unmeasured':
    ({ entries, configs }) =>
      lintRows(entries).flatMap(({ where, row }) => {
        const states = LINT_STATES.filter((state) => state in row);
        const [state, ...more] = states;
        if (state === undefined || more.length > 0)
          return [
            `${where}: has ${states.length} of ${LINT_STATES.join(', ')}`,
          ];
        return [
          ...(isText(row[state]) ? [] : [`${where}: ${state} says nothing`]),
          ...(state === 'on' && !(row.on in configs)
            ? [`${where}: on names ${row.on}, not a config`]
            : []),
        ];
      }),

  'every lint row names one subject: an idiom of its entry, a package its entry replaces or runs as a command, or a deprecated or legacy API':
    ({ entries, surface }) =>
      lintRows(entries).flatMap(({ where, entry, row }) => {
        const kinds = ['idiom', 'dependency', 'api'].filter(
          (kind) => kind in row,
        );
        const [kind, ...more] = kinds;
        if (kind === undefined || more.length > 0)
          return [`${where}: names ${kinds.length} of idiom, dependency, api`];
        const known = {
          idiom: () =>
            Object.keys(entry.idioms ?? {})
              .filter((key) => !key.includes(': '))
              .includes(row.idiom),
          dependency: () => {
            const { replaces, commands } = pinnedSpecs(entry);
            return [...replaces, ...commands].some(
              (spec) => parseSpec(spec)?.name === row.dependency,
            );
          },
          api: () => [0, 3].includes(surface.apis[row.api]?.stability),
        };
        return known[kind]()
          ? []
          : [`${where}: ${kind} ${row[kind]} is not one`];
      }),

  'a rule has the same state in every row that names it': ({ entries }) => {
    const said = lintRows(entries).map(({ row }) => ({
      rule: row.rule,
      states: LINT_STATES.filter((state) => state in row).map(
        (state) => `${state}: ${row[state]}`,
      ),
    }));
    return [...Map.groupBy(said, ({ rule }) => rule)]
      .map(([rule, rows]) => ({
        rule,
        states: [...new Set(rows.flatMap(({ states }) => states))],
      }))
      .filter(({ states }) => states.length > 1)
      .map(({ rule, states }) => `${rule}: ${states.join(' | ')}`);
  },
};

async function main() {
  const { values } = parseArgs({
    options: {
      catalog: { type: 'string', default: join(skill, 'catalog') },
      surface: { type: 'string', default: join(skill, 'surface.json') },
    },
  });
  const { default: configs } = await import(
    pathToFileURL(resolve(values.catalog, 'support', 'lint-configs.mjs')).href
  );
  const catalog = {
    configs,
    surface: JSON.parse(await readFile(values.surface, 'utf8')),
    entries: await readCatalog(values.catalog),
  };
  let exitCode = 0;
  for (const [title, check] of Object.entries(checks)) {
    const problems = check(catalog);
    if (problems.length === 0) continue;
    exitCode = 1;
    process.stderr.write(`${[title, ...problems].join('\n  ')}\n`);
  }
  return exitCode;
}

try {
  process.exitCode = await main();
} catch (error) {
  process.stderr.write(`check-catalog: ${error.message}\n`);
  process.exitCode = 2;
}
