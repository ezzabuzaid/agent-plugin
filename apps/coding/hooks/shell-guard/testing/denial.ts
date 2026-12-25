import assert from 'node:assert/strict';

// The reason of the deny a hook run printed, or null for a run that printed nothing and so
// lets the command run. Any other output fails the test.
export function denialReason(stdout: string): string | null {
  if (stdout === '') return null;
  const output: unknown = JSON.parse(stdout);
  assert.ok(
    typeof output === 'object' &&
      output !== null &&
      'hookSpecificOutput' in output,
    stdout,
  );
  const { hookSpecificOutput: decision } = output;
  assert.ok(
    typeof decision === 'object' &&
      decision !== null &&
      'permissionDecisionReason' in decision,
    stdout,
  );
  const { permissionDecisionReason: reason } = decision;
  assert.ok(typeof reason === 'string' && reason !== '', stdout);
  assert.deepEqual(output, {
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'deny',
      permissionDecisionReason: reason,
    },
  });
  return reason;
}
