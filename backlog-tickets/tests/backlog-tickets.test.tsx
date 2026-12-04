import { expect, test } from 'claude-code/testing';

const TICKET = {
  id: 7194,
  title: 'claude-pool: #forward and #askProfile repeat the upstream send',
  description: 'Mirror every fix in both methods.',
  kind: 'debt',
  workType: 'internal',
  status: 'open',
  readiness: 'waiting',
  repositoryName: 'agent-plugin',
  conditions: [
    {
      kind: 'until',
      state: 'not-met',
      text: 'a third upstream call in claude-pool',
    },
  ],
};
const HREF = 'https://agent-backlog.invalid/7194';

const reply = (text: string, requestId = 'reply-1') =>
  ({
    plugin: 'backlog-tickets',
    component: 'AssistantMessage',
    requestId,
    surface: 'terminal',
    props: { text, isFirstOfReply: true },
  }) as const;

const pane = {
  plugin: 'backlog-tickets',
  component: 'Pane',
  requestId: 'backlog-ticket',
  surface: 'terminal',
  props: {
    title: '#7194',
    isFocused: false,
    bodyColumns: 60,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 30 },
    view: {},
  },
} as const;

const band = {
  plugin: 'backlog-tickets',
  component: 'AbovePrompt',
  surface: 'terminal',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 3,
    bodyColumns: 120,
    scroll: { offset: 0, bodyRows: 3 },
    view: {},
  },
} as const;

/** `/ticket-view` as the person types it bare at the terminal. */
const typed = {
  command: 'ticket-view',
  args: '',
  origin: { kind: 'composer' },
  presentation: { isFullscreen: false, columns: 120 },
} as const;

/** agent-backlog as the engine's process answers it: `show` knows ticket 7194 alone. */
const backlog = (argv: readonly string[]) => {
  const [, command, id] = argv;
  const ran = { isStdoutTruncated: false, isStderrTruncated: false };
  if (command === 'show' && id === '7194')
    return { ...ran, exitCode: 0, stdout: JSON.stringify(TICKET), stderr: '' };
  return { ...ran, exitCode: 1, stdout: '', stderr: `no such ticket #${id}` };
};

