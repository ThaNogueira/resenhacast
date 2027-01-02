import crypto from 'node:crypto';
import type { Router, RequestHandler, Request, Response } from 'express';
import { all, one, run, transaction } from './database.js';
import { createProviders, providers, ProviderError, type Link, type Provider, type Track } from './musicProviders.js';

type Hooks = {
  route: (fn: (req: Request, res: Response) => unknown) => RequestHandler;
  fail: (status: number, message: string) => never;
  limit: (key: string, max: number, windowMs: number) => void;
  visible: (user: string) => boolean;
  changed: () => void;
};
type Grant = Awaited<ReturnType<ReturnType<typeof createProviders>['exchange']>>;
type Pending = {
  owner: string; session: string; provider: Provider; verifier: string; expires: number;
  consumed?: boolean; grant?: Grant; pin?: string; attempts: number;
};
const nonce = () => crypto.randomBytes(32).toString('base64url');
const lifetime = 10 * 60_000;

function resultPage(res: Response, pin?: string) {
  const n = nonce();
  res.set({
    'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; style-src 'unsafe-inline'; script-src 'nonce-" + n + "'",
  });
  res.status(pin ? 200 : 400).type('html').send(`<!doctype html><html lang="pt-BR"><meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1"><title>ResenhaCast • Conexões</title>
  <script nonce="${n}">history.replaceState(null,'','/')</script>
  <style>body{margin:0;background:#11151b;color:#edf4fa;font:16px/1.5 system-ui;display:grid;min-height:100dvh;place-items:center}
  main{max-width:25rem;padding:2rem}b,output{color:#62ceff}output{display:block;font:700 2.4rem monospace;letter-spacing:.15em;user-select:all}p{color:#c1cad4}</style>
  <main><b>ResenhaCast</b>${pin ? `<h1>Confirme a conexão</h1><output>${pin}</output>
  <p>Digite este código em Configurações → Conexões no ResenhaCast. Use somente na sua conta e não envie o código a ninguém.</p>`
  : '<h1>Conexão não concluída</h1><p>Volte ao ResenhaCast e tente conectar novamente.</p>'}</main></html>`);
}

