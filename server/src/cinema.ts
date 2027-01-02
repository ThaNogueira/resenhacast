import express, { type Request, type Response, type NextFunction } from 'express';
import { randomUUID } from 'node:crypto';
import { mkdir, open, readFile, copyFile, link, stat } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { all, one, run } from './database.js';
import { createProcessor, cinemaRoot, metadata, space, tmdb, videoPath } from './cinemaMedia.js';
import { MagnetManager } from './cinemaMagnet.js';
import { UploadedSubtitleStore, type SubtitleTrackMeta } from './cinemaSubtitles.js';
import { searchYouTubeVideos } from './cinemaYoutube.js';

const exec = promisify(execFile);
const ffmpeg = process.env.FFMPEG_PATH || 'ffmpeg';

export type CinemaQueueItem = {
  qid: string;
  sourceType: 'library' | 'magnet' | 'youtube';
  videoId?: string;
  youtubeId?: string;
  magnetUri?: string;
  magnetInfoHash?: string;
  magnetFileIndex?: number;
  storageMode?: 'temp' | 'permanent';
  quality?: '480' | '720' | '1080';
  title: string;
  duration: number;
  thumb?: number;
  addedById: string;
  addedByName: string;
  addedAt: number;
  resume?: boolean;
};
type Session = {
  id: string;
  position: number;
  playing: boolean;
  buffering?: boolean;
  at: number;
  duration: number;
  version: number;
  starterId?: string;
  starterName?: string;
  sourceType?: 'library' | 'magnet' | 'youtube';
  youtubeId?: string;
  title?: string;
  remux?: boolean;
  playbackMode?: 'direct' | 'hls';
  hlsRevision?: number;
  hlsTag?: string;
  hlsBaseOffset?: number;
  hlsReadySeconds?: number;
  hlsFinished?: boolean;
  bufferedUntil?: number;
  subtitles?: SubtitleTrackMeta[];
  activeSubtitleId?: string | null;
};
type Access = { uid: string; displayName?: string; manageChannels: boolean; canDeleteVideos: boolean; isAdmin?: boolean; inVoice: boolean };
const BLOCK = 4 * 1024 ** 2;
const heights = (h: number, original: boolean) => [
  ...new Set([360, 480, 720, 1080, 1440].filter((n) => n < h).concat(original ? [] : [h])),
];

function parseYouTubeId(raw: string): string | null {
  const input = raw.trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(input)) return input;
  try {
    const u = new URL(input);
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'youtu.be') {
      const seg = u.pathname.split('/').filter(Boolean)[0] || '';
      return /^[A-Za-z0-9_-]{11}$/.test(seg) ? seg : null;
    }
    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com' || host === 'youtube-nocookie.com') {
      const v = u.searchParams.get('v') || '';
      if (/^[A-Za-z0-9_-]{11}$/.test(v)) return v;
      const parts = u.pathname.split('/').filter(Boolean);
      if (['shorts', 'embed', 'live', 'v'].includes(parts[0] || '') && /^[A-Za-z0-9_-]{11}$/.test(parts[1] || '')) {
        return parts[1];
      }
    }
  } catch {}
  return null;
}

async function fetchYouTubeTitle(videoId: string): Promise<string> {
  try {
    const res = await fetch(`https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}&format=json`, {
      signal: AbortSignal.timeout(2500),
    });
    if (res.ok) {
      const data = await res.json() as { title?: string };
      if (typeof data.title === 'string' && data.title.trim()) {
        return data.title.trim().slice(0, 180);
      }
    }
  } catch {}
  return `YouTube · ${videoId}`;
}

