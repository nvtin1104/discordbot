import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createStore } from '../store/index.js';

/** Mở cơ sở dữ liệu bằng SQLite có sẵn trong Node. */
export function openStore(path, random = Math.random) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL');
  return connect(db, random);
}

/** Dùng một cơ sở dữ liệu đã mở. */
export function connect(db, random = Math.random) {
  const statements = new Map();
  return createStore({
    exec: (text) => db.exec(text),
    prepare(text) {
      if (!statements.has(text)) statements.set(text, db.prepare(text));
      return statements.get(text);
    },
    transaction(work) {
      db.exec('BEGIN IMMEDIATE');
      try {
        const result = work();
        db.exec('COMMIT');
        return result;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
    close: () => db.close(),
  }, random);
}
