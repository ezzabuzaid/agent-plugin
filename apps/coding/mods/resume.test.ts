import type { ModelApiError, On, PromptOrigin } from 'claude-code';
import { type Engine, describe, expect, mock, test } from 'claude-code/testing';

type Session = {
  surfaces: ('terminal' | 'desktop')[];
  log: string[];
};

type Ending = 'answer' | 'error';

function newSession(overrides: Partial<Session> = {}): Session {
  return { surfaces: ['terminal'], log: [], ...overrides };
}

// What the engine answers beneath the plugin. The rollover mod shares the module, so
// the usage stays low and it never asks for a continuation.
function engineBeneath(on: On, session: Session): void {
  on('session.usage', () => ({
    value: {
      startedAt: 0,
      context: { window: 1_000_000, tokens: 10_000, percent: 1 },
      rateLimits: [],
    },
  }));
  on('session.surfaces', () => ({ value: session.surfaces }));
  on('prompt.submit', (_, e) => {
    session.log.push(`prompt (${e.origin.kind}): ${e.text}`);
    return { text: e.text };
  });
  on('ui.toast', (_, e) => {
    session.log.push(`toast: ${e.text}`);
    return { value: undefined };
  });
  on('turn.start', (_, e) => ({ turnId: e.turnId }));
  on('turn.complete', (_, e) => ({ text: e.answer }));
  on('classic.StopFailure', () => ({}));
}

async function failTurn(
  $: Engine,
  error: ModelApiError,
  agentId?: string,
): Promise<void> {
  await $.classic.StopFailure(
    agentId === undefined ? { error } : { error, agent_id: agentId },
  );
}

async function runTurn(
  $: Engine,
  turnId: string,
  ending: Ending,
  agentId?: string,
): Promise<void> {
  const agent = agentId === undefined ? {} : { agentId };
  await $.turn.start({ text: 'work', turnId, ...agent });
  await $.turn.complete({
    answer: 'ok',
    durationMs: 1,
    isAborted: false,
    turnId,
    reason: ending,
    ...agent,
  });
}

async function typePrompt(
  $: Engine,
  text: string,
  origin: PromptOrigin,
): Promise<void> {
  await $.prompt.submit({ text, wait: false, origin });
}

function resumes(session: Session): string[] {
  return session.log.filter((line) => line.startsWith('prompt (plugin): '));
}

function toasts(session: Session): string[] {
  return session.log.filter((line) => line.startsWith('toast: '));
}

// Three resumes in a row, each resumed turn dying on a server error again.
async function resumeThreeTimes(
  $: Engine,
  clock: { advance: (ms: number) => Promise<void> },
): Promise<void> {
  for (const [index, delay] of [30_000, 120_000, 300_000].entries()) {
    await failTurn($, 'server_error');
    await clock.advance(delay);
    await runTurn($, `resumed-${index}`, 'error');
  }
}

const TEN_MINUTES = 600_000;

// The 'claude-code/testing' kit has no test.each, so each case below is its own test()
// call and shares its body through one of these functions.
async function resumedAfterThirtySeconds(
  $: Engine,
  on: On,
  error: 'server_error' | 'overloaded',
): Promise<void> {
  const session = newSession();
  engineBeneath(on, session);
  const clock = mock.clock(on, { now: 0 });

  await failTurn($, error);
  await clock.advance(29_999);
  const early = resumes(session).length;
  await clock.advance(1);

  expect(early).toBe(0);
  expect(resumes(session)).toHaveLength(1);
  expect(resumes(session)[0]).toContain(`API error (${error})`);
}

async function leftToThePerson(
  $: Engine,
  on: On,
  error: ModelApiError,
): Promise<void> {
  const session = newSession();
  engineBeneath(on, session);
  const clock = mock.clock(on, { now: 0 });

  await failTurn($, error);
  await clock.advance(TEN_MINUTES);

  expect(session.log).toEqual([]);
}

async function typingCancelsTheResume(
  $: Engine,
  on: On,
  kind: 'composer' | 'bridge',
): Promise<void> {
  const session = newSession();
  engineBeneath(on, session);
  const clock = mock.clock(on, { now: 0 });

  await failTurn($, 'server_error');
  await clock.advance(10_000);
  await typePrompt($, 'continue', { kind });
  await clock.advance(TEN_MINUTES);

  expect(resumes(session)).toEqual([]);
  expect(session.log).toEqual([`prompt (${kind}): continue`]);
}

describe('a main-loop turn that dies on a transient API error is resumed', () => {
  test('server_error: one prompt naming the error, 30 s later and not before', ($, on) =>
    resumedAfterThirtySeconds($, on, 'server_error'));
  test('overloaded: one prompt naming the error, 30 s later and not before', ($, on) =>
    resumedAfterThirtySeconds($, on, 'overloaded'));
});

