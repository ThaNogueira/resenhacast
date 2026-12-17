import { useState, type FormEvent } from 'react';
import { api, ApiError } from './community';
import { RezenhexLogo } from './Rezenhex';

export function ResetPassword({ token }: { token: string }) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const valid = /^[A-Za-z0-9_-]{43}$/.test(token);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !valid || done) return;
    const data = new FormData(event.currentTarget);
    const password = data.get('password');
    if (password !== data.get('confirm')) {
      setError('As senhas não coincidem.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await api('/auth/reset-password', 'POST', { token, password });
      setDone(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Falha de conexão. Tente novamente.');
    } finally { setBusy(false); }
  }

  return <div className="rc-auth">
    <div className="rc-auth-grid" aria-hidden="true" />
    <div className="rc-auth-brand"><span className="rc-mark"><RezenhexLogo size={26} /></span> ResenhaCast</div>
    <form className="rc-auth-form" onSubmit={submit}>
      <h1>{done ? 'Senha alterada' : 'Redefinir senha'}</h1>
      {done ? <p role="status">Suas sessões foram encerradas. Entre com a nova senha.</p>
        : !valid ? <p role="alert">Abra o link completo que você recebeu para redefinir sua senha.</p>
        : <>
          <p>Use de 8 a 128 caracteres. Ao salvar, você sairá da conta em todos os dispositivos.</p>
          <label>Nova senha<input name="password" type="password" autoComplete="new-password" required minLength={8} maxLength={128} /></label>
          <label>Confirmar nova senha<input name="confirm" type="password" autoComplete="new-password" required minLength={8} maxLength={128} /></label>
          {error && <p className="rc-error" role="alert">{error}</p>}
          <button className="rc-primary" disabled={busy}>{busy ? 'Salvando…' : 'Salvar nova senha'}</button>
        </>}
      <p className="rc-auth-switch"><a href="/">Voltar ao login</a></p>
    </form>
  </div>;
}
