import { StickerPreview } from './SoundSticker';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  api, apiUpload, type ExpressionsState, type GifItem, type ServerEmoji, type ServerSticker,
} from './community';
import { IcClose, IcPlus, IcSearch, IcStar } from './icons';

const UNICODE_GROUPS: { id: string; icon: string; label: string; items: { e: string; n: string }[] }[] = [
  {
    id: 'faces',
    icon: '😀',
    label: 'Pessoas e Rostos',
    items: [
      { e: '😀', n: 'feliz sorriso' }, { e: '😂', n: 'rindo chorando lol' }, { e: '🤣', n: 'gargalhada rofl' },
      { e: '😅', n: 'suor nervoso' }, { e: '😊', n: 'corado simpatico' }, { e: '😍', n: 'apaixonado coracao' },
      { e: '🥰', n: 'carinho amor' }, { e: '😘', n: 'beijo' }, { e: '😎', n: 'oculos estilo' },
      { e: '🤩', n: 'estrela uau' }, { e: '🥳', n: 'festa aniversario' }, { e: '😏', n: 'malandro' },
      { e: '😒', n: 'entediado' }, { e: '🙄', n: 'revirando olhos' }, { e: '😬', n: 'tenso eita' },
      { e: '🤯', n: 'mente explodiu' }, { e: '😱', n: 'susto chocado' }, { e: '😭', n: 'chorando triste' },
      { e: '😤', n: 'bravo bufando' }, { e: '😡', n: 'raiva furioso' }, { e: '🤬', n: 'xingando raiva' },
      { e: '🤔', n: 'pensando hmm' }, { e: '🤫', n: 'silencio segredo' }, { e: '🫡', n: 'continencia respeito' },
      { e: '🫠', n: 'derretendo' }, { e: '😴', n: 'dormindo sono' }, { e: '🤢', n: 'nojo enjoo' },
      { e: '🤡', n: 'palhaco' }, { e: '💀', n: 'caveira morto' }, { e: '👻', n: 'fantasma' },
      { e: '👽', n: 'alien' }, { e: '🤖', n: 'robo' },
    ],
  },
  {
    id: 'gestures',
    icon: '👍',
    label: 'Gestos e Mãos',
    items: [
      { e: '👍', n: 'joinha sim ok' }, { e: '👎', n: 'nao negativo' }, { e: '👏', n: 'palmas parabens' },
      { e: '🙌', n: 'aleluia comemorar' }, { e: '🙏', n: 'por favor obrigado' }, { e: '🤝', n: 'acordo fechado' },
      { e: '✌️', n: 'paz vitoria' }, { e: '🤞', n: 'dedos cruzados sorte' }, { e: '🤙', n: 'suave beleza' },
      { e: '💪', n: 'forca forte' }, { e: '🫶', n: 'coracao maos' }, { e: '👋', n: 'oi tchau aceno' },
      { e: '🫡', n: 'sim senhor' }, { e: '👀', n: 'olhos olhando' }, { e: '🧠', n: 'cerebro genio' },
      { e: '🗣️', n: 'falando gritando' },
    ],
  },
  {
    id: 'hearts',
    icon: '❤️',
    label: 'Corações e Símbolos',
    items: [
      { e: '❤️', n: 'coracao vermelho amor' }, { e: '🧡', n: 'coracao laranja' }, { e: '💛', n: 'coracao amarelo' },
      { e: '💚', n: 'coracao verde' }, { e: '💙', n: 'coracao azul' }, { e: '💜', n: 'coracao roxo' },
      { e: '🖤', n: 'coracao preto' }, { e: '🤍', n: 'coracao branco' }, { e: '💔', n: 'coracao partido' },
      { e: '❤️‍🔥', n: 'coracao fogo' }, { e: '💯', n: 'cem perfeito' }, { e: '💢', n: 'raiva' },
      { e: '💥', n: 'explosao boom' }, { e: '💫', n: 'estrela tonto' }, { e: '✨', n: 'brilho magico' },
      { e: '🔥', n: 'fogo quente brabo' }, { e: '⚡', n: 'raio energia' }, { e: '✅', n: 'check certo' },
      { e: '❌', n: 'erro errado x' }, { e: '⚠️', n: 'aviso alerta' },
    ],
  },
  {
    id: 'fun',
    icon: '🎮',
    label: 'Jogos, Música e Festa',
    items: [
      { e: '🎉', n: 'festa confete' }, { e: '🎊', n: 'comemoracao' }, { e: '🏆', n: 'trofeu campeao' },
      { e: '🥇', n: 'primeiro ouro' }, { e: '🎮', n: 'videogame jogar' }, { e: '🕹️', n: 'arcade controle' },
      { e: '🎧', n: 'fone musica call' }, { e: '🎙️', n: 'microfone podcast' }, { e: '🎵', n: 'nota musica' },
      { e: '🎸', n: 'guitarra rock' }, { e: '⚽', n: 'futebol bola' }, { e: '🏀', n: 'basquete' },
      { e: '🎲', n: 'dado sorte' }, { e: '🚀', n: 'foguete subir' }, { e: '👑', n: 'coroa rei dono' },
      { e: '💎', n: 'diamante raro' },
    ],
  },
  {
    id: 'food',
    icon: '🍕',
    label: 'Comida e Bebida',
    items: [
      { e: '☕', n: 'cafe' }, { e: '🍺', n: 'cerveja breja' }, { e: '🍻', n: 'brinde saude' },
      { e: '🍷', n: 'vinho' }, { e: '🍕', n: 'pizza' }, { e: '🍔', n: 'hamburguer' },
      { e: '🍟', n: 'batata frita' }, { e: '🌮', n: 'taco' }, { e: '🍣', n: 'sushi' },
      { e: '🍰', n: 'bolo doce' }, { e: '🍿', n: 'pipoca cinema' }, { e: '🥩', n: 'churrasco carne' },
    ],
  },
  {
    id: 'animals',
    icon: '🐱',
    label: 'Animais e Natureza',
    items: [
      { e: '🐱', n: 'gato gatinho' }, { e: '🐶', n: 'cachorro dog' }, { e: '🦊', n: 'raposa' },
      { e: '🐻', n: 'urso' }, { e: '🐸', n: 'sapo pepe' }, { e: '🐒', n: 'macaco' },
      { e: '🦆', n: 'pato quack' }, { e: '🦉', n: 'coruja' }, { e: '🦋', n: 'borboleta' },
      { e: '🌹', n: 'rosa flor' }, { e: '🌙', n: 'lua noite' }, { e: '☀️', n: 'sol dia' },
    ],
  },
];

