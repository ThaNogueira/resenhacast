import { useEffect, useState } from 'react';
import type { Message } from './community';

const groups = [
  ['Rostos e emoções','😀 😃 😄 😁 😆 😅 😂 🤣 😊 🙂 🙃 😉 😍 🥰 😘 😎 🤓 🧐 🤔 🤨 😐 😑 🙄 😏 😒 😔 😢 😭 😤 😡 🤬 🤯 😱 😨 😰 😥 😓 🤗 🤭 🤫 🤥 😴 🤤 😪 😵 🤐 🥴 🤢 🤮 🤧 😷 🤒 🤕 🤑 🤠 😈 👿 👻 💀 ☠️ 👽 🤖 💩 🎃 😺 😸 😹 😻 😼 😽 🙀 😿 😾'],
  ['Gestos e pessoas','👍 👎 👏 🙌 👐 🤲 🤝 🙏 💪 👊 ✊ 🤛 🤜 🤞 ✌️ 🤟 🤘 👌 🤌 🤏 👈 👉 👆 👇 ☝️ ✋ 🤚 🖐️ 🖖 👋 🤙 💅 ✍️ 👀 👁️ 👅 👄 🧠 🦴 🦷 👶 🧒 👦 👧 🧑 👨 👩 🧔 👴 👵 🧑‍💻 🧑‍🚀 🧑‍🎤 🏃 💃 🕺'],
  ['Amor e símbolos','❤️ 🧡 💛 💚 💙 💜 🖤 🤍 🤎 💔 ❤️‍🔥 💕 💞 💓 💗 💖 💘 💝 💟 ✨ ⭐ 🌟 💫 🔥 💥 💯 ✅ ❌ ❓ ❗ ⚠️ 🚫 ♻️ 🆗 🆕 🆒 🆘 💤 🎵 🎶 🔔 💬 👑 🏆 🥇 🎉 🎊 🎈 🎁'],
  ['Animais e natureza','🐶 🐱 🐭 🐹 🐰 🦊 🐻 🐼 🐨 🐯 🦁 🐮 🐷 🐸 🐵 🙈 🙉 🙊 🐔 🐧 🐦 🦆 🦅 🦉 🦇 🐺 🐗 🐴 🦄 🐝 🦋 🐌 🐞 🐜 🦟 🐢 🐍 🦎 🐙 🦑 🦀 🐟 🐬 🐳 🦈 🌸 🌹 🌻 🌴 🌵 🍀 🌈 ☀️ 🌙 🌧️ ⚡ ❄️'],
  ['Comida e bebida','🍏 🍎 🍐 🍊 🍋 🍌 🍉 🍇 🍓 🍒 🍑 🥭 🍍 🥥 🥝 🍅 🥑 🍆 🥔 🥕 🌽 🌶️ 🥦 🍄 🥜 🍞 🥐 🧀 🥚 🍳 🥓 🥩 🍗 🍔 🍟 🍕 🌭 🥪 🌮 🌯 🍜 🍝 🍣 🍤 🍦 🍩 🍪 🎂 🍫 🍿 ☕ 🍵 🥤 🍺 🍻 🥂 🍷 🥃'],
  ['Jogos e objetos','⚽ 🏀 🏈 ⚾ 🎾 🏐 🎱 🏓 🏸 🥊 🛹 🎯 🎮 🕹️ 🎲 🧩 ♟️ 🎸 🎹 🎤 🎧 🎬 🎨 🚗 🚕 🚌 🚑 🚒 🚲 🏍️ ✈️ 🚀 🛸 🏠 🏖️ 🌍 🗺️ 💻 🖥️ 📱 📷 📸 📹 💡 📚 ✏️ 📎 🔑 🔒 🛠️ 💰 💎 🧸 🇧🇷 🇵🇹']
];
export function EmojiPicker({ onPick }: { onPick: (emoji: string) => void }) {
  const [group,setGroup] = useState(0);
  return <div className="rc-emoji-picker"><p>Emojis do seu sistema · no Windows, use também Win + .</p>
    <label>Categoria<select value={group} onChange={e=>setGroup(Number(e.target.value))}>{groups.map(([name],i)=><option key={name} value={i}>{name}</option>)}</select></label>
    <div className="rc-emoji-grid">{groups[group][1].split(' ').map(emoji=><button type="button" key={emoji} aria-label={`Inserir ${emoji}`} onClick={()=>onPick(emoji)}>{emoji}</button>)}</div>
  </div>;
}
export function FilePreview({ file, large = false }: { file: File; large?: boolean }) {
  const [url,setUrl]=useState('');
  useEffect(()=>{const value=URL.createObjectURL(file);setUrl(value);return()=>URL.revokeObjectURL(value);},[file]);
  return <div className={`rc-file-preview ${large ? 'large' : ''}`}>{file.type.startsWith('image/') && file.type!=='image/svg+xml' ? <img src={url} alt="Prévia do anexo"/> : <span aria-hidden="true">📎</span>}<span><strong>{file.name}</strong><small>{(file.size/1024/1024).toFixed(2)} MB</small></span></div>;
}
export function Attachment({ message }: { message: Message }) {
  if (!message.attachment_id) return null;
  const base = message.thread_id ? '/api/dm/attachments' : '/api/attachments';
  const url=`${base}/${message.attachment_id}`,mime=message.attachment_mime||'',name=message.attachment_name||'Arquivo';
  return <div className="rc-attachment">
    {mime.startsWith('image/') ? <a href={url} target="_blank" rel="noopener noreferrer"><img src={url} alt={name} loading="lazy"/></a> : mime.startsWith('video/') ? <video src={url} controls preload="metadata" playsInline aria-label={name}/> : mime.startsWith('audio/') ? <audio src={url} controls preload="none" aria-label={name}/> : <span aria-hidden="true">📎 </span>}
    <a className="rc-attachment-download" href={`${url}?download=1`} download={name}>{name} · {((message.attachment_size||0)/1024/1024).toFixed(2)} MB ↓</a>
  </div>;
}
