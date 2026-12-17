// Operator-only CLI. Pipe stdout directly to the private delivery channel.
import { createHash, randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const username = process.argv[2]?.replace(/^@/, '');
if (!username || !/^[a-z0-9_]{3,24}$/i.test(username)) throw new Error('Informe o username exato.');
const origin = new URL(process.env.APP_ORIGIN || '');
if (origin.protocol !== 'https:' && !(process.env.NODE_ENV === 'test' && origin.hostname === '127.0.0.1')) {
  throw new Error('APP_ORIGIN precisa de HTTPS.');
}
if (!process.env.DATABASE_PATH) throw new Error('DATABASE_PATH obrigatório.');
const db = new DatabaseSync(process.env.DATABASE_PATH);
try {
  const token = randomBytes(32).toString('base64url');
  const hash = createHash('sha256').update(token).digest('hex');
  const result = db.prepare(`
    INSERT INTO password_resets(user_id, token_hash, expires_at)
    SELECT id, ?, ? FROM users WHERE username = ? AND password_hash LIKE 'scrypt$%'
    ON CONFLICT(user_id) DO UPDATE SET token_hash=excluded.token_hash, expires_at=excluded.expires_at
  `).run(hash, Date.now() + 30 * 60_000, username);
  if (!result.changes) throw new Error('Conta com senha local não encontrada.');
  process.stdout.write(origin.origin + '/redefinir-senha#' + token);
} finally {
  db.close();
}
