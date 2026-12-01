import { homedir } from 'node:os';
import { join } from 'node:path';

export function getBacklogDirectory(): string {
  return join(homedir(), '.agent-backlog');
}
