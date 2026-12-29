import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

// Called locally by the operator or by the backend, never exposed through an HTTP read endpoint.
function dpapi(value: string, action: 'Protect' | 'Unprotect') {
  const command = 'Add-Type -AssemblyName System.Security; $data=[Convert]::FromBase64String([Console]::In.ReadToEnd()); ' +
    '$out=[Security.Cryptography.ProtectedData]::' + action + '($data,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser); ' +
    '[Console]::Write([Convert]::ToBase64String($out))';
  const result = spawnSync(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
    ['-NoProfile','-NonInteractive','-Command',command], {
      input: action === 'Protect' ? Buffer.from(value).toString('base64') : value,
      encoding: 'utf8', windowsHide: true, timeout: 8000,
    });
  if (result.status !== 0 || !result.stdout) throw Error('Não foi possível acessar o cofre do Windows.');
  return action === 'Protect' ? result.stdout : Buffer.from(result.stdout, 'base64').toString();
}

export function saveReaderSession(file: string, cookie: string) {
  if (process.platform !== 'win32' || !cookie || /[\r\n]/.test(cookie)) throw Error('Sessão inválida.');
  const encrypted = 'dpapi:' + dpapi(cookie, 'Protect');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = file + '.' + randomUUID();
  fs.writeFileSync(temp, encrypted, { mode: 0o600, flag: 'wx' });
  fs.renameSync(temp, file);
}

export function readReaderSession(file: string) {
  const raw = fs.readFileSync(file,'utf8').trim();
  if (raw.startsWith('dpapi:')) {
    if (process.platform !== 'win32') throw Error('Cofre incompatível.');
    return dpapi(raw.slice(6), 'Unprotect');
  }
  // A Linux host can mount a dedicated read-only secret. Never read from public assets.
  if (process.env.NODE_ENV !== 'test' && (process.platform === 'win32' || (fs.statSync(file).mode & 0o077))) throw Error('Verifique o segredo.');
  return raw;
}
