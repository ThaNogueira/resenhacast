import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

export const databasePath = path.resolve(process.env.DATABASE_PATH || 'data/resenhacast.sqlite');
fs.mkdirSync(path.dirname(databasePath), { recursive: true, mode: 0o700 });
export const db = new DatabaseSync(databasePath);
db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;');

// Append migrations; never change a migration that has shipped.
const migrations = [
  `CREATE TABLE users (
    id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE, display_name TEXT NOT NULL,
    password_hash TEXT NOT NULL, avatar TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL
  );
  CREATE TABLE sessions (
    token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
  );
  CREATE INDEX sessions_expiry ON sessions(expires_at);
  CREATE TABLE servers (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, icon TEXT NOT NULL DEFAULT '',
    owner_id TEXT NOT NULL REFERENCES users(id), created_at INTEGER NOT NULL
  );
  CREATE TABLE server_members (
    server_id TEXT NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK(role IN ('owner','member')), joined_at INTEGER NOT NULL,
    PRIMARY KEY(server_id,user_id)
  );
  CREATE INDEX membership_user ON server_members(user_id);
  CREATE TABLE categories (
    id TEXT PRIMARY KEY, server_id TEXT NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
    name TEXT NOT NULL, position INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE channels (
    id TEXT PRIMARY KEY, server_id TEXT NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
    category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
    name TEXT NOT NULL, type TEXT NOT NULL CHECK(type IN ('text','voice')),
    position INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL
  );
  CREATE INDEX channels_server ON channels(server_id);
  CREATE TABLE messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT, channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id), content TEXT NOT NULL,
    created_at INTEGER NOT NULL, edited_at INTEGER
  );
  CREATE INDEX messages_channel_cursor ON messages(channel_id,id);
  CREATE TABLE invites (
    code TEXT PRIMARY KEY, server_id TEXT NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
    created_by TEXT NOT NULL REFERENCES users(id), created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL
  );`,
  `CREATE TABLE attachments (
    id TEXT PRIMARY KEY, message_id INTEGER NOT NULL UNIQUE REFERENCES messages(id) ON DELETE CASCADE,
    name TEXT NOT NULL, mime TEXT NOT NULL, size INTEGER NOT NULL
  );`,
  `ALTER TABLE users ADD COLUMN bio TEXT NOT NULL DEFAULT '';
  ALTER TABLE users ADD COLUMN custom_status TEXT NOT NULL DEFAULT '';
  ALTER TABLE messages ADD COLUMN reply_to_id INTEGER REFERENCES messages(id) ON DELETE SET NULL;
  CREATE TABLE message_reactions (
    message_id INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    emoji TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY(message_id, user_id, emoji)
  );
  CREATE INDEX message_reactions_msg ON message_reactions(message_id);`
];
const version = Number((db.prepare('PRAGMA user_version').get() as {user_version: number}).user_version);
if (version > migrations.length) throw new Error('Database newer than this application. Restore a compatible release.');
for (let i = version; i < migrations.length; i++) {
  db.exec('BEGIN IMMEDIATE');
  try { db.exec(migrations[i]); db.exec(`PRAGMA user_version=${i + 1}; COMMIT;`); }
  catch (error) { db.exec('ROLLBACK'); throw error; }
}
export function one<T = Record<string, any>>(sql: string, ...args: (string | number | null)[]): T | undefined {
  return db.prepare(sql).get(...args) as T | undefined;
}
export function all<T = Record<string, any>>(sql: string, ...args: (string | number | null)[]): T[] {
  return db.prepare(sql).all(...args) as T[];
}
export function run(sql: string, ...args: (string | number | null)[]) { return db.prepare(sql).run(...args); }
export function transaction<T>(fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try { const result = fn(); db.exec('COMMIT'); return result; }
  catch (error) { db.exec('ROLLBACK'); throw error; }
}