describe('only a transient error in an interactive main loop is resumed', () => {
  test('rate_limit is left to the person', ($, on) =>
    leftToThePerson($, on, 'rate_limit'));
  test('invalid_request is left to the person', ($, on) =>
    leftToThePerson($, on, 'invalid_request'));
  test('authentication_failed is left to the person', ($, on) =>
    leftToThePerson($, on, 'authentication_failed'));
  test('oauth_org_not_allowed is left to the person', ($, on) =>
    leftToThePerson($, on, 'oauth_org_not_allowed'));
  test('account_on_hold is left to the person', ($, on) =>
    leftToThePerson($, on, 'account_on_hold'));
  test('verification_required is left to the person', ($, on) =>
    leftToThePerson($, on, 'verification_required'));
  test('billing_error is left to the person', ($, on) =>
    leftToThePerson($, on, 'billing_error'));
  test('model_not_found is left to the person', ($, on) =>
    leftToThePerson($, on, 'model_not_found'));
  test('unknown is left to the person', ($, on) =>
    leftToThePerson($, on, 'unknown'));
  test('max_output_tokens is left to the person', ($, on) =>
    leftToThePerson($, on, 'max_output_tokens'));
  test('cloud_credential_error is left to the person', ($, on) =>
    leftToThePerson($, on, 'cloud_credential_error'));

  test("a subagent's server error is left to its caller", async ($, on) => {
    const session = newSession();
    engineBeneath(on, session);
    const clock = mock.clock(on, { now: 0 });

    await failTurn($, 'server_error', 'agent-1');
    await clock.advance(TEN_MINUTES);

    expect(session.log).toEqual([]);
  });

  test('a headless run (no surfaces) is never resumed', async ($, on) => {
    const session = newSession({ surfaces: [] });
    engineBeneath(on, session);
    const clock = mock.clock(on, { now: 0 });

    await failTurn($, 'server_error');
    await clock.advance(TEN_MINUTES);

    expect(session.log).toEqual([]);
  });
});

describe('consecutive failures back off, then give up', () => {
  test('the second resume waits 2 min and the third 5 min', async ($, on) => {
    const session = newSession();
    engineBeneath(on, session);
    const clock = mock.clock(on, { now: 0 });

    await failTurn($, 'server_error');
    await clock.advance(30_000);
    await runTurn($, 'resumed-1', 'error');
    await failTurn($, 'overloaded');
    await clock.advance(119_999);
    const beforeSecond = resumes(session).length;
    await clock.advance(1);
    const afterSecond = resumes(session).length;
    await runTurn($, 'resumed-2', 'error');
    await failTurn($, 'server_error');
    await clock.advance(299_999);
    const beforeThird = resumes(session).length;
    await clock.advance(1);

    expect([beforeSecond, afterSecond, beforeThird]).toEqual([1, 2, 2]);
    expect(resumes(session)).toHaveLength(3);
  });

  test('a fourth failure in a row gets a toast and no resume', async ($, on) => {
    const session = newSession();
    engineBeneath(on, session);
    const clock = mock.clock(on, { now: 0 });

    await resumeThreeTimes($, clock);
    await failTurn($, 'server_error');
    await clock.advance(TEN_MINUTES);

    expect(resumes(session)).toHaveLength(3);
    expect(toasts(session)).toHaveLength(1);
    expect(toasts(session)[0]).toContain('gave up');
  });

  test('a main-loop answer starts the count again at 30 s', async ($, on) => {
    const session = newSession();
    engineBeneath(on, session);
    const clock = mock.clock(on, { now: 0 });

    await resumeThreeTimes($, clock);
    await runTurn($, 'answered', 'answer');
    await failTurn($, 'server_error');
    await clock.advance(30_000);

    expect(resumes(session)).toHaveLength(4);
    expect(toasts(session)).toEqual([]);
  });

  test("a subagent's answer does not reset the count", async ($, on) => {
    const session = newSession();
    engineBeneath(on, session);
    const clock = mock.clock(on, { now: 0 });

    await resumeThreeTimes($, clock);
    await runTurn($, 'subagent-turn', 'answer', 'agent-1');
    await failTurn($, 'server_error');
    await clock.advance(TEN_MINUTES);

    expect(resumes(session)).toHaveLength(3);
    expect(toasts(session)).toHaveLength(1);
  });
});

describe('the person typing first wins', () => {
  test('a composer prompt before the wait ends cancels the resume', ($, on) =>
    typingCancelsTheResume($, on, 'composer'));
  test('a bridge prompt before the wait ends cancels the resume', ($, on) =>
    typingCancelsTheResume($, on, 'bridge'));
});
