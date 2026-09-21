import fs from 'node:fs';
import path from 'node:path';
import { databasePath } from './database.js';

export const uploadDirectory = path.join(path.dirname(databasePath), 'uploads');
fs.mkdirSync(uploadDirectory, { recursive: true, mode: 0o700 });
export const MAX_UPLOAD = 25 * 1024 * 1024;
export function uploadPath(id: string) {
  if (!/^[a-f0-9-]{36}$/.test(id)) throw new Error('Invalid attachment identifier');
  return path.join(uploadDirectory, id);
}
// Only recognized binary media can render inline. Everything else is a download.
export function mediaType(bytes: Buffer): string {
  const ascii = (start: number, end: number) => bytes.subarray(start, end).toString('ascii');
  if (bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return 'image/png';
  if (bytes[0]===255 && bytes[1]===216 && bytes[2]===255) return 'image/jpeg';
  if (['GIF87a','GIF89a'].includes(ascii(0,6))) return 'image/gif';
  if (ascii(0,4)==='RIFF' && ascii(8,12)==='WEBP') return 'image/webp';
  if (ascii(4,8)==='ftyp' && /^(isom|iso2|mp41|mp42|avc1|M4V )$/.test(ascii(8,12))) return 'video/mp4';
  if (bytes.subarray(0,4).equals(Buffer.from([26,69,223,163])) && bytes.subarray(0,64).includes(Buffer.from('webm'))) return 'video/webm';
  if (ascii(0,3)==='ID3' || (bytes[0]===255 && (bytes[1]&224)===224)) return 'audio/mpeg';
  if (ascii(0,4)==='RIFF' && ascii(8,12)==='WAVE') return 'audio/wav';
  if (ascii(0,4)==='OggS') return 'audio/ogg';
  return 'application/octet-stream';
}
export function removeUploads(ids: string[]) {
  for (const id of ids) { try { fs.unlinkSync(uploadPath(id)); } catch (error: any) { if (error.code!=='ENOENT') console.error('[uploads] cleanup failed'); } }
}
