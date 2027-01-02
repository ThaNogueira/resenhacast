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
  CREATE INDEX message_reactions_msg ON message_reactions(message_id);`,
  `ALTER TABLE users ADD COLUMN banner TEXT NOT NULL DEFAULT '';
  ALTER TABLE users ADD COLUMN pronouns TEXT NOT NULL DEFAULT '';
  ALTER TABLE users ADD COLUMN profile_color TEXT NOT NULL DEFAULT '';
  ALTER TABLE users ADD COLUMN profile_tag TEXT NOT NULL DEFAULT '';
  CREATE TABLE friendships (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    friend_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status TEXT NOT NULL CHECK(status IN ('pending','accepted','blocked')),
    created_at INTEGER NOT NULL,
    accepted_at INTEGER,
    PRIMARY KEY(user_id, friend_id)
  );
  CREATE INDEX friendships_friend ON friendships(friend_id, status);
  CREATE TABLE user_notes (
    owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    target_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    note TEXT NOT NULL DEFAULT '',
    updated_at INTEGER NOT NULL,
    PRIMARY KEY(owner_id, target_id)
  );
  CREATE TABLE dm_threads (
    id TEXT PRIMARY KEY,
    user1_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    user2_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL,
    last_message_at INTEGER NOT NULL,
    user1_hidden INTEGER NOT NULL DEFAULT 0,
    user2_hidden INTEGER NOT NULL DEFAULT 0,
    UNIQUE(user1_id, user2_id)
  );
  CREATE INDEX dm_threads_u1 ON dm_threads(user1_id, last_message_at);
  CREATE INDEX dm_threads_u2 ON dm_threads(user2_id, last_message_at);
  CREATE TABLE dm_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    thread_id TEXT NOT NULL REFERENCES dm_threads(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id),
    content TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    edited_at INTEGER,
    reply_to_id INTEGER REFERENCES dm_messages(id) ON DELETE SET NULL
  );
  CREATE INDEX dm_messages_thread_cursor ON dm_messages(thread_id, id);
  CREATE TABLE dm_attachments (
    id TEXT PRIMARY KEY,
    message_id INTEGER NOT NULL UNIQUE REFERENCES dm_messages(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    mime TEXT NOT NULL,
    size INTEGER NOT NULL
  );
  CREATE TABLE dm_reactions (
    message_id INTEGER NOT NULL REFERENCES dm_messages(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    emoji TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY(message_id, user_id, emoji)
  );
  CREATE INDEX dm_reactions_msg ON dm_reactions(message_id);`,
  `ALTER TABLE users ADD COLUMN google_sub TEXT;
  CREATE UNIQUE INDEX users_google_sub ON users(google_sub) WHERE google_sub IS NOT NULL;`,
  `ALTER TABLE servers ADD COLUMN banner TEXT NOT NULL DEFAULT '';
  ALTER TABLE servers ADD COLUMN description TEXT NOT NULL DEFAULT '';
  ALTER TABLE servers ADD COLUMN traits TEXT NOT NULL DEFAULT '[]';
  ALTER TABLE servers ADD COLUMN rules TEXT NOT NULL DEFAULT '[]';
  ALTER TABLE servers ADD COLUMN tag_text TEXT NOT NULL DEFAULT '';
  ALTER TABLE servers ADD COLUMN tag_icon TEXT NOT NULL DEFAULT '';
  ALTER TABLE servers ADD COLUMN tag_color TEXT NOT NULL DEFAULT '';
  ALTER TABLE servers ADD COLUMN allow_member_expressions INTEGER NOT NULL DEFAULT 1;
  CREATE TABLE server_emojis (
    id TEXT PRIMARY KEY,
    server_id TEXT NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    mime TEXT NOT NULL,
    animated INTEGER NOT NULL DEFAULT 0,
    uploaded_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL,
    UNIQUE(server_id, name COLLATE NOCASE)
  );
  CREATE INDEX server_emojis_srv ON server_emojis(server_id, created_at);
  CREATE TABLE server_stickers (
    id TEXT PRIMARY KEY,
    server_id TEXT NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    tags TEXT NOT NULL DEFAULT '',
    mime TEXT NOT NULL,
    animated INTEGER NOT NULL DEFAULT 0,
    uploaded_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX server_stickers_srv ON server_stickers(server_id, created_at);
  CREATE TABLE server_sounds (
    id TEXT PRIMARY KEY,
    server_id TEXT NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    emoji TEXT NOT NULL DEFAULT '🔊',
    volume REAL NOT NULL DEFAULT 1.0,
    mime TEXT NOT NULL,
    size INTEGER NOT NULL,
    uploaded_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX server_sounds_srv ON server_sounds(server_id, created_at);
  CREATE TABLE gif_items (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    tags TEXT NOT NULL DEFAULT '',
    url TEXT NOT NULL,
    preview_url TEXT NOT NULL,
    mime TEXT NOT NULL DEFAULT 'image/gif',
    source TEXT NOT NULL DEFAULT 'upload',
    width INTEGER NOT NULL DEFAULT 0,
    height INTEGER NOT NULL DEFAULT 0,
    uploaded_by TEXT REFERENCES users(id) ON DELETE SET NULL,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX gif_items_created ON gif_items(created_at DESC);
  CREATE TABLE user_favorite_gifs (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    gif_key TEXT NOT NULL,
    title TEXT NOT NULL DEFAULT '',
    url TEXT NOT NULL,
    preview_url TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'external',
    created_at INTEGER NOT NULL,
    PRIMARY KEY(user_id, gif_key)
  );
  CREATE TABLE server_roles (
    id TEXT PRIMARY KEY,
    server_id TEXT NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    color TEXT NOT NULL DEFAULT '#94a3b8',
    position INTEGER NOT NULL DEFAULT 0,
    hoist INTEGER NOT NULL DEFAULT 0,
    permissions INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX server_roles_srv ON server_roles(server_id, position DESC);
  CREATE TABLE member_roles (
    server_id TEXT NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role_id TEXT NOT NULL REFERENCES server_roles(id) ON DELETE CASCADE,
    PRIMARY KEY(server_id, user_id, role_id)
  );
  CREATE INDEX member_roles_user ON member_roles(server_id, user_id);
  CREATE TABLE server_bans (
    server_id TEXT NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    banned_by TEXT NOT NULL REFERENCES users(id),
    reason TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    PRIMARY KEY(server_id, user_id)
  );
  CREATE TABLE server_audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    server_id TEXT NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
    actor_id TEXT NOT NULL REFERENCES users(id),
    action TEXT NOT NULL,
    target_label TEXT NOT NULL DEFAULT '',
    details TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
  );
  CREATE INDEX server_audit_srv ON server_audit_logs(server_id, id DESC);
  CREATE TABLE user_media (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK(kind IN ('avatar','banner')),
    mime TEXT NOT NULL,
    size INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  );`,
  `ALTER TABLE users ADD COLUMN server_tag_id TEXT;`,
  `CREATE TABLE password_resets (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at INTEGER NOT NULL
  );`,
  `CREATE TABLE cinema_folders (
    id TEXT PRIMARY KEY, channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
    name TEXT NOT NULL COLLATE NOCASE, owner TEXT NOT NULL REFERENCES users(id),
    UNIQUE(channel_id,name)
  );
  CREATE TABLE cinema_videos (
    id TEXT PRIMARY KEY, channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
    folder TEXT REFERENCES cinema_folders(id) ON DELETE SET NULL,
    owner TEXT NOT NULL REFERENCES users(id), title TEXT NOT NULL, fingerprint TEXT NOT NULL,
    size INTEGER NOT NULL, received INTEGER NOT NULL DEFAULT 0, updated INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'upload', duration REAL NOT NULL DEFAULT 0,
    width INTEGER NOT NULL DEFAULT 0, height INTEGER NOT NULL DEFAULT 0,
    original TEXT, thumb INTEGER DEFAULT 0, metadata TEXT, error TEXT,
    last_played INTEGER, resume REAL NOT NULL DEFAULT 0,
    UNIQUE(channel_id,owner,fingerprint)
  );
  CREATE INDEX cinema_by_channel ON cinema_videos(channel_id,updated DESC);
  CREATE TABLE cinema_variants (
    video TEXT NOT NULL REFERENCES cinema_videos(id) ON DELETE CASCADE,
    height INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'queued', PRIMARY KEY(video,height)
  );`,
  `ALTER TABLE attachments ADD COLUMN spoiler INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE dm_attachments ADD COLUMN spoiler INTEGER NOT NULL DEFAULT 0;`,
  `CREATE TABLE pinned_messages (
    scope TEXT NOT NULL CHECK(scope IN ('channel','dm')),
    scope_id TEXT NOT NULL,
    message_id INTEGER NOT NULL,
    pinned_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    pinned_at INTEGER NOT NULL,
    PRIMARY KEY(scope, scope_id, message_id)
  );
  CREATE INDEX pinned_by_scope ON pinned_messages(scope, scope_id, pinned_at DESC);`,
  `ALTER TABLE users ADD COLUMN cosmetics TEXT NOT NULL DEFAULT '{}';
   ALTER TABLE users ADD COLUMN presence_status TEXT NOT NULL DEFAULT 'online';`,
  `CREATE TABLE user_cartinha_connections (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    cartinha_user_id TEXT NOT NULL,
    nickname TEXT NOT NULL,
    display_name TEXT NOT NULL DEFAULT '',
    session_enc TEXT NOT NULL DEFAULT '',
    snapshot_json TEXT NOT NULL DEFAULT '{}',
    assets_json TEXT NOT NULL DEFAULT '{}',
    show_on_profile INTEGER NOT NULL DEFAULT 1,
    connected_at INTEGER NOT NULL,
    synced_at INTEGER NOT NULL,
    sync_error TEXT NOT NULL DEFAULT ''
  );
  CREATE INDEX idx_cartinha_nickname ON user_cartinha_connections(nickname);`,
  `-- Old sessions cannot prove a public handle. Stop using and discard those secrets.
   UPDATE user_cartinha_connections SET session_enc='', show_on_profile=0;
   CREATE TABLE cartinha_links (
     user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
     player_id TEXT NOT NULL UNIQUE, nickname TEXT NOT NULL COLLATE NOCASE,
     show_on_profile INTEGER NOT NULL DEFAULT 1, connected_at INTEGER NOT NULL
   );`,
  `CREATE TABLE cartinha_cache (nickname TEXT PRIMARY KEY, player_id TEXT NOT NULL, synced_at INTEGER NOT NULL, profile TEXT NOT NULL, assets TEXT NOT NULL);
   CREATE INDEX cartinha_cache_time ON cartinha_cache(synced_at);`,
  `CREATE TABLE music_links (
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     provider TEXT NOT NULL CHECK(provider IN ('spotify','lastfm')),
     account TEXT NOT NULL DEFAULT '', refresh_enc TEXT NOT NULL DEFAULT '',
     sharing INTEGER NOT NULL DEFAULT 0 CHECK(sharing IN (0,1)),
     PRIMARY KEY(user_id,provider)
   );
   CREATE UNIQUE INDEX music_one_source ON music_links(user_id) WHERE sharing=1;`,
  `CREATE TABLE discord_user_links (
     discord_user_id TEXT PRIMARY KEY,
     resenha_user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
     discord_username TEXT NOT NULL DEFAULT '',
     discord_display_name TEXT NOT NULL DEFAULT '',
     discord_avatar TEXT NOT NULL DEFAULT '',
     default_server_id TEXT REFERENCES servers(id) ON DELETE SET NULL,
     default_channel_id TEXT REFERENCES channels(id) ON DELETE SET NULL,
     linked_at INTEGER NOT NULL
   );
   CREATE TABLE discord_guild_configs (
     guild_id TEXT PRIMARY KEY,
     server_id TEXT NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
     channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
     configured_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     configured_by_discord_id TEXT NOT NULL DEFAULT '',
     updated_at INTEGER NOT NULL
   );
   CREATE TABLE discord_link_tokens (
     code TEXT PRIMARY KEY,
     discord_user_id TEXT NOT NULL,
     discord_username TEXT NOT NULL DEFAULT '',
     discord_display_name TEXT NOT NULL DEFAULT '',
     discord_avatar TEXT NOT NULL DEFAULT '',
     guild_id TEXT NOT NULL DEFAULT '',
     expires_at INTEGER NOT NULL
   );
   CREATE INDEX discord_link_tokens_exp ON discord_link_tokens(expires_at);`,
  `CREATE TABLE discord_cartinha_alerts (
     guild_id TEXT PRIMARY KEY,
     channel_id TEXT NOT NULL,
     role_id TEXT NOT NULL DEFAULT '',
     enabled INTEGER NOT NULL DEFAULT 1,
     last_slot_key TEXT NOT NULL DEFAULT '',
     configured_by_discord_id TEXT NOT NULL DEFAULT '',
     updated_at INTEGER NOT NULL
   );`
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
