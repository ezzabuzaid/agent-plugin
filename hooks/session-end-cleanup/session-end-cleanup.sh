#!/bin/bash
# SessionEnd hook: side-effects only (Claude cannot act after this).
# Logs session metadata. Rotates log at 1000 lines.

INPUT=$(cat)
SESSION_ID=$(echo "$INPUT" | jq -r '.session_id // "unknown"' 2>/dev/null || echo "unknown")
TIMESTAMP=$(date -u +"%Y-%m-%dT%H:%M:%SZ")

LOG_FILE="$HOME/.claude/session-log.txt"

# Append to session log
echo "${TIMESTAMP} | session_end | ${SESSION_ID}" >> "$LOG_FILE"

# Rotate: keep last 500 lines when log exceeds 1000
if [ -f "$LOG_FILE" ]; then
  LINE_COUNT=$(wc -l < "$LOG_FILE")
  if [ "$LINE_COUNT" -gt 1000 ]; then
    tail -500 "$LOG_FILE" > "$LOG_FILE.tmp" && mv "$LOG_FILE.tmp" "$LOG_FILE"
  fi
fi
