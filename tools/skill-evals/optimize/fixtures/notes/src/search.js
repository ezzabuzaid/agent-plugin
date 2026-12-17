import { db } from './db.js';

export function find(words) {
  const like = `%${words}%`;
  return db
    .prepare(
      'SELECT id, title FROM notes WHERE title LIKE ? OR body LIKE ? ORDER BY id LIMIT 20',
    )
    .all(like, like);
}
