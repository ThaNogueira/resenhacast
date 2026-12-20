import crypto from 'node:crypto';
import { soundSticker } from './soundSticker.js';
import fs from 'node:fs';
import type { Router, Request, Response, NextFunction } from 'express';
import { all, one, run, transaction } from './database.js';
import { mediaType, removeUploads, uploadPath } from './uploads.js';
import { isAllowedGifUrl, searchAllGifSources, type GifSource } from './gifSources.js';

export const PERM = {
  MANAGE_SERVER: 1,
  MANAGE_ROLES: 2,
  MANAGE_CHANNELS: 4,
  MANAGE_EXPRESSIONS: 8,
  KICK_MEMBERS: 16,
  BAN_MEMBERS: 32,
  MANAGE_MESSAGES: 64,
  ADMINISTRATOR: 128,
} as const;

export interface ExtrasContext {
  route: (fn: (req: Request, res: Response) => unknown) => (req: Request, res: Response, next: NextFunction) => void;
  fail: (status: number, message: string) => never;
  text: (value: unknown, min: number, max: number, field: string) => string;
  singleLineText: (value: unknown, min: number, max: number, field: string) => string;
  hexColor: (value: unknown) => string;
  limit: (key: string, max: number, windowMs: number) => void;
  me: (res: Response) => { user: { id: string; username: string; display_name: string; avatar: string } };
  membership: (userId: string, serverId: string) => Record<string, any> | undefined;
  member: (userId: string, serverId: string, owner?: boolean) => Record<string, any>;
  broadcast: (serverId: string, event: Record<string, unknown>) => void;
  kickFromVoice: (userId: string, serverId: string, reason: string) => Promise<void>;
}

const uuid = () => crypto.randomUUID();

export function userPermissions(userId: string, serverId: string): number {
  const m = one<{ role: string }>('SELECT role FROM server_members WHERE server_id=? AND user_id=?', serverId, userId);
  if (!m) return 0;
  if (m.role === 'owner') return 255;
  const rows = all<{ permissions: number }>(
    'SELECT r.permissions FROM member_roles mr JOIN server_roles r ON r.id=mr.role_id WHERE mr.server_id=? AND mr.user_id=?',
    serverId, userId,
  );
  let mask = 0;
  for (const r of rows) mask |= Number(r.permissions || 0);
  if (mask & PERM.ADMINISTRATOR) return 255;
  return mask;
}

export function hasPerm(userId: string, serverId: string, perm: number): boolean {
  const mask = userPermissions(userId, serverId);
  return (mask & PERM.ADMINISTRATOR) !== 0 || (mask & perm) === perm;
}

export function canManageExpressions(userId: string, serverId: string): boolean {
  if (hasPerm(userId, serverId, PERM.MANAGE_EXPRESSIONS)) return true;
  const m = one<{ role: string }>('SELECT role FROM server_members WHERE server_id=? AND user_id=?', serverId, userId);
  if (!m) return false;
  const srv = one<{ allow_member_expressions: number }>('SELECT allow_member_expressions FROM servers WHERE id=?', serverId);
  return Number(srv?.allow_member_expressions ?? 1) === 1;
}

export function isBannedFromServer(userId: string, serverId: string): boolean {
  return !!one('SELECT 1 FROM server_bans WHERE server_id=? AND user_id=?', serverId, userId);
}

export function logAudit(serverId: string, actorId: string, action: string, targetLabel = '', details = '') {
  run(
    'INSERT INTO server_audit_logs(server_id,actor_id,action,target_label,details,created_at) VALUES (?,?,?,?,?,?)',
    serverId, actorId, action, targetLabel.slice(0, 120), details.slice(0, 300), Date.now(),
  );
}

export function indexGifBytes(bytes: Buffer, title: string, tags: string, userId: string): { id: string; url: string } | null {
  const mime = mediaType(bytes);
  if (mime !== 'image/gif') return null;
  if (bytes.length > 10 * 1024 * 1024) return null;
  const gifId = uuid();
  fs.writeFileSync(uploadPath(gifId), bytes, { flag: 'wx', mode: 0o600 });
  const cleanTitle = title.replace(/\.gif$/i, '').replace(/[_-]+/g, ' ').trim().slice(0, 80) || 'GIF da comunidade';
  const cleanTags = tags.trim().slice(0, 160);
  const url = `/api/gifs/file/${gifId}`;
  run(
    'INSERT INTO gif_items(id,title,tags,url,preview_url,mime,source,width,height,uploaded_by,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
    gifId, cleanTitle, cleanTags, url, url, 'image/gif', 'upload', 0, 0, userId, Date.now(),
  );
  return { id: gifId, url };
}

