---
name: google-tasks
description: Query and manage Google Tasks for project tracking. Use this skill when the user asks about their tasks, TODOs, project items, wants to see what they need to work on, or wants to mark tasks as complete.
---

# Google Tasks Query Skill

## When to Use

Invoke this skill when the user:

- Asks about their tasks, TODOs, or what they need to work on
- Wants to see their Google Tasks lists
- References project tracking or task management
- Says things like "what's on my todo list" or "show me my tasks"
- Wants to mark tasks as complete or uncomplete

## Prerequisites

Requires the `gcloud` CLI. Install if missing:

```bash
brew install google-cloud-sdk
```

The `google-tasks` command comes from `tools/google-tasks` of agent-plugin, linked as a global bin. Its data lives in `~/.google-tasks/`: the OAuth client `credentials.json`, the task cache `tasks.db` and the search index `search.sqlite`.

## Authentication

One-time setup using the stored OAuth client:

```bash
gcloud auth application-default login \
  --client-id-file="$HOME/.google-tasks/credentials.json" \
  --scopes="https://www.googleapis.com/auth/tasks,https://www.googleapis.com/auth/cloud-platform"
```

Check auth status:

```bash
gcloud auth application-default print-access-token >/dev/null 2>&1 && echo "Authenticated" || echo "Not authenticated"
```

## API Queries

### List All Task Lists

```bash
curl -s -H "Authorization: Bearer $(gcloud auth application-default print-access-token)" \
  "https://tasks.googleapis.com/tasks/v1/users/@me/lists"
```

### List Tasks in a List

```bash
curl -s -H "Authorization: Bearer $(gcloud auth application-default print-access-token)" \
  "https://tasks.googleapis.com/tasks/v1/lists/<listId>/tasks?showCompleted=false"
```

Include completed tasks:

```bash
curl -s -H "Authorization: Bearer $(gcloud auth application-default print-access-token)" \
  "https://tasks.googleapis.com/tasks/v1/lists/<listId>/tasks?showCompleted=true"
```

### Get Task Details

```bash
curl -s -H "Authorization: Bearer $(gcloud auth application-default print-access-token)" \
  "https://tasks.googleapis.com/tasks/v1/lists/<listId>/tasks/<taskId>"
```

### Toggle Task Status

Mark as completed:

```bash
curl -s -X PATCH -H "Authorization: Bearer $(gcloud auth application-default print-access-token)" \
  -H "Content-Type: application/json" \
  -d '{"status": "completed"}' \
  "https://tasks.googleapis.com/tasks/v1/lists/<listId>/tasks/<taskId>"
```

Mark as incomplete:

```bash
curl -s -X PATCH -H "Authorization: Bearer $(gcloud auth application-default print-access-token)" \
  -H "Content-Type: application/json" \
  -d '{"status": "needsAction"}' \
  "https://tasks.googleapis.com/tasks/v1/lists/<listId>/tasks/<taskId>"
```

## Workflow

1. Check auth: `gcloud auth application-default print-access-token >/dev/null 2>&1`
2. If not authenticated, run the authentication command above (opens browser for consent)
3. List task lists to get IDs
4. Query tasks from relevant list
5. Format and present results

## Output Formatting

When presenting tasks to the user:

- Parse JSON response and format cleanly
- Show task title and status (needsAction vs completed)
- Include due dates if present
- Show notes/description if available
- Group subtasks under their parents

## Local Database (SQLite + search index)

Tasks are cached locally in `~/.google-tasks/tasks.db`, with a search index by words and by meaning in `~/.google-tasks/search.sqlite`. The cache is a copy of Google Tasks: `sync` rebuilds it, and the search reads it as the last `sync` left it.

### Sync Tasks

Sync all lists:

```bash
google-tasks sync
```

Sync specific lists:

```bash
google-tasks sync "Text2Sql" "PHI"
```

A sync also embeds new tasks for `similar`, with an OpenRouter API key from `OPENROUTER_API_KEY` or the macOS Keychain item of service `openrouter` and account `agent-backlog`. Without a key, the sync still makes the keyword search.

### Search Tasks

Tasks that hold every word, in the title, the notes or the list name (at most 50, best match first):

```bash
google-tasks search "agent architecture"
```

Each word is a plain word: quotes, `AND`, `OR`, `NOT`, `-`, `*` and `column:` are not query syntax.

### Similar Tasks

Tasks most like the text, by meaning and by words (at most 10):

```bash
google-tasks similar "buy food this week"
```

When the model cannot answer or some tasks have no vector yet, it lists the tasks that hold any word of the text and prints a warning on stderr.

### List Task Lists

```bash
google-tasks tasklists
```

### Get Task Details

Get a task with its subtasks:

```bash
google-tasks task <taskId>
```

### Web Explorer

Launch a browser-based explorer and open it:

```bash
google-tasks serve
```

Opens `http://localhost:8347` (`PORT` overrides the port) with:

- Sync from the Google Tasks API through the server, which signs each call with the gcloud ADC token
- Tasks persisted in localStorage across page reloads
- Search, filter by status/list, grouped/tree views, filters kept in the URL
- Mark tasks done or not done, and delete them

## Workflow (Updated)

1. **Interactive browsing**: Run `google-tasks serve` for a full web UI over the gcloud login
2. **CLI sync**: Run `google-tasks sync` to fetch tasks into local SQLite
3. **Search**: Use `google-tasks search` for every-word queries, `google-tasks similar` for meaning
4. **Browse**: Use `google-tasks tasklists` to see all lists, `google-tasks task` for details

## Logout

```bash
gcloud auth application-default revoke
```