export function createCinema(
  access: (res: Response, channel: string) => Access,
  notify: (channel: string, event: object) => void,
  fail: (status: number, message: string) => never,
  text: (value: unknown, min: number, max: number, label: string) => string,
  limit: (key: string, max: number, ms: number) => void,
  onThumb?: (channel: string, ownerId: string, mime: string, data: Buffer) => void,
) {
  const router = express.Router();
  const sessions = new Map<string, Session>();
  const queues = new Map<string, CinemaQueueItem[]>();
  const pendingQueuedMagnet = new Map<string, CinemaQueueItem>();
  const advancing = new Set<string>();
  const busy = new Set<string>();
  const readers = new Map<string, Set<Response>>();
  const isAdminOf = (a: Access) => Boolean(a.isAdmin || a.canDeleteVideos);
  const canControlSession = (s: Session, a: Access) => isAdminOf(a) || s.starterId === a.uid;
  const requireVoice = (a: Access) => {
    if (!a.inVoice) fail(403, 'Entre neste canal de voz para assistir ou controlar a reprodução.');
  };
  function stopReaders(id: string) {
    for (const response of readers.get(id) ?? []) response.destroy();
    readers.delete(id);
  }
  let serial = 0;
  const refresh = (channel: string) => notify(channel, { type: 'cinema:library', channelId: channel });
  const worker = createProcessor(refresh);
  const lastThumbAt = new Map<string, number>();
  const subtitles = new UploadedSubtitleStore(path.join(cinemaRoot, 'subtitles'));
  const buildSubList = (channel: string) => [
    ...magnets.listAvailableSubtitles(channel),
    ...subtitles.list(channel),
  ];
  const pickDefaultSub = (list: SubtitleTrackMeta[]): string | null => {
    const pt = list.find((t) => /^(?:por|pt)/i.test(t.language) || /portugu|pt[-_ ]?br/i.test(t.label));
    if (pt) return pt.id;
    const tor = list.find((t) => t.source === 'torrent');
    return tor?.id ?? null;
  };
  const magnets = new MagnetManager(
    (channel, snap) => {
      const s = sessions.get(channel);
      if (snap && pendingQueuedMagnet.has(channel) && snap.files.length > 0) {
        const pending = pendingQueuedMagnet.get(channel)!;
        pendingQueuedMagnet.delete(channel);
        const preferredIdx = pending.magnetFileIndex !== undefined
          ? pending.magnetFileIndex
          : snap.selectedFileIndex;
        if (preferredIdx !== null && preferredIdx !== undefined && snap.selectedFileIndex !== preferredIdx) {
          magnets.selectFile(channel, preferredIdx);
        }
        try {
          startMagnetFromSnap(channel, pending.addedById, pending.addedByName);
          publish(channel);
        } catch { /* wait for error state */ }
      }
      if (snap && s && s.sourceType === 'magnet') {
        let changed = false;
        if (snap.duration > 0 && s.duration <= 0) {
          s.duration = snap.duration;
          changed = true;
        }
        if (
          s.hlsRevision !== snap.hlsRevision ||
          s.hlsTag !== snap.hlsTag ||
          s.hlsBaseOffset !== snap.hlsBaseOffset ||
          s.playbackMode !== snap.playbackMode
        ) {
          s.playbackMode = snap.playbackMode;
          s.hlsRevision = snap.hlsRevision;
          s.hlsTag = snap.hlsTag;
          s.hlsBaseOffset = snap.hlsBaseOffset;
          s.hlsReadySeconds = snap.readySeconds;
          s.hlsFinished = !!snap.hlsFinished;
          s.bufferedUntil = snap.playbackMode === 'hls'
            ? (snap.hlsFinished && s.hlsBaseOffset === 0 && s.duration > 0 ? s.duration : snap.hlsBaseOffset + snap.readySeconds)
            : (snap.totalSize > 0 && s.duration > 0 ? (snap.downloaded / snap.totalSize) * s.duration : 0);
          changed = true;
        } else if (
          Math.abs((s.hlsReadySeconds || 0) - snap.readySeconds) >= 6 ||
          (!!snap.hlsFinished !== !!s.hlsFinished)
        ) {
          s.hlsReadySeconds = snap.readySeconds;
          s.hlsFinished = !!snap.hlsFinished;
          s.bufferedUntil = snap.playbackMode === 'hls'
            ? (snap.hlsFinished && s.hlsBaseOffset === 0 && s.duration > 0 ? s.duration : snap.hlsBaseOffset + snap.readySeconds)
            : (snap.totalSize > 0 && s.duration > 0 ? (snap.downloaded / snap.totalSize) * s.duration : 0);
          changed = true;
        }
        const nextSubs = [...magnets.listAvailableSubtitles(channel), ...subtitles.list(channel)];
        if (nextSubs.length !== (s.subtitles?.length || 0)) {
          s.subtitles = nextSubs;
          if (s.activeSubtitleId === undefined && nextSubs.length > 0) {
            s.activeSubtitleId = pickDefaultSub(nextSubs);
          }
          changed = true;
        }
        // Collective pre-buffer sync gate: only flip playing=true once initial / seek buffer is ready
        if (s.buffering && snap.readyForRoom) {
          s.buffering = false;
          s.playing = true;
          s.at = Date.now();
          changed = true;
        }
        if (changed) {
          s.version = ++serial;
          publish(channel);
        }
      }
      notify(channel, { type: 'cinema:magnet', channelId: channel, magnet: snap });
    },
    path.join(cinemaRoot, 'magnet-cache'),
    async (channel, snap, localFilePath) => {
      const info = await stat(localFilePath).catch(() => null);
      if (!info || !info.size || info.size > space()) return null;
      const selFile = snap.files.find((f) => f.index === snap.selectedFileIndex);
      const rawTitle = (selFile?.name || snap.name || 'Torrent').replace(/\.[^.]+$/, '').slice(0, 180) || 'Torrent';
      const id = randomUUID();
      const destDir = videoPath(id);
      await mkdir(destDir, { recursive: true, mode: 0o700 });
      const destFile = path.join(destDir, 'source');
      try {
        await link(localFilePath, destFile);
      } catch {
        await copyFile(localFilePath, destFile);
      }
      const fp = `magnet-${snap.infoHash}-${snap.selectedFileIndex ?? 0}`;
      let targetFolder: string | null = null;
      if (snap.targetFolderId) {
        const row = one('SELECT id FROM cinema_folders WHERE channel_id=? AND id=?', channel, snap.targetFolderId);
        if (row) targetFolder = row.id as string;
      }
      run(
        "INSERT INTO cinema_videos(id,channel_id,owner,title,fingerprint,size,received,status,updated,folder) VALUES(?,?,?,?,?,?,?,'queued',?,?)",
        id,
        channel,
        snap.starterId,
        rawTitle,
        fp,
        info.size,
        info.size,
        Date.now(),
        targetFolder,
      );
      worker.wake();
      enrich(id, channel, rawTitle);
      refresh(channel);
      return id;
    },
  );
  const lastThumbKey = new Map<string, string>();
  function sessionTitleOf(s: Session): string {
    if (s.sourceType === 'library') {
      const row = one<{ title?: string; metadata?: string }>('SELECT title, metadata FROM cinema_videos WHERE id=?', s.id);
      if (row) {
        try {
          const meta = row.metadata ? JSON.parse(row.metadata) : null;
          if (meta?.name) return String(meta.name);
        } catch {}
        if (row.title) return String(row.title);
      }
    }
    return s.title || (s.sourceType === 'youtube' ? 'YouTube' : s.sourceType === 'magnet' ? 'Magnet Link' : 'Sessão ativa');
  }
  function sessionMeta(channel: string, s: Session) {
    return {
      channelId: channel,
      title: sessionTitleOf(s),
      sourceType: s.sourceType,
      ...(s.youtubeId ? { youtubeId: s.youtubeId } : {}),
    };
  }
  async function captureServerThumb(channel: string, s: Session, force = false) {
    if (!onThumb || s.sourceType === 'magnet') return;
    const now = Date.now();
    const keyChanged = lastThumbKey.get(channel) !== s.id;
    if (!force && !keyChanged && (s.sourceType === 'youtube' || now - (lastThumbAt.get(channel) || 0) < 115_000)) return;
    lastThumbAt.set(channel, now);
    lastThumbKey.set(channel, s.id);
    const ownerId = s.starterId || '';
    if (s.sourceType === 'youtube' && s.youtubeId) {
      for (const variant of ['hqdefault.jpg', 'mqdefault.jpg']) {
        try {
          const resp = await fetch(`https://i.ytimg.com/vi/${s.youtubeId}/${variant}`, { signal: AbortSignal.timeout(4500) });
          if (!resp.ok) continue;
          const buf = Buffer.from(await resp.arrayBuffer());
          if (buf.length > 0 && buf.length <= 220 * 1024) {
            onThumb(channel, ownerId, 'image/jpeg', buf);
            return;
          }
        } catch {}
      }
      return;
    }
    const pos = Math.max(0, s.position + (s.playing ? (now - s.at) / 1000 : 0));
    try {
      const sourceFile = path.join(videoPath(s.id), 'source');
      const { stdout } = await exec(ffmpeg, [
        '-nostdin', '-v', 'error', '-ss', String(Math.floor(pos)),
        '-i', sourceFile, '-frames:v', '1', '-vf', 'scale=320:-2',
        '-q:v', '6', '-f', 'image2', '-vcodec', 'mjpeg', 'pipe:1',
      ], { encoding: 'buffer', maxBuffer: 512 * 1024, timeout: 8000, windowsHide: true });
      if (stdout.length > 0 && stdout.length <= 96 * 1024) {
        onThumb(channel, ownerId, 'image/jpeg', stdout);
        return;
      }
    } catch { /* fall back to cover.jpg */ }
    if (force) {
      try {
        const cover = await readFile(path.join(videoPath(s.id), 'cover.jpg'));
        if (cover.length > 0 && cover.length <= 96 * 1024) {
          onThumb(channel, ownerId, 'image/jpeg', cover);
        }
      } catch { /* no cover yet */ }
    }
  }
  const action =
    (fn: (req: Request, res: Response, c: string, a: Access) => unknown) =>
    (req: Request, res: Response, next: NextFunction) => {
      Promise.resolve()
        .then(() => {
          const c = String(req.params.channel);
          return fn(req, res, c, access(res, c));
        })
        .catch(next);
    };
  function video(c: string, id: unknown) {
    const v = one('SELECT * FROM cinema_videos WHERE channel_id=? AND id=?', c, text(id, 1, 64, 'Vídeo'));
    if (!v || v.status === 'deleting') return fail(404, 'Vídeo não encontrado.');
    return v;
  }
  function editable(v: Record<string, any>, a: Access) {
    if (!a.manageChannels && v.owner !== a.uid) fail(403, 'Apenas quem enviou ou a moderação pode editar.');
  }
  function folder(c: string, id: unknown) {
    if (!id) return null;
    const row = one('SELECT id FROM cinema_folders WHERE channel_id=? AND id=?', c, text(id, 1, 64, 'Pasta'));
    if (!row) return fail(404, 'Pasta não encontrada.');
    return row.id as string;
  }
  function save(s: Session) {
    if (s.sourceType === 'magnet' || s.duration <= 0) return;
    const p = Math.min(s.duration, s.position + (s.playing ? (Date.now() - s.at) / 1000 : 0));
    run('UPDATE cinema_videos SET resume=? WHERE id=?', p >= s.duration - 1 ? 0 : p, s.id);
  }
  function resetMagnetRoomSession(c: string) {
    subtitles.clear(c);
    lastThumbAt.delete(c);
    lastThumbKey.delete(c);
    const s = sessions.get(c);
    if (s && s.sourceType === 'magnet') {
      serial++;
      sessions.delete(c);
      notify(c, { type: 'cinema:presence', channelId: c, active: false });
      publish(c);
    }
  }
  function clear(c: string, stopPermanentDownloads = false) {
    pendingQueuedMagnet.delete(c);
    magnets.stop(c, true, stopPermanentDownloads);
    subtitles.clear(c);
    lastThumbAt.delete(c);
    lastThumbKey.delete(c);
    queues.delete(c);
    const s = sessions.get(c);
    if (s) {
      save(s);
      serial++;
      sessions.delete(c);
      notify(c, { type: 'cinema:presence', channelId: c, active: false });
    }
  }
  function bumpQueueSerial(c: string) {
    const s = sessions.get(c);
    serial = Math.max(serial + 1, (s?.version ?? 0) + 1);
  }
  function snapshot(c: string) {
    const s = sessions.get(c);
    if (s?.playing && s.duration > 0 && s.position + (Date.now() - s.at) / 1000 >= s.duration) {
      if ((queues.get(c)?.length || 0) > 0) {
        void advanceQueue(c);
      } else {
        s.playing = false;
        s.position = s.duration;
        s.version = ++serial;
        save(s);
      }
    }
    return { session: s || null, queue: queues.get(c) || [], version: Math.max(serial, s?.version ?? 0), now: Date.now() };
  }
  function startLibraryItem(c: string, videoId: string, starterId: string, starterName: string, resume: boolean) {
    const v = video(c, videoId);
    if (
      v.status !== 'ready' ||
      (!v.original && !one("SELECT 1 FROM cinema_variants WHERE video=? AND status='ready'", v.id))
    ) {
      return fail(409, 'Aguarde o processamento.');
    }
    const prev = sessions.get(c);
    if (prev) save(prev);
    const now = Date.now();
    const p = resume ? v.resume : 0;
    const nextSession: Session = {
      id: v.id,
      position: p,
      playing: true,
      duration: v.duration,
      at: now,
      version: ++serial,
      starterId,
      starterName,
      sourceType: 'library',
    };
    sessions.set(c, nextSession);
    run('UPDATE cinema_videos SET last_played=?,resume=? WHERE id=?', now, p, v.id);
    notify(c, { type: 'cinema:presence', channelId: c, active: true, meta: sessionMeta(c, nextSession) });
    void captureServerThumb(c, nextSession, true);
    return nextSession;
  }
  function startMagnetFromSnap(c: string, starterId: string, starterName: string) {
    const snap = magnets.getSnapshot(c);
    if (!snap || snap.selectedFileIndex === null) return fail(409, 'Carregue um Magnet Link e selecione um arquivo.');
    if (snap.storageMode === 'permanent') {
      return fail(409, 'Este torrent está sendo baixado para a biblioteca do servidor. Aguarde concluir para assistir pela biblioteca.');
    }
    const file = snap.files.find((f) => f.index === snap.selectedFileIndex);
    if (!file || (!file.compatible && !file.remuxable)) return fail(400, 'Formato incompatível para reprodução.');
    if (!snap.engineAvailable || snap.status === 'unavailable' || snap.status === 'error') {
      return fail(409, snap.message || 'Fonte indisponível.');
    }
    const prev = sessions.get(c);
    if (prev) save(prev);
    const now = Date.now();
    const availSubs = buildSubList(c);
    const nextSession: Session = {
      id: 'magnet:' + snap.infoHash + ':' + snap.selectedFileIndex,
      position: 0,
      playing: snap.readyForRoom,
      buffering: !snap.readyForRoom,
      duration: snap.duration || 0,
      at: now,
      version: ++serial,
      starterId,
      starterName,
      sourceType: 'magnet',
      title: file.name.replace(/\.[^.]+$/, '') || snap.name,
      remux: snap.playbackMode === 'hls',
      playbackMode: snap.playbackMode,
      hlsRevision: snap.hlsRevision,
      hlsTag: snap.hlsTag,
      hlsBaseOffset: snap.hlsBaseOffset,
      hlsReadySeconds: snap.readySeconds,
      hlsFinished: !!snap.hlsFinished,
      bufferedUntil: snap.hlsBaseOffset + snap.readySeconds,
      subtitles: availSubs,
      activeSubtitleId: pickDefaultSub(availSubs),
    };
    sessions.set(c, nextSession);
    notify(c, { type: 'cinema:presence', channelId: c, active: true, meta: sessionMeta(c, nextSession) });
    return nextSession;
  }
  function startYouTubeItem(c: string, youtubeId: string, videoTitle: string, starterId: string, starterName: string) {
    const prev = sessions.get(c);
    if (prev) save(prev);
    magnets.stop(c, true, false);
    pendingQueuedMagnet.delete(c);
    subtitles.clear(c);
    const now = Date.now();
    const nextSession: Session = {
      id: 'yt:' + youtubeId,
      position: 0,
      playing: true,
      buffering: false,
      at: now,
      duration: 0,
      version: ++serial,
      starterId,
      starterName,
      sourceType: 'youtube',
      youtubeId,
      title: videoTitle,
      subtitles: [],
      activeSubtitleId: null,
    };
    sessions.set(c, nextSession);
    notify(c, { type: 'cinema:presence', channelId: c, active: true, meta: sessionMeta(c, nextSession) });
    void captureServerThumb(c, nextSession, true);
    return nextSession;
  }
  async function playQueueItem(c: string, item: CinemaQueueItem) {
    if (item.sourceType === 'library') {
      if (!item.videoId) return fail(400, 'Vídeo inválido na fila.');
      startLibraryItem(c, item.videoId, item.addedById, item.addedByName, Boolean(item.resume));
      return;
    }
    if (item.sourceType === 'youtube') {
      if (!item.youtubeId) return fail(400, 'Vídeo do YouTube inválido na fila.');
      startYouTubeItem(c, item.youtubeId, item.title || `YouTube · ${item.youtubeId}`, item.addedById, item.addedByName);
      return;
    }
    const curSnap = magnets.getSnapshot(c);
    if (curSnap && item.magnetInfoHash && curSnap.infoHash === item.magnetInfoHash) {
      if (item.magnetFileIndex !== undefined && curSnap.selectedFileIndex !== item.magnetFileIndex) {
        magnets.selectFile(c, item.magnetFileIndex);
      }
      startMagnetFromSnap(c, item.addedById, item.addedByName);
      return;
    }
    if (!item.magnetUri) return fail(400, 'Magnet Link ausente no item da fila.');
    pendingQueuedMagnet.set(c, item);
    await magnets.start(c, item.addedById, item.magnetUri, {
      storageMode: item.storageMode || 'temp',
      quality: item.quality || '720',
    });
    const afterStart = magnets.getSnapshot(c);
    if (afterStart && afterStart.files.length > 0 && afterStart.selectedFileIndex !== null) {
      pendingQueuedMagnet.delete(c);
      if (item.magnetFileIndex !== undefined && afterStart.selectedFileIndex !== item.magnetFileIndex) {
        magnets.selectFile(c, item.magnetFileIndex);
      }
      startMagnetFromSnap(c, item.addedById, item.addedByName);
    }
  }
  async function advanceQueue(c: string) {
    if (advancing.has(c)) return;
    advancing.add(c);
    try {
      const q = queues.get(c);
      while (q && q.length > 0) {
        const nextItem = q.shift()!;
        try {
          await playQueueItem(c, nextItem);
          publish(c);
          return true;
        } catch (err) {
          console.warn('[cinema] Pulando item indisponível da fila:', err);
        }
      }
      return false;
    } finally {
      advancing.delete(c);
    }
  }
  function publish(c: string) {
    notify(c, { type: 'cinema:state', channelId: c, ...snapshot(c) });
  }
  function enrich(id: string, c: string, title: string) {
    if (!tmdb) return;
    void metadata(title)
      .then((info) => {
        run(
          'UPDATE cinema_videos SET metadata=? WHERE id=? AND title=?',
          info ? JSON.stringify(info) : null,
          id,
          title,
        );
        refresh(c);
      })
      .catch(() => console.warn('[cinema] TMDB indisponível'));
  }
  router.get(
    '/:channel/youtube/search',
    action(async (req, res, c, a) => {
      limit('cinema-yt-search:' + a.uid, 30, 60000);
      const q = String(req.query.q || '').trim().slice(0, 160);
      const items = q ? await searchYouTubeVideos(q) : [];
      void c;
      res.json({ items });
    }),
  );
  router.get(
    '/:channel/magnet',
    action(async (_req, res, c) => {
      res.json({
        magnet: magnets.getSnapshot(c),
        cached: await magnets.listCachedTorrents(c),
        engineAvailable: await magnets.isEngineAvailable(),
      });
    }),
  );
  router.get(
    '/:channel/magnet/cached',
    action(async (_req, res, c) => {
      res.json({ cached: await magnets.listCachedTorrents(c) });
    }),
  );
  router.delete(
    '/:channel/magnet/cached/:infoHash',
    action(async (req, res, c) => {
      await magnets.deleteCachedTorrent(c, String(req.params.infoHash || ''));
      res.json({ cached: await magnets.listCachedTorrents(c) });
    }),
  );
  router.delete(
    '/:channel/magnet/cached',
    action(async (_req, res, c) => {
      resetMagnetRoomSession(c);
      await magnets.wipeAllCache();
      res.json({ cached: [] });
    }),
  );
  router.post(
    '/:channel/magnet/start',
    action(async (req, res, c, a) => {
      limit('cinema-magnet:' + a.uid, 10, 60000);
      const active = sessions.get(c);
      if (active && active.sourceType === 'magnet' && !canControlSession(active, a)) {
        return fail(403, 'Já há um Magnet em reprodução. Use a aba Fila para enfileirar o próximo vídeo.');
      }
      const uri = text(req.body?.uri, 10, 4096, 'Magnet Link');
      const storageMode = req.body?.storageMode === 'permanent' ? 'permanent' : 'temp';
      const quality = req.body?.quality === '480' || req.body?.quality === '1080' ? req.body.quality : '720';
      const targetFolderId = req.body?.targetFolderId ? folder(c, req.body.targetFolderId) : null;
      try {
        resetMagnetRoomSession(c);
        const snap = await magnets.start(c, a.uid, uri, { storageMode, quality, targetFolderId });
        res.json({ magnet: snap });
      } catch (err) {
        return fail(400, err instanceof Error ? err.message : 'Magnet Link inválido.');
      }
    }),
  );
  router.post(
    '/:channel/magnet/mode',
    action((req, res, c, a) => {
      const s = sessions.get(c);
      if (s && s.sourceType === 'magnet' && (typeof req.body?.audioIndex === 'number' || req.body?.quality) && !canControlSession(s, a)) {
        return fail(403, 'Apenas quem iniciou este vídeo ou um administrador pode alterar qualidade/áudio da sala.');
      }
      const currentPos = s && s.sourceType === 'magnet'
        ? Math.max(0, s.position + (s.playing ? (Date.now() - s.at) / 1000 : 0))
        : 0;
      const snap = magnets.updateMode(c, {
        storageMode: req.body?.storageMode === 'permanent' ? 'permanent' : req.body?.storageMode === 'temp' ? 'temp' : undefined,
        quality: req.body?.quality === '480' || req.body?.quality === '720' || req.body?.quality === '1080' ? req.body.quality : undefined,
        audioIndex: Number.isInteger(req.body?.audioIndex) && req.body.audioIndex >= 0 ? Number(req.body.audioIndex) : undefined,
        targetFolderId: req.body?.targetFolderId !== undefined ? (req.body.targetFolderId ? folder(c, req.body.targetFolderId) : null) : undefined,
        resumeAt: currentPos,
      });
      if (!snap) return fail(404, 'Nenhum torrent carregado.');
      if (s && s.sourceType === 'magnet' && (typeof req.body?.audioIndex === 'number' || req.body?.quality)) {
        s.buffering = !snap.readyForRoom;
        s.playing = snap.readyForRoom;
        s.position = currentPos;
        s.at = Date.now();
        s.version = ++serial;
        publish(c);
      }
      res.json({ magnet: snap });
    }),
  );
  router.post(
    '/:channel/magnet/select',
    action((req, res, c, a) => {
      const active = sessions.get(c);
      if (active && active.sourceType === 'magnet' && !canControlSession(active, a)) {
        return fail(403, 'Já há um Magnet em reprodução. Use a aba Fila para adicionar.');
      }
      const idx = Number(req.body?.index);
      if (!Number.isInteger(idx) || idx < 0) return fail(400, 'Arquivo inválido.');
      resetMagnetRoomSession(c);
      const snap = magnets.selectFile(c, idx);
      if (!snap) return fail(404, 'Arquivo não encontrado no torrent.');
      res.json({ magnet: snap });
    }),
  );
  router.post(
    '/:channel/magnet/stop',
    action((_req, res, c, a) => {
      const active = sessions.get(c);
      if (active && active.sourceType === 'magnet' && !canControlSession(active, a)) {
        return fail(403, 'Apenas quem iniciou ou um administrador pode parar o Magnet ativo.');
      }
      magnets.stop(c, true, true);
      res.json({ ok: true });
    }),
  );
  router.get(
    '/:channel/magnet/stream',
    action((req, res, c, a) => {
      requireVoice(a);
      if (!magnets.streamSelected(c, req, res)) {
        return fail(404, 'Nenhum vídeo magnet pronto para reprodução.');
      }
    }),
  );
  router.get(
    '/:channel/magnet/hls/:tag/:file',
    action((req, res, c, a) => {
      requireVoice(a);
      if (!magnets.proxyHls(c, String(req.params.file), req, res, String(req.params.tag))) {
        return fail(404, 'Segmento HLS indisponível.');
      }
    }),
  );
  router.get(
    '/:channel/magnet/hls/:file',
    action((req, res, c, a) => {
      requireVoice(a);
      if (!magnets.proxyHls(c, String(req.params.file), req, res)) {
        return fail(404, 'Segmento HLS indisponível.');
      }
    }),
  );
  router.get(
    '/:channel/magnet/sub/:subKey',
    action((req, res, c, a) => {
      requireVoice(a);
      if (!magnets.proxySubtitle(c, String(req.params.subKey), req, res)) {
        return fail(404, 'Legenda indisponível.');
      }
    }),
  );
  router.post(
    '/:channel/subtitles',
    action(async (req, res, c, a) => {
      requireVoice(a);
      limit('cinema-subs:' + a.uid, 15, 60000);
      const name = text(req.body?.name, 1, 140, 'Nome da legenda');
      const content = typeof req.body?.content === 'string' ? req.body.content : '';
      if (!content || Buffer.byteLength(content, 'utf8') > 2 * 1024 * 1024) {
        return fail(400, 'Arquivo de legenda inválido ou maior que 2 MiB.');
      }
      const track = await subtitles.add(c, name, Buffer.from(content, 'utf8'));
      const s = sessions.get(c);
      if (s) {
        s.subtitles = buildSubList(c);
        s.activeSubtitleId = track.id;
        s.version = ++serial;
        publish(c);
      }
      res.json({ track, subtitles: buildSubList(c) });
    }),
  );
  router.post(
    '/:channel/subtitles/active',
    action((req, res, c, a) => {
      requireVoice(a);
      const subId = typeof req.body?.subId === 'string' ? req.body.subId.slice(0, 80) : null;
      const s = sessions.get(c);
      if (s) {
        s.activeSubtitleId = subId || null;
        s.version = ++serial;
        publish(c);
      }
      res.json({ activeSubtitleId: subId || null });
    }),
  );
  router.get(
    '/:channel/subtitles/:subFile',
    action(async (req, res, c, a) => {
      requireVoice(a);
      const filePath = subtitles.resolvePath(c, String(req.params.subFile));
      if (!filePath) return fail(404, 'Legenda não encontrada.');
      res.set({ 'Content-Type': 'text/vtt; charset=utf-8', 'Cache-Control': 'private, no-store' });
      res.sendFile(filePath, (err) => {
        if (err && !res.headersSent) res.status(404).end();
      });
    }),
  );
  router.get(
    '/:channel/state',
    action((_req, res, c) => res.json(snapshot(c))),
  );
  router.post(
    '/:channel/control',
    action(async (req, res, c, a) => {
      requireVoice(a);
      limit('cinema-control:' + a.uid, 40, 10000);
      const { command, id, position } = req.body || {};
      const s = sessions.get(c);
      if (command === 'start') {
        if (s && s.id !== id && !canControlSession(s, a)) {
          return fail(403, 'Já há um vídeo em reprodução. Adicione o próximo à fila!');
        }
        startLibraryItem(c, String(id), a.uid, a.displayName || 'Membro', req.body.resume === true);
      } else if (command === 'start-magnet') {
        const snap = magnets.getSnapshot(c);
        if (!snap || snap.selectedFileIndex === null) return fail(409, 'Carregue um Magnet Link e selecione um arquivo.');
        const magnetId = 'magnet:' + snap.infoHash + ':' + snap.selectedFileIndex;
        if (s && s.id !== magnetId && !canControlSession(s, a)) {
          return fail(403, 'Já há um vídeo em reprodução. Adicione o próximo à fila!');
        }
        startMagnetFromSnap(c, a.uid, a.displayName || 'Membro');
      } else if (command === 'start-youtube') {
        const rawUrl = text(req.body?.youtubeUrl, 5, 500, 'Link do YouTube');
        const ytId = parseYouTubeId(rawUrl);
        if (!ytId) return fail(400, 'Link do YouTube inválido.');
        const ytSessionId = 'yt:' + ytId;
        if (s && s.id !== ytSessionId && !canControlSession(s, a)) {
          return fail(403, 'Já há um vídeo em reprodução. Adicione o próximo à fila!');
        }
        const customTitle = typeof req.body?.title === 'string' && req.body.title.trim() ? text(req.body.title, 1, 180, 'Título') : '';
        const ytTitle = customTitle || await fetchYouTubeTitle(ytId);
        startYouTubeItem(c, ytId, ytTitle, a.uid, a.displayName || 'Membro');
      } else if (command === 'duration') {
        if (!s || s.id !== id || (s.sourceType !== 'magnet' && s.sourceType !== 'youtube')) return res.json(snapshot(c));
        const dur = Number(req.body?.duration ?? req.body?.position);
        const allowUpdate = s.duration <= 0 || (canControlSession(s, a) && s.sourceType === 'youtube' && Math.abs(s.duration - dur) > 2);
        if (Number.isFinite(dur) && dur > 0 && allowUpdate) {
          s.duration = dur;
          s.version = ++serial;
          if (s.sourceType === 'magnet') magnets.setDuration(c, dur);
        }
      } else if (command === 'advance') {
        if (!s || s.id !== id) return res.json(snapshot(c));
        const pos = s.position + (s.playing ? (Date.now() - s.at) / 1000 : 0);
        const nearEnd = s.duration <= 0 || pos >= s.duration - 2.5;
        if (!nearEnd) {
          return res.json(snapshot(c));
        }
        const advanced = await advanceQueue(c);
        if (!advanced && nearEnd) {
          s.playing = false;
          s.position = s.duration;
          s.version = ++serial;
          save(s);
          publish(c);
        }
        return res.json(snapshot(c));
      } else {
        if (!s || s.id !== id) return fail(409, 'A sessão mudou. Tente de novo.');
        if (!canControlSession(s, a)) {
          return fail(403, 'Apenas quem colocou este vídeo ou um administrador pode controlar a reprodução.');
        }
        if (command === 'stop') {
          clear(c);
        } else {
          if (!['play', 'pause', 'seek'].includes(command)) return fail(400, 'Comando inválido.');
          const now = Date.now();
          const p = s.position + (s.playing ? (now - s.at) / 1000 : 0);
          if (command === 'seek') {
            if (!Number.isFinite(position) || position < 0 || (s.duration > 0 && position > s.duration))
              return fail(400, 'Posição inválida.');
            s.position = position;
            if (s.sourceType === 'magnet' && magnets.requestSeek(c, position)) {
              s.playing = false;
              s.buffering = true;
              s.hlsTag = '';
              s.hlsBaseOffset = Math.floor(position);
              s.hlsReadySeconds = 0;
              s.hlsFinished = false;
              s.bufferedUntil = Math.floor(position);
            }
          } else {
            s.position = command === 'play' && s.duration > 0 && p >= s.duration ? 0 : (s.duration > 0 ? Math.min(p, s.duration) : p);
            s.playing = s.buffering ? false : command === 'play';
          }
          s.at = now;
          s.version = ++serial;
          save(s);
        }
      }
      publish(c);
      res.json(snapshot(c));
    }),
  );

  // ---------- Fila coletiva do Cineminha ----------
  router.post(
    '/:channel/queue',
    action(async (req, res, c, a) => {
      requireVoice(a);
      limit('cinema-queue:' + a.uid, 30, 60000);
      const q = queues.get(c) || [];
      if (q.length >= 50) return fail(400, 'A fila atingiu o limite de 50 vídeos.');
      const sourceType = req.body?.sourceType === 'magnet' ? 'magnet' : req.body?.sourceType === 'youtube' ? 'youtube' : 'library';
      const now = Date.now();
      let item: CinemaQueueItem;
      if (sourceType === 'library') {
        const v = video(c, req.body?.videoId);
        if (
          v.status !== 'ready' ||
          (!v.original && !one("SELECT 1 FROM cinema_variants WHERE video=? AND status='ready'", v.id))
        ) {
          return fail(409, 'Este vídeo ainda está em processamento.');
        }
        let parsedTitle = String(v.title || 'Vídeo');
        try {
          const meta = v.metadata ? JSON.parse(v.metadata) : null;
          if (meta?.name) parsedTitle = meta.name;
        } catch {}
        item = {
          qid: randomUUID(),
          sourceType: 'library',
          videoId: v.id,
          title: parsedTitle,
          duration: Number(v.duration || 0),
          thumb: Number(v.thumb || 0),
          addedById: a.uid,
          addedByName: a.displayName || 'Membro',
          addedAt: now,
          resume: Boolean(req.body?.resume),
        };
      } else if (sourceType === 'youtube') {
        const rawUrl = text(req.body?.youtubeUrl, 5, 500, 'Link do YouTube');
        const ytId = parseYouTubeId(rawUrl);
        if (!ytId) return fail(400, 'Link do YouTube inválido.');
        const customTitle = typeof req.body?.title === 'string' && req.body.title.trim() ? text(req.body.title, 1, 180, 'Título') : '';
        const ytTitle = customTitle || await fetchYouTubeTitle(ytId);
        item = {
          qid: randomUUID(),
          sourceType: 'youtube',
          youtubeId: ytId,
          title: ytTitle,
          duration: 0,
          addedById: a.uid,
          addedByName: a.displayName || 'Membro',
          addedAt: now,
        };
      } else {
        const snap = magnets.getSnapshot(c);
        const magnetUri = typeof req.body?.magnetUri === 'string' && req.body.magnetUri.trim()
          ? text(req.body.magnetUri, 10, 4096, 'Magnet Link')
          : (magnets.getUri(c) || (snap?.infoHash ? `magnet:?xt=urn:btih:${snap.infoHash}` : ''));
        if (!magnetUri && !snap) return fail(400, 'Informe um Magnet Link válido.');
        if (magnetUri && !/magnet:\?.*xt=urn:btih:/i.test(magnetUri)) {
          return fail(400, 'Magnet Link inválido. Use um link contendo xt=urn:btih:...');
        }
        const fileIndex = Number.isInteger(req.body?.magnetFileIndex) ? Number(req.body.magnetFileIndex) : (snap?.selectedFileIndex ?? undefined);
        const selFile = snap && fileIndex !== undefined ? snap.files.find((f) => f.index === fileIndex) : undefined;
        const rawTitle = typeof req.body?.title === 'string' && req.body.title.trim()
          ? text(req.body.title, 1, 180, 'Título')
          : (selFile?.name?.replace(/\.[^.]+$/, '') || snap?.name || 'Magnet Link');
        item = {
          qid: randomUUID(),
          sourceType: 'magnet',
          magnetUri: magnetUri || undefined,
          magnetInfoHash: snap?.infoHash || undefined,
          magnetFileIndex: fileIndex,
          storageMode: req.body?.storageMode === 'permanent' ? 'permanent' : 'temp',
          quality: req.body?.quality === '480' || req.body?.quality === '1080' ? req.body.quality : '720',
          title: rawTitle,
          duration: Number(snap?.duration || 0),
          addedById: a.uid,
          addedByName: a.displayName || 'Membro',
          addedAt: now,
        };
      }
      q.push(item);
      queues.set(c, q);
      bumpQueueSerial(c);
      publish(c);
      res.status(201).json(snapshot(c));
    }),
  );

  router.patch(
    '/:channel/queue/reorder',
    action((req, res, c, a) => {
      requireVoice(a);
      if (!isAdminOf(a)) return fail(403, 'Apenas administradores do servidor podem reorganizar a fila.');
      const q = queues.get(c) || [];
      const qid = text(req.body?.qid, 1, 80, 'Item da fila');
      const toIndex = Number(req.body?.toIndex);
      const fromIndex = q.findIndex((i) => i.qid === qid);
      if (fromIndex === -1) return fail(404, 'Item não encontrado na fila.');
      if (!Number.isInteger(toIndex) || toIndex < 0 || toIndex >= q.length) return fail(400, 'Posição inválida.');
      const [moved] = q.splice(fromIndex, 1);
      q.splice(toIndex, 0, moved);
      bumpQueueSerial(c);
      publish(c);
      res.json(snapshot(c));
    }),
  );

  router.post(
    '/:channel/queue/next',
    action(async (_req, res, c, a) => {
      requireVoice(a);
      if (!isAdminOf(a)) return fail(403, 'Apenas administradores do servidor podem pular para o próximo da fila.');
      const ok = await advanceQueue(c);
      if (!ok) return fail(404, 'Não há mais vídeos na fila.');
      res.json(snapshot(c));
    }),
  );

  router.post(
    '/:channel/queue/:qid/play',
    action(async (req, res, c, a) => {
      requireVoice(a);
      if (!isAdminOf(a)) return fail(403, 'Apenas administradores do servidor podem passar um item na frente na fila.');
      const q = queues.get(c) || [];
      const idx = q.findIndex((i) => i.qid === String(req.params.qid));
      if (idx === -1) return fail(404, 'Item não encontrado na fila.');
      const [item] = q.splice(idx, 1);
      await playQueueItem(c, item);
      publish(c);
      res.json(snapshot(c));
    }),
  );

  router.delete(
    '/:channel/queue/:qid',
    action((req, res, c, a) => {
      requireVoice(a);
      if (!isAdminOf(a)) return fail(403, 'Apenas administradores do servidor podem remover itens da fila.');
      const q = queues.get(c) || [];
      const idx = q.findIndex((i) => i.qid === String(req.params.qid));
      if (idx === -1) return fail(404, 'Item não encontrado na fila.');
      q.splice(idx, 1);
      bumpQueueSerial(c);
      publish(c);
      res.json(snapshot(c));
    }),
  );
  router.get(
    '/:channel',
    action((_req, res, c, a) => {
      const variants = new Map(
        all('SELECT q.* FROM cinema_variants q JOIN cinema_videos v ON q.video=v.id WHERE v.channel_id=?', c).map(
          (q) => [q.video + ':' + q.height, q.status],
        ),
      );
      const videos = all(
        "SELECT * FROM cinema_videos WHERE channel_id=? AND status!='deleting' AND (status!='upload' OR owner=? OR ?=1) ORDER BY updated DESC",
        c,
        a.uid,
        +a.manageChannels,
      ).map(({ owner, fingerprint, channel_id, metadata, ...v }) => ({
        ...v,
        editable: a.manageChannels || owner === a.uid,
        metadata: metadata ? JSON.parse(metadata) : null,
        qualities: heights(v.height, !!v.original).map((height) => ({
          height,
          status: variants.get(v.id + ':' + height) || 'available',
        })),
      }));
      const folders = all('SELECT id,name,owner FROM cinema_folders WHERE channel_id=? ORDER BY name', c).map(
        (f) => ({ id: f.id, name: f.name, editable: a.manageChannels || f.owner === a.uid }),
      );
      res.json({
        videos,
        folders,
        canDeleteVideos: a.canDeleteVideos,
        isAdmin: isAdminOf(a),
        myUserId: a.uid,
        tmdb,
        free: space(),
        ...snapshot(c),
      });
    }),
  );
  router.post(
    '/:channel/folders',
    action((req, res, c, a) => {
      limit('cinema-folder:' + a.uid, 20, 60000);
      const name = text(req.body?.name, 1, 60, 'Pasta');
      const id = randomUUID();
      if (!run('INSERT OR IGNORE INTO cinema_folders VALUES(?,?,?,?)', id, c, name, a.uid).changes)
        return fail(409, 'Esta pasta já existe.');
      refresh(c);
      res.json({ id });
    }),
  );
  router.delete(
    '/:channel/folders/:id',
    action((req, res, c, a) => {
      const id = folder(c, req.params.id);
      editable(one('SELECT owner FROM cinema_folders WHERE id=?', id)!, a);
      run('DELETE FROM cinema_folders WHERE id=?', id);
      refresh(c);
      res.json({ ok: true });
    }),
  );
  router.post(
    '/:channel/uploads',
    action(async (req, res, c, a) => {
      limit('cinema-upload:' + a.uid, 30, 60000);
      const title = text(req.body?.title, 1, 180, 'Título');
      const fingerprint = text(req.body?.fingerprint, 1, 128, 'Identificador');
      const size = req.body?.size;
      if (!Number.isSafeInteger(size) || size <= 0) return fail(400, 'Tamanho inválido.');
      const old = one(
        'SELECT id,size,status,received FROM cinema_videos WHERE channel_id=? AND owner=? AND fingerprint=?',
        c,
        a.uid,
        fingerprint,
      );
      if (old) {
        if (old.size !== size || old.status !== 'upload') return fail(409, 'Este arquivo já está na biblioteca.');
        return res.json({ id: old.id, offset: old.received, block: BLOCK });
      }
      if (size > space()) return fail(507, 'Espaço insuficiente para o original e a reserva do servidor.');
      const id = randomUUID(),
        f = folder(c, req.body?.folder);
      run(
        'INSERT INTO cinema_videos(id,channel_id,owner,title,fingerprint,size,updated,folder) VALUES(?,?,?,?,?,?,?,?)',
        id,
        c,
        a.uid,
        title,
        fingerprint,
        size,
        Date.now(),
        f,
      );
      res.json({ id, offset: 0, block: BLOCK });
    }),
  );
  router.post(
    '/:channel/uploads/:id/:offset',
    action(async (req, res, c, a) => {
      const v = video(c, req.params.id);
      if (a.uid !== v.owner) return fail(403, 'Envio de outra pessoa.');
      const offset = Number(req.params.offset);
      if (v.status !== 'upload' || busy.has(v.id) || v.received !== offset)
        return fail(409, 'Posição de envio desatualizada. Selecione novamente o arquivo.');
      const length = Number(req.get('Content-Length'));
      if (!req.is('application/octet-stream') || length !== Math.min(BLOCK, v.size - offset))
        return fail(400, 'Bloco inválido.');
      if (busy.size >= 6) return fail(429, 'Há muitos envios em curso. Tente novamente.');
      if (space() < length + busy.size * BLOCK) return fail(507, 'Sem espaço para continuar.');
      busy.add(v.id);
      try {
        const data = Buffer.allocUnsafe(length);
        let count = 0;
        for await (const chunk of req) {
          if (count + chunk.length > length) return fail(400, 'Bloco excedido.');
          chunk.copy(data, count);
          count += chunk.length;
        }
        if (count !== length) return fail(400, 'Bloco incompleto.');
        access(res, c);
        await mkdir(videoPath(v.id), { recursive: true, mode: 0o700 });
        const handle = await open(path.join(videoPath(v.id), 'source'), offset ? 'r+' : 'w', 0o600);
        try {
          let pos = 0;
          while (pos < length) {
            const { bytesWritten } = await handle.write(data, pos, length - pos, offset + pos);
            if (!bytesWritten) throw Error('write');
            pos += bytesWritten;
          }
        } finally {
          await handle.close();
        }
        const end = offset + length,
          done = end === v.size;
        if (
          !run(
            'UPDATE cinema_videos SET received=?,status=?,updated=? WHERE id=?',
            end,
            done ? 'queued' : 'upload',
            Date.now(),
            v.id,
          ).changes
        ) {
          void worker.remove(v.id);
          return fail(404, 'Envio removido.');
        }
        if (done) {
          refresh(c);
          worker.wake();
          enrich(v.id, c, v.title);
        }
        res.json({ offset: end });
      } finally {
        busy.delete(v.id);
      }
    }),
  );
  router.patch(
    '/:channel/videos/:id',
    action((req, res, c, a) => {
      limit('cinema-edit:' + a.uid, 20, 60000);
      const v = video(c, req.params.id);
      editable(v, a);
      const title = text(req.body?.title, 1, 180, 'Título');
      run('UPDATE cinema_videos SET title=?,folder=? WHERE id=?', title, folder(c, req.body.folder), v.id);
      if (title !== v.title || !v.metadata) {
        run('UPDATE cinema_videos SET metadata=NULL WHERE id=?', v.id);
        enrich(v.id, c, title);
      }
      refresh(c);
      res.json({ ok: true });
    }),
  );
  router.delete(
    '/:channel/videos/:id',
    action(async (req, res, c, a) => {
      if (!a.canDeleteVideos) return fail(403, 'Somente administradores do servidor podem excluir vídeos.');
      const v = video(c, req.params.id);
      if (busy.has(v.id)) return fail(409, 'Pause o envio primeiro.');
      if (sessions.get(c)?.id === v.id) {
        clear(c);
        publish(c);
      }
      // Persist the cleanup intent before touching disk so a restart can resume it.
      run("UPDATE cinema_videos SET status='deleting' WHERE id=?", v.id);
      stopReaders(v.id);
      const removed = await worker.remove(v.id);
      refresh(c);
      if (!removed) return fail(503, 'Exclusão pendente. O servidor tentará liberar o espaço novamente.');
      res.json({ ok: true });
    }),
  );
  router.post(
    '/:channel/videos/:id/quality',
    action((req, res, c, a) => {
      limit('cinema-quality:' + a.uid, 12, 60000);
      const v = video(c, req.params.id),
        h = req.body?.height;
      if (v.status !== 'ready' || !heights(v.height, !!v.original).includes(h))
        return fail(400, 'Qualidade indisponível.');
      run(
        "INSERT INTO cinema_variants(video,height) VALUES(?,?) ON CONFLICT(video,height) DO UPDATE SET status='queued' WHERE status='failed'",
        v.id,
        h,
      );
      worker.wake();
      refresh(c);
      res.json({ ok: true });
    }),
  );
  router.get(
    '/:channel/videos/:id/:format',
    action((req, res, c, a) => {
      const v = video(c, req.params.id),
        q = String(req.params.format);
      if (q !== 'cover') requireVoice(a);
      if (v.status !== 'ready') return fail(404, 'Vídeo ainda indisponível.');
      let name: string, mime: string;
      if (q === 'cover' && v.thumb) {
        name = 'cover.jpg';
        mime = 'image/jpeg';
      } else if (q === 'original' && v.original) {
        name = 'source';
        mime = v.original;
      } else if (
        /^\d{1,5}$/.test(q) &&
        one("SELECT 1 FROM cinema_variants WHERE video=? AND height=? AND status='ready'", v.id, Number(q))
      ) {
        name = Number(q) + '.mp4';
        mime = 'video/mp4';
      } else return fail(404, 'Qualidade indisponível.');
      res.set({
        'Content-Type': mime,
        'X-Content-Type-Options': 'nosniff',
        'Cross-Origin-Resource-Policy': 'same-origin',
      });
      res.set({ 'Content-Security-Policy': "default-src 'none'; sandbox", 'Cache-Control': 'private, no-store' });
      // Recheck long responses even when a player never asks for another range.
      const check = setInterval(() => {
        try {
          const cur = access(res, c);
          if (q !== 'cover' && !cur.inVoice) {
            res.destroy();
            return;
          }
          if (!one("SELECT 1 FROM cinema_videos WHERE id=? AND status='ready'", v.id)) res.destroy();
        } catch {
          res.destroy();
        }
      }, 5000);
      // Open range responses can keep disk blocks allocated even after unlink.
      const active = readers.get(v.id) ?? new Set<Response>();
      active.add(res);
      readers.set(v.id, active);
      res.once('close', () => {
        clearInterval(check);
        active.delete(res);
        if (!active.size) readers.delete(v.id);
      });
      res.sendFile(name, { root: videoPath(v.id), cacheControl: false }, (err) => {
        clearInterval(check);
        if (err && res.headersSent && !res.writableEnded) res.destroy();
        if (err && !res.headersSent) res.status('statusCode' in err && err.statusCode === 416 ? 416 : 404).end();
      });
    }),
  );
  const tick = setInterval(() => {
    for (const [c, s] of sessions) {
      if (!s.playing) continue;
      snapshot(c);
      save(s);
      publish(c);
      void captureServerThumb(c, s, false);
    }
  }, 15000);
  tick.unref();
  async function cleanExpired() {
    for (const v of all(
      "SELECT id,channel_id FROM cinema_videos WHERE status='deleting' OR (status='upload' AND updated<?)",
      Date.now() - 86400000 * 3,
    )) {
      // A paused upload might resume while a previous directory is being removed.
      if (busy.has(v.id) || !run(
        "UPDATE cinema_videos SET status='deleting' WHERE id=? AND (status='deleting' OR (status='upload' AND updated<?))",
        v.id, Date.now() - 86400000 * 3,
      ).changes) continue;
      await worker.remove(v.id);
      refresh(v.channel_id);
    }
  }
  const sweep = () => void cleanExpired().catch(() => console.warn('[cinema] Falha na limpeza de mídia'));
  setImmediate(sweep);
  const expire = setInterval(sweep, 3600000);
  expire.unref();
  return {
    router,
    clear,
    snapshot,
    activeChannels: () => [...sessions.keys()],
    activeMeta: () => [...sessions.entries()].map(([c, s]) => sessionMeta(c, s)),
    starterOf: (c: string) => sessions.get(c)?.starterId || null,
    removeChannel(c: string) {
      clear(c, true);
      for (const v of all('SELECT id FROM cinema_videos WHERE channel_id=?', c)) {
        stopReaders(v.id);
        void worker.remove(v.id);
      }
    },
  };
}
