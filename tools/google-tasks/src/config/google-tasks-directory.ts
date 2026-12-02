import { homedir } from 'node:os';
import { join } from 'node:path';

export function getGoogleTasksDirectory(): string {
  return join(homedir(), '.google-tasks');
}