export function createMusic({ route, fail, limit, visible, changed }: Hooks) {
  const services = createProviders();
  const pending = new Map<string, Pending>();
  const tracks = new Map<string, Track>();
  const grants = new Map<string, Pick<Grant, 'access' | 'expires'>>();
  function cacheAccess(user: string, { access, expires }: Grant) {
    grants.set(user, { access, expires });
  }
  const jobs = new Map<string, { next: number; running: boolean }>();
  const failures = new Map<string, string>();
  const enabled = providers.some(p => services.enabled[p]);
  const providerOf = (value: unknown): Provider => {
    if (value === 'spotify' || value === 'lastfm') return value;
    return fail(400, 'Serviço de música inválido.');
  };
  function clearPending(user: string, provider?: Provider) {
    for (const [id, p] of pending) if (p.owner === user && (!provider || p.provider === provider)) pending.delete(id);
  }
  function show(user: string, track: Track | null) {
    const before = tracks.get(user);
    if (!track) {
      if (tracks.delete(user)) changed();
      return;
    }
    if (before && before.provider === track.provider && before.url === track.url && before.title === track.title && before.artist === track.artist &&
        before.cover === track.cover && before.album === track.album && before.durationMs === track.durationMs &&
        Math.abs((before.startedAt || 0) - (track.startedAt || 0)) < 2500) return;
    tracks.set(user, track);
    changed();
  }
  function stop(user: string) {
    jobs.delete(user);
    grants.delete(user);
    failures.delete(user);
    show(user, null);
  }
  function selected(user: string) {
    return one<Link>('SELECT * FROM music_links WHERE user_id=? AND sharing=1', user);
  }
  async function poll(user: string) {
    const job = jobs.get(user);
    if (!job || job.running || job.next > Date.now()) return;
    const link = selected(user);
    if (!link || !services.enabled[link.provider] || !visible(user)) return stop(user);
    job.running = true;
    try {
      const track = await services.playing(link, grants.get(user), grant => {
        // A rotated refresh token belongs only to the exact connection we read.
        const saved = run("UPDATE music_links SET refresh_enc=? WHERE user_id=? AND provider='spotify' AND refresh_enc=?",
          services.seal(user, grant.refresh), user, link.refresh_enc);
        if (!saved.changes || jobs.get(user) !== job) return false;
        cacheAccess(user, grant);
        return true;
      });
      if (jobs.get(user) !== job) return;
      if (!visible(user)) return stop(user);
      failures.delete(user);
      show(user, track);
      job.next = Date.now() + (link.provider === 'spotify' ? 20_000 : 30_000);
    } catch (e) {
      if (jobs.get(user) !== job) return;
      show(user, null);
      const reconnect = e instanceof ProviderError && e.reconnect;
      failures.set(user, reconnect ? 'A autorização expirou ou o acesso foi negado. Reconecte sua conta.' : 'Serviço indisponível. Vamos tentar novamente.');
      job.next = reconnect ? Infinity : Date.now() + (e instanceof ProviderError ? e.retrySeconds : 60) * 1000;
    } finally { job.running = false; }
  }
  function reconcile(user: string) {
    if (!enabled) return;
    if (!visible(user)) return stop(user);
    if (jobs.has(user)) return;
    const link = selected(user);
    if (!link || !services.enabled[link.provider]) return;
    jobs.set(user, { next: 0, running: false });
    void poll(user);
  }
  const timer = setInterval(() => {
    for (const [id, flow] of pending) if (flow.expires <= Date.now()) pending.delete(id);
    for (const user of jobs.keys()) {
      const track = tracks.get(user);
      if (track?.startedAt && track.durationMs && track.startedAt + track.durationMs <= Date.now()) {
        show(user, null);
        const job = jobs.get(user)!;
        job.next = Math.min(job.next, Date.now());
      }
      void poll(user);
    }
  }, 2000);
  timer.unref();

  function state(user: string) {
    const links = all<Link>('SELECT * FROM music_links WHERE user_id=?', user);
    return { services: providers.map(provider => {
      const row = links.find(l => l.provider === provider);
      return { provider, configured: services.enabled[provider], connected: !!row, account: row?.account || '',
        sharing: !!row?.sharing, error: row?.sharing ? failures.get(user) || '' : '' };
    }) };
  }
  // The system browser in Electron does not have the app cookie. The callback
  // can only display a short-lived receipt. Linking requires the original session.
  function callbacks(api: Router) {
    api.get('/music/callback/:provider', route(async (req, res) => {
      const id = typeof req.query.state === 'string' ? req.query.state : '';
      const flow = pending.get(id);
      if (!flow || flow.consumed || flow.provider !== req.params.provider || flow.expires <= Date.now()) return resultPage(res);
      flow.consumed = true;
      const code = flow.provider === 'spotify' ? req.query.code : req.query.token;
      if (typeof code !== 'string' || !code || code.length > 4096 || req.query.error) {
        pending.delete(id);
        return resultPage(res);
      }
      try {
        flow.grant = await services.exchange(flow.provider, code, flow.verifier);
        if (flow.expires <= Date.now() || pending.get(id) !== flow) return resultPage(res);
        flow.pin = String(crypto.randomInt(100000, 1000000));
        return resultPage(res, flow.pin);
      } catch {
        pending.delete(id);
        return resultPage(res);
      }
    }));
  }
  function routes(api: Router) {
    api.get('/music', route((_req, res) => res.json(state(res.locals.session.user.id))));
    api.post('/music/:provider/start', route((req, res) => {
      const { user, hash } = res.locals.session;
      const provider = providerOf(req.params.provider);
      if (!services.enabled[provider]) return fail(503, 'Serviço ainda não configurado neste servidor.');
      limit('music-start:' + user.id, 8, 60_000);
      clearPending(user.id);
      const id = nonce(), verifier = nonce();
      pending.set(id, { owner: user.id, session: hash, provider, verifier, expires: Date.now() + lifetime, attempts: 0 });
      res.json({ url: services.authorize(provider, id, verifier) });
    }));
    api.post('/music/:provider/confirm', route((req, res) => {
      const { user, hash } = res.locals.session;
      const provider = providerOf(req.params.provider);
      limit('music-confirm:' + user.id, 12, 60_000);
      const flow = [...pending.values()].find(p => p.owner === user.id && p.session === hash && p.provider === provider);
      if (!flow?.grant || !flow.pin || flow.expires <= Date.now()) return fail(400, 'Autorize a conexão no navegador ou comece novamente.');
      if (flow.pin !== req.body?.pin) {
        if (++flow.attempts >= 5) clearPending(user.id);
        return fail(400, flow.attempts >= 5 ? 'Inicie uma nova conexão.' : 'Confira o código de seis dígitos.');
      }
      const encrypted = services.seal(user.id, flow.grant.refresh);
      const previous = selected(user.id);
      run(`INSERT INTO music_links(user_id,provider,account,refresh_enc) VALUES(?,?,?,?)
        ON CONFLICT(user_id,provider) DO UPDATE SET account=excluded.account,refresh_enc=excluded.refresh_enc,sharing=0`,
        user.id, provider, flow.grant.account, encrypted);
      clearPending(user.id);
      if (previous?.provider === provider) stop(user.id);
      if (provider === 'spotify' && visible(user.id)) cacheAccess(user.id, flow.grant);
      res.json(state(user.id));
    }));
    api.put('/music/source', route((req, res) => {
      const user = res.locals.session.user.id;
      const source = req.body?.provider === null ? null : providerOf(req.body?.provider);
      if (source && (!services.enabled[source] || !one('SELECT 1 FROM music_links WHERE user_id=? AND provider=?', user, source))) {
        return fail(400, 'Conecte o serviço antes de compartilhar.');
      }
      if (source) limit('music-source:' + user, 8, 60_000);
      transaction(() => {
        run('UPDATE music_links SET sharing=0 WHERE user_id=?', user);
        if (source) run('UPDATE music_links SET sharing=1 WHERE user_id=? AND provider=?', user, source);
      });
      const grant = grants.get(user);
      stop(user);
      if (source === 'spotify' && grant && visible(user)) grants.set(user, grant);
      if (source) reconcile(user);
      res.json(state(user));
    }));
    api.delete('/music/:provider', route((req, res) => {
      const user = res.locals.session.user.id;
      const provider = providerOf(req.params.provider);
      clearPending(user, provider);
      const active = selected(user)?.provider === provider;
      run('DELETE FROM music_links WHERE user_id=? AND provider=?', user, provider);
      if (provider === 'spotify') grants.delete(user);
      if (active) stop(user);
      res.json(state(user));
    }));
  }
  return { callbacks, routes, tracks, reconcile, close: () => clearInterval(timer) };
}