test('in the pane view, a reply links each #number and a click shows the ticket beside the chat', async ($, on) => {
  on('process.run', (_, e) => ({ value: backlog(e.argv) }));
  on('command.register', () => ({ value: { command: 'ticket-view' } }));
  on('store.get', () => ({ value: 'pane' }));
  on('ui.open', () => ({ value: { isPlaced: true } }));
  on('session.start', (_, e) => ({ cwd: e.cwd }));
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true });

  const ui = await $.ui.mount(
    reply('Filed as #7194; GitHub PR #123 is unrelated.'),
  );
  expect((await ui.find({ type: 'Markdown' }))?.props.text).toBe(
    `Filed as [#7194](${HREF}); GitHub PR [#123](https://agent-backlog.invalid/123) is unrelated.`,
  );

  await ui.press({ key: 'tickets', link: { href: HREF } });
  const shown = await $.ui.mount(pane);
  expect(
    (await shown.find({ type: 'Text', text: /#7194 claude-pool/ }))?.text,
  ).toBe(`#7194 ${TICKET.title}`);
  expect((await shown.find({ type: 'Text', text: /waits:/ }))?.text).toBe(
    'waits: until a third upstream call in claude-pool',
  );
  await shown.unmount();
  await ui.unmount();
});

test('in the inline view, a click opens the card under that reply and a second click folds it', async ($, on) => {
  on('process.run', (_, e) => ({ value: backlog(e.argv) }));
  on('command.register', () => ({ value: { command: 'ticket-view' } }));
  on('store.get', () => ({ value: 'inline' }));
  on('session.start', (_, e) => ({ cwd: e.cwd }));
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true });

  const ui = await $.ui.mount(reply('See #7194.'));
  await ui.press({ key: 'tickets', link: { href: HREF } });
  expect(
    (await ui.find({ type: 'Text', text: /#7194 claude-pool/ }))?.text,
  ).toBe(`#7194 ${TICKET.title}`);
  const other = await $.ui.mount(reply('Also #7194.', 'reply-2'));
  expect(
    await other.find({ type: 'Text', text: /#7194 claude-pool/ }),
  ).toBeUndefined();

  await ui.press({ key: 'tickets', link: { href: HREF } });
  expect(
    await ui.find({ type: 'Text', text: /#7194 claude-pool/ }),
  ).toBeUndefined();
  await other.unmount();
  await ui.unmount();
});

test('in the band view, a click shows one line above the prompt and Dismiss clears it', async ($, on) => {
  on('process.run', (_, e) => ({ value: backlog(e.argv) }));
  on('command.register', () => ({ value: { command: 'ticket-view' } }));
  on('store.get', () => ({ value: 'band' }));
  on('session.start', (_, e) => ({ cwd: e.cwd }));
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true });

  const ui = await $.ui.mount(reply('See #7194.'));
  await ui.press({ key: 'tickets', link: { href: HREF } });
  const row = await $.ui.mount(band);
  expect((await row.find({ type: 'Text', text: /#7194/ }))?.text).toBe(
    `#7194 · open · waiting · ${TICKET.title} `,
  );

  await row.press({ key: 'dismiss-ticket' });
  expect(await row.find({ type: 'Text', text: /#7194/ })).toBeUndefined();
  await row.unmount();
  await ui.unmount();
});

test('a ticket id inside code is not linked', async ($, on) => {
  on('process.run', (_, e) => ({ value: backlog(e.argv) }));
  on('command.register', () => ({ value: { command: 'ticket-view' } }));
  on('session.start', (_, e) => ({ cwd: e.cwd }));
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e);
    return <Text>engine</Text>;
  });
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true });

  const ui = await $.ui.mount(
    reply('Run `agent-backlog show #7194`:\n```\n#7194\n```'),
  );
  expect(await ui.find({ type: 'Markdown' })).toBeUndefined();
  expect((await ui.find({ type: 'Text', text: /engine/ }))?.text).toBe(
    'engine',
  );
  await ui.unmount();
});

test("a number that is no ticket opens the view with agent-backlog's answer", async ($, on) => {
  on('process.run', (_, e) => ({ value: backlog(e.argv) }));
  on('command.register', () => ({ value: { command: 'ticket-view' } }));
  on('store.get', () => ({ value: 'pane' }));
  on('ui.open', () => ({ value: { isPlaced: true } }));
  on('session.start', (_, e) => ({ cwd: e.cwd }));
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true });

  const ui = await $.ui.mount(reply('PR #123 is not a ticket.'));
  await ui.press({
    key: 'tickets',
    link: { href: 'https://agent-backlog.invalid/123' },
  });
  const shown = await $.ui.mount(pane);
  expect((await shown.find({ type: 'Text', text: /#123/ }))?.text).toBe(
    '#123: no such ticket #123',
  );
  await shown.unmount();
  await ui.unmount();
});

test('a reply with no #number is drawn by the engine', async ($, on) => {
  on('process.run', (_, e) => ({ value: backlog(e.argv) }));
  on('command.register', () => ({ value: { command: 'ticket-view' } }));
  on('session.start', (_, e) => ({ cwd: e.cwd }));
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e);
    return <Text>engine</Text>;
  });
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true });

  const ui = await $.ui.mount(reply('Nothing to link here.'));
  expect(await ui.find({ type: 'Markdown' })).toBeUndefined();
  expect((await ui.find({ type: 'Text', text: /engine/ }))?.text).toBe(
    'engine',
  );
  await ui.unmount();
});

test('in the full view, a click opens the pane over the whole window, closed by Escape', async ($, on) => {
  on('process.run', (_, e) => ({ value: backlog(e.argv) }));
  on('command.register', () => ({ value: { command: 'ticket-view' } }));
  on('store.get', () => ({ value: 'full' }));
  const opened: unknown[] = [];
  on('ui.open', (_, e) => {
    opened.push(e);
    return { value: { isPlaced: true } };
  });
  on('session.start', (_, e) => ({ cwd: e.cwd }));
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true });

  const ui = await $.ui.mount(reply('See #7194.'));
  await ui.press({ key: 'tickets', link: { href: HREF } });
  expect(opened).toEqual([
    {
      id: 'backlog-ticket',
      title: '#7194',
      placement: 'full',
      closeOnEscape: true,
    },
  ]);
  await ui.unmount();
});

test('a bare /ticket-view asks with the four views as choices and stores the one chosen', async ($, on) => {
  on('command.register', () => ({ value: { command: 'ticket-view' } }));
  on('store.get', () => ({ value: 'full' }));
  const stored: unknown[] = [];
  on('store.set', (_, e) => {
    stored.push(e);
    return { value: undefined };
  });
  const asked: unknown[] = [];
  on('tool.call', { tool: 'AskUserQuestion' }, (_, e) => {
    asked.push(e.questions);
    return {
      result: {
        questions: e.questions,
        answers: { 'Where should a clicked ticket open?': 'band' },
      },
    };
  });
  on('session.start', (_, e) => ({ cwd: e.cwd }));
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true });

  const { text } = await $.command.run(typed);
  expect(asked).toEqual([
    [
      {
        question: 'Where should a clicked ticket open?',
        header: 'now: full',
        options: ['pane', 'full', 'inline', 'band'].map((label) => ({
          label,
          description: '',
        })),
        multiSelect: false,
      },
    ],
  ]);
  expect(stored).toEqual([{ key: 'view', value: 'band' }]);
  expect(text).toBe('Clicked tickets now open in: band.');
});