export function serverRolesList(serverId: string) {
  const roles = all<{ id: string; server_id: string; name: string; color: string; position: number; hoist: number; permissions: number; created_at: number }>(
    'SELECT * FROM server_roles WHERE server_id=? ORDER BY position DESC, created_at ASC',
    serverId,
  );
  const counts = all<{ role_id: string; count: number }>(
    'SELECT role_id, COUNT(*) AS count FROM member_roles WHERE server_id=? GROUP BY role_id',
    serverId,
  );
  const byId = new Map(counts.map((c) => [c.role_id, Number(c.count)]));
  return roles.map((r) => ({ ...r, hoist: Boolean(r.hoist), member_count: byId.get(r.id) || 0 }));
}

export function memberRoleIdsMap(serverId: string): Map<string, string[]> {
  const rows = all<{ user_id: string; role_id: string }>('SELECT user_id, role_id FROM member_roles WHERE server_id=?', serverId);
  const map = new Map<string, string[]>();
  for (const r of rows) {
    const list = map.get(r.user_id) || [];
    list.push(r.role_id);
    map.set(r.user_id, list);
  }
  return map;
}

export function serverExpressionsForUser(userId: string) {
  const emojis = all(
    `SELECT e.id, e.server_id, s.name AS server_name, s.icon AS server_icon, e.name, e.mime, e.animated,
      e.uploaded_by, u.display_name AS uploader_name, u.username AS uploader_username, u.avatar AS uploader_avatar, e.created_at
     FROM server_emojis e
     JOIN server_members sm ON sm.server_id = e.server_id AND sm.user_id = ?
     JOIN servers s ON s.id = e.server_id
     JOIN users u ON u.id = e.uploaded_by
     ORDER BY s.created_at ASC, e.created_at ASC`,
    userId,
  ).map((e) => ({ ...e, animated: Boolean(e.animated), url: `/api/emojis/${e.id}` }));

  const stickers = all(
    `SELECT st.id, st.server_id, s.name AS server_name, s.icon AS server_icon, st.name, st.tags, st.mime, st.animated,
      st.uploaded_by, u.display_name AS uploader_name, u.username AS uploader_username, u.avatar AS uploader_avatar, st.created_at
     FROM server_stickers st
     JOIN server_members sm ON sm.server_id = st.server_id AND sm.user_id = ?
     JOIN servers s ON s.id = st.server_id
     JOIN users u ON u.id = st.uploaded_by
     ORDER BY s.created_at ASC, st.created_at ASC`,
    userId,
  ).map((st) => ({ ...st, animated: Boolean(st.animated), url: `/api/stickers/${st.id}` }));

  const sounds = all(
    `SELECT sd.id, sd.server_id, s.name AS server_name, s.icon AS server_icon, sd.name, sd.emoji, sd.volume, sd.mime, sd.size,
      sd.uploaded_by, u.display_name AS uploader_name, u.username AS uploader_username, u.avatar AS uploader_avatar, sd.created_at
     FROM server_sounds sd
     JOIN server_members sm ON sm.server_id = sd.server_id AND sm.user_id = ?
     JOIN servers s ON s.id = sd.server_id
     JOIN users u ON u.id = sd.uploaded_by
     ORDER BY s.created_at ASC, sd.created_at ASC`,
    userId,
  ).map((sd) => ({ ...sd, url: `/api/sounds/${sd.id}` }));

  return { emojis, stickers, sounds };
}

async function readBinaryBody(req: Request, maxBytes: number, fail: ExtrasContext['fail']): Promise<Buffer> {
  if (req.get('Content-Type') !== 'application/octet-stream') fail(415, 'Envie o arquivo binário.');
  const size = Number(req.get('Content-Length'));
  if (!Number.isSafeInteger(size) || size < 1 || size > maxBytes) {
    fail(413, `O arquivo deve ter até ${(maxBytes / (1024 * 1024)).toFixed(0)} MB.`);
  }
  const chunks: Buffer[] = [];
  let received = 0;
  for await (const chunk of req) {
    received += chunk.length;
    if (received > maxBytes) fail(413, `O arquivo deve ter até ${(maxBytes / (1024 * 1024)).toFixed(0)} MB.`);
    chunks.push(Buffer.from(chunk));
  }
  if (received !== size) fail(400, 'Envio incompleto.');
  return Buffer.concat(chunks);
}

function sendPrivateMedia(res: Response, fileId: string, mime: string, maxAge = 3600) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('Cache-Control', `private, max-age=${maxAge}`);
  res.type(mime);
  res.sendFile(uploadPath(fileId), { dotfiles: 'allow', cacheControl: false }, (err) => {
    if (err && !res.headersSent) res.status(404).end();
  });
}

