import { DatabaseSync } from 'node:sqlite';

export const db = new DatabaseSync(
  new URL('../notes.sqlite', import.meta.url).pathname,
);
db.exec(
  'CREATE TABLE IF NOT EXISTS notes (id INTEGER PRIMARY KEY, title TEXT, body TEXT)',
);
