/** Magic-byte sniffing (TC-04) and AES-256-GCM encryption for optionally retained media. */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config.js';

export function sniffVideo(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf.readUInt32BE(0) === 0x1a45dfa3) return 'webm'; // EBML header (WebM / Matroska)
  if (buf.toString('ascii', 4, 8) === 'ftyp') {
    const brand = buf.toString('ascii', 8, 12);
    return brand.startsWith('qt') ? 'mov' : 'mp4';
  }
  return null;
}

export function sniffAudio(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WAVE') return 'wav';
  if (buf.toString('ascii', 0, 4) === 'fLaC') return 'flac';
  if (buf.toString('ascii', 0, 4) === 'OggS') return 'ogg';
  return null;
}

let key;
function mediaKey() {
  if (key) return key;
  if (config.mediaKeyHex) {
    key = Buffer.from(config.mediaKeyHex, 'hex');
  } else {
    const p = path.join(config.dataDir, '.media.key');
    fs.mkdirSync(config.dataDir, { recursive: true });
    if (!fs.existsSync(p)) fs.writeFileSync(p, crypto.randomBytes(32).toString('hex'), { mode: 0o600 });
    key = Buffer.from(fs.readFileSync(p, 'utf8').trim(), 'hex');
  }
  if (key.length !== 32) throw new Error('MEDIA_KEY must be 32 bytes (64 hex chars)');
  return key;
}

/** Layout: 12-byte IV | 16-byte auth tag | ciphertext */
export function encrypt(buf) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', mediaKey(), iv);
  const ct = Buffer.concat([c.update(buf), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), ct]);
}

export function decrypt(blob) {
  const d = crypto.createDecipheriv('aes-256-gcm', mediaKey(), blob.subarray(0, 12));
  d.setAuthTag(blob.subarray(12, 28));
  return Buffer.concat([d.update(blob.subarray(28)), d.final()]);
}

const mediaDir = () => path.join(config.dataDir, 'media');

export function storeEncrypted(sessionId, kind, buf) {
  fs.mkdirSync(mediaDir(), { recursive: true });
  const p = path.join(mediaDir(), `${sessionId}.${kind}.enc`);
  fs.writeFileSync(p, encrypt(buf), { mode: 0o600 });
  return p;
}

export function purgeMedia(sessionId) {
  let removed = 0;
  for (const kind of ['video', 'audio']) {
    const p = path.join(mediaDir(), `${sessionId}.${kind}.enc`);
    if (fs.existsSync(p)) { fs.unlinkSync(p); removed += 1; }
  }
  return removed;
}
