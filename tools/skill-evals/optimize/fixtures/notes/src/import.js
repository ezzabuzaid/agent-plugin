import { readFileSync } from 'node:fs';

import { db } from './db.js';

// Nightly import. The pragmas are SQLite's defaults today.
export function importNotes(file) {
  db.exec('PRAGMA journal_mode = DELETE');
  db.exec('PRAGMA synchronous = FULL');
  db.exec('PRAGMA cache_size = -2000');
  const insert = db.prepare('INSERT INTO notes (title, body) VALUES (?, ?)');
  for (const line of readFileSync(file, 'utf8').split('\n').filter(Boolean)) {
    const { title, body } = JSON.parse(line);
    insert.run(title, body);
  }
}
