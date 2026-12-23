import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export function openDb(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), {recursive:true});
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA journal_mode=WAL;
    PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL, password TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('fan','admin')));
    CREATE TABLE IF NOT EXISTS balls (seq INTEGER PRIMARY KEY AUTOINCREMENT, match_id TEXT NOT NULL, event TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS balls_match_seq ON balls(match_id,seq);
    CREATE INDEX IF NOT EXISTS balls_match_innings ON balls(match_id,json_extract(event,'$.innings'));
    CREATE TABLE IF NOT EXISTS predictions (user_id INTEGER NOT NULL REFERENCES users(id), match_id TEXT NOT NULL, innings INTEGER NOT NULL, over INTEGER NOT NULL, bucket TEXT NOT NULL, points INTEGER, PRIMARY KEY(user_id,match_id,innings,over));
    CREATE TABLE IF NOT EXISTS chat (id INTEGER PRIMARY KEY AUTOINCREMENT, match_id TEXT NOT NULL, user_id INTEGER NOT NULL REFERENCES users(id), text TEXT NOT NULL, created_at INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS chat_match_id ON chat(match_id,id);
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY,value TEXT NOT NULL);
  `);
  return db;
}
export function transaction(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {const result=fn(); db.exec('COMMIT'); return result;}
  catch(error){db.exec('ROLLBACK');throw error;}
}
