import { atom, read, update } from 'claude-code';
import type { EngineInterface, Register } from 'claude-code';

import type { Condition, Shown, Ticket, View } from '../types';

const PANE = 'backlog-ticket';
// A reserved TLD (RFC 2606): a ctrl or cmd click, which bypasses the mod, opens nothing real.
const LINK = 'https://agent-backlog.invalid/';
// `#7194`, not part of a word, a path, a URL fragment, an HTML entity or a link's own text.
const ID = /(?<![\w/#&[])#(\d{3,6})\b/g;
const VIEWS = [
  'pane',
  'full',
  'inline',
  'band',
] as const satisfies readonly View[];
const VIEW_KEY = 'view';

const shown = atom({ plugin: 'backlog-tickets', key: 'shown' } as const, null, {
  shape: 'shown-2',
});

/** Text split into prose (even) and code (odd): a link cannot be drawn inside code. */
function prose(text: string): string[] {
  return text.split(/(```[\s\S]*?```|`[^`\n]*`)/);
}

// Every #number is linked: ticket ids are one global sequence, so nearly every such number is a ticket,
// and listing them all to check costs ~16 MB of JSON (2026-12-04), past $.process.run's 4 MB cap.
// A number that is no ticket shows agent-backlog's own answer when clicked.
function linkify(text: string): { text: string; linked: string[] } {
  const linked = new Set<string>();
  const parts = prose(text).map((part, index) =>
    index % 2 === 1
      ? part
      : part.replace(ID, (_, id: string) => {
          linked.add(id);
          return `[#${id}](${LINK}${id})`;
        }),
  );
  return { text: parts.join(''), linked: [...linked] };
}

async function viewOf($: EngineInterface): Promise<View> {
  const stored = await $.store.get(VIEW_KEY);
  return VIEWS.includes(stored as View) ? (stored as View) : 'band';
}

async function load(
  $: EngineInterface,
  id: string,
  view: View,
  reply: string,
): Promise<void> {
  await update(
    $,
    shown,
    () => ({ id, view, reply, state: 'loading' }) as Shown,
  );
  if (view === 'pane') await $.ui.open({ id: PANE, title: `#${id}` });
  if (view === 'full')
    await $.ui.open({
      id: PANE,
      title: `#${id}`,
      placement: 'full',
      closeOnEscape: true,
    });
  const run = await $.process.run(['agent-backlog', 'show', id, '--json'], {
    timeoutMs: 15_000,
  });
  const next: Shown =
    run.exitCode === 0
      ? {
          id,
          view,
          reply,
          state: 'loaded',
          ticket: JSON.parse(run.stdout) as Ticket,
        }
      : {
          id,
          view,
          reply,
          state: 'failed',
          reason: run.stderr.trim() || `agent-backlog exited ${run.exitCode}`,
        };
  await update($, shown, () => next);
}

/** A click: show the ticket in the chosen view; on the inline card it is showing, fold it. */
async function press(
  $: EngineInterface,
  id: string,
  reply: string,
): Promise<void> {
  const view = await viewOf($);
  const current = await read($, shown);
  if (
    view === 'inline' &&
    current?.view === 'inline' &&
    current.id === id &&
    current.reply === reply
  ) {
    await update($, shown, () => null);
    return;
  }
  await load($, id, view, reply);
}

function conditionWhat(condition: Condition): string {
  switch (condition.kind) {
    case 'blocked-by':
      return `after #${condition.blockingItemId}`;
    case 'published':
      return `published ${condition.packageName}@${condition.range}`;
    case 'clean':
      return `clean ${condition.repositoryName}:${condition.glob}`;
    case 'until':
      return `until ${condition.text}`;
    case 'decision':
      return `decision: ${condition.question}`;
  }
}

function conditionLine(condition: Condition): string {
  return `${condition.state === 'met' ? 'met' : 'waits'}: ${conditionWhat(condition)}`;
}

type Elements = ReturnType<EngineInterface['ui']['resolve']>;

/** The ticket's rows, the same in the pane and the inline card. */
function lines({ Text }: Elements, current: Shown) {
  if (current.state === 'loading')
    return [<Text dimColor>Loading #{current.id}…</Text>];
  if (current.state === 'failed') {
    return [
      <Text color="red">
        #{current.id}: {current.reason}
      </Text>,
    ];
  }
  const ticket = current.ticket;
  return [
    <Text bold wrap="wrap">
      #{ticket.id} {ticket.title}
    </Text>,
    <Text dimColor>{summary(ticket)}</Text>,
    ...ticket.conditions.map((condition) => (
      <Text dimColor={condition.state === 'met'}>
        {conditionLine(condition)}
      </Text>
    )),
    ...(ticket.description
      ? [<Text wrap="wrap">{ticket.description}</Text>]
      : []),
  ];
}

function summary(ticket: Ticket): string {
  return `${ticket.status} · ${ticket.readiness} · ${ticket.kind} · ${ticket.workType} · ${ticket.repositoryName}`;
}

/** The one line of the band above the prompt. */
function bandLine(current: Shown): string {
  if (current.state === 'loading') return `#${current.id} loading…`;
  if (current.state === 'failed') return `#${current.id}: ${current.reason}`;
  const { ticket } = current;
  // Status first: the terminal cuts the line's end (wrap="truncate"), so only the title shortens.
  return `#${ticket.id} · ${ticket.status} · ${ticket.readiness} · ${ticket.title}`;
}

export const register: Register = (on) => {
  on('session.start', async ($, e, next) => {
    const started = await next(e);
    await $.command.register({
      name: 'ticket-view',
      description: 'Where a clicked ticket id opens',
      argumentHint: VIEWS.join('|'),
    });
    return started;
  });

  // Bare, or with a value it does not know, the command asks with the four views as choices.
  // `$.ui.ask` rejects when the person dismisses the dialog: the view then stays as it is.
  on('command.run', { command: 'ticket-view' }, async ($, e) => {
    const current = await viewOf($);
    const typed = (e.args ?? '').trim();
    const asked = VIEWS.includes(typed as View)
      ? typed
      : await $.ui
          .ask('Where should a clicked ticket open?', {
            options: VIEWS,
            header: `now: ${current}`,
          })
          .catch(() => null);
    if (asked === null || !VIEWS.includes(asked as View))
      return { text: `Tickets open in: ${current}.` };
    await $.store.set(VIEW_KEY, asked);
    return { text: `Clicked tickets now open in: ${asked}.` };
  });

  on('ui.render', { component: 'AssistantMessage' }, async ($, e, next) => {
    const { text, linked } = linkify(e.props.text);
    if (linked.length === 0) return next(e);
    const elements = $.ui.resolve(e);
    const { Box, Markdown } = elements;
    const reply = e.requestId;
    const current = await read($, shown);
    const card =
      current?.view === 'inline' && current.reply === reply ? current : null;
    return (
      <Box flexDirection="column">
        <Markdown
          key="tickets"
          text={text}
          pressableLinks={linked.map((id) => `${LINK}${id}`)}
          onLinkPress={(link) => press($, link.href.slice(LINK.length), reply)}
        />
        {card ? (
          <Box flexDirection="column" borderStyle="round" paddingX={1}>
            {lines(elements, card)}
          </Box>
        ) : (
          []
        )}
      </Box>
    );
  });

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const elements = $.ui.resolve(e);
    const { Box, Text } = elements;
    const current = await read($, shown);
    if (
      current === null ||
      current.view === 'inline' ||
      current.view === 'band'
    ) {
      return <Text dimColor>Click a ticket id in a reply.</Text>;
    }
    return (
      <Box flexDirection="column" gap={1}>
        {lines(elements, current)}
      </Box>
    );
  });

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const current = await read($, shown);
    if (e.props.hasSurvey || current?.view !== 'band') return next(e);
    const { Box, Button, Text } = $.ui.resolve(e);
    const line = bandLine(current);
    return (
      <Box>
        <Text wrap="truncate">{line} </Text>
        <Button
          key="dismiss-ticket"
          label="Dismiss"
          onPress={() => update($, shown, () => null)}
        />
      </Box>
    );
  });
};
