import type {
  On,
  SessionContextBreakdown,
  SessionRateLimit,
} from 'claude-code';
import { type Engine, describe, expect, test } from 'claude-code/testing';

const CONFIG_ROOT = '/Users/ezz/.claude';

type Session = {
  id: string;
  model: string;
  modelLabel?: string;
  percent?: number;
  rateLimits: SessionRateLimit[];
  files: Map<string, string>;
};

function newSession(overrides: Partial<Session> = {}): Session {
  return {
    id: 'session-1',
    model: 'claude-opus-5-5',
    modelLabel: 'Opus 5.5',
    rateLimits: [],
    files: new Map(),
    ...overrides,
  };
}

// The /context breakdown, empty but for the model and its display name.
function emptyBreakdown(
  model: string,
  modelLabel: string,
): SessionContextBreakdown {
  return {
    categories: [],
    totalTokens: 0,
    maxTokens: 1_000_000,
    rawMaxTokens: 1_000_000,
    autocompactSource: 'model-default',
    percentage: 0,
    gridRows: [],
    model,
    modelLabel,
    memoryFiles: [],
    mcpTools: [],
    agents: [],
    isAutoCompactEnabled: true,
    apiUsage: null,
  };
}

// What the engine answers beneath the plugin. The ui.render stub draws the text the
// mod passes on, as the engine draws a status line command's output.
function engineBeneath(on: On, session: Session): void {
  on('session.model', () => ({ value: session.model }));
  on('session.id', () => ({ value: session.id }));
  on('session.info', () => ({
    value: {
      transcriptPath: `${CONFIG_ROOT}/projects/-repo/${session.id}.jsonl`,
    },
  }));
  on('session.usage', (_, e) => ({
    value: {
      startedAt: 0,
      context: {
        window: 1_000_000,
        ...(session.percent === undefined
          ? {}
          : { tokens: session.percent * 10_000, percent: session.percent }),
        ...(e.breakdown === undefined || session.modelLabel === undefined
          ? {}
          : { breakdown: emptyBreakdown(session.model, session.modelLabel) }),
      },
      rateLimits: session.rateLimits,
    },
  }));
  on('fs.write', (_, e) => {
    session.files.set(e.path, e.text);
    return { value: undefined };
  });
  on('session.measure', (_, e) => ({ changed: e.changed }));
  on('ui.render', { component: 'StatusLine' }, (_, e) => ({
    type: 'Text',
    props: {},
    children: [e.props.text ?? ''],
  }));
}

// What the engine passes to the StatusLine site when no settings command prints a line.
const STATUS_LINE = {
  component: 'StatusLine',
  props: {
    text: null,
    isManaged: false,
    isWorking: false,
    maxRows: 5,
    columns: 120,
  },
} as const;

async function statusLine($: Engine): Promise<string | undefined> {
  const ui = await $.ui.mount({
    ...STATUS_LINE,
    plugin: 'personal',
    surface: 'terminal',
  });
  const drawn = await ui.find({ type: 'Text' });
  await ui.unmount();
  return drawn?.children.join('');
}

async function measure(
  $: Engine,
  session: Session,
  changed: ('context' | 'rateLimits' | 'cost')[],
) {
  await $.session.measure({
    context: {
      window: 1_000_000,
      ...(session.percent === undefined ? {} : { percent: session.percent }),
    },
    rateLimits: session.rateLimits,
    changed,
  });
}

describe('the status line', () => {
  test('shows the model, the context use and each rate-limit window floored, week first', async ($, on) => {
    const session = newSession({
      percent: 42,
      rateLimits: [
        { kind: 'five_hour', percentUsed: 12.7 },
        { kind: 'seven_day', percentUsed: 65.4 },
      ],
    });
    engineBeneath(on, session);

    expect(await statusLine($)).toBe(
      '[Opus 5.5] 42% context · week 65% · 5h 12%',
    );
  });

  test('before the first response reads 0% context and no windows', async ($, on) => {
    const session = newSession();
    engineBeneath(on, session);

    expect(await statusLine($)).toBe('[Opus 5.5] 0% context');
  });

  test('names a model the engine has no name for by its id', async ($, on) => {
    const session = newSession({ model: 'claude-next', percent: 3 });
    delete session.modelLabel;
    engineBeneath(on, session);

    expect(await statusLine($)).toBe('[claude-next] 3% context');
  });
});

describe('a measurement', () => {
  test('redraws the status line with the new context use', async ($, on) => {
    const session = newSession({ percent: 10 });
    engineBeneath(on, session);
    const ui = await $.ui.mount({
      ...STATUS_LINE,
      plugin: 'personal',
      surface: 'terminal',
    });
    try {
      session.percent = 55;
      await measure($, session, ['context']);

      expect((await ui.find({ type: 'Text' }))?.children.join('')).toBe(
        '[Opus 5.5] 55% context',
      );
    } finally {
      await ui.unmount();
    }
  });

  test('of the context writes its use to the session context-meter file', async ($, on) => {
    const session = newSession({ id: 'abc', percent: 93 });
    engineBeneath(on, session);

    await measure($, session, ['context']);

    expect(
      JSON.parse(
        session.files.get(`${CONFIG_ROOT}/context-meter/abc.json`) ?? 'null',
      ),
    ).toEqual({ usedPercentage: 93 });
  });

  test('of the rate limits writes them for Open Island in the status line input shape', async ($, on) => {
    const session = newSession({
      rateLimits: [
        {
          kind: 'seven_day',
          percentUsed: 65,
          resetsAt: '2026-12-20T08:00:00.000Z',
        },
        { kind: 'five_hour', percentUsed: 12.5 },
      ],
    });
    engineBeneath(on, session);

    await measure($, session, ['rateLimits']);

    expect(
      JSON.parse(session.files.get('/tmp/open-island-rl.json') ?? 'null'),
    ).toEqual({
      seven_day: { used_percentage: 65, resets_at: 1797753600 },
      five_hour: { used_percentage: 12.5 },
    });
  });

  test('of the cost alone writes no file', async ($, on) => {
    const session = newSession({ percent: 50 });
    engineBeneath(on, session);

    await measure($, session, ['cost']);

    expect([...session.files.keys()]).toEqual([]);
  });
});
