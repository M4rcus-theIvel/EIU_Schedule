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

const BASE64_LOOKUP = (() => {
  const table = new Int16Array(128).fill(-1);
  for (let i = 0; i < BASE64_CHARS.length; i++) {
    table[BASE64_CHARS.charCodeAt(i)] = i;
  }
  return table;
})();

export function decodeBase64ToBytes(b64: string): Uint8Array {
  const withoutPrefix = b64.trim().replace(/^data:[^,]*;base64,/i, '');
  const compact = withoutPrefix.replace(/[\r\n\t ]+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  if (!compact) return new Uint8Array(0);
  if (compact.length % 4 === 1) {
    throw new Error('Invalid base64 length');
  }
  const padded =
    compact.length % 4 === 2
      ? `${compact}==`
      : compact.length % 4 === 3
        ? `${compact}=`
        : compact;

  const firstPad = padded.indexOf('=');
  if (firstPad !== -1 && firstPad < padded.length - 2) {
    throw new Error('Invalid base64 padding');
  }
  const padCount = padded.endsWith('==') ? 2 : padded.endsWith('=') ? 1 : 0;
  const outLen = (padded.length / 4) * 3 - padCount;
  const out = new Uint8Array(outLen);
  let pos = 0;

  for (let i = 0; i < padded.length; i += 4) {
    const ch0 = padded.charCodeAt(i);
    const ch1 = padded.charCodeAt(i + 1);
    const ch2 = padded.charCodeAt(i + 2);
    const ch3 = padded.charCodeAt(i + 3);
    const c0 = ch0 < 128 ? BASE64_LOOKUP[ch0] : -1;
    const c1 = ch1 < 128 ? BASE64_LOOKUP[ch1] : -1;
    const c2 = ch2 === 61 ? 0 : ch2 < 128 ? BASE64_LOOKUP[ch2] : -1;
    const c3 = ch3 === 61 ? 0 : ch3 < 128 ? BASE64_LOOKUP[ch3] : -1;
    if (c0 < 0 || c1 < 0 || c2 < 0 || c3 < 0) {
      throw new Error('Invalid base64 character');
    }
    const triple = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
    if (pos < outLen) out[pos++] = (triple >>> 16) & 255;
    if (pos < outLen) out[pos++] = (triple >>> 8) & 255;
    if (pos < outLen) out[pos++] = triple & 255;
  }
  return out;
}

function base64ToBytes(b64: string): Uint8Array {
  return decodeBase64ToBytes(b64);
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