const GIF_CATEGORIES: { query: string; label: string; emoji: string; gradient: string }[] = [
  { query: 'lol', label: 'lol', emoji: '😂', gradient: 'linear-gradient(135deg,#2563eb,#06b6d4)' },
  { query: 'love', label: 'love', emoji: '❤️', gradient: 'linear-gradient(135deg,#db2777,#f43f5e)' },
  { query: 'hello', label: 'oi / hello', emoji: '👋', gradient: 'linear-gradient(135deg,#059669,#34d399)' },
  { query: 'yes', label: 'sim / yes', emoji: '✅', gradient: 'linear-gradient(135deg,#16a34a,#84cc16)' },
  { query: 'no', label: 'não / no', emoji: '🙅', gradient: 'linear-gradient(135deg,#dc2626,#f97316)' },
  { query: 'happy', label: 'feliz', emoji: '🥳', gradient: 'linear-gradient(135deg,#d97706,#facc15)' },
  { query: 'sad', label: 'triste', emoji: '😢', gradient: 'linear-gradient(135deg,#334155,#6366f1)' },
  { query: 'angry', label: 'bravo', emoji: '😡', gradient: 'linear-gradient(135deg,#991b1b,#ef4444)' },
  { query: 'thumbs up', label: 'joinha', emoji: '👍', gradient: 'linear-gradient(135deg,#0284c7,#38bdf8)' },
  { query: 'hugs', label: 'abraço', emoji: '🤗', gradient: 'linear-gradient(135deg,#7c3aed,#ec4899)' },
  { query: 'clap', label: 'palmas', emoji: '👏', gradient: 'linear-gradient(135deg,#0d9488,#22d3ee)' },
  { query: 'dance', label: 'dança', emoji: '🕺', gradient: 'linear-gradient(135deg,#9333ea,#f472b6)' },
  { query: 'confused', label: 'confuso', emoji: '🤔', gradient: 'linear-gradient(135deg,#475569,#94a3b8)' },
  { query: 'surprised', label: 'chocado', emoji: '😱', gradient: 'linear-gradient(135deg,#b45309,#f59e0b)' },
  { query: 'cat', label: 'gatos', emoji: '🐱', gradient: 'linear-gradient(135deg,#4f46e5,#818cf8)' },
  { query: 'meme', label: 'memes', emoji: '💀', gradient: 'linear-gradient(135deg,#1e293b,#0ea5e9)' },
];

