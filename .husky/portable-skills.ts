import { type Commit, Step } from '@zukhruf/git-hooks';

// Skills that must work in a clean room: no ~/.claude, no CLAUDE.md of Ezz's,
// no memory and no access to his machine (Ezz 2026-12-04, #7252; the
// microsandbox eval in study research/reviewer-improvements-2026-12.md).
// Naming CLAUDE.md as a concept is fine; pointing at a local path is not.
const portable = ['coding/skills/house-rules'];

const local: readonly { pattern: RegExp; what: string }[] = [
  { pattern: /~\/\.claude\b/, what: 'a ~/.claude path' },
  { pattern: /\/Users\/[^/\s]+/, what: 'a home folder' },
  { pattern: /\$HOME\b|\$\{HOME\}/, what: 'a $HOME path' },
  { pattern: /\bagent-backlog\b/, what: 'the agent-backlog command' },
];

export class PortableSkills extends Step<Commit> {
  readonly name = 'portable-skills';

  async run(commit: Commit) {
    const files = portable.map((folder) => `${folder}/**`);
    if (!(await commit.touches(files)))
      return this.skip('no portable skill changed');
    const tree = await commit.tree();
    const found: string[] = [];
    for (const entry of tree.entries(files)) {
      if (entry.kind !== 'file') continue;
      const text = await tree.read(entry.path);
      for (const [index, line] of (text ?? '').split('\n').entries()) {
        const hit = local.find(({ pattern }) => pattern.test(line));
        if (hit)
          found.push(
            `  ${entry.path}:${index + 1}: ${hit.what}: ${line.trim()}`,
          );
      }
    }
    if (found.length === 0) return this.pass();
    return this.fail(
      [
        'A portable skill must work with no CLAUDE.md, memory or local files, so it names no local path:',
        ...found,
        'State the rule or example in the skill itself.',
      ].join('\n'),
    );
  }
}
