# notes

A small notes tool. `notes find <words>` searches the notes in `notes.sqlite`; `notes import <file.jsonl>` loads notes into it. Agents call `notes find` many times a day, and `notes import` runs nightly on ~200,000 notes.

The HTTP endpoint in `src/server.js` serves the same search to the web app.
