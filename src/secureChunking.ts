const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function bytesToBase64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const triple = (b0 << 16) | (b1 << 8) | b2;
    out += BASE64_CHARS[(triple >>> 18) & 63];
    out += BASE64_CHARS[(triple >>> 12) & 63];
    out += i + 1 < bytes.length ? BASE64_CHARS[(triple >>> 6) & 63] : '=';
    out += i + 2 < bytes.length ? BASE64_CHARS[triple & 63] : '=';
  }
  return out;
}

function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/[^A-Za-z0-9+/=]/g, '');
  if (!clean) return new Uint8Array(0);
  const pad = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  const outLen = Math.floor((clean.length * 3) / 4) - pad;
  const out = new Uint8Array(outLen);
  let pos = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const c0 = BASE64_CHARS.indexOf(clean[i]);
    const c1 = BASE64_CHARS.indexOf(clean[i + 1]);
    const c2 = clean[i + 2] === '=' ? 0 : BASE64_CHARS.indexOf(clean[i + 2]);
    const c3 = clean[i + 3] === '=' ? 0 : BASE64_CHARS.indexOf(clean[i + 3]);
    const triple = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
    if (pos < outLen) out[pos++] = (triple >>> 16) & 255;
    if (pos < outLen) out[pos++] = (triple >>> 8) & 255;
    if (pos < outLen) out[pos++] = triple & 255;
  }
  return out;
}

/**
 * Encodes a UTF-8 string into Base64 ASCII chunks strictly smaller than
 * expo-secure-store's 2048-byte limit (safe for Vietnamese text & long JWTs).
 */
export function splitIntoByteSafeChunks(value: string, maxAsciiBytes = 1500): string[] {
  if (maxAsciiBytes <= 0) {
    throw new Error('maxAsciiBytes must be positive');
  }
  if (!value) {
    return [''];
  }
  const encoded = bytesToBase64(new TextEncoder().encode(value));
  const chunks: string[] = [];
  for (let i = 0; i < encoded.length; i += maxAsciiBytes) {
    chunks.push(encoded.slice(i, i + maxAsciiBytes));
  }
  return chunks;
}

export function joinByteSafeChunks(chunks: string[]): string {
  const combined = chunks.join('');
  if (!combined) return '';
  return new TextDecoder().decode(base64ToBytes(combined));
}

export function encodeBytesBase64(bytes: Uint8Array): string {
  return bytesToBase64(bytes);
}
