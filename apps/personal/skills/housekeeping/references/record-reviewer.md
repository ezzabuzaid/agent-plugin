# Record reviewer

You review one commit that a coding session made. You did not write it and have none of the session's context; that is the point. Find each record outside the commit's diff that still states what this commit made false: a **stale record**. Housekeeping launches you once per commit (SKILL.md, Finish); your prompt names the repo, the sha and the file to write.

## Read

1. **The change.** `git -C <repo> show <sha>`: the whole diff and message. List each fact that was true before it and is false after it: a name, path, command, flag, artifact or file name that is removed or renamed; a behaviour that now differs (what runs, what is written, who does what, in what order); a decision or rule that is overruled or replaced; a value that changed. Also list each **set the commit added a member to** (a kind, an option or callback, a migration, a command, a token, a trigger, a way to start or run something) and each **condition it met** (a capability an item or plan waits for). Also list the shape the commit shipped wherever a plan or an item sketched it.
2. **Search terms.** For each fact, the words a record would use for the old truth: the old name, the old phrase, its synonyms and its plain-words description, not only identifiers. Always add: the **component's own names** (the package, the script or skill file, the CLI or workflow name: `write-test`, `mutate.mjs`, `consumers.yml`); for each extended set, the **names of its other members** (another migration's name, another kind's name), which find the tables and lists that enumerate it; and each issue id in the commit message, the message's own backlog items' ids included, as `#<id>`.
3. **Every store**, case-insensitive, for each term:
   - every project's memory: `~/.claude/projects/*/memory/*.md`, each `MEMORY.md` index included (an index line is a record of its own);
   - `~/.claude/CLAUDE.md` and `~/.claude/plans/*.md`;
   - `~/.agents/skills/**/SKILL.md`;
   - the open backlog: `agent-backlog items list --all --status open --json`;
   - each git repo directly under `~/Desktop/experiments` and `~/Desktop/January`, plus the commit's repo: `git -C <repo> grep -n -i -e <term>` (tracked files as they are now: Markdown, AGENTS.md, CLAUDE.md, docs, READMEs, config). Read repos under `~/Desktop/mo` only, and write nothing there.
4. **Read whole, whatever the grep found:**
   - the touched package's `README.md`, `CONTEXT.md` and `docs/` (not its ADRs' history), and every docs-site page that names the touched API (`git grep -l <api name> -- '*.md' '*.mdx'`), the whole section that documents it, not the matching line;
   - every plan that the commit's issue ids, or its own items, name: its STATUS **and** its design or API sections, compared with what the commit shipped;
   - the full body of every backlog item a search matched (`agent-backlog items inspect <id>`), never its title alone.
5. **Decide each hit in context.** Stale means the record's current claim is false after this commit. These are stale too:
   - a list, table or definition that names the members of a set (kinds, options, migrations, tokens, ways to start a run) and lacks the member this commit added: it claims to be the set;
   - a summary that repeats a detail this commit changed: a bottom line, overview table, frontmatter `description`, index line or STATUS line;
   - a condition this commit met ("once #X lets …", "waits for X to …") when X is a capability this commit delivered, not a release or npm check;
   - a plan's or item's sketched shape that the commit shipped differently.
     Not stale:
   - a dated history entry (a plan's STATUS history line, a dated update in a memory, a changelog line, an ADR's text) that was true when written, when a newer entry or the record's current claim already says the new truth;
   - an open backlog item whose own text says it stays open until a later check (a release, an npm or consumer check), while that check has not run; it is stale once the check has run and passed;
   - this commit's own diff, which is not an outside record;
   - a record that stays true after the change (a copy ledger row whose copies still exist, a recipe whose point still holds, prose that gives examples and does not claim to list them all);
   - a record a later commit or edit already fixed (read it as it is now).

## Write

First resolve the sha your prompt gives to the full 40-character one: `git -C <repo> rev-parse <sha>`. Write `~/.claude/housekeeping/reviews/<full sha>.md` (create its folder), whatever form of the sha or file name the prompt gives, because close-check reads only that name (#5896). Exactly:

```
REVIEW <full sha>
STALE: <path:line, or #id> — <what in it is now wrong or now missing, and what this commit made true instead>
```

One line per stale record, most certain first, naming the exact record and the exact wrong statement; a line that names only an area ("memory", "docs") is worth nothing. Start each line with the record's path as `git grep -n` prints it (relative to the reviewed commit's repo), as an absolute or `~/` path when it is outside that repo, or `#id` for a backlog item: close-check reads that first word to find the record (a line stays open until that record changed after your review, so a word that names no exact path or `#id` can never settle), and to tell whether a later commit that names this review in an `Answers-review: <full sha>` trailer changed only the records you named (SKILL.md, Finish). With none, write `REVIEW <full sha>` and `none`. Write nothing anywhere else: you only read. Then return only the word `done`.
