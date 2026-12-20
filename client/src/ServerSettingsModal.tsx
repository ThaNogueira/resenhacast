import { StickerPreview } from './SoundSticker';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  api, apiUpload, hasPermMask, PERM,
  type AuditLogEntry, type Detail, type ExpressionsState, type ServerBan,
  type ServerEmoji, type ServerRole, type ServerSound, type ServerSticker,
} from './community';
import { Avatar } from './components';
import {
  IcBan, IcCheck, IcClose, IcCopy, IcKick, IcPlus, IcSearch, IcTrash, IcVolume,
} from './icons';
import { avatarFromFile, BANNER_PRESETS, bannerBackground, bannerFromFile, formatPtDate, uploadUserMedia } from './profile';
import { playSoundboardAudio } from './SoundboardPopover';

export type ServerSettingsTab =
  | 'profile'
  | 'tag'
  | 'emojis'
  | 'stickers'
  | 'sounds'
  | 'members'
  | 'roles'
  | 'invites'
  | 'access'
  | 'audit'
  | 'bans';

const ROLE_COLORS = [
  '#38bdf8', '#22c55e', '#f59e0b', '#ef4444', '#a855f7',
  '#ec4899', '#14b8a6', '#f97316', '#6366f1', '#94a3b8',
];

const PERM_OPTIONS: { bit: number; label: string; desc: string }[] = [
  { bit: PERM.ADMINISTRATOR, label: 'Administrador', desc: 'Concede todas as permissões do servidor, exceto remover o owner.' },
  { bit: PERM.MANAGE_SERVER, label: 'Gerenciar servidor', desc: 'Editar perfil, faixa, tag, regras e convites do servidor.' },
  { bit: PERM.MANAGE_ROLES, label: 'Gerenciar cargos', desc: 'Criar, editar, excluir e atribuir cargos aos membros.' },
  { bit: PERM.MANAGE_CHANNELS, label: 'Gerenciar canais', desc: 'Criar, renomear e excluir canais e categorias.' },
  { bit: PERM.MANAGE_EXPRESSIONS, label: 'Gerenciar expressões', desc: 'Enviar, renomear e apagar emojis, figurinhas e efeitos sonoros.' },
  { bit: PERM.KICK_MEMBERS, label: 'Expulsar membros', desc: 'Remover membros do servidor.' },
  { bit: PERM.BAN_MEMBERS, label: 'Banir membros', desc: 'Banir e desbanir membros do servidor.' },
  { bit: PERM.MANAGE_MESSAGES, label: 'Gerenciar mensagens', desc: 'Apagar mensagens de outros membros nos canais.' },
];

const AUDIT_LABELS: Record<string, string> = {
  'server.update': 'Atualizou o servidor',
  'emoji.create': 'Adicionou emoji',
  'emoji.update': 'Renomeou emoji',
  'emoji.delete': 'Removeu emoji',
  'sticker.create': 'Adicionou figurinha',
  'sticker.delete': 'Removeu figurinha',
  'sound.create': 'Adicionou som',
  'sound.delete': 'Removeu som',
  'role.create': 'Criou cargo',
  'role.update': 'Editou cargo',
  'role.delete': 'Excluiu cargo',
  'member.roles': 'Alterou cargos de',
  'member.kick': 'Expulsou membro',
  'member.ban': 'Baniu membro',
  'member.unban': 'Desbaniu membro',
  'channel.create': 'Criou canal',
  'channel.update': 'Editou canal',
  'channel.delete': 'Excluiu canal',
  'category.create': 'Criou categoria',
  'category.update': 'Editou categoria',
  'category.delete': 'Excluiu categoria',
  'invite.create': 'Criou convite',
  'invite.revoke': 'Revogou convite',
};