test('a dismissed /ticket-view dialog keeps the view', async ($, on) => {
  on('command.register', () => ({ value: { command: 'ticket-view' } }));
  on('store.get', () => ({ value: 'full' }));
  const stored: unknown[] = [];
  on('store.set', (_, e) => {
    stored.push(e);
    return { value: undefined };
  });
  on('tool.call', { tool: 'AskUserQuestion' }, () => ({ deny: 'dismissed' }));
  on('session.start', (_, e) => ({ cwd: e.cwd }));
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true });

  const { text } = await $.command.run(typed);
  expect(stored).toEqual([]);
  expect(text).toBe('Tickets open in: full.');
});

test('/ticket-view lists its values after its name in the typeahead', async ($, on) => {
  const registered: unknown[] = [];
  on('command.register', (_, e) => {
    registered.push(e);
    return { value: { command: 'ticket-view' } };
  });
  on('session.start', (_, e) => ({ cwd: e.cwd }));
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true });

  expect(registered).toEqual([
    {
      name: 'ticket-view',
      description: 'Where a clicked ticket id opens',
      argumentHint: 'pane|full|inline|band',
    },
  ]);
});

test('before any /ticket-view, a click shows the ticket in the band above the prompt', async ($, on) => {
  on('process.run', (_, e) => ({ value: backlog(e.argv) }));
  on('command.register', () => ({ value: { command: 'ticket-view' } }));
  on('store.get', () => ({ value: undefined }));
  on('session.start', (_, e) => ({ cwd: e.cwd }));
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true });

  const ui = await $.ui.mount(reply('See #7194.'));
  await ui.press({ key: 'tickets', link: { href: HREF } });
  const row = await $.ui.mount(band);
  expect((await row.find({ type: 'Text', text: /#7194/ }))?.text).toBe(
    `#7194 · open · waiting · ${TICKET.title} `,
  );
  await row.unmount();
  await ui.unmount();
});

test('each kind of condition shows its own line', async ($, on) => {
  const conditions = [
    { kind: 'blocked-by', state: 'not-met', blockingItemId: 7160 },
    {
      kind: 'published',
      state: 'met',
      packageName: '@zukhruf/nx',
      range: '>=0.9.0',
    },
    {
      kind: 'clean',
      state: 'unknown',
      repositoryName: 'agent-plugin',
      glob: 'tools/**',
    },
    { kind: 'until', state: 'not-met', text: 'a third consumer' },
    { kind: 'decision', state: 'not-met', question: 'Ship it?' },
  ];
  on('process.run', () => ({
    value: {
      isStdoutTruncated: false,
      isStderrTruncated: false,
      exitCode: 0,
      stdout: JSON.stringify({ ...TICKET, conditions }),
      stderr: '',
    },
  }));
  on('command.register', () => ({ value: { command: 'ticket-view' } }));
  on('store.get', () => ({ value: 'pane' }));
  on('ui.open', () => ({ value: { isPlaced: true } }));
  on('session.start', (_, e) => ({ cwd: e.cwd }));
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true });

  const ui = await $.ui.mount(reply('See #7194.'));
  await ui.press({ key: 'tickets', link: { href: HREF } });
  const shown = await $.ui.mount(pane);
  const lines = [];
  for (const text of [/after/, /published/, /clean/, /until/, /decision/]) {
    lines.push((await shown.find({ type: 'Text', text }))?.text);
  }
  expect(lines).toEqual([
    'waits: after #7160',
    'met: published @zukhruf/nx@>=0.9.0',
    'waits: clean agent-plugin:tools/**',
    'waits: until a third consumer',
    'waits: decision: Ship it?',
  ]);
  await shown.unmount();
  await ui.unmount();
});

test('the band keeps a long title whole and its status before it, for the terminal to cut at the line end', async ($, on) => {
  const title = `${'claude-pool: #forward and #askProfile repeat the upstream send '.repeat(3)}end`;
  on('process.run', () => ({
    value: {
      isStdoutTruncated: false,
      isStderrTruncated: false,
      exitCode: 0,
      stdout: JSON.stringify({ ...TICKET, title }),
      stderr: '',
    },
  }));
  on('command.register', () => ({ value: { command: 'ticket-view' } }));
  on('store.get', () => ({ value: 'band' }));
  on('session.start', (_, e) => ({ cwd: e.cwd }));
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true });

  const ui = await $.ui.mount(reply('See #7194.'));
  await ui.press({ key: 'tickets', link: { href: HREF } });
  const row = await $.ui.mount(band);
  expect((await row.find({ type: 'Text', text: /#7194/ }))?.text).toBe(
    `#7194 · open · waiting · ${title} `,
  );
  await row.unmount();
  await ui.unmount();
});
