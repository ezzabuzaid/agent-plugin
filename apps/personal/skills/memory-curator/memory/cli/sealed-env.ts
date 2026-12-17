// The runner's environment under a temporary HOME, without CLAUDE_CONFIG_DIR, so a CLI run inside a
// claude-pool session reads the temporary HOME's Claude folder, not the session's.
export function sealedEnv(home: string): NodeJS.ProcessEnv {
  return {
    ...Object.fromEntries(
      Object.entries(process.env).filter(
        ([name]) => name !== 'CLAUDE_CONFIG_DIR',
      ),
    ),
    HOME: home,
  };
}
