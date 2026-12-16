import type { EngineInterface, Register, SessionRateLimit } from 'claude-code';

// The status line that Open Island's open-island-statusline script drew, with its order and
// names: the model, the context use, then each rate-limit window, floored.
const WINDOWS = [
  { kind: 'seven_day', name: 'week' },
  { kind: 'five_hour', name: '5h' },
] as const;

// Open Island's notch panel reads the rate-limit windows from this file, which its
// status line script wrote in the shape of the status line input's `rate_limits`.
const OPEN_ISLAND_RATE_LIMITS = '/tmp/open-island-rl.json';

function formatLine(
  model: string,
  percent: number | undefined,
  rateLimits: readonly SessionRateLimit[],
): string {
  const windows = WINDOWS.flatMap(({ kind, name }) => {
    const limit = rateLimits.find((window) => window.kind === kind);
    return limit === undefined
      ? []
      : [` · ${name} ${Math.floor(limit.percentUsed)}%`];
  });
  return `[${model}] ${percent ?? 0}% context${windows.join('')}`;
}

function rateLimitsFile(rateLimits: readonly SessionRateLimit[]): string {
  return JSON.stringify(
    Object.fromEntries(
      rateLimits.map(({ kind, percentUsed, resetsAt }) => [
        kind,
        {
          used_percentage: percentUsed,
          ...(resetsAt === undefined
            ? {}
            : { resets_at: Date.parse(resetsAt) / 1000 }),
        },
      ]),
    ),
  );
}

// Writes ~/.claude/context-meter/<session id>.json, which apps/coding/mods/e2e.py reads to
// prove a rollover. The config folder is the one above the transcript's projects/ folder,
// as apps/coding/mods/hooks/rollover.ts derives it (a copy: docs/copied-code.md C19).
async function writeMeter(
  $: EngineInterface,
  percent: number | undefined,
): Promise<void> {
  const [sessionId, { transcriptPath }] = await Promise.all([
    $.session.id(),
    $.session.info(),
  ]);
  const configRoot = transcriptPath.replace(/\/projects\/.*$/, '');
  await $.fs.write(
    `${configRoot}/context-meter/${sessionId}.json`,
    JSON.stringify({ usedPercentage: percent ?? null }),
  );
}

// The model's display name, kept in `names` by the model's id: the engine gives it only
// with a context breakdown, so the mod asks for one when the session's model changes.
async function modelName(
  $: EngineInterface,
  names: Map<string, string>,
): Promise<string> {
  const model = await $.session.model();
  const known = names.get(model);
  if (known !== undefined) return known;
  const { context } = await $.session.usage({ breakdown: 'summary' });
  const name = context.breakdown?.modelLabel ?? model;
  names.set(model, name);
  return name;
}

export const register: Register = (on) => {
  const names = new Map<string, string>();

  on('ui.render', { component: 'StatusLine' }, async ($, e, next) => {
    const [model, { context, rateLimits }] = await Promise.all([
      modelName($, names),
      $.session.usage(),
    ]);
    return next({
      ...e,
      props: {
        ...e.props,
        text: formatLine(model, context.percent, rateLimits),
      },
    });
  });

  on('session.measure', async ($, e, next) => {
    const measured = await next(e);
    $.ui.invalidate('ui.render');
    await Promise.all([
      e.changed.includes('context')
        ? writeMeter($, e.context.percent)
        : undefined,
      e.changed.includes('rateLimits') && e.rateLimits.length > 0
        ? $.fs.write(OPEN_ISLAND_RATE_LIMITS, rateLimitsFile(e.rateLimits))
        : undefined,
    ]);
    return measured;
  });
};
