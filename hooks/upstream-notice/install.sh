#!/bin/sh
# Registers the upstream notice (README.md "Install") as a user-level Claude
# Code SessionStart hook in ~/.claude/settings.json. Run again, it adds nothing.
# Undo: delete the hooks.SessionStart entry whose command runs
#   node '<this folder>/notice.ts'
# from ~/.claude/settings.json.
set -e
package=$(cd "$(dirname "$0")" && pwd -P)
mkdir -p "$HOME/.claude"
node --input-type=module - "$HOME/.claude/settings.json" "node '$package/notice.ts'" <<'EOF'
import { readFileSync, renameSync, writeFileSync } from 'node:fs';

const [settingsPath, command] = process.argv.slice(2);
let settings = {};
try {
  settings = JSON.parse(readFileSync(settingsPath, 'utf8'));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
settings.hooks ??= {};
settings.hooks.SessionStart ??= [];
const registered = settings.hooks.SessionStart.some((entry) =>
  (entry.hooks ?? []).some((hook) => hook.command === command),
);
if (!registered) {
  settings.hooks.SessionStart.push({
    matcher: 'startup|resume',
    hooks: [{ type: 'command', command, timeout: 15 }],
  });
  const draft = `${settingsPath}.${process.pid}.tmp`;
  writeFileSync(draft, JSON.stringify(settings, null, 2) + '\n');
  renameSync(draft, settingsPath);
}
console.log(registered ? `already registered: ${command}` : `registered: ${command}`);
EOF