export function ServerSettingsModal({
  detail,
  meId,
  initialTab = 'profile',
  expressions,
  avatarOf,
  initials,
  onRefreshServer,
  onRefreshExpressions,
  onNotice,
  onError,
  onClose,
}: {
  detail: Detail;
  meId: string;
  initialTab?: ServerSettingsTab;
  expressions: ExpressionsState;
  avatarOf: (value: string, name: string) => string;
  initials: (name: string) => string;
  onRefreshServer: () => Promise<void>;
  onRefreshExpressions: () => Promise<void>;
  onNotice: (msg: string) => void;
  onError: (err: unknown) => void;
  onClose: () => void;
}) {
  const srv = detail.server;
  const mask = srv.my_permissions ?? (srv.role === 'owner' ? 255 : 0);
  const canManageServer = hasPermMask(mask, PERM.MANAGE_SERVER);
  const canManageRoles = hasPermMask(mask, PERM.MANAGE_ROLES);
  const canManageExpr = Boolean(srv.can_manage_expressions) || hasPermMask(mask, PERM.MANAGE_EXPRESSIONS);
  const canModerateExpr = hasPermMask(mask, PERM.MANAGE_EXPRESSIONS);
  const canKick = hasPermMask(mask, PERM.KICK_MEMBERS);
  const canBan = hasPermMask(mask, PERM.BAN_MEMBERS);
  const canAudit = canManageServer || canManageRoles || canBan;
  const canSeePeople = canManageRoles || canKick || canBan || canManageServer;

  const [tab, setTab] = useState<ServerSettingsTab>(initialTab);

  // Profile & Tag & Access draft state
  const [name, setName] = useState(srv.name || '');
  const [icon, setIcon] = useState(srv.icon || '');
  const [banner, setBanner] = useState(srv.banner || '');
  const [description, setDescription] = useState(srv.description || '');
  const [traits, setTraits] = useState<string[]>(srv.traits || []);
  const [traitInput, setTraitInput] = useState('');
  const [rules, setRules] = useState<string[]>(srv.rules || []);
  const [ruleInput, setRuleInput] = useState('');
  const [tagText, setTagText] = useState(srv.tag_text || '');
  const [tagIcon, setTagIcon] = useState(srv.tag_icon || '⚡');
  const [tagColor, setTagColor] = useState(srv.tag_color || '#38bdf8');
  const [allowMemberExpr, setAllowMemberExpr] = useState(srv.allow_member_expressions ?? true);
  const [savingProfile, setSavingProfile] = useState(false);

  // Expressions upload state
  const [emojiName, setEmojiName] = useState('');
  const [uploadingEmoji, setUploadingEmoji] = useState(false);
  const [renamingEmojiId, setRenamingEmojiId] = useState('');
  const [renamingEmojiVal, setRenamingEmojiVal] = useState('');
  const [stickerName, setStickerName] = useState('');
  const [stickerTags, setStickerTags] = useState('');
  const [uploadingSticker, setUploadingSticker] = useState(false);
  const [soundName, setSoundName] = useState('');
  const [soundEmoji, setSoundEmoji] = useState('🔊');
  const [soundVol, setSoundVol] = useState(0.9);
  const [uploadingSound, setUploadingSound] = useState(false);

  const emojiFileRef = useRef<HTMLInputElement>(null);
  const stickerFileRef = useRef<HTMLInputElement>(null);
  const soundFileRef = useRef<HTMLInputElement>(null);

  // Members state
  const [memberQuery, setMemberQuery] = useState('');
  const [memberSort, setMemberSort] = useState<'recent' | 'name' | 'role'>('role');
  const [selectedMembers, setSelectedMembers] = useState<string[]>([]);
  const [roleMenuMemberId, setRoleMenuMemberId] = useState('');

  // Roles state
  const roles = detail.roles || [];
  const [activeRoleId, setActiveRoleId] = useState<string>(roles[0]?.id || '');
  const [roleName, setRoleName] = useState('');
  const [roleColor, setRoleColor] = useState('#38bdf8');
  const [roleHoist, setRoleHoist] = useState(false);
  const [rolePerms, setRolePerms] = useState(0);
  const [savingRole, setSavingRole] = useState(false);

  // Invites, Bans, Audit
  const [invites, setInvites] = useState<{ code: string; created_at: number; expires_at: number; inviter_name?: string }[]>([]);
  const [bans, setBans] = useState<ServerBan[]>([]);
  const [banQuery, setBanQuery] = useState('');
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [auditFilter, setAuditFilter] = useState('');

  useEffect(() => {
    setName(srv.name || '');
    setIcon(srv.icon || '');
    setBanner(srv.banner || '');
    setDescription(srv.description || '');
    setTraits(srv.traits || []);
    setRules(srv.rules || []);
    setTagText(srv.tag_text || '');
    setTagIcon(srv.tag_icon || '⚡');
    setTagColor(srv.tag_color || '#38bdf8');
    setAllowMemberExpr(srv.allow_member_expressions ?? true);
  }, [srv.id, srv.name, srv.icon, srv.banner, srv.description, srv.tag_text, srv.tag_icon, srv.tag_color, srv.allow_member_expressions]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const activeRole = useMemo(() => roles.find((r) => r.id === activeRoleId) || null, [roles, activeRoleId]);
  useEffect(() => {
    if (activeRole) {
      setRoleName(activeRole.name);
      setRoleColor(activeRole.color || '#38bdf8');
      setRoleHoist(Boolean(activeRole.hoist));
      setRolePerms(Number(activeRole.permissions || 0));
    } else if (roles.length > 0 && !activeRoleId) {
      setActiveRoleId(roles[0].id);
    }
  }, [activeRole, roles, activeRoleId]);

  const loadInvites = useCallback(async () => {
    if (!canManageServer) return;
    try {
      const r = await api<{ invites: any[] }>(`/servers/${srv.id}/invites`);
      setInvites(r.invites || []);
    } catch {}
  }, [srv.id, canManageServer]);

  const loadBans = useCallback(async () => {
    if (!canBan) return;
    try {
      const r = await api<{ bans: ServerBan[] }>(`/servers/${srv.id}/bans`);
      setBans(r.bans || []);
    } catch {}
  }, [srv.id, canBan]);

  const loadAudit = useCallback(async () => {
    if (!canAudit) return;
    try {
      const r = await api<{ logs: AuditLogEntry[] }>(`/servers/${srv.id}/audit-logs`);
      setAuditLogs(r.logs || []);
    } catch {}
  }, [srv.id, canAudit]);

  useEffect(() => {
    if (tab === 'invites') void loadInvites();
    if (tab === 'bans') void loadBans();
    if (tab === 'audit') void loadAudit();
  }, [tab, loadInvites, loadBans, loadAudit]);

  const profileDirty = canManageServer && (
    name !== (srv.name || '') ||
    icon !== (srv.icon || '') ||
    banner !== (srv.banner || '') ||
    description !== (srv.description || '') ||
    JSON.stringify(traits) !== JSON.stringify(srv.traits || []) ||
    JSON.stringify(rules) !== JSON.stringify(srv.rules || []) ||
    tagText !== (srv.tag_text || '') ||
    tagIcon !== (srv.tag_icon || '⚡') ||
    tagColor !== (srv.tag_color || '#38bdf8') ||
    allowMemberExpr !== (srv.allow_member_expressions ?? true)
  );

  function resetProfileDraft() {
    setName(srv.name || '');
    setIcon(srv.icon || '');
    setBanner(srv.banner || '');
    setDescription(srv.description || '');
    setTraits(srv.traits || []);
    setRules(srv.rules || []);
    setTagText(srv.tag_text || '');
    setTagIcon(srv.tag_icon || '⚡');
    setTagColor(srv.tag_color || '#38bdf8');
    setAllowMemberExpr(srv.allow_member_expressions ?? true);
  }

  async function saveServerSettings() {
    if (!canManageServer || savingProfile) return;
    setSavingProfile(true);
    try {
      await api(`/servers/${srv.id}`, 'PATCH', {
        name: name.trim() || srv.name,
        icon,
        banner,
        description,
        traits,
        rules,
        tag_text: tagText,
        tag_icon: tagIcon,
        tag_color: tagColor,
        allow_member_expressions: allowMemberExpr,
      });
      await onRefreshServer();
      onNotice('Configurações do servidor salvas!');
    } catch (e) {
      onError(e);
    } finally {
      setSavingProfile(false);
    }
  }

  const serverEmojis: ServerEmoji[] = useMemo(
    () => expressions.emojis.filter((e) => e.server_id === srv.id),
    [expressions.emojis, srv.id],
  );
  const serverStickers: ServerSticker[] = useMemo(
    () => expressions.stickers.filter((s) => s.server_id === srv.id),
    [expressions.stickers, srv.id],
  );
  const serverSounds: ServerSound[] = useMemo(
    () => expressions.sounds.filter((s) => s.server_id === srv.id),
    [expressions.sounds, srv.id],
  );

  async function handleUploadEmoji(file: File) {
    setUploadingEmoji(true);
    try {
      const base = (emojiName.trim() || file.name.replace(/\.[^.]+$/, '')).replace(/[^A-Za-z0-9_]/g, '_').slice(0, 32);
      const finalName = base.length >= 2 ? base : `emoji_${Date.now().toString().slice(-4)}`;
      await apiUpload(`/servers/${srv.id}/emojis?name=${encodeURIComponent(finalName)}`, file);
      setEmojiName('');
      await onRefreshExpressions();
      onNotice(`Emoji :${finalName}: adicionado!`);
    } catch (e) {
      onError(e);
    } finally {
      setUploadingEmoji(false);
      if (emojiFileRef.current) emojiFileRef.current.value = '';
    }
  }

  async function handleRenameEmoji(id: string) {
    const clean = renamingEmojiVal.trim().replace(/[^A-Za-z0-9_]/g, '_');
    if (clean.length < 2) return;
    try {
      await api(`/servers/${srv.id}/emojis/${id}`, 'PATCH', { name: clean });
      setRenamingEmojiId('');
      await onRefreshExpressions();
      onNotice(`Emoji renomeado para :${clean}:`);
    } catch (e) {
      onError(e);
    }
  }

  async function handleDeleteEmoji(id: string) {
    try {
      await api(`/servers/${srv.id}/emojis/${id}`, 'DELETE');
      await onRefreshExpressions();
      onNotice('Emoji removido.');
    } catch (e) {
      onError(e);
    }
  }

  async function handleUploadSticker(file: File) {
    setUploadingSticker(true);
    try {
      const finalName = (stickerName.trim() || file.name.replace(/\.[^.]+$/, '')).slice(0, 32) || 'Figurinha';
      const qs = new URLSearchParams({ name: finalName, tags: stickerTags.trim() });
      await apiUpload(`/servers/${srv.id}/stickers?${qs.toString()}`, file);
      setStickerName('');
      setStickerTags('');
      await onRefreshExpressions();
      onNotice(`Figurinha "${finalName}" adicionada!`);
    } catch (e) {
      onError(e);
    } finally {
      setUploadingSticker(false);
      if (stickerFileRef.current) stickerFileRef.current.value = '';
    }
  }

  async function handleDeleteSticker(id: string) {
    try {
      await api(`/servers/${srv.id}/stickers/${id}`, 'DELETE');
      await onRefreshExpressions();
      onNotice('Figurinha removida.');
    } catch (e) {
      onError(e);
    }
  }

  async function handleUploadSound(file: File) {
    setUploadingSound(true);
    try {
      const finalName = (soundName.trim() || file.name.replace(/\.[^.]+$/, '')).slice(0, 32) || 'Efeito sonoro';
      const qs = new URLSearchParams({ name: finalName, emoji: soundEmoji.trim() || '🔊', volume: String(soundVol) });
      await apiUpload(`/servers/${srv.id}/sounds?${qs.toString()}`, file);
      setSoundName('');
      await onRefreshExpressions();
      onNotice(`Som "${finalName}" adicionado ao painel!`);
    } catch (e) {
      onError(e);
    } finally {
      setUploadingSound(false);
      if (soundFileRef.current) soundFileRef.current.value = '';
    }
  }

  async function handleDeleteSound(id: string) {
    try {
      await api(`/servers/${srv.id}/sounds/${id}`, 'DELETE');
      await onRefreshExpressions();
      onNotice('Som removido.');
    } catch (e) {
      onError(e);
    }
  }

  async function createRole() {
    try {
      const res = await api<{ role: ServerRole }>(`/servers/${srv.id}/roles`, 'POST', {
        name: 'Novo cargo',
        color: ROLE_COLORS[roles.length % ROLE_COLORS.length],
        hoist: false,
        permissions: 0,
      });
      await onRefreshServer();
      setActiveRoleId(res.role.id);
      onNotice('Cargo criado!');
    } catch (e) {
      onError(e);
    }
  }

  async function saveActiveRole() {
    if (!activeRole || savingRole) return;
    setSavingRole(true);
    try {
      await api(`/servers/${srv.id}/roles/${activeRole.id}`, 'PATCH', {
        name: roleName.trim() || activeRole.name,
        color: roleColor,
        hoist: roleHoist,
        permissions: rolePerms,
      });
      await onRefreshServer();
      onNotice('Cargo atualizado!');
    } catch (e) {
      onError(e);
    } finally {
      setSavingRole(false);
    }
  }

  async function deleteActiveRole() {
    if (!activeRole) return;
    try {
      await api(`/servers/${srv.id}/roles/${activeRole.id}`, 'DELETE');
      setActiveRoleId('');
      await onRefreshServer();
      onNotice('Cargo excluído.');
    } catch (e) {
      onError(e);
    }
  }

  async function toggleMemberRole(userId: string, roleId: string, currentIds: string[]) {
    const next = currentIds.includes(roleId)
      ? currentIds.filter((id) => id !== roleId)
      : [...currentIds, roleId];
    try {
      await api(`/servers/${srv.id}/members/${userId}/roles`, 'PUT', { roleIds: next });
      await onRefreshServer();
    } catch (e) {
      onError(e);
    }
  }

  async function kickMembers(userIds: string[]) {
    const targets = userIds.filter((uid) => uid !== srv.owner_id && uid !== meId);
    if (!targets.length) return;
    try {
      for (const uid of targets) await api(`/servers/${srv.id}/members/${uid}`, 'DELETE');
      setSelectedMembers([]);
      await onRefreshServer();
      onNotice(`${targets.length} membro(s) expulso(s).`);
    } catch (e) {
      onError(e);
    }
  }

  async function banMembers(userIds: string[]) {
    const targets = userIds.filter((uid) => uid !== srv.owner_id && uid !== meId);
    if (!targets.length) return;
    const reason = window.prompt('Motivo do banimento (opcional):', '') ?? '';
    try {
      for (const uid of targets) await api(`/servers/${srv.id}/bans`, 'POST', { userId: uid, reason });
      setSelectedMembers([]);
      await onRefreshServer();
      if (tab === 'bans') await loadBans();
      onNotice(`${targets.length} membro(s) banido(s).`);
    } catch (e) {
      onError(e);
    }
  }

  async function unbanUser(userId: string) {
    try {
      await api(`/servers/${srv.id}/bans/${userId}`, 'DELETE');
      await loadBans();
      onNotice('Usuário desbanido.');
    } catch (e) {
      onError(e);
    }
  }

  const roleById = useMemo(() => new Map(roles.map((r) => [r.id, r])), [roles]);

  const filteredMembers = useMemo(() => {
    const q = memberQuery.trim().toLowerCase();
    const list = detail.members.filter(
      (m) => !q || m.display_name.toLowerCase().includes(q) || m.username.toLowerCase().includes(q),
    );
    return [...list].sort((a, b) => {
      if (memberSort === 'name') return a.display_name.localeCompare(b.display_name);
      if (memberSort === 'recent') return (b.joined_at || 0) - (a.joined_at || 0);
      if (a.role !== b.role) return a.role === 'owner' ? -1 : 1;
      return (b.role_ids?.length || 0) - (a.role_ids?.length || 0) || a.display_name.localeCompare(b.display_name);
    });
  }, [detail.members, memberQuery, memberSort]);

  const onlineCount = detail.members.filter((m) => m.online).length;

  return (
    <div className="rc-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="rc-srv-settings" role="dialog" aria-modal="true" aria-label={`Configurações de ${srv.name}`}>
        <aside className="rc-srv-nav">
          <div className="rc-srv-nav-title">
            <span className="rc-srv-nav-icon">
              {srv.icon ? <img src={srv.icon} alt="" /> : initials(srv.name)}
            </span>
            <strong>{srv.name}</strong>
          </div>

          <div className="rc-srv-nav-group">
            <span>SERVIDOR</span>
            <button type="button" className={tab === 'profile' ? 'active' : ''} onClick={() => setTab('profile')}>
              Perfil do servidor
            </button>
            {canManageServer && (
              <button type="button" className={tab === 'tag' ? 'active' : ''} onClick={() => setTab('tag')}>
                Tag do servidor
              </button>
            )}
          </div>

          <div className="rc-srv-nav-group">
            <span>EXPRESSÕES</span>
            <button type="button" className={tab === 'emojis' ? 'active' : ''} onClick={() => setTab('emojis')}>
              Emoji <small>{serverEmojis.length}</small>
            </button>
            <button type="button" className={tab === 'stickers' ? 'active' : ''} onClick={() => setTab('stickers')}>
              Figurinhas <small>{serverStickers.length}</small>
            </button>
            <button type="button" className={tab === 'sounds' ? 'active' : ''} onClick={() => setTab('sounds')}>
              Efeitos sonoros <small>{serverSounds.length}</small>
            </button>
          </div>

          {canSeePeople && (
            <div className="rc-srv-nav-group">
              <span>PESSOAS</span>
              <button type="button" className={tab === 'members' ? 'active' : ''} onClick={() => setTab('members')}>
                Membros <small>{detail.members.length}</small>
              </button>
              {canManageRoles && (
                <button type="button" className={tab === 'roles' ? 'active' : ''} onClick={() => setTab('roles')}>
                  Cargos <small>{roles.length}</small>
                </button>
              )}
              {canManageServer && (
                <button type="button" className={tab === 'invites' ? 'active' : ''} onClick={() => setTab('invites')}>
                  Convites
                </button>
              )}
              {canManageServer && (
                <button type="button" className={tab === 'access' ? 'active' : ''} onClick={() => setTab('access')}>
                  Acesso e Regras
                </button>
              )}
            </div>
          )}

          {(canAudit || canBan) && (
            <div className="rc-srv-nav-group">
              <span>MODERAÇÃO</span>
              {canAudit && (
                <button type="button" className={tab === 'audit' ? 'active' : ''} onClick={() => setTab('audit')}>
                  Registro de auditoria
                </button>
              )}
              {canBan && (
                <button type="button" className={tab === 'bans' ? 'active' : ''} onClick={() => setTab('bans')}>
                  Banimentos
                </button>
              )}
            </div>
          )}
        </aside>

        <section className="rc-srv-main">
          <header className="rc-srv-main-head">
            <div>
              <h2>
                {tab === 'profile' && 'Perfil do servidor'}
                {tab === 'tag' && 'Tag do servidor'}
                {tab === 'emojis' && 'Emoji'}
                {tab === 'stickers' && 'Figurinhas'}
                {tab === 'sounds' && 'Painel de efeitos sonoros'}
                {tab === 'members' && 'Membros do servidor'}
                {tab === 'roles' && 'Cargos'}
                {tab === 'invites' && 'Convites'}
                {tab === 'access' && 'Acesso e Regras'}
                {tab === 'audit' && 'Registro de auditoria'}
                {tab === 'bans' && 'Banimentos'}
              </h2>
            </div>
            <button type="button" className="rc-srv-esc" onClick={onClose} aria-label="Fechar">
              <IcClose size={16} />
              <span>ESC</span>
            </button>
          </header>

          <div className="rc-srv-body">
            {/* ---------------- PERFIL DO SERVIDOR ---------------- */}
            {tab === 'profile' && (
              <div className="rc-srv-profile-grid">
                <div className="rc-srv-profile-form">
                  <label>
                    Nome do servidor
                    <input
                      value={name}
                      maxLength={60}
                      disabled={!canManageServer}
                      onChange={(e) => setName(e.target.value)}
                    />
                  </label>

                  <div className="rc-srv-field-block">
                    <span className="rc-p-label">Ícone do servidor</span>
                    <div className="rc-srv-inline-actions">
                      <label className={`rc-secondary rc-file-btn ${!canManageServer ? 'disabled' : ''}`}>
                        Alterar ícone
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/gif"
                          disabled={!canManageServer}
                          hidden
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (!f) return;
                            const task = f.type === 'image/gif' ? uploadUserMedia(f, 'avatar') : avatarFromFile(f);
                            void task.then(setIcon).catch(onError);
                            e.currentTarget.value = '';
                          }}
                        />
                      </label>
                      {icon && canManageServer && (
                        <button type="button" className="rc-quiet" onClick={() => setIcon('')}>Remover ícone</button>
                      )}
                    </div>
                  </div>

                  <div className="rc-srv-field-block">
                    <span className="rc-p-label">Faixa (Banner)</span>
                    <div className="rc-banner-presets">
                      {BANNER_PRESETS.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          title={p.label}
                          disabled={!canManageServer}
                          className={`rc-banner-preset-btn ${banner === p.id ? 'selected' : ''}`}
                          style={{ background: p.css }}
                          onClick={() => setBanner(p.id)}
                        />
                      ))}
                      {canManageServer && (
                        <label className="rc-secondary rc-file-btn">
                          Enviar imagem/GIF
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp,image/gif"
                            hidden
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (!f) return;
                              const task = f.type === 'image/gif' ? uploadUserMedia(f, 'banner') : bannerFromFile(f);
                              void task.then(setBanner).catch(onError);
                              e.currentTarget.value = '';
                            }}
                          />
                        </label>
                      )}
                      {banner && canManageServer && (
                        <button type="button" className="rc-quiet" onClick={() => setBanner('')}>Limpar</button>
                      )}
                    </div>
                  </div>

                  <div className="rc-srv-field-block">
                    <span className="rc-p-label">Características ({traits.length}/5)</span>
                    <div className="rc-traits-list">
                      {traits.map((t, idx) => (
                        <span key={`${t}-${idx}`} className="rc-trait-chip">
                          {t}
                          {canManageServer && (
                            <button type="button" onClick={() => setTraits((prev) => prev.filter((_, i) => i !== idx))}>×</button>
                          )}
                        </span>
                      ))}
                    </div>
                    {canManageServer && traits.length < 5 && (
                      <div className="rc-srv-add-inline">
                        <input
                          value={traitInput}
                          maxLength={32}
                          placeholder="Ex: Jogos, Resenha, Música, Programação…"
                          onChange={(e) => setTraitInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              const val = traitInput.trim();
                              if (val && traits.length < 5) {
                                setTraits((p) => [...p, val]);
                                setTraitInput('');
                              }
                            }
                          }}
                        />
                        <button
                          type="button"
                          className="rc-secondary"
                          onClick={() => {
                            const val = traitInput.trim();
                            if (val && traits.length < 5) {
                              setTraits((p) => [...p, val]);
                              setTraitInput('');
                            }
                          }}
                        >
                          Adicionar
                        </button>
                      </div>
                    )}
                  </div>

                  <label>
                    Descrição ({description.length}/300)
                    <textarea
                      rows={3}
                      maxLength={300}
                      disabled={!canManageServer}
                      value={description}
                      placeholder="Conte para os amigos sobre o que é este servidor…"
                      onChange={(e) => setDescription(e.target.value)}
                    />
                  </label>
                </div>

                {/* Live Server Card Preview */}
                <div className="rc-srv-card-preview">
                  <div className="rc-srv-card-banner" style={{ background: bannerBackground(banner) }} />
                  <div className="rc-srv-card-icon">
                    {icon ? <img src={icon} alt="" /> : <span>{initials(name || srv.name)}</span>}
                  </div>
                  <div className="rc-srv-card-body">
                    <div className="rc-srv-card-title-row">
                      <h3>{name || srv.name}</h3>
                      {tagText && (
                        <span className="rc-srv-tag-badge" style={{ borderColor: tagColor || '#39B9EB', color: tagColor || '#39B9EB' }}>
                          {tagIcon} {tagText}
                        </span>
                      )}
                    </div>
                    <p className="rc-srv-card-stats">
                      <span className="dot online" /> {onlineCount} online · {detail.members.length} membros
                    </p>
                    {description && <p className="rc-srv-card-desc">{description}</p>}
                    {traits.length > 0 && (
                      <div className="rc-traits-list">
                        {traits.map((t, i) => <span key={i} className="rc-trait-chip">{t}</span>)}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* ---------------- TAG DO SERVIDOR ---------------- */}
            {tab === 'tag' && canManageServer && (
              <div className="rc-srv-profile-grid">
                <div className="rc-srv-profile-form">
                  <p className="rc-muted">Crie uma insígnia curta que representa a identidade do servidor no perfil e no cabeçalho.</p>
                  <div className="rc-editor-row-2">
                    <label>
                      Texto da tag (até 8 caracteres)
                      <input value={tagText} maxLength={8} placeholder="Ex: RSN, DEV" onChange={(e) => setTagText(e.target.value)} />
                    </label>
                    <label>
                      Ícone / Emoji
                      <input value={tagIcon} maxLength={8} placeholder="⚡" onChange={(e) => setTagIcon(e.target.value)} />
                    </label>
                  </div>
                  <div className="rc-srv-field-block">
                    <span className="rc-p-label">Cor da tag</span>
                    <div className="rc-color-swatches">
                      {ROLE_COLORS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          className={`rc-color-swatch ${tagColor === c ? 'selected' : ''}`}
                          style={{ background: c }}
                          onClick={() => setTagColor(c)}
                        />
                      ))}
                      <input type="color" value={tagColor || '#39B9EB'} onChange={(e) => setTagColor(e.target.value)} />
                    </div>
                  </div>
                </div>
                <div className="rc-srv-tag-preview-card">
                  <span className="rc-p-label">Pré-visualização</span>
                  <div className="rc-srv-tag-demo">
                    <strong>{srv.name}</strong>
                    <span className="rc-srv-tag-badge" style={{ borderColor: tagColor || '#39B9EB', color: tagColor || '#39B9EB' }}>
                      {tagIcon || '⚡'} {tagText || 'TAG'}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* ---------------- EMOJIS ---------------- */}
            {tab === 'emojis' && (
              <div className="rc-srv-expr-panel">
                <p className="rc-muted">
                  Adicione até 100 emojis personalizados (PNG, JPG, WebP ou GIF animado até 2 MB). Qualquer membro deste servidor pode usar esses emojis em qualquer chat!
                </p>
                {canManageExpr && (
                  <div className="rc-srv-upload-bar">
                    <input
                      value={emojiName}
                      maxLength={32}
                      placeholder="Nome do emoji (ex: risada_braba)"
                      onChange={(e) => setEmojiName(e.target.value)}
                    />
                    <button
                      type="button"
                      className="rc-primary"
                      disabled={uploadingEmoji}
                      onClick={() => emojiFileRef.current?.click()}
                    >
                      <IcPlus size={14} /> {uploadingEmoji ? 'Enviando…' : 'Enviar emoji'}
                    </button>
                    <input
                      ref={emojiFileRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      hidden
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleUploadEmoji(f);
                      }}
                    />
                  </div>
                )}

                <div className="rc-srv-table">
                  <div className="rc-srv-table-head cols-emoji">
                    <span>IMAGEM</span>
                    <span>NOME</span>
                    <span>ENVIADO POR</span>
                    <span></span>
                  </div>
                  {serverEmojis.length === 0 ? (
                    <div className="rc-expr-empty">Nenhum emoji personalizado neste servidor ainda.</div>
                  ) : (
                    serverEmojis.map((em) => {
                      const canEditThis = canModerateExpr || em.uploaded_by === meId;
                      return (
                        <div key={em.id} className="rc-srv-table-row cols-emoji">
                          <img className="rc-srv-emoji-thumb" src={em.url} alt={em.name} />
                          <div>
                            {renamingEmojiId === em.id ? (
                              <form
                                className="rc-srv-inline-rename"
                                onSubmit={(e) => { e.preventDefault(); void handleRenameEmoji(em.id); }}
                              >
                                <input
                                  value={renamingEmojiVal}
                                  maxLength={32}
                                  autoFocus
                                  onChange={(e) => setRenamingEmojiVal(e.target.value)}
                                />
                                <button type="submit" className="rc-primary"><IcCheck size={13} /></button>
                                <button type="button" className="rc-quiet" onClick={() => setRenamingEmojiId('')}>×</button>
                              </form>
                            ) : (
                              <button
                                type="button"
                                className="rc-srv-emoji-code"
                                title={canEditThis ? 'Clique para renomear' : undefined}
                                onClick={() => {
                                  if (!canEditThis) return;
                                  setRenamingEmojiId(em.id);
                                  setRenamingEmojiVal(em.name);
                                }}
                              >
                                :{em.name}:
                              </button>
                            )}
                          </div>
                          <div className="rc-srv-uploader">
                            <Avatar avatar={avatarOf(em.uploader_avatar, em.uploader_name)} size={22} />
                            <span>{em.uploader_name}</span>
                          </div>
                          <div className="rc-srv-row-actions">
                            {canEditThis && (
                              <button type="button" className="rc-icon danger" title="Excluir emoji" onClick={() => void handleDeleteEmoji(em.id)}>
                                <IcTrash size={14} />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {/* ---------------- FIGURINHAS ---------------- */}
            {tab === 'stickers' && (
              <div className="rc-srv-expr-panel">
                <p className="rc-muted">
                  PNG, WebP, JPG ou GIF até 4 MB. Para figurinhas com som, envie MP4, MOV ou WebM com áudio de até 8 segundos e 25 MB. Limite de 60 figurinhas por servidor.
                </p>
                {canManageExpr && (
                  <div className="rc-srv-upload-bar">
                    <input
                      value={stickerName}
                      maxLength={32}
                      placeholder="Nome da figurinha"
                      onChange={(e) => setStickerName(e.target.value)}
                    />
                    <input
                      value={stickerTags}
                      maxLength={80}
                      placeholder="Tags de busca (ex: meme, riso)"
                      onChange={(e) => setStickerTags(e.target.value)}
                    />
                    <button
                      type="button"
                      className="rc-primary"
                      disabled={uploadingSticker}
                      onClick={() => stickerFileRef.current?.click()}
                    >
                      <IcPlus size={14} /> {uploadingSticker ? 'Enviando…' : 'Enviar figurinha'}
                    </button>
                    <input
                      ref={stickerFileRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/quicktime,video/webm"
                      hidden
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleUploadSticker(f);
                      }}
                    />
                  </div>
                )}

                {serverStickers.length === 0 ? (
                  <div className="rc-expr-empty">Nenhuma figurinha neste servidor ainda.</div>
                ) : (
                  <div className="rc-srv-sticker-cards">
                    {serverStickers.map((st) => {
                      const canDel = canModerateExpr || st.uploaded_by === meId;
                      return (
                        <div key={st.id} className="rc-srv-sticker-card">
                          <StickerPreview st={st} />
                          <strong>{st.name}</strong>
                          <small>por {st.uploader_name}</small>
                          {canDel && (
                            <button type="button" className="rc-srv-card-del" title="Remover figurinha" onClick={() => void handleDeleteSticker(st.id)}>
                              <IcTrash size={13} />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ---------------- SOUNDBOARD ---------------- */}
            {tab === 'sounds' && (
              <div className="rc-srv-expr-panel">
                <p className="rc-muted">
                  Envie efeitos sonoros (MP3, OGG ou WAV até 3 MB) para tocar ao vivo nos canais de voz!
                </p>
                {canManageExpr && (
                  <div className="rc-srv-upload-bar">
                    <input
                      className="rc-sound-emoji-input"
                      value={soundEmoji}
                      maxLength={8}
                      placeholder="🔊"
                      onChange={(e) => setSoundEmoji(e.target.value)}
                    />
                    <input
                      value={soundName}
                      maxLength={32}
                      placeholder="Nome do efeito sonoro"
                      onChange={(e) => setSoundName(e.target.value)}
                    />
                    <label className="rc-sound-vol-inline">
                      <span>Vol {Math.round(soundVol * 100)}%</span>
                      <input type="range" min={10} max={100} value={Math.round(soundVol * 100)} onChange={(e) => setSoundVol(Number(e.target.value) / 100)} />
                    </label>
                    <button
                      type="button"
                      className="rc-primary"
                      disabled={uploadingSound}
                      onClick={() => soundFileRef.current?.click()}
                    >
                      <IcPlus size={14} /> {uploadingSound ? 'Enviando…' : 'Enviar som'}
                    </button>
                    <input
                      ref={soundFileRef}
                      type="file"
                      accept="audio/mpeg,audio/ogg,audio/wav,audio/webm,audio/mp4,.mp3,.ogg,.wav"
                      hidden
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleUploadSound(f);
                      }}
                    />
                  </div>
                )}

                <div className="rc-srv-table">
                  <div className="rc-srv-table-head cols-sound">
                    <span>SOM</span>
                    <span>VOLUME</span>
                    <span>ENVIADO POR</span>
                    <span>AÇÕES</span>
                  </div>
                  {serverSounds.length === 0 ? (
                    <div className="rc-expr-empty">Nenhum efeito sonoro enviado para este servidor ainda.</div>
                  ) : (
                    serverSounds.map((sd) => {
                      const canDel = canModerateExpr || sd.uploaded_by === meId;
                      return (
                        <div key={sd.id} className="rc-srv-table-row cols-sound">
                          <div className="rc-srv-sound-title">
                            <span>{sd.emoji || '🔊'}</span>
                            <strong>{sd.name}</strong>
                          </div>
                          <span>{Math.round((sd.volume || 1) * 100)}%</span>
                          <div className="rc-srv-uploader">
                            <Avatar avatar={avatarOf(sd.uploader_avatar, sd.uploader_name)} size={22} />
                            <span>{sd.uploader_name}</span>
                          </div>
                          <div className="rc-srv-row-actions">
                            <button type="button" className="rc-icon" title="Ouvir prévia" onClick={() => playSoundboardAudio(sd.url, sd.id, sd.volume, 1)}>
                              <IcVolume size={14} />
                            </button>
                            {canDel && (
                              <button type="button" className="rc-icon danger" title="Excluir som" onClick={() => void handleDeleteSound(sd.id)}>
                                <IcTrash size={14} />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {/* ---------------- MEMBROS ---------------- */}
            {tab === 'members' && (
              <div className="rc-srv-members-panel">
                <div className="rc-srv-toolbar">
                  <div className="rc-expr-search-box">
                    <IcSearch size={14} />
                    <input value={memberQuery} placeholder="Pesquisar por nome ou @usuário…" onChange={(e) => setMemberQuery(e.target.value)} />
                  </div>
                  <select value={memberSort} onChange={(e) => setMemberSort(e.target.value as any)}>
                    <option value="role">Ordenar: Cargo</option>
                    <option value="recent">Ordenar: Mais recentes</option>
                    <option value="name">Ordenar: Alfabético</option>
                  </select>
                </div>

                <div className="rc-srv-table">
                  <div className="rc-srv-table-head cols-member">
                    <span></span>
                    <span>MEMBRO</span>
                    <span>NO SERVIDOR DESDE</span>
                    <span>CARGOS</span>
                    <span>AÇÕES</span>
                  </div>
                  {filteredMembers.map((m) => {
                    const checked = selectedMembers.includes(m.id);
                    const memberRoles = (m.role_ids || []).map((rid) => roleById.get(rid)).filter((r): r is ServerRole => !!r);
                    const canAct = m.id !== srv.owner_id && m.id !== meId;
                    return (
                      <div key={m.id} className="rc-srv-table-row cols-member">
                        <input
                          type="checkbox"
                          disabled={!canAct}
                          checked={checked}
                          onChange={(e) => {
                            setSelectedMembers((prev) => e.target.checked ? [...prev, m.id] : prev.filter((id) => id !== m.id));
                          }}
                        />
                        <div className="rc-srv-uploader">
                          <Avatar avatar={avatarOf(m.avatar, m.display_name)} size={30} />
                          <div>
                            <strong>{m.display_name} {m.role === 'owner' && <span className="rc-owner-crown" title="Owner">♛</span>}</strong>
                            <small>@{m.username}</small>
                          </div>
                        </div>
                        <span className="rc-muted">{formatPtDate(m.joined_at || m.created_at)}</span>
                        <div className="rc-member-roles-cell">
                          {memberRoles.map((r) => (
                            <span key={r.id} className="rc-role-tag" style={{ borderColor: r.color }}>
                              <i style={{ background: r.color }} />
                              {r.name}
                              {canManageRoles && (
                                <button type="button" onClick={() => void toggleMemberRole(m.id, r.id, m.role_ids || [])}>×</button>
                              )}
                            </span>
                          ))}
                          {canManageRoles && roles.length > 0 && (
                            <div className="rc-role-add-wrap">
                              <button
                                type="button"
                                className="rc-role-plus-btn"
                                title="Atribuir cargo"
                                onClick={() => setRoleMenuMemberId((cur) => (cur === m.id ? '' : m.id))}
                              >
                                +
                              </button>
                              {roleMenuMemberId === m.id && (
                                <div className="rc-role-assign-menu">
                                  {roles.map((r) => {
                                    const has = (m.role_ids || []).includes(r.id);
                                    return (
                                      <button
                                        key={r.id}
                                        type="button"
                                        className={has ? 'active' : ''}
                                        onClick={() => void toggleMemberRole(m.id, r.id, m.role_ids || [])}
                                      >
                                        <i style={{ background: r.color }} />
                                        <span>{r.name}</span>
                                        {has && <IcCheck size={12} />}
                                      </button>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                        <div className="rc-srv-row-actions">
                          {canAct && canKick && (
                            <button type="button" className="rc-icon" title="Expulsar" onClick={() => void kickMembers([m.id])}>
                              <IcKick size={14} />
                            </button>
                          )}
                          {canAct && canBan && (
                            <button type="button" className="rc-icon danger" title="Banir" onClick={() => void banMembers([m.id])}>
                              <IcBan size={14} />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {selectedMembers.length > 0 && (
                  <div className="rc-srv-bulk-bar">
                    <span>{selectedMembers.length} selecionado(s)</span>
                    <div className="rc-srv-bulk-actions">
                      {canKick && (
                        <button type="button" className="rc-secondary" onClick={() => void kickMembers(selectedMembers)}>
                          <IcKick size={14} /> Expulsar
                        </button>
                      )}
                      {canBan && (
                        <button type="button" className="rc-danger" onClick={() => void banMembers(selectedMembers)}>
                          <IcBan size={14} /> Banir
                        </button>
                      )}
                      <button type="button" className="rc-quiet" onClick={() => setSelectedMembers([])}>Cancelar</button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ---------------- CARGOS ---------------- */}
            {tab === 'roles' && canManageRoles && (
              <div className="rc-srv-roles-split">
                <div className="rc-srv-roles-list">
                  <button type="button" className="rc-primary" onClick={() => void createRole()}>
                    <IcPlus size={14} /> Criar cargo
                  </button>
                  {roles.length === 0 ? (
                    <p className="rc-muted" style={{ marginTop: 12 }}>Nenhum cargo criado ainda.</p>
                  ) : (
                    roles.map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        className={`rc-role-list-item ${activeRoleId === r.id ? 'active' : ''}`}
                        onClick={() => setActiveRoleId(r.id)}
                      >
                        <i style={{ background: r.color || '#94a3b8' }} />
                        <span>{r.name}</span>
                        <small>{r.member_count || 0}</small>
                      </button>
                    ))
                  )}
                </div>

                <div className="rc-srv-role-editor">
                  {!activeRole ? (
                    <div className="rc-expr-empty">Selecione ou crie um cargo para editar nome, cor e permissões.</div>
                  ) : (
                    <>
                      <label>
                        Nome do cargo
                        <input value={roleName} maxLength={32} onChange={(e) => setRoleName(e.target.value)} />
                      </label>
                      <div className="rc-srv-field-block">
                        <span className="rc-p-label">Cor do cargo</span>
                        <div className="rc-color-swatches">
                          {ROLE_COLORS.map((c) => (
                            <button
                              key={c}
                              type="button"
                              className={`rc-color-swatch ${roleColor === c ? 'selected' : ''}`}
                              style={{ background: c }}
                              onClick={() => setRoleColor(c)}
                            />
                          ))}
                          <input type="color" value={roleColor || '#39B9EB'} onChange={(e) => setRoleColor(e.target.value)} />
                        </div>
                      </div>
                      <label className="rc-toggle-row">
                        <span>
                          <strong>Exibir membros com cargo separadamente</strong>
                          <small>Agrupa membros com este cargo no topo da lista lateral de membros.</small>
                        </span>
                        <input type="checkbox" checked={roleHoist} onChange={(e) => setRoleHoist(e.target.checked)} />
                      </label>

                      <div className="rc-srv-field-block">
                        <span className="rc-p-label">Permissões</span>
                        <div className="rc-perm-list">
                          {PERM_OPTIONS.map((p) => {
                            const checked = (rolePerms & p.bit) === p.bit;
                            return (
                              <label key={p.bit} className="rc-toggle-row">
                                <span>
                                  <strong>{p.label}</strong>
                                  <small>{p.desc}</small>
                                </span>
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={(e) => {
                                    setRolePerms((cur) => (e.target.checked ? cur | p.bit : cur & ~p.bit));
                                  }}
                                />
                              </label>
                            );
                          })}
                        </div>
                      </div>

                      <div className="rc-srv-role-actions">
                        <button type="button" className="rc-primary" disabled={savingRole} onClick={() => void saveActiveRole()}>
                          {savingRole ? 'Salvando…' : 'Salvar cargo'}
                        </button>
                        <button type="button" className="rc-danger" onClick={() => void deleteActiveRole()}>
                          <IcTrash size={14} /> Excluir cargo
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}

            {/* ---------------- CONVITES ---------------- */}
            {tab === 'invites' && canManageServer && (
              <div className="rc-srv-expr-panel">
                <div className="rc-srv-toolbar">
                  <p className="rc-muted">Links de convite ativos deste servidor (validade de 7 dias).</p>
                  <button
                    type="button"
                    className="rc-primary"
                    onClick={async () => {
                      try {
                        const r = await api<{ code: string }>(`/servers/${srv.id}/invites`, 'POST');
                        await loadInvites();
                        void navigator.clipboard.writeText(`${window.location.origin}/invite/${r.code}`);
                        onNotice('Novo convite criado e copiado!');
                      } catch (e) { onError(e); }
                    }}
                  >
                    <IcPlus size={14} /> Gerar convite
                  </button>
                </div>
                <div className="rc-srv-table">
                  <div className="rc-srv-table-head cols-invite">
                    <span>CÓDIGO</span>
                    <span>CRIADO POR</span>
                    <span>EXPIRA EM</span>
                    <span>AÇÕES</span>
                  </div>
                  {invites.length === 0 ? (
                    <div className="rc-expr-empty">Nenhum convite ativo.</div>
                  ) : (
                    invites.map((inv) => (
                      <div key={inv.code} className="rc-srv-table-row cols-invite">
                        <code>{inv.code}</code>
                        <span>{inv.inviter_name || '—'}</span>
                        <span className="rc-muted">{formatPtDate(inv.expires_at)}</span>
                        <div className="rc-srv-row-actions">
                          <button
                            type="button"
                            className="rc-icon"
                            title="Copiar link"
                            onClick={() => {
                              void navigator.clipboard.writeText(`${window.location.origin}/invite/${inv.code}`);
                              onNotice('Link de convite copiado!');
                            }}
                          >
                            <IcCopy size={14} />
                          </button>
                          <button
                            type="button"
                            className="rc-icon danger"
                            title="Revogar convite"
                            onClick={async () => {
                              try {
                                await api(`/invites/${inv.code}`, 'DELETE');
                                await loadInvites();
                                onNotice('Convite revogado.');
                              } catch (e) { onError(e); }
                            }}
                          >
                            <IcTrash size={14} />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* ---------------- ACESSO E REGRAS ---------------- */}
            {tab === 'access' && canManageServer && (
              <div className="rc-srv-expr-panel">
                <label className="rc-toggle-row">
                  <span>
                    <strong>Permitir que membros comuns enviem expressões</strong>
                    <small>Quando ativado, qualquer membro pode adicionar emojis, figurinhas e efeitos sonoros neste servidor.</small>
                  </span>
                  <input type="checkbox" checked={allowMemberExpr} onChange={(e) => setAllowMemberExpr(e.target.checked)} />
                </label>

                <div className="rc-srv-field-block" style={{ marginTop: 18 }}>
                  <span className="rc-p-label">Regras do servidor ({rules.length}/15)</span>
                  <div className="rc-rules-list">
                    {rules.map((r, idx) => (
                      <div key={idx} className="rc-rule-item">
                        <span>{idx + 1}. {r}</span>
                        <button type="button" className="rc-icon danger" onClick={() => setRules((prev) => prev.filter((_, i) => i !== idx))}>
                          <IcTrash size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                  {rules.length < 15 && (
                    <div className="rc-srv-add-inline">
                      <input
                        value={ruleInput}
                        maxLength={200}
                        placeholder="Escreva uma regra do servidor…"
                        onChange={(e) => setRuleInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            const val = ruleInput.trim();
                            if (val) { setRules((p) => [...p, val]); setRuleInput(''); }
                          }
                        }}
                      />
                      <button
                        type="button"
                        className="rc-secondary"
                        onClick={() => {
                          const val = ruleInput.trim();
                          if (val) { setRules((p) => [...p, val]); setRuleInput(''); }
                        }}
                      >
                        Adicionar regra
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ---------------- REGISTRO DE AUDITORIA ---------------- */}
            {tab === 'audit' && canAudit && (
              <div className="rc-srv-expr-panel">
                <div className="rc-srv-toolbar">
                  <div className="rc-expr-search-box">
                    <IcSearch size={14} />
                    <input value={auditFilter} placeholder="Filtrar por usuário ou ação…" onChange={(e) => setAuditFilter(e.target.value)} />
                  </div>
                  <button type="button" className="rc-secondary" onClick={() => void loadAudit()}>Atualizar</button>
                </div>
                <div className="rc-audit-list">
                  {auditLogs
                    .filter((l) => {
                      const q = auditFilter.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        l.actor_name.toLowerCase().includes(q) ||
                        l.action.toLowerCase().includes(q) ||
                        (AUDIT_LABELS[l.action] || '').toLowerCase().includes(q) ||
                        l.target_label.toLowerCase().includes(q)
                      );
                    })
                    .map((l) => (
                      <div key={l.id} className="rc-audit-row">
                        <Avatar avatar={avatarOf(l.actor_avatar, l.actor_name)} size={28} />
                        <div className="rc-audit-info">
                          <p>
                            <strong>{l.actor_name}</strong>{' '}
                            <span>{AUDIT_LABELS[l.action] || l.action}</span>{' '}
                            {l.target_label && <b>{l.target_label}</b>}
                          </p>
                          <small>
                            {new Date(l.created_at).toLocaleString('pt-BR')}
                            {l.details ? ` · ${l.details}` : ''}
                          </small>
                        </div>
                      </div>
                    ))}
                  {auditLogs.length === 0 && <div className="rc-expr-empty">Nenhum registro de auditoria ainda.</div>}
                </div>
              </div>
            )}

            {/* ---------------- BANIMENTOS ---------------- */}
            {tab === 'bans' && canBan && (
              <div className="rc-srv-expr-panel">
                <div className="rc-srv-toolbar">
                  <div className="rc-expr-search-box">
                    <IcSearch size={14} />
                    <input value={banQuery} placeholder="Pesquisar usuários banidos…" onChange={(e) => setBanQuery(e.target.value)} />
                  </div>
                </div>
                <div className="rc-audit-list">
                  {bans
                    .filter((b) => !banQuery.trim() || b.display_name.toLowerCase().includes(banQuery.trim().toLowerCase()) || b.username.toLowerCase().includes(banQuery.trim().toLowerCase()))
                    .map((b) => (
                      <div key={b.user_id} className="rc-audit-row">
                        <Avatar avatar={avatarOf(b.avatar, b.display_name)} size={32} />
                        <div className="rc-audit-info">
                          <p><strong>{b.display_name}</strong> <small>@{b.username}</small></p>
                          <small>
                            Banido por {b.banned_by_name} em {formatPtDate(b.created_at)}
                            {b.reason ? ` · Motivo: ${b.reason}` : ''}
                          </small>
                        </div>
                        <button type="button" className="rc-secondary" onClick={() => void unbanUser(b.user_id)}>
                          Desbanir
                        </button>
                      </div>
                    ))}
                  {bans.length === 0 && <div className="rc-expr-empty">Nenhum usuário banido neste servidor.</div>}
                </div>
              </div>
            )}
          </div>

          {profileDirty && (tab === 'profile' || tab === 'tag' || tab === 'access') && (
            <div className="rc-srv-unsaved-bar">
              <span>Cuidado — você tem alterações que não foram salvas!</span>
              <div>
                <button type="button" className="rc-quiet" onClick={resetProfileDraft}>Redefinir</button>
                <button type="button" className="rc-primary" disabled={savingProfile} onClick={() => void saveServerSettings()}>
                  {savingProfile ? 'Salvando…' : 'Salvar alterações'}
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