const RECENT_KEY = 'resenhacast:recent-emojis';

function loadRecentEmojis(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    if (!raw) return ['😂', '🔥', '❤️', '👍', '👏', '💀', '🎉', '😮'];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length) return parsed.slice(0, 24);
  } catch {}
  return ['😂', '🔥', '❤️', '👍', '👏', '💀', '🎉', '😮'];
}

function pushRecentEmoji(token: string) {
  try {
    const next = [token, ...loadRecentEmojis().filter((x) => x !== token)].slice(0, 24);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {}
}

export function parseCustomEmojiToken(token: string): { id: string; name: string } | null {
  const m = /^<:([A-Za-z0-9_]{2,32}):([0-9a-f-]{36})>$/i.exec(token);
  if (m) return { name: m[1], id: m[2] };
  const r = /^ce:([0-9a-f-]{36}):([A-Za-z0-9_]{2,32})$/i.exec(token);
  if (r) return { id: r[1], name: r[2] };
  return null;
}

export function GifBrowserPanel({
  onSelectGif,
  selectLabel,
}: {
  onSelectGif: (gif: GifItem) => void;
  selectLabel?: string;
}) {
  const [query, setQuery] = useState('');
  const [source, setSource] = useState<'all' | 'resenha' | 'tenor' | 'giphy' | 'klipy'>('all');
  const [view, setView] = useState<'home' | 'favorites' | 'trending' | 'community' | 'search'>('home');
  const [items, setItems] = useState<GifItem[]>([]);
  const [favorites, setFavorites] = useState<GifItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const favKeys = useMemo(() => new Set(favorites.map((f) => f.key)), [favorites]);

  const loadFavorites = useCallback(async () => {
    try {
      const res = await api<{ items: GifItem[] }>('/gifs/favorites');
      setFavorites(res.items || []);
    } catch {}
  }, []);

  useEffect(() => {
    void loadFavorites();
  }, [loadFavorites]);

  const runSearch = useCallback(async (q: string, src: typeof source) => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (q) qs.set('q', q);
      qs.set('source', src);
      const res = await api<{ items: GifItem[] }>(`/gifs/search?${qs.toString()}`);
      setItems(res.items || []);
    } catch (e: any) {
      setError(e?.message || 'Não foi possível buscar GIFs.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (view === 'home' || view === 'favorites') return;
    const t = window.setTimeout(() => {
      if (view === 'trending') void runSearch('', source === 'resenha' ? 'all' : source);
      else if (view === 'community') void runSearch(query, 'resenha');
      else void runSearch(query, source);
    }, query ? 260 : 0);
    return () => window.clearTimeout(t);
  }, [query, source, view, runSearch]);

  async function toggleFavorite(gif: GifItem, e: React.MouseEvent) {
    e.stopPropagation();
    try {
      const res = await api<{ favorited: boolean }>('/gifs/favorites', 'POST', {
        key: gif.key,
        title: gif.title,
        url: gif.url,
        preview_url: gif.preview_url || gif.url,
        source: gif.source,
      });
      if (res.favorited) {
        setFavorites((prev) => [gif, ...prev.filter((f) => f.key !== gif.key)]);
      } else {
        setFavorites((prev) => prev.filter((f) => f.key !== gif.key));
      }
    } catch {}
  }

  async function handleUploadGif(file: File) {
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const title = file.name.replace(/\.(gif|webp)$/i, '').replace(/[_-]+/g, ' ').trim().slice(0, 60) || 'GIF da comunidade';
      const qs = new URLSearchParams({ title, tags: query.trim() });
      const res = await apiUpload<{ gif: GifItem }>(`/gifs/upload?${qs.toString()}`, file);
      if (res.gif) {
        setView('community');
        setItems((prev) => [res.gif, ...prev]);
        onSelectGif(res.gif);
      }
    } catch (e: any) {
      setError(e?.message || 'Falha ao enviar GIF.');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  const displayedItems = view === 'favorites'
    ? favorites.filter((f) => !query.trim() || f.title.toLowerCase().includes(query.trim().toLowerCase()))
    : items;

  const sourceLabel = (src: string) =>
    src === 'resenha' ? 'Resenha' : src === 'tenor' ? 'Tenor' : src === 'giphy' ? 'GIPHY' : src === 'klipy' ? 'Klipy' : 'GIF';

  return (
    <div className="rc-gif-browser">
      <div className="rc-expr-search-row">
        {view !== 'home' && (
          <button
            type="button"
            className="rc-expr-back"
            title="Voltar às categorias"
            onClick={() => { setView('home'); setQuery(''); setError(''); }}
          >
            ←
          </button>
        )}
        <div className="rc-expr-search-box">
          <IcSearch size={14} />
          <input
            value={query}
            placeholder={
              view === 'favorites'
                ? 'Filtrar nos seus favoritos…'
                : view === 'community'
                  ? 'Pesquisar GIFs da comunidade ResenhaCast…'
                  : 'Pesquisar no Tenor, GIPHY, Klipy e ResenhaCast…'
            }
            onChange={(e) => {
              const val = e.target.value;
              setQuery(val);
              if (val.trim() && view === 'home') setView('search');
              else if (!val.trim() && view === 'search') setView('home');
            }}
          />
          {query && (
            <button type="button" className="rc-expr-clear" onClick={() => { setQuery(''); if (view === 'search') setView('home'); }}>
              ×
            </button>
          )}
        </div>
        <button
          type="button"
          className="rc-expr-upload-btn"
          title="Subir GIF do seu computador (também entra na biblioteca do ResenhaCast)"
          disabled={uploading}
          onClick={() => fileRef.current?.click()}
        >
          <IcPlus size={14} />
          <span>{uploading ? 'Enviando…' : 'GIF'}</span>
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/gif,image/webp"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handleUploadGif(f);
          }}
        />
      </div>

      {view !== 'home' && view !== 'favorites' && (
        <div className="rc-gif-source-bar">
          {([
            ['all', 'Todos'],
            ['resenha', 'ResenhaCast'],
            ['tenor', 'Tenor'],
            ['giphy', 'GIPHY'],
            ['klipy', 'Klipy'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={(view === 'community' ? key === 'resenha' : source === key) ? 'active' : ''}
              onClick={() => {
                if (key === 'resenha') {
                  setSource('resenha');
                  setView('community');
                } else {
                  setSource(key);
                  if (view === 'community') setView(query.trim() ? 'search' : 'trending');
                }
              }}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {error && <p className="rc-expr-error">{error}</p>}

      <div className="rc-expr-scroll">
        {view === 'home' ? (
          <div className="rc-gif-categories">
            <button
              type="button"
              className="rc-gif-cat-card is-favorites"
              onClick={() => setView('favorites')}
            >
              <span className="rc-gif-cat-icon"><IcStar size={20} /></span>
              <strong>Favoritos</strong>
              <small>{favorites.length} salvo{favorites.length === 1 ? '' : 's'}</small>
            </button>
            <button
              type="button"
              className="rc-gif-cat-card is-trending"
              onClick={() => { setSource('all'); setView('trending'); }}
            >
              <span className="rc-gif-cat-icon">🔥</span>
              <strong>GIFs em alta</strong>
              <small>Tenor · GIPHY · Klipy</small>
            </button>
            <button
              type="button"
              className="rc-gif-cat-card is-community"
              onClick={() => { setSource('resenha'); setView('community'); }}
            >
              <span className="rc-gif-cat-icon">✦</span>
              <strong>ResenhaCast</strong>
              <small>GIFs da comunidade</small>
            </button>
            {GIF_CATEGORIES.map((cat) => (
              <button
                key={cat.query}
                type="button"
                className="rc-gif-cat-card"
                style={{ background: cat.gradient }}
                onClick={() => {
                  setQuery(cat.query);
                  setSource('all');
                  setView('search');
                }}
              >
                <span className="rc-gif-cat-emoji">{cat.emoji}</span>
                <strong>{cat.label}</strong>
              </button>
            ))}
          </div>
        ) : loading ? (
          <div className="rc-expr-empty">Buscando GIFs…</div>
        ) : displayedItems.length === 0 ? (
          <div className="rc-expr-empty">
            {view === 'favorites'
              ? 'Você ainda não favoritou nenhum GIF. Passe o mouse sobre qualquer GIF e clique na estrela ★!'
              : view === 'community'
                ? 'Nenhum GIF da comunidade encontrado. Clique em "+ GIF" ou envie um GIF no chat para alimentar a biblioteca!'
                : 'Nenhum GIF encontrado para essa busca.'}
          </div>
        ) : (
          <div className="rc-gif-grid">
            {displayedItems.map((gif) => {
              const isFav = favKeys.has(gif.key);
              return (
                <div
                  key={gif.key}
                  className="rc-gif-tile"
                  role="button"
                  tabIndex={0}
                  title={selectLabel ? `${selectLabel}: ${gif.title}` : gif.title}
                  onClick={() => onSelectGif(gif)}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelectGif(gif); } }}
                >
                  <img src={gif.preview_url || gif.url} alt={gif.title} loading="lazy" />
                  <span className="rc-gif-source-tag">{sourceLabel(gif.source)}</span>
                  <button
                    type="button"
                    className={`rc-gif-fav-btn ${isFav ? 'active' : ''}`}
                    title={isFav ? 'Remover dos favoritos' : 'Salvar nos favoritos'}
                    aria-label={isFav ? 'Remover dos favoritos' : 'Salvar nos favoritos'}
                    onClick={(e) => void toggleFavorite(gif, e)}
                  >
                    <IcStar size={14} />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export function ExpressionPicker({
  initialTab = 'emoji',
  mode = 'chat',
  expressions,
  currentServerId,
  canManageCurrentServer = false,
  onPickEmoji,
  onPickSticker,
  onPickGif,
  onOpenServerExpressions,
  onClose,
}: {
  initialTab?: 'gif' | 'sticker' | 'emoji';
  mode?: 'chat' | 'reaction';
  expressions: ExpressionsState;
  currentServerId?: string;
  canManageCurrentServer?: boolean;
  onPickEmoji: (token: string) => void;
  onPickSticker?: (sticker: ServerSticker) => void;
  onPickGif?: (gif: GifItem) => void;
  onOpenServerExpressions?: (tab: 'emojis' | 'stickers') => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<'gif' | 'sticker' | 'emoji'>(mode === 'reaction' ? 'emoji' : initialTab);
  const [emojiQuery, setEmojiQuery] = useState('');
  const [stickerQuery, setStickerQuery] = useState('');
  const [recent, setRecent] = useState<string[]>(() => loadRecentEmojis());
  const [hoveredEmoji, setHoveredEmoji] = useState<{ label: string; sub: string; img?: string; char?: string } | null>(null);
  const [hoveredSticker, setHoveredSticker] = useState<ServerSticker | null>(null);
  const [selectedServerFilter, setSelectedServerFilter] = useState<string>('all');
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setTab(mode === 'reaction' ? 'emoji' : initialTab);
  }, [initialTab, mode]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) onClose();
    };
    document.addEventListener('keydown', onKey);
    const timer = window.setTimeout(() => document.addEventListener('mousedown', onDown), 10);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDown);
    };
  }, [onClose]);

  const emojiServers = useMemo(() => {
    const map = new Map<string, { id: string; name: string; icon: string; items: ServerEmoji[] }>();
    for (const em of expressions.emojis) {
      const g = map.get(em.server_id) || { id: em.server_id, name: em.server_name, icon: em.server_icon, items: [] };
      g.items.push(em);
      map.set(em.server_id, g);
    }
    return [...map.values()].sort((a, b) => (a.id === currentServerId ? -1 : b.id === currentServerId ? 1 : a.name.localeCompare(b.name)));
  }, [expressions.emojis, currentServerId]);

  const stickerServers = useMemo(() => {
    const map = new Map<string, { id: string; name: string; icon: string; items: ServerSticker[] }>();
    for (const st of expressions.stickers) {
      const g = map.get(st.server_id) || { id: st.server_id, name: st.server_name, icon: st.server_icon, items: [] };
      g.items.push(st);
      map.set(st.server_id, g);
    }
    return [...map.values()].sort((a, b) => (a.id === currentServerId ? -1 : b.id === currentServerId ? 1 : a.name.localeCompare(b.name)));
  }, [expressions.stickers, currentServerId]);

  const eq = emojiQuery.trim().toLowerCase();
  const sq = stickerQuery.trim().toLowerCase();

  function pickCustomEmoji(em: ServerEmoji) {
    const token = mode === 'reaction' ? `ce:${em.id}:${em.name}` : `<:${em.name}:${em.id}>`;
    pushRecentEmoji(`<:${em.name}:${em.id}>`);
    setRecent(loadRecentEmojis());
    onPickEmoji(token);
  }

  function pickUnicodeEmoji(ch: string) {
    pushRecentEmoji(ch);
    setRecent(loadRecentEmojis());
    onPickEmoji(ch);
  }

  const emojiById = useMemo(() => new Map(expressions.emojis.map((e) => [e.id, e])), [expressions.emojis]);

  return (
    <div ref={rootRef} className={`rc-expr-popover ${mode === 'reaction' ? 'is-reaction' : ''}`} role="dialog" aria-label="Expressões">
      <div className="rc-expr-tabs">
        {mode === 'chat' && (
          <>
            <button type="button" className={tab === 'gif' ? 'active' : ''} onClick={() => setTab('gif')}>GIFs</button>
            <button type="button" className={tab === 'sticker' ? 'active' : ''} onClick={() => setTab('sticker')}>Figurinha</button>
          </>
        )}
        <button type="button" className={tab === 'emoji' ? 'active' : ''} onClick={() => setTab('emoji')}>Emoji</button>
        <button type="button" className="rc-expr-close" aria-label="Fechar" onClick={onClose}>
          <IcClose size={14} />
        </button>
      </div>

      {tab === 'gif' && mode === 'chat' && (
        <GifBrowserPanel
          onSelectGif={(gif) => {
            onPickGif?.(gif);
            onClose();
          }}
        />
      )}

      {tab === 'sticker' && mode === 'chat' && (
        <div className="rc-expr-body-with-rail">
          <div className="rc-expr-search-row">
            <div className="rc-expr-search-box">
              <IcSearch size={14} />
              <input
                value={stickerQuery}
                placeholder="Pesquisar figurinhas…"
                onChange={(e) => setStickerQuery(e.target.value)}
              />
            </div>
            {canManageCurrentServer && onOpenServerExpressions && (
              <button
                type="button"
                className="rc-expr-upload-btn"
                onClick={() => { onClose(); onOpenServerExpressions('stickers'); }}
              >
                <IcPlus size={14} />
                <span>Criar</span>
              </button>
            )}
          </div>
          <div className="rc-expr-split">
            <aside className="rc-expr-rail">
              <button
                type="button"
                className={selectedServerFilter === 'all' ? 'active' : ''}
                title="Todos os servidores"
                onClick={() => setSelectedServerFilter('all')}
              >
                ✦
              </button>
              {stickerServers.map((srv) => (
                <button
                  key={srv.id}
                  type="button"
                  className={selectedServerFilter === srv.id ? 'active' : ''}
                  title={srv.name}
                  onClick={() => setSelectedServerFilter(srv.id)}
                >
                  {srv.icon ? <img src={srv.icon} alt="" /> : srv.name.slice(0, 2).toUpperCase()}
                </button>
              ))}
            </aside>
            <div className="rc-expr-scroll">
              {stickerServers.length === 0 ? (
                <div className="rc-expr-empty">
                  Nenhuma figurinha nos seus servidores ainda.
                  {canManageCurrentServer && onOpenServerExpressions && (
                    <button
                      type="button"
                      className="rc-primary"
                      style={{ marginTop: 10 }}
                      onClick={() => { onClose(); onOpenServerExpressions('stickers'); }}
                    >
                      Enviar primeira figurinha
                    </button>
                  )}
                </div>
              ) : (
                stickerServers
                  .filter((srv) => selectedServerFilter === 'all' || srv.id === selectedServerFilter)
                  .map((srv) => {
                    const list = srv.items.filter(
                      (st) => !sq || st.name.toLowerCase().includes(sq) || st.tags.toLowerCase().includes(sq),
                    );
                    if (!list.length) return null;
                    return (
                      <section key={srv.id} className="rc-expr-section">
                        <header>
                          <span>{srv.name}</span>
                          <small>{list.length}</small>
                        </header>
                        <div className="rc-sticker-grid">
                          {list.map((st) => (
                            <button
                              key={st.id}
                              type="button"
                              className="rc-sticker-btn"
                              title={st.name}
                              onMouseEnter={() => setHoveredSticker(st)}
                              onClick={() => { onPickSticker?.(st); onClose(); }}
                            >
                              <StickerPreview st={st} />
                            </button>
                          ))}
                        </div>
                      </section>
                    );
                  })
              )}
            </div>
          </div>
          <footer className="rc-expr-footer">
            {hoveredSticker ? (
              <>
                <StickerPreview st={hoveredSticker} />
                <div>
                  <strong>{hoveredSticker.name}</strong>
                  <small>de {hoveredSticker.server_name}</small>
                </div>
              </>
            ) : (
              <span className="rc-muted">Clique em uma figurinha para enviar no chat</span>
            )}
          </footer>
        </div>
      )}

      {tab === 'emoji' && (
        <div className="rc-expr-body-with-rail">
          <div className="rc-expr-search-row">
            <div className="rc-expr-search-box">
              <IcSearch size={14} />
              <input
                value={emojiQuery}
                placeholder="Encontre o emoji perfeito…"
                onChange={(e) => setEmojiQuery(e.target.value)}
              />
            </div>
            {canManageCurrentServer && onOpenServerExpressions && (
              <button
                type="button"
                className="rc-expr-upload-btn"
                onClick={() => { onClose(); onOpenServerExpressions('emojis'); }}
              >
                <IcPlus size={14} />
                <span>Emoji</span>
              </button>
            )}
          </div>
          <div className="rc-expr-split">
            <aside className="rc-expr-rail">
              <button
                type="button"
                className={selectedServerFilter === 'all' ? 'active' : ''}
                title="Todos"
                onClick={() => setSelectedServerFilter('all')}
              >
                🕒
              </button>
              {emojiServers.map((srv) => (
                <button
                  key={srv.id}
                  type="button"
                  className={selectedServerFilter === srv.id ? 'active' : ''}
                  title={srv.name}
                  onClick={() => setSelectedServerFilter(srv.id)}
                >
                  {srv.icon ? <img src={srv.icon} alt="" /> : srv.name.slice(0, 2).toUpperCase()}
                </button>
              ))}
              {UNICODE_GROUPS.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  className={selectedServerFilter === `u:${g.id}` ? 'active' : ''}
                  title={g.label}
                  onClick={() => setSelectedServerFilter(`u:${g.id}`)}
                >
                  {g.icon}
                </button>
              ))}
            </aside>
            <div className="rc-expr-scroll">
              {!eq && selectedServerFilter === 'all' && recent.length > 0 && (
                <section className="rc-expr-section">
                  <header><span>Usados frequentemente</span></header>
                  <div className="rc-emoji-grid">
                    {recent.map((tok) => {
                      const custom = parseCustomEmojiToken(tok);
                      if (custom) {
                        const found = emojiById.get(custom.id);
                        if (!found) return null;
                        return (
                          <button
                            key={tok}
                            type="button"
                            className="rc-emoji-cell"
                            onMouseEnter={() => setHoveredEmoji({ label: `:${found.name}:`, sub: found.server_name, img: found.url })}
                            onClick={() => pickCustomEmoji(found)}
                          >
                            <img src={found.url} alt={`:${found.name}:`} />
                          </button>
                        );
                      }
                      return (
                        <button
                          key={tok}
                          type="button"
                          className="rc-emoji-cell"
                          onMouseEnter={() => setHoveredEmoji({ label: tok, sub: 'Emoji padrão', char: tok })}
                          onClick={() => pickUnicodeEmoji(tok)}
                        >
                          {tok}
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              {emojiServers
                .filter((srv) => selectedServerFilter === 'all' || selectedServerFilter === srv.id)
                .map((srv) => {
                  const list = srv.items.filter((em) => !eq || em.name.toLowerCase().includes(eq));
                  if (!list.length) return null;
                  return (
                    <section key={srv.id} className="rc-expr-section">
                      <header>
                        <span>{srv.name}</span>
                        <small>{list.length}</small>
                      </header>
                      <div className="rc-emoji-grid">
                        {list.map((em) => (
                          <button
                            key={em.id}
                            type="button"
                            className="rc-emoji-cell"
                            title={`:${em.name}:`}
                            onMouseEnter={() => setHoveredEmoji({ label: `:${em.name}:`, sub: srv.name, img: em.url })}
                            onClick={() => pickCustomEmoji(em)}
                          >
                            <img src={em.url} alt={`:${em.name}:`} loading="lazy" />
                          </button>
                        ))}
                      </div>
                    </section>
                  );
                })}

              {UNICODE_GROUPS
                .filter((g) => selectedServerFilter === 'all' || selectedServerFilter === `u:${g.id}`)
                .map((g) => {
                  const list = g.items.filter((it) => !eq || it.n.includes(eq) || it.e.includes(eq));
                  if (!list.length) return null;
                  return (
                    <section key={g.id} className="rc-expr-section">
                      <header><span>{g.label}</span></header>
                      <div className="rc-emoji-grid">
                        {list.map((it) => (
                          <button
                            key={`${g.id}-${it.e}`}
                            type="button"
                            className="rc-emoji-cell"
                            title={it.n}
                            onMouseEnter={() => setHoveredEmoji({ label: `:${it.n.split(' ')[0]}:`, sub: g.label, char: it.e })}
                            onClick={() => pickUnicodeEmoji(it.e)}
                          >
                            {it.e}
                          </button>
                        ))}
                      </div>
                    </section>
                  );
                })}
            </div>
          </div>
          <footer className="rc-expr-footer">
            {hoveredEmoji ? (
              <>
                {hoveredEmoji.img ? <img src={hoveredEmoji.img} alt="" /> : <span className="rc-expr-footer-char">{hoveredEmoji.char}</span>}
                <div>
                  <strong>{hoveredEmoji.label}</strong>
                  <small>{hoveredEmoji.sub}</small>
                </div>
              </>
            ) : (
              <span className="rc-muted">Escolha um emoji personalizado ou padrão</span>
            )}
          </footer>
        </div>
      )}
    </div>
  );
}
