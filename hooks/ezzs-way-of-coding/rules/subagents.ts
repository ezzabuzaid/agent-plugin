import type {
  GuardRule,
  ReminderRule,
} from '@deepagents/experimental/coding-agent-reminders';

// A subagent gets only its brief, never ~/.claude/CLAUDE.md, so the
// shared-checkout rules reach it here, at SubagentStart (#7098). On 2026-12-03
// a general-purpose subagent left a zukhruf file that did not compile (TS2379)
// in the shared checkout, and every session building that project failed for
// about 15 minutes until the main session moved the diff to a patch.
export const subagentRules: ReminderRule[] = [
  {
    id: 'subagent-shared-checkout',
    target: 'session',
    events: ['SubagentStart'],
    when: () => true,
    message: [
      'Every repo here is one shared checkout on main, and other sessions build from it while you work:',
      '- Work in that checkout. Make no clone, worktree, branch switch or other copy of the repo.',
      '- Work that does not compile yet stays a patch file outside the repo (in your scratch folder); apply it when it compiles. A broken file in the checkout breaks every other session’s build.',
      '- Never stage, stash, reset or restore files, and never discard a change you did not make: other sessions’ files are theirs.',
      '- The main session commits, unless your brief says you commit.',
    ].join('\n'),
  },
];

// coding:researcher's own rules (uncommittable writes, hand-back evidence) ship
// with the agent in the coding plugin: coding/subagents, run by the plugin's
// hooks/hooks.json (#7100).
export const subagentGuards: GuardRule[] = [
  {
    id: 'subagent-effort-named',
    // The library denies when a guard throws; this guard must fail open, and
    // an input that is not an object is the tool's to reject, not this guard's.
    when: (input) => {
      try {
        const agent = input.tool_input;
        if (
          input.tool_name !== 'Agent' ||
          typeof agent !== 'object' ||
          agent === null
        )
          return false;
        // The Agent tool ignores effort for a fork and for a remote agent.
        if (agent.subagent_type === 'fork' || agent.isolation === 'remote')
          return false;
        return (
          agent.effort == null ||
          (typeof agent.effort === 'string' && agent.effort.trim() === '')
        );
      } catch {
        return false;
      }
    },
    deny: [
      "This Agent call names no effort, so the subagent inherits the session's. Pick it from the brief, unless the user, CLAUDE.md, a skill or a memory names a level:",
      '- `low`: the brief names the target and the result can be checked against the brief alone (find call sites, grep and report, fetch a page, run a command and report, apply a spelled-out edit, simplify named files).',
      '- `medium`: the agent decides what matters (debug an unknown cause, review or verify adversarially, design, write tests).',
      'Call Agent again with `effort` set; "lower" and "higher" are the relative forms the tool also accepts.',
    ].join('\n'),
  },
];
