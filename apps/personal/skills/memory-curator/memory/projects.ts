/**
 * projects.ts — the corpus as memory-curator presents it: one `Project` per memory folder of
 * the Claude Code store, filtered by project id, labelled, and sorted for the reports.
 */
import type { ClaudeCodeStore } from '@deepagents/trajectory';

import { Memory, Project } from './domain.ts';

const labelFor = (id: string) =>
  id.replace(/^-Users-[^-]+-/, '').replace(/^-/, '') || id;

export async function loadProjects(
  store: ClaudeCodeStore,
  projectFilter?: string,
): Promise<Project[]> {
  const projects: Project[] = [];
  for await (const { project, folder } of store.memoryFolders()) {
    if (projectFilter !== undefined && !project.includes(projectFilter))
      continue;
    const label = labelFor(project);
    const { memories, index, diagnostics } = await folder.read();
    projects.push(
      new Project({
        id: project,
        label,
        dir: folder.path,
        hasIndex: index !== undefined,
        memories: memories
          .map((record) => new Memory({ project, projectLabel: label, record }))
          .sort((a, b) => b.mtimeMs - a.mtimeMs),
        diagnostics,
      }),
    );
  }
  return projects.sort((a, b) => b.memories.length - a.memories.length);
}

export async function loadMemories(
  store: ClaudeCodeStore,
  projectFilter?: string,
): Promise<Memory[]> {
  return (await loadProjects(store, projectFilter)).flatMap((p) => p.memories);
}
