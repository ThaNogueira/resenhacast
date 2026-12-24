import { Suspense, lazy, memo, useEffect, useState } from 'react';
import { NearbyMedia } from './NearbyMedia';
import type { Message } from './community';

const MediaLightbox = lazy(() => import('./MediaLightbox').then(m => ({ default: m.MediaLightbox })));

const groups = [
  ['Rostos e emoções','😀 😃 😄 😁 😆 😅 😂 🤣 😊 🙂 🙃 😉 😍 🥰 😘 😎 🤓 🧐 🤔 🤨 😐 😑 🙄 😏 😒 😔 😢 😭 😤 😡 🤬 🤯 😱 😨 😰 😥 😓 🤗 🤭 🤫 🤥 😴 🤤 😪 😵 🤐 🥴 🤢 🤮 🤧 😷 🤒 🤕 🤑 🤠 😈 👿 👻 💀 ☠️ 👽 🤖 💩 🎃 😺 😸 😹 😻 😼 😽 🙀 😿 😾'],
  ['Gestos e pessoas','👍 👎 👏 🙌 👐 🤲 🤝 🙏 💪 👊 ✊ 🤛 🤜 🤞 ✌️ 🤟 🤘 👌 🤌 🤏 👈 👉 👆 👇 ☝️ ✋ 🤚 🖐️ 🖖 👋 🤙 💅 ✍️ 👀 👁️ 👅 👄 🧠 🦴 🦷 👶 🧒 👦 👧 🧑 👨 👩 🧔 👴 👵 🧑‍💻 🧑‍🚀 🧑‍🎤 🏃 💃 🕺'],
  ['Amor e símbolos','❤️ 🧡 💛 💚 💙 💜 🖤 🤍 🤎 💔 ❤️‍🔥 💕 💞 💓 💗 💖 💘 💝 💟 ✨ ⭐ 🌟 💫 🔥 💥 💯 ✅ ❌ ❓ ❗ ⚠️ 🚫 ♻️ 🆗 🆕 🆒 🆘 💤 🎵 🎶 🔔 💬 👑 🏆 🥇 🎉 🎊 🎈 🎁'],
  ['Animais e natureza','🐶 🐱 🐭 🐹 🐰 🦊 🐻 🐼 🐨 🐯 🦁 🐮 🐷 🐸 🐵 🙈 🙉 🙊 🐔 🐧 🐦 🦆 🦅 🦉 🦇 🐺 🐗 🐴 🦄 🐝 🦋 🐌 🐞 🐜 🦟 🐢 🐍 🦎 🐙 🦑 🦀 🐟 🐬 🐳 🦈 🌸 🌹 🌻 🌴 🌵 🍀 🌈 ☀️ 🌙 🌧️ ⚡ ❄️'],
  ['Comida e bebida','🍏 🍎 🍐 🍊 🍋 🍌 🍉 🍇 🍓 🍒 🍑 🥭 🍍 🥥 🥝 🍅 🥑 🍆 🥔 🥕 🌽 🌶️ 🥦 🍄 🥜 🍞 🥐 🧀 🥚 🍳 🥓 🥩 🍗 🍔 🍟 🍕 🌭 🥪 🌮 🌯 🍜 🍝 🍣 🍤 🍦 🍩 🍪 🎂 🍫 🍿 ☕ 🍵 🥤 🍺 🍻 🥂 🍷 🥃'],
  ['Jogos e objetos','⚽ 🏀 🏈 ⚾ 🎾 🏐 🎱 🏓 🏸 🥊 🛹 🎯 🎮 🕹️ 🎲 🧩 ♟️ 🎸 🎹 🎤 🎧 🎬 🎨 🚗 🚕 🚌 🚑 🚒 🚲 🏍️ ✈️ 🚀 🛸 🏠 🏖️ 🌍 🗺️ 💻 🖥️ 📱 📷 📸 📹 💡 📚 ✏️ 📎 🔑 🔒 🛠️ 💰 💎 🧸 🇧🇷 🇵🇹']
];
export const EmojiPicker = memo(function EmojiPicker({ onPick }: { onPick: (emoji: string) => void }) {
  const [group,setGroup] = useState(0);
  return <div className="rc-emoji-picker"><p>Emojis do seu sistema · no Windows, use também Win + .</p>
    <label>Categoria<select value={group} onChange={e=>setGroup(Number(e.target.value))}>{groups.map(([name],i)=><option key={name} value={i}>{name}</option>)}</select></label>
    <div className="rc-emoji-grid">{groups[group][1].split(' ').map(emoji=><button type="button" key={emoji} aria-label={`Inserir ${emoji}`} onClick={()=>onPick(emoji)}>{emoji}</button>)}</div>
  </div>;
});
export function FilePreview({ file, large = false }: { file: File; large?: boolean }) {
  const [url,setUrl]=useState('');
  useEffect(()=>{const value=URL.createObjectURL(file);setUrl(value);return()=>URL.revokeObjectURL(value);},[file]);
  return <div className={`rc-file-preview ${large ? 'large' : ''}`}>{file.type.startsWith('image/') && file.type!=='image/svg+xml' ? <img src={url} alt="Prévia do anexo" decoding="async"/> : <span aria-hidden="true">📎</span>}<span><strong>{file.name}</strong><small>{(file.size/1024/1024).toFixed(2)} MB</small></span></div>;
}
export const Attachment = memo(function Attachment({ message }: { message: Message }) {
  const isSpoiler = Boolean(message.attachment_spoiler);
  const [open, setOpen] = useState(false);
  const [revealed, setRevealed] = useState(!isSpoiler);
  const [note, setNote] = useState('');
  useEffect(() => {
    setRevealed(!Boolean(message.attachment_spoiler));
  }, [message.id, message.attachment_spoiler]);
  if (!message.attachment_id) return null;
  const base = message.thread_id ? '/api/dm/attachments' : '/api/attachments';
  const url=`${base}/${message.attachment_id}`,mime=message.attachment_mime||'',name=message.attachment_name||'Arquivo';
  const visual = mime.startsWith('image/') || mime.startsWith('video/');
  const blurred = visual && isSpoiler && !revealed;
  return <div className="rc-attachment">
    {visual ? <div className={`rc-attachment-media ${blurred ? 'is-spoiler' : ''}`}>
      {mime.startsWith('image/')
        ? <button type="button" className="rc-attachment-open" onClick={() => { if (blurred) setRevealed(true); else setOpen(true); }} aria-label={blurred ? `Revelar spoiler ${name}` : `Ampliar ${name}`}><img src={url} alt={name} loading="lazy" decoding="async"/></button>
        : <NearbyMedia estimate={180}><video src={url} controls={!blurred} preload="metadata" playsInline aria-label={name}/></NearbyMedia>}
      {blurred ? (
        <button type="button" className="rc-spoiler-curtain" onClick={() => setRevealed(true)} aria-label={`Revelar mídia marcada como spoiler: ${name}`}>
          <span>SPOILER</span>
        </button>
      ) : (
        <div className="rc-attachment-tools">
          <button type="button" title="Encaminhar" aria-label="Encaminhar" onClick={async () => { const m = await import('./MediaLightbox'); const r = await m.forwardMedia(url, name); if (r) { setNote(r); setTimeout(() => setNote(''), 1800); } }}>↪</button>
          <button type="button" title="Baixar" aria-label="Baixar" onClick={() => void import('./MediaLightbox').then(m => m.downloadMedia(`${url}?download=1`, name))}>⬇</button>
        </div>
      )}
      {note && <span className="rc-attachment-note">{note}</span>}
    </div>
    : mime.startsWith('audio/') ? <audio src={url} controls preload="none" aria-label={name}/>
    : <a className="rc-attachment-download" href={`${url}?download=1`} download={name}><span aria-hidden="true">📎 </span>{name} · {((message.attachment_size||0)/1024/1024).toFixed(2)} MB ↓</a>}
    {open && <Suspense fallback={null}><MediaLightbox src={url} downloadSrc={`${url}?download=1`} name={name} onClose={() => setOpen(false)} /></Suspense>}
  </div>;
});
