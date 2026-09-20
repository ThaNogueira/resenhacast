// Online, consistent SQLite backup. Does not run application migrations.
import { DatabaseSync, backup } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

const source = path.resolve(process.env.DATABASE_PATH || 'data/resenhacast.sqlite');
const destination = process.argv[2] && path.resolve(process.argv[2]);
if (!destination || destination === source || fs.existsSync(destination)) throw new Error('Provide a new backup filename, distinct from the database.');
if (!fs.existsSync(source)) throw new Error('Database does not exist.');
fs.mkdirSync(path.dirname(destination), { recursive: true, mode: 0o700 });
const database = new DatabaseSync(source, { readOnly: true });
try {
  await backup(database, destination);
  fs.chmodSync(destination, 0o600);
  console.log('Consistent SQLite backup completed.');
} finally { database.close(); }
