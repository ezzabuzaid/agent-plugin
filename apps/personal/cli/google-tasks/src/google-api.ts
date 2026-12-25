import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

import z from 'zod';

import type { Task, TaskList } from '@agent-plugin/google-tasks-cache';

export const API_BASE = 'https://tasks.googleapis.com/tasks/v1';

const taskList = z.object({
  id: z.string(),
  title: z.string(),
  updated: z.string(),
  etag: z.string(),
}) satisfies z.ZodType<TaskList>;

const task = z.object({
  id: z.string(),
  title: z.string(),
  notes: z.string().optional(),
  status: z.string(),
  due: z.string().optional(),
  parent: z.string().optional(),
  position: z.string(),
  updated: z.string(),
  etag: z.string(),
  webViewLink: z.string().optional(),
}) satisfies z.ZodType<Task>;

/** The answer of `GET /users/@me/lists`. */
export const taskListsResponse = z.object({
  items: z.array(taskList).optional(),
});

/** The answer of `GET /lists/{id}/tasks`, one page of it. */
export const tasksResponse = z.object({
  items: z.array(task).optional(),
  nextPageToken: z.string().optional(),
});

/**
 * The access token of gcloud's Application Default Credentials. The login
 * that makes them takes the OAuth client of `credentials.json` in the
 * google-tasks directory.
 */
export function accessToken(directory: string): string {
  try {
    return execFileSync(
      'gcloud',
      ['auth', 'application-default', 'print-access-token'],
      { encoding: 'utf8' },
    ).trim();
  } catch (error) {
    throw new Error(
      `Not authenticated. Run: gcloud auth application-default login --client-id-file="${join(directory, 'credentials.json')}" --scopes="https://www.googleapis.com/auth/tasks,https://www.googleapis.com/auth/cloud-platform"`,
      { cause: error },
    );
  }
}

/** GETs an endpoint of the Google Tasks API and checks its answer. */
export async function fetchApi<T>(
  directory: string,
  endpoint: string,
  schema: z.ZodType<T>,
): Promise<T> {
  const response = await fetch(`${API_BASE}${endpoint}`, {
    headers: { Authorization: `Bearer ${accessToken(directory)}` },
  });

  if (!response.ok) {
    // HTTP/2 answers carry no status text, so the body says why.
    throw new Error(
      `API error: ${response.status} ${(await response.text()).slice(0, 300)}`,
    );
  }

  return schema.parse(await response.json());
}