export function attachServerExtras(api: Router, ctx: ExtrasContext) {
  const { route, fail, text, singleLineText, hexColor, limit, me, membership, member, broadcast, kickFromVoice } = ctx;

  // ---------------- Expressions (Emojis, Stickers, Soundboard) ----------------
  api.get('/expressions', route((_req, res) => {
    res.json(serverExpressionsForUser(me(res).user.id));
  }));

  api.get('/emojis/:id', route((req, res) => {
    const row = one<{ id: string; server_id: string; mime: string }>('SELECT id, server_id, mime FROM server_emojis WHERE id=?', String(req.params.id));
    if (!row) return fail(404, 'Emoji não encontrado.');
    sendPrivateMedia(res, row.id, row.mime, 86400);
  }));

  api.post('/servers/:id/emojis', route(async (req, res) => {
    const serverId = String(req.params.id);
    const myId = me(res).user.id;
    member(myId, serverId);
    if (!canManageExpressions(myId, serverId)) return fail(403, 'Sem permissão para enviar emojis neste servidor.');
    limit(`expr:${myId}`, 30, 60_000);
    const count = Number(one<{ n: number }>('SELECT COUNT(*) AS n FROM server_emojis WHERE server_id=?', serverId)?.n || 0);
    if (count >= 100) return fail(400, 'Limite de 100 emojis atingido neste servidor.');
    const rawName = singleLineText(req.query.name, 2, 32, 'Nome do emoji').replace(/[^A-Za-z0-9_]/g, '_');
    if (rawName.length < 2) return fail(400, 'Use letras, números ou underscore no nome do emoji.');
    if (one('SELECT 1 FROM server_emojis WHERE server_id=? AND name=?', serverId, rawName)) {
      return fail(409, 'Já existe um emoji com esse nome neste servidor.');
    }
    const bytes = await readBinaryBody(req, 2 * 1024 * 1024, fail);
    const mime = mediaType(bytes);
    if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(mime)) {
      return fail(400, 'Envie PNG, JPG, WebP ou GIF animado.');
    }
    const emojiId = uuid();
    const animated = mime === 'image/gif' ? 1 : 0;
    const now = Date.now();
    fs.writeFileSync(uploadPath(emojiId), bytes, { flag: 'wx', mode: 0o600 });
    try {
      run(
        'INSERT INTO server_emojis(id,server_id,name,mime,animated,uploaded_by,created_at) VALUES (?,?,?,?,?,?,?)',
        emojiId, serverId, rawName, mime, animated, myId, now,
      );
    } catch (error) {
      removeUploads([emojiId]);
      throw error;
    }
    logAudit(serverId, myId, 'emoji.create', `:${rawName}:`);
    const u = me(res).user;
    const srv = one<{ name: string; icon: string }>('SELECT name, icon FROM servers WHERE id=?', serverId);
    const emoji = {
      id: emojiId, server_id: serverId, server_name: srv?.name || '', server_icon: srv?.icon || '',
      name: rawName, mime, animated: Boolean(animated), uploaded_by: myId,
      uploader_name: u.display_name, uploader_username: u.username, uploader_avatar: u.avatar,
      created_at: now, url: `/api/emojis/${emojiId}`,
    };
    broadcast(serverId, { type: 'expressions:update', serverId });
    res.status(201).json({ emoji });
  }));

  api.patch('/servers/:id/emojis/:emojiId', route((req, res) => {
    const serverId = String(req.params.id);
    const emojiId = String(req.params.emojiId);
    const myId = me(res).user.id;
    member(myId, serverId);
    const row = one<{ id: string; name: string; uploaded_by: string }>('SELECT id, name, uploaded_by FROM server_emojis WHERE id=? AND server_id=?', emojiId, serverId);
    if (!row) return fail(404, 'Emoji não encontrado.');
    if (row.uploaded_by !== myId && !hasPerm(myId, serverId, PERM.MANAGE_EXPRESSIONS)) {
      return fail(403, 'Sem permissão para renomear este emoji.');
    }
    const name = singleLineText(req.body?.name, 2, 32, 'Nome do emoji').replace(/[^A-Za-z0-9_]/g, '_');
    if (name.length < 2) return fail(400, 'Nome inválido.');
    if (one('SELECT 1 FROM server_emojis WHERE server_id=? AND name=? AND id!=?', serverId, name, emojiId)) {
      return fail(409, 'Já existe um emoji com esse nome.');
    }
    run('UPDATE server_emojis SET name=? WHERE id=?', name, emojiId);
    logAudit(serverId, myId, 'emoji.update', `:${name}:`, `Renomeado de :${row.name}:`);
    broadcast(serverId, { type: 'expressions:update', serverId });
    res.json({ ok: true, name });
  }));

  api.delete('/servers/:id/emojis/:emojiId', route((req, res) => {
    const serverId = String(req.params.id);
    const emojiId = String(req.params.emojiId);
    const myId = me(res).user.id;
    member(myId, serverId);
    const row = one<{ id: string; name: string; uploaded_by: string }>('SELECT id, name, uploaded_by FROM server_emojis WHERE id=? AND server_id=?', emojiId, serverId);
    if (!row) return fail(404, 'Emoji não encontrado.');
    if (row.uploaded_by !== myId && !hasPerm(myId, serverId, PERM.MANAGE_EXPRESSIONS)) {
      return fail(403, 'Sem permissão para remover este emoji.');
    }
    run('DELETE FROM server_emojis WHERE id=?', emojiId);
    removeUploads([emojiId]);
    logAudit(serverId, myId, 'emoji.delete', `:${row.name}:`);
    broadcast(serverId, { type: 'expressions:update', serverId });
    res.json({ ok: true });
  }));

  api.get('/stickers/:id', route((req, res) => {
    const row = one<{ id: string; mime: string }>('SELECT id, mime FROM server_stickers WHERE id=?', String(req.params.id));
    if (!row) return fail(404, 'Figurinha não encontrada.');
    sendPrivateMedia(res, row.id, row.mime, 86400);
  }));

  api.post('/servers/:id/stickers', route(async (req, res) => {
    const serverId = String(req.params.id);
    const myId = me(res).user.id;
    member(myId, serverId);
    if (!canManageExpressions(myId, serverId)) return fail(403, 'Sem permissão para enviar figurinhas neste servidor.');
    limit(`expr:${myId}`, 30, 60_000);
    const count = Number(one<{ n: number }>('SELECT COUNT(*) AS n FROM server_stickers WHERE server_id=?', serverId)?.n || 0);
    if (count >= 60) return fail(400, 'Limite de 60 figurinhas atingido neste servidor.');
    const name = singleLineText(req.query.name, 2, 32, 'Nome da figurinha');
    const tags = req.query.tags ? singleLineText(req.query.tags, 0, 80, 'Tags') : '';
    let bytes = await readBinaryBody(req, 25 * 1024 * 1024, fail);
    let mime = mediaType(bytes);
    if (mime === 'video/webm' || bytes.toString('ascii', 4, 8) === 'ftyp') {
      bytes = await soundSticker(bytes, mime === 'video/webm', fail);
      mime = 'video/mp4';
    } else if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(mime)) {
      return fail(400, 'Envie uma imagem, GIF ou vídeo com áudio de até 8 segundos.');
    } else if (bytes.length > 4 * 1024 ** 2) return fail(413, 'Imagens devem ter até 4 MB.');
    if (!canManageExpressions(myId, serverId)) return fail(403, 'Sem permissão para enviar figurinhas.');
    if (Number(one('SELECT COUNT(*) AS n FROM server_stickers WHERE server_id=?', serverId)?.n) >= 60)
      return fail(400, 'Limite de 60 figurinhas atingido neste servidor.');
    const stickerId = uuid();
    const animated = mime === 'image/gif' || mime === 'video/mp4' ? 1 : 0;
    const now = Date.now();
    fs.writeFileSync(uploadPath(stickerId), bytes, { flag: 'wx', mode: 0o600 });
    try {
      run(
        'INSERT INTO server_stickers(id,server_id,name,tags,mime,animated,uploaded_by,created_at) VALUES (?,?,?,?,?,?,?,?)',
        stickerId, serverId, name, tags, mime, animated, myId, now,
      );
    } catch (error) {
      removeUploads([stickerId]);
      throw error;
    }
    logAudit(serverId, myId, 'sticker.create', name);
    const u = me(res).user;
    const srv = one<{ name: string; icon: string }>('SELECT name, icon FROM servers WHERE id=?', serverId);
    const sticker = {
      id: stickerId, server_id: serverId, server_name: srv?.name || '', server_icon: srv?.icon || '',
      name, tags, mime, animated: Boolean(animated), uploaded_by: myId,
      uploader_name: u.display_name, uploader_username: u.username, uploader_avatar: u.avatar,
      created_at: now, url: `/api/stickers/${stickerId}`,
    };
    broadcast(serverId, { type: 'expressions:update', serverId });
    res.status(201).json({ sticker });
  }));

  api.delete('/servers/:id/stickers/:stickerId', route((req, res) => {
    const serverId = String(req.params.id);
    const stickerId = String(req.params.stickerId);
    const myId = me(res).user.id;
    member(myId, serverId);
    const row = one<{ id: string; name: string; uploaded_by: string }>('SELECT id, name, uploaded_by FROM server_stickers WHERE id=? AND server_id=?', stickerId, serverId);
    if (!row) return fail(404, 'Figurinha não encontrada.');
    if (row.uploaded_by !== myId && !hasPerm(myId, serverId, PERM.MANAGE_EXPRESSIONS)) {
      return fail(403, 'Sem permissão para remover esta figurinha.');
    }
    run('DELETE FROM server_stickers WHERE id=?', stickerId);
    removeUploads([stickerId]);
    logAudit(serverId, myId, 'sticker.delete', row.name);
    broadcast(serverId, { type: 'expressions:update', serverId });
    res.json({ ok: true });
  }));

  api.get('/sounds/:id', route((req, res) => {
    const row = one<{ id: string; server_id: string; mime: string }>('SELECT id, server_id, mime FROM server_sounds WHERE id=?', String(req.params.id));
    if (!row) return fail(404, 'Som não encontrado.');
    sendPrivateMedia(res, row.id, row.mime, 86400);
  }));

  api.post('/servers/:id/sounds', route(async (req, res) => {
    const serverId = String(req.params.id);
    const myId = me(res).user.id;
    member(myId, serverId);
    if (!canManageExpressions(myId, serverId)) return fail(403, 'Sem permissão para enviar sons neste servidor.');
    limit(`expr:${myId}`, 25, 60_000);
    const count = Number(one<{ n: number }>('SELECT COUNT(*) AS n FROM server_sounds WHERE server_id=?', serverId)?.n || 0);
    if (count >= 48) return fail(400, 'Limite de 48 efeitos sonoros atingido neste servidor.');
    const name = singleLineText(req.query.name, 1, 32, 'Nome do som');
    const emoji = req.query.emoji ? singleLineText(req.query.emoji, 1, 16, 'Emoji') : '🔊';
    const rawVol = req.query.volume === undefined ? 1 : Number(req.query.volume);
    const volume = Number.isFinite(rawVol) ? Math.max(0.1, Math.min(1, rawVol)) : 1;
    const bytes = await readBinaryBody(req, 3 * 1024 * 1024, fail);
    const mime = mediaType(bytes);
    if (!['audio/mpeg', 'audio/ogg', 'audio/wav', 'video/webm', 'video/mp4'].includes(mime)) {
      return fail(400, 'Envie áudio MP3, OGG ou WAV (até 3 MB).');
    }
    const audioMime = mime === 'video/webm' ? 'audio/webm' : mime === 'video/mp4' ? 'audio/mp4' : mime;
    const soundId = uuid();
    const now = Date.now();
    fs.writeFileSync(uploadPath(soundId), bytes, { flag: 'wx', mode: 0o600 });
    try {
      run(
        'INSERT INTO server_sounds(id,server_id,name,emoji,volume,mime,size,uploaded_by,created_at) VALUES (?,?,?,?,?,?,?,?,?)',
        soundId, serverId, name, emoji, volume, audioMime, bytes.length, myId, now,
      );
    } catch (error) {
      removeUploads([soundId]);
      throw error;
    }
    logAudit(serverId, myId, 'sound.create', `${emoji} ${name}`);
    const u = me(res).user;
    const srv = one<{ name: string; icon: string }>('SELECT name, icon FROM servers WHERE id=?', serverId);
    const sound = {
      id: soundId, server_id: serverId, server_name: srv?.name || '', server_icon: srv?.icon || '',
      name, emoji, volume, mime: audioMime, size: bytes.length, uploaded_by: myId,
      uploader_name: u.display_name, uploader_username: u.username, uploader_avatar: u.avatar,
      created_at: now, url: `/api/sounds/${soundId}`,
    };
    broadcast(serverId, { type: 'expressions:update', serverId });
    res.status(201).json({ sound });
  }));

  api.delete('/servers/:id/sounds/:soundId', route((req, res) => {
    const serverId = String(req.params.id);
    const soundId = String(req.params.soundId);
    const myId = me(res).user.id;
    member(myId, serverId);
    const row = one<{ id: string; name: string; uploaded_by: string }>('SELECT id, name, uploaded_by FROM server_sounds WHERE id=? AND server_id=?', soundId, serverId);
    if (!row) return fail(404, 'Som não encontrado.');
    if (row.uploaded_by !== myId && !hasPerm(myId, serverId, PERM.MANAGE_EXPRESSIONS)) {
      return fail(403, 'Sem permissão para remover este som.');
    }
    run('DELETE FROM server_sounds WHERE id=?', soundId);
    removeUploads([soundId]);
    logAudit(serverId, myId, 'sound.delete', row.name);
    broadcast(serverId, { type: 'expressions:update', serverId });
    res.json({ ok: true });
  }));

  // ---------------- GIFs (Multi-source + ResenhaCast DB + Favorites) ----------------
  api.get('/gifs/file/:id', route((req, res) => {
    const row = one<{ id: string; mime: string }>('SELECT id, mime FROM gif_items WHERE id=?', String(req.params.id));
    if (!row) return fail(404, 'GIF não encontrado.');
    sendPrivateMedia(res, row.id, row.mime || 'image/gif', 86400);
  }));

  api.get('/gifs/search', route(async (req, res) => {
    const myId = me(res).user.id;
    limit(`gifsearch:${myId}`, 45, 60_000);
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 80) : '';
    const srcRaw = typeof req.query.source === 'string' ? req.query.source.trim().toLowerCase() : 'all';
    const source = (['all', 'resenha', 'tenor', 'giphy', 'klipy'].includes(srcRaw) ? srcRaw : 'all') as 'all' | GifSource;
    const items = await searchAllGifSources(q, source, 36);
    res.json({ items });
  }));

  api.get('/gifs/trending', route(async (req, res) => {
    const myId = me(res).user.id;
    limit(`gifsearch:${myId}`, 45, 60_000);
    const items = await searchAllGifSources('', 'all', 36);
    res.json({ items });
  }));

  api.get('/gifs/favorites', route((_req, res) => {
    const items = all<{ gif_key: string; title: string; url: string; preview_url: string; source: string; created_at: number }>(
      'SELECT gif_key, title, url, preview_url, source, created_at FROM user_favorite_gifs WHERE user_id=? ORDER BY created_at DESC LIMIT 200',
      me(res).user.id,
    ).map((r) => ({ key: r.gif_key, title: r.title, url: r.url, preview_url: r.preview_url, source: r.source, created_at: r.created_at }));
    res.json({ items });
  }));

  api.post('/gifs/favorites', route((req, res) => {
    const myId = me(res).user.id;
    const url = singleLineText(req.body?.url, 6, 1000, 'URL do GIF');
    const previewUrl = req.body?.preview_url ? singleLineText(req.body.preview_url, 6, 1000, 'Prévia') : url;
    if (!isAllowedGifUrl(url) || !isAllowedGifUrl(previewUrl)) return fail(400, 'Origem de GIF não permitida.');
    const key = singleLineText(req.body?.key || url, 2, 300, 'Chave');
    const title = req.body?.title ? singleLineText(req.body.title, 0, 120, 'Título') : 'GIF favorito';
    const source = req.body?.source ? singleLineText(req.body.source, 1, 24, 'Fonte') : 'external';
    const existing = one('SELECT 1 FROM user_favorite_gifs WHERE user_id=? AND gif_key=?', myId, key);
    if (existing) {
      run('DELETE FROM user_favorite_gifs WHERE user_id=? AND gif_key=?', myId, key);
      res.json({ favorited: false, key });
      return;
    }
    run(
      'INSERT OR REPLACE INTO user_favorite_gifs(user_id,gif_key,title,url,preview_url,source,created_at) VALUES (?,?,?,?,?,?,?)',
      myId, key, title, url, previewUrl, source, Date.now(),
    );
    res.status(201).json({ favorited: true, key });
  }));

  api.post('/gifs/upload', route(async (req, res) => {
    const myId = me(res).user.id;
    limit(`gifupload:${myId}`, 15, 60_000);
    const title = req.query.title ? singleLineText(req.query.title, 1, 80, 'Título do GIF') : 'GIF da comunidade';
    const tags = req.query.tags ? singleLineText(req.query.tags, 0, 160, 'Tags') : '';
    const bytes = await readBinaryBody(req, 10 * 1024 * 1024, fail);
    const mime = mediaType(bytes);
    if (mime !== 'image/gif' && mime !== 'image/webp') return fail(400, 'Envie um arquivo GIF ou WebP animado (até 10 MB).');
    const gifId = uuid();
    const url = `/api/gifs/file/${gifId}`;
    const now = Date.now();
    fs.writeFileSync(uploadPath(gifId), bytes, { flag: 'wx', mode: 0o600 });
    try {
      run(
        'INSERT INTO gif_items(id,title,tags,url,preview_url,mime,source,width,height,uploaded_by,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
        gifId, title, tags, url, url, mime, 'upload', 0, 0, myId, now,
      );
    } catch (error) {
      removeUploads([gifId]);
      throw error;
    }
    res.status(201).json({
      gif: { key: `resenha:${gifId}`, title, url, preview_url: url, source: 'resenha' },
    });
  }));

  // ---------------- User Animated Media (Avatar & Banner GIFs) ----------------
  api.get('/user-media/:id', route((req, res) => {
    const row = one<{ id: string; mime: string }>('SELECT id, mime FROM user_media WHERE id=?', String(req.params.id));
    if (!row) return fail(404, 'Mídia não encontrada.');
    sendPrivateMedia(res, row.id, row.mime, 86400);
  }));

  api.post('/auth/me/media', route(async (req, res) => {
    const myId = me(res).user.id;
    limit(`usermedia:${myId}`, 12, 60_000);
    const kind = req.query.kind === 'banner' ? 'banner' : req.query.kind === 'avatar' ? 'avatar' : '';
    if (!kind) return fail(400, 'Informe kind=avatar ou kind=banner.');
    const bytes = await readBinaryBody(req, 5 * 1024 * 1024, fail);
    const mime = mediaType(bytes);
    if (!['image/gif', 'image/png', 'image/jpeg', 'image/webp'].includes(mime)) {
      return fail(400, 'Use GIF, PNG, JPG ou WebP (até 5 MB).');
    }
    const mediaId = uuid();
    fs.writeFileSync(uploadPath(mediaId), bytes, { flag: 'wx', mode: 0o600 });
    try {
      run(
        'INSERT INTO user_media(id,user_id,kind,mime,size,created_at) VALUES (?,?,?,?,?,?)',
        mediaId, myId, kind, mime, bytes.length, Date.now(),
      );
    } catch (error) {
      removeUploads([mediaId]);
      throw error;
    }
    res.status(201).json({ url: `/api/user-media/${mediaId}`, mime });
  }));

  // ---------------- Server Roles ----------------
  api.get('/servers/:id/roles', route((req, res) => {
    const serverId = String(req.params.id);
    member(me(res).user.id, serverId);
    res.json({ roles: serverRolesList(serverId) });
  }));

  api.post('/servers/:id/roles', route((req, res) => {
    const serverId = String(req.params.id);
    const myId = me(res).user.id;
    if (!hasPerm(myId, serverId, PERM.MANAGE_ROLES)) return fail(403, 'Sem permissão para gerenciar cargos.');
    const count = Number(one<{ n: number }>('SELECT COUNT(*) AS n FROM server_roles WHERE server_id=?', serverId)?.n || 0);
    if (count >= 40) return fail(400, 'Limite de 40 cargos por servidor atingido.');
    const name = singleLineText(req.body?.name ?? 'Novo cargo', 1, 32, 'Nome do cargo');
    const color = req.body?.color ? hexColor(req.body.color) : '#39B9EB';
    const hoist = req.body?.hoist ? 1 : 0;
    const permissions = Number.isInteger(req.body?.permissions) ? (Number(req.body.permissions) & 255) : 0;
    const maxPos = Number(one<{ p: number }>('SELECT coalesce(max(position), 0) AS p FROM server_roles WHERE server_id=?', serverId)?.p || 0);
    const roleId = uuid();
    const now = Date.now();
    run(
      'INSERT INTO server_roles(id,server_id,name,color,position,hoist,permissions,created_at) VALUES (?,?,?,?,?,?,?,?)',
      roleId, serverId, name, color || '#39B9EB', maxPos + 1, hoist, permissions, now,
    );
    logAudit(serverId, myId, 'role.create', name);
    broadcast(serverId, { type: 'server:update', serverId });
    res.status(201).json({
      role: { id: roleId, server_id: serverId, name, color: color || '#39B9EB', position: maxPos + 1, hoist: Boolean(hoist), permissions, created_at: now, member_count: 0 },
    });
  }));

  api.patch('/servers/:id/roles/:roleId', route((req, res) => {
    const serverId = String(req.params.id);
    const roleId = String(req.params.roleId);
    const myId = me(res).user.id;
    if (!hasPerm(myId, serverId, PERM.MANAGE_ROLES)) return fail(403, 'Sem permissão para editar cargos.');
    const existing = one<any>('SELECT * FROM server_roles WHERE id=? AND server_id=?', roleId, serverId);
    if (!existing) return fail(404, 'Cargo não encontrado.');
    const name = req.body?.name === undefined ? existing.name : singleLineText(req.body.name, 1, 32, 'Nome do cargo');
    const color = req.body?.color === undefined ? existing.color : (hexColor(req.body.color) || '#94a3b8');
    const hoist = req.body?.hoist === undefined ? existing.hoist : (req.body.hoist ? 1 : 0);
    const permissions = req.body?.permissions === undefined ? existing.permissions : (Number(req.body.permissions) & 255);
    const position = req.body?.position === undefined ? existing.position : Math.max(0, Math.min(999, Number(req.body.position) || 0));
    run('UPDATE server_roles SET name=?, color=?, hoist=?, permissions=?, position=? WHERE id=?', name, color, hoist, permissions, position, roleId);
    logAudit(serverId, myId, 'role.update', name);
    broadcast(serverId, { type: 'server:update', serverId });
    res.json({ ok: true });
  }));

  api.delete('/servers/:id/roles/:roleId', route((req, res) => {
    const serverId = String(req.params.id);
    const roleId = String(req.params.roleId);
    const myId = me(res).user.id;
    if (!hasPerm(myId, serverId, PERM.MANAGE_ROLES)) return fail(403, 'Sem permissão para excluir cargos.');
    const existing = one<{ name: string }>('SELECT name FROM server_roles WHERE id=? AND server_id=?', roleId, serverId);
    if (!existing) return fail(404, 'Cargo não encontrado.');
    run('DELETE FROM server_roles WHERE id=?', roleId);
    logAudit(serverId, myId, 'role.delete', existing.name);
    broadcast(serverId, { type: 'server:update', serverId });
    res.json({ ok: true });
  }));

  api.put('/servers/:id/members/:userId/roles', route((req, res) => {
    const serverId = String(req.params.id);
    const targetId = String(req.params.userId);
    const myId = me(res).user.id;
    if (!hasPerm(myId, serverId, PERM.MANAGE_ROLES)) return fail(403, 'Sem permissão para atribuir cargos.');
    if (!membership(targetId, serverId)) return fail(404, 'Membro não encontrado neste servidor.');
    const rawIds = Array.isArray(req.body?.roleIds) ? req.body.roleIds : [];
    const validIds = [...new Set(rawIds.filter((v: unknown) => typeof v === 'string'))] as string[];
    const allowedRoles = new Set(all<{ id: string }>('SELECT id FROM server_roles WHERE server_id=?', serverId).map((r) => r.id));
    const filtered = validIds.filter((rid) => allowedRoles.has(rid));
    transaction(() => {
      run('DELETE FROM member_roles WHERE server_id=? AND user_id=?', serverId, targetId);
      for (const rid of filtered) {
        run('INSERT OR IGNORE INTO member_roles(server_id,user_id,role_id) VALUES (?,?,?)', serverId, targetId, rid);
      }
    });
    const targetUser = one<{ display_name: string }>('SELECT display_name FROM users WHERE id=?', targetId);
    logAudit(serverId, myId, 'member.roles', targetUser?.display_name || targetId, `${filtered.length} cargo(s)`);
    broadcast(serverId, { type: 'server:update', serverId });
    res.json({ roleIds: filtered });
  }));

  // ---------------- Server Bans ----------------
  api.get('/servers/:id/bans', route((req, res) => {
    const serverId = String(req.params.id);
    const myId = me(res).user.id;
    if (!hasPerm(myId, serverId, PERM.BAN_MEMBERS)) return fail(403, 'Sem permissão para ver banimentos.');
    const bans = all(
      `SELECT b.user_id, b.reason, b.created_at, u.username, u.display_name, u.avatar,
        a.display_name AS banned_by_name
       FROM server_bans b
       JOIN users u ON u.id = b.user_id
       JOIN users a ON a.id = b.banned_by
       WHERE b.server_id=?
       ORDER BY b.created_at DESC`,
      serverId,
    );
    res.json({ bans });
  }));

  api.post('/servers/:id/bans', route(async (req, res) => {
    const serverId = String(req.params.id);
    const myId = me(res).user.id;
    if (!hasPerm(myId, serverId, PERM.BAN_MEMBERS)) return fail(403, 'Sem permissão para banir membros.');
    const targetId = singleLineText(req.body?.userId, 1, 80, 'Usuário');
    const reason = req.body?.reason ? text(req.body.reason, 0, 200, 'Motivo') : '';
    const srv = one<{ owner_id: string }>('SELECT owner_id FROM servers WHERE id=?', serverId);
    if (!srv) return fail(404, 'Servidor não encontrado.');
    if (targetId === srv.owner_id) return fail(400, 'Não é possível banir o owner do servidor.');
    if (targetId === myId) return fail(400, 'Você não pode banir a si mesmo.');
    const targetUser = one<{ id: string; display_name: string }>('SELECT id, display_name FROM users WHERE id=?', targetId);
    if (!targetUser) return fail(404, 'Usuário não encontrado.');
    transaction(() => {
      run('INSERT OR REPLACE INTO server_bans(server_id,user_id,banned_by,reason,created_at) VALUES (?,?,?,?,?)', serverId, targetId, myId, reason, Date.now());
      run('DELETE FROM member_roles WHERE server_id=? AND user_id=?', serverId, targetId);
      run('DELETE FROM server_members WHERE server_id=? AND user_id=?', serverId, targetId);
    });
    await kickFromVoice(targetId, serverId, 'Você foi banido deste servidor.');
    logAudit(serverId, myId, 'member.ban', targetUser.display_name, reason);
    broadcast(serverId, { type: 'member:leave', userId: targetId, serverId });
    res.status(201).json({ ok: true });
  }));

  api.delete('/servers/:id/bans/:userId', route((req, res) => {
    const serverId = String(req.params.id);
    const targetId = String(req.params.userId);
    const myId = me(res).user.id;
    if (!hasPerm(myId, serverId, PERM.BAN_MEMBERS)) fail(403, 'Sem permissão para desbanir.');
    const targetUser = one<{ display_name: string }>('SELECT display_name FROM users WHERE id=?', targetId);
    run('DELETE FROM server_bans WHERE server_id=? AND user_id=?', serverId, targetId);
    logAudit(serverId, myId, 'member.unban', targetUser?.display_name || targetId);
    res.json({ ok: true });
  }));

  // ---------------- Server Audit Logs ----------------
  api.get('/servers/:id/audit-logs', route((req, res) => {
    const serverId = String(req.params.id);
    const myId = me(res).user.id;
    if (!hasPerm(myId, serverId, PERM.MANAGE_SERVER) && !hasPerm(myId, serverId, PERM.BAN_MEMBERS) && !hasPerm(myId, serverId, PERM.MANAGE_ROLES)) {
      fail(403, 'Sem permissão para ver o registro de auditoria.');
    }
    const logs = all(
      `SELECT l.id, l.action, l.target_label, l.details, l.created_at,
        l.actor_id, u.display_name AS actor_name, u.username AS actor_username, u.avatar AS actor_avatar
       FROM server_audit_logs l
       JOIN users u ON u.id = l.actor_id
       WHERE l.server_id=?
       ORDER BY l.id DESC
       LIMIT 100`,
      serverId,
    );
    res.json({ logs });
  }));
}
