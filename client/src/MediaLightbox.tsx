import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

export async function downloadMedia(url: string, name: string) {
  try {
    const res = await fetch(url, { credentials: 'same-origin' });
    if (!res.ok) throw new Error('download');
    const blobUrl = URL.createObjectURL(await res.blob());
    const a = document.createElement('a');
    a.href = blobUrl; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(blobUrl), 4000);
  } catch {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}

export async function forwardMedia(url: string, name: string): Promise<string> {
  const abs = new URL(url, window.location.origin).href;
  try {
    if (navigator.share) { await navigator.share({ title: name, url: abs }); return 'Compartilhado'; }
  } catch { return ''; }
  try { await navigator.clipboard.writeText(abs); return 'Link copiado'; } catch { return 'Não foi possível copiar'; }
}

const IcDownload = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 4v11" /><path d="m7 11 5 5 5-5" /><path d="M5 20h14" /></svg>
);
const IcForward = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 5 6 6-6 6" /><path d="M21 11H9a6 6 0 0 0-6 6v2" /></svg>
);
const IcX = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
);

export function MediaLightbox({ src, name, downloadSrc, kind = 'image', onClose }: { src: string; name: string; downloadSrc?: string; kind?: 'image' | 'video'; onClose: () => void }) {
  const [note, setNote] = useState('');
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  useEffect(() => { if (!note) return; const t = setTimeout(() => setNote(''), 1800); return () => clearTimeout(t); }, [note]);
  return createPortal(
    <div className="rc-lightbox" role="dialog" aria-modal="true" aria-label={name} onClick={onClose}>
      <div className="rc-lightbox-bar" onClick={e => e.stopPropagation()}>
        {note && <span className="rc-lightbox-note">{note}</span>}
        <button type="button" title="Encaminhar (compartilhar/copiar link)" aria-label="Encaminhar" onClick={async () => { const r = await forwardMedia(downloadSrc || src, name); if (r) setNote(r); }}><IcForward /></button>
        <button type="button" title="Baixar" aria-label="Baixar" onClick={() => void downloadMedia(downloadSrc || src, name)}><IcDownload /></button>
        <button type="button" title="Fechar" aria-label="Fechar" onClick={onClose}><IcX /></button>
      </div>
      {kind === 'video'
        ? <video src={src} controls autoPlay playsInline onClick={e => e.stopPropagation()} />
        : <img src={src} alt={name} referrerPolicy="no-referrer" onClick={e => e.stopPropagation()} />}
    </div>,
    document.body,
  );
}
