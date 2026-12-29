import * as fflate from 'fflate';
import { normalizeCourseCode } from '../registration/builtInAuditPresets.ts';

const fflateMod = (fflate as unknown as { default?: typeof fflate }).default ?? fflate;

export const MAX_PDF_BYTES = 10 * 1024 * 1024;
export const MAX_STREAM_BYTES = 4 * 1024 * 1024;

export interface ParsedPdfTranscriptRow {
  termTag: string;
  code: string;
  rawTitle: string;
  letterGrade: string;
  attemptedCredits: number | null;
  earnedCredits: number | null;
  qualityPoints: number | null;
  grade4: number | null;
  isGraded: boolean;
}

const EIU_LETTER_TO_4: Record<string, number> = {
  A: 4.0,
  'A-': 3.7,
  'B+': 3.3,
  B: 3.0,
  'B-': 2.7,
  'C+': 2.3,
  C: 2.0,
  'C-': 1.7,
  'D+': 1.3,
  D: 1.0,
  'D-': 0.7,
  F: 0.0,
};

const SPECIAL_LETTERS = new Set(['P', 'NP', 'W', 'I', 'IP']);
const ALL_VALID_LETTERS = new Set([...Object.keys(EIU_LETTER_TO_4), ...SPECIAL_LETTERS]);

const COURSE_CODE_START_RE = /^(\d{1,2}\.\d{2})?\s*([A-Z]{2,5}(?:-[A-Z])?\s*\d{3}[A-Z]?)\b/i;

function bytesToLatin1(bytes: Uint8Array, start = 0, end = bytes.length): string {
  const safeStart = Math.max(0, start);
  const safeEnd = Math.min(bytes.length, end);
  const chunkSize = 0x8000;
  let out = '';
  for (let i = safeStart; i < safeEnd; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(safeEnd, i + chunkSize));
    out += String.fromCharCode(...slice);
  }
  return out;
}

function parsePdfNum(raw: string | undefined): number | null {
  if (!raw) return null;
  const cleaned = raw.trim().replace(',', '.');
  if (!cleaned || !/^-?\d+(?:\.\d+)?$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function concatChunks(chunks: Uint8Array[], totalLen: number): Uint8Array {
  const out = new Uint8Array(totalLen);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

function boundedInflate(compressed: Uint8Array, mode: 'zlib' | 'raw'): Uint8Array {
  const chunks: Uint8Array[] = [];
  let total = 0;
  let exceeded = false;

  const stream = mode === 'zlib' ? new fflateMod.Unzlib() : new fflateMod.Inflate();
  stream.ondata = (chunk: Uint8Array) => {
    total += chunk.byteLength;
    if (total > MAX_STREAM_BYTES) {
      exceeded = true;
      throw new Error('PDF stream exceeds maximum decompressed size');
    }
    chunks.push(chunk);
  };

  stream.push(compressed, true);
  if (exceeded) {
    throw new Error('PDF stream exceeds maximum decompressed size');
  }
  return concatChunks(chunks, total);
}

function decompressFlate(rawStream: Uint8Array): Uint8Array {
  const trimmedEnd = (() => {
    let end = rawStream.length;
    while (end > 0 && (rawStream[end - 1] === 0x0a || rawStream[end - 1] === 0x0d || rawStream[end - 1] === 0x20)) {
      end -= 1;
    }
    return rawStream.subarray(0, end);
  })();

  let sizeExceeded = false;
  for (const attempt of [
    () => boundedInflate(rawStream, 'zlib'),
    () => boundedInflate(trimmedEnd, 'zlib'),
    () => boundedInflate(rawStream, 'raw'),
    () => boundedInflate(trimmedEnd, 'raw'),
  ]) {
    try {
      return attempt();
    } catch (err) {
      if (err instanceof Error && err.message.includes('maximum decompressed size')) {
        sizeExceeded = true;
        break;
      }
    }
  }
  if (sizeExceeded) {
    throw new Error('PDF stream exceeds maximum decompressed size');
  }
  return rawStream;
}

interface PdfIndirectObj {
  objNum: number;
  dictRaw: string;
  bodyRaw: string;
  streamBytes: Uint8Array | null;
}

interface ToUnicodeCMap {
  singleByte: Map<number, string>;
  twoByte: Map<number, string>;
  codeByteWidth: 1 | 2;
}

function decodeUtf16BeHex(hex: string): string {
  const clean = hex.replace(/[^0-9a-fA-F]/g, '');
  if (clean.length === 0) return '';
  if (clean.length === 2) {
    return String.fromCharCode(Number.parseInt(clean, 16));
  }
  const padded = clean.length % 4 === 0 ? clean : clean.padStart(clean.length + (4 - (clean.length % 4)), '0');
  let out = '';
  for (let i = 0; i < padded.length; i += 4) {
    const codeUnit = Number.parseInt(padded.slice(i, i + 4), 16);
    out += String.fromCharCode(codeUnit);
  }
  return out;
}

function parseToUnicodeCMap(text: string): ToUnicodeCMap {
  const singleByte = new Map<number, string>();
  const twoByte = new Map<number, string>();
  let sawTwoByte = false;

  const setEntry = (srcHex: string, dstHex: string) => {
    const srcClean = srcHex.replace(/[^0-9a-fA-F]/g, '');
    if (!srcClean) return;
    const code = Number.parseInt(srcClean, 16);
    const decoded = decodeUtf16BeHex(dstHex);
    if (!decoded) return;
    if (srcClean.length > 2) {
      sawTwoByte = true;
      twoByte.set(code, decoded);
    } else {
      singleByte.set(code, decoded);
    }
  };

  // beginbfchar ... endbfchar
  const bfcharRe = /beginbfchar([\s\S]*?)endbfchar/g;
  for (const blockMatch of text.matchAll(bfcharRe)) {
    const pairRe = /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g;
    for (const pair of blockMatch[1].matchAll(pairRe)) {
      setEntry(pair[1], pair[2]);
    }
  }

  // beginbfrange ... endbfrange (both `<start> <end> <dst>` and `<start> <end> [<dst1> <dst2> ...]`)
  const bfrangeRe = /beginbfrange([\s\S]*?)endbfrange/g;
  for (const blockMatch of text.matchAll(bfrangeRe)) {
    const block = blockMatch[1];
    const arrayRangeRe = /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*\[([\s\S]*?)\]/g;
    for (const m of block.matchAll(arrayRangeRe)) {
      const srcLen = m[1].replace(/[^0-9a-fA-F]/g, '').length;
      const startCode = Number.parseInt(m[1], 16);
      const endCode = Number.parseInt(m[2], 16);
      const targets = [...m[3].matchAll(/<([0-9a-fA-F]+)>/g)].map((x) => x[1]);
      for (let code = startCode, idx = 0; code <= endCode && idx < targets.length; code++, idx++) {
        if (srcLen > 2) {
          sawTwoByte = true;
          twoByte.set(code, decodeUtf16BeHex(targets[idx]));
        } else {
          singleByte.set(code, decodeUtf16BeHex(targets[idx]));
        }
      }
    }

    const linearBlock = block.replace(arrayRangeRe, ' ');
    const linearRangeRe = /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g;
    for (const m of linearBlock.matchAll(linearRangeRe)) {
      const srcClean = m[1].replace(/[^0-9a-fA-F]/g, '');
      const dstClean = m[3].replace(/[^0-9a-fA-F]/g, '');
      const startCode = Number.parseInt(srcClean, 16);
      const endCode = Number.parseInt(m[2], 16);
      const dstStart = Number.parseInt(dstClean, 16);
      if (!Number.isFinite(startCode) || !Number.isFinite(endCode) || !Number.isFinite(dstStart)) continue;
      if (endCode - startCode > 4096) continue;
      for (let code = startCode, offset = 0; code <= endCode; code++, offset++) {
        const val = dstStart + offset;
        const valHex = val.toString(16).padStart(Math.max(4, dstClean.length), '0');
        if (srcClean.length > 2) {
          sawTwoByte = true;
          twoByte.set(code, decodeUtf16BeHex(valHex));
        } else {
          singleByte.set(code, decodeUtf16BeHex(valHex));
        }
      }
    }
  }

  return {
    singleByte,
    twoByte,
    codeByteWidth: sawTwoByte ? 2 : 1,
  };
}

function isFlateDict(dictRaw: string): boolean {
  return /\/Filter\s*(?:\/(?:FlateDecode|Fl)\b|\[[^\]]*\/(?:FlateDecode|Fl)\b)/i.test(dictRaw);
}

function parsePdfObjects(bytes: Uint8Array): Map<number, PdfIndirectObj> {
  const latin1 = bytesToLatin1(bytes);
  const objects = new Map<number, PdfIndirectObj>();
  const intValues = new Map<number, number>();

  // Pass 1: collect indirect integer objects so `/Length N 0 R` resolves accurately
  const intObjRe = /(\d+)\s+\d+\s+obj\s*(\d+)\s*endobj/g;
  for (const m of latin1.matchAll(intObjRe)) {
    const objNum = Number.parseInt(m[1], 10);
    const val = Number.parseInt(m[2], 10);
    if (Number.isFinite(objNum) && Number.isFinite(val)) {
      intValues.set(objNum, val);
    }
  }

  const objHeaderRe = /(\d+)\s+\d+\s+obj\b/g;
  let match: RegExpExecArray | null;
  while ((match = objHeaderRe.exec(latin1)) !== null) {
    const objNum = Number.parseInt(match[1], 10);
    const contentStart = match.index + match[0].length;

    const endObjIdx = latin1.indexOf('endobj', contentStart);
    const streamIdx = latin1.indexOf('stream', contentStart);

    // Confirm `stream` actually belongs to this object dictionary (before `endobj`)
    let hasStream = false;
    let dictEnd = endObjIdx >= 0 ? endObjIdx : latin1.length;
    if (streamIdx >= 0 && (endObjIdx < 0 || streamIdx < endObjIdx)) {
      const between = latin1.slice(contentStart, streamIdx);
      if (between.includes('<<') && between.includes('>>')) {
        // Ensure keyword boundary after `stream` (`\r`, `\n`)
        const afterStreamCh = latin1.charCodeAt(streamIdx + 6);
        if (afterStreamCh === 0x0a || afterStreamCh === 0x0d) {
          hasStream = true;
          dictEnd = streamIdx;
        }
      }
    }

    if (!hasStream) {
      const bodyRaw = latin1.slice(contentStart, dictEnd).trim();
      objects.set(objNum, {
        objNum,
        dictRaw: bodyRaw,
        bodyRaw,
        streamBytes: null,
      });
      if (endObjIdx >= 0) {
        objHeaderRe.lastIndex = endObjIdx + 6;
      }
      continue;
    }

    const dictRaw = latin1.slice(contentStart, dictEnd);
    let dataStart = streamIdx + 6;
    if (bytes[dataStart] === 0x0d && bytes[dataStart + 1] === 0x0a) {
      dataStart += 2;
    } else if (bytes[dataStart] === 0x0a || bytes[dataStart] === 0x0d) {
      dataStart += 1;
    }

    let resolvedLen: number | null = null;
    const indirectLenMatch = /\/Length\s+(\d+)\s+\d+\s+R\b/.exec(dictRaw);
    if (indirectLenMatch) {
      const refNum = Number.parseInt(indirectLenMatch[1], 10);
      resolvedLen = intValues.get(refNum) ?? null;
    } else {
      const directLenMatch = /\/Length\s+(\d+)\b/.exec(dictRaw);
      if (directLenMatch) {
        resolvedLen = Number.parseInt(directLenMatch[1], 10);
      }
    }

    let dataEnd = -1;
    if (resolvedLen !== null && resolvedLen >= 0 && dataStart + resolvedLen <= bytes.length) {
      const afterSlice = latin1.slice(dataStart + resolvedLen, Math.min(bytes.length, dataStart + resolvedLen + 20));
      if (/^\s*endstream/.test(afterSlice)) {
        dataEnd = dataStart + resolvedLen;
      }
    }
    if (dataEnd < 0) {
      const endStreamIdx = latin1.indexOf('endstream', dataStart);
      if (endStreamIdx >= 0) {
        dataEnd = endStreamIdx;
        while (dataEnd > dataStart && (bytes[dataEnd - 1] === 0x0a || bytes[dataEnd - 1] === 0x0d)) {
          dataEnd -= 1;
        }
      } else {
        dataEnd = bytes.length;
      }
    }

    const rawSlice = bytes.subarray(dataStart, Math.max(dataStart, dataEnd));
    let streamBytes: Uint8Array = rawSlice;
    if (isFlateDict(dictRaw)) {
      streamBytes = decompressFlate(rawSlice);
    }

    objects.set(objNum, {
      objNum,
      dictRaw,
      bodyRaw: dictRaw,
      streamBytes,
    });

    const nextEndObj = latin1.indexOf('endobj', Math.max(dataEnd, streamIdx + 6));
    if (nextEndObj >= 0) {
      objHeaderRe.lastIndex = nextEndObj + 6;
    }
  }

  // Unpack /Type /ObjStm object streams so pages/fonts/dicts stored inside compressed streams are found
  const objStms = [...objects.values()].filter(
    (obj) => obj.streamBytes && /\/Type\s*\/ObjStm\b/.test(obj.dictRaw),
  );
  for (const stm of objStms) {
    const nMatch = /\/N\s+(\d+)\b/.exec(stm.dictRaw);
    const firstMatch = /\/First\s+(\d+)\b/.exec(stm.dictRaw);
    if (!nMatch || !firstMatch || !stm.streamBytes) continue;
    const count = Number.parseInt(nMatch[1], 10);
    const firstOffset = Number.parseInt(firstMatch[1], 10);
    if (!Number.isFinite(count) || !Number.isFinite(firstOffset) || firstOffset > stm.streamBytes.length) {
      continue;
    }
    const header = bytesToLatin1(stm.streamBytes, 0, firstOffset);
    const nums = header.trim().split(/\s+/).map((s) => Number.parseInt(s, 10));
    const entries: Array<{ objNum: number; relOffset: number }> = [];
    for (let i = 0; i + 1 < nums.length && entries.length < count; i += 2) {
      if (Number.isFinite(nums[i]) && Number.isFinite(nums[i + 1])) {
        entries.push({ objNum: nums[i], relOffset: nums[i + 1] });
      }
    }
    for (let i = 0; i < entries.length; i++) {
      const start = firstOffset + entries[i].relOffset;
      const end = i + 1 < entries.length ? firstOffset + entries[i + 1].relOffset : stm.streamBytes.length;
      if (start >= 0 && start <= end && end <= stm.streamBytes.length) {
        const bodyRaw = bytesToLatin1(stm.streamBytes, start, end).trim();
        if (!objects.has(entries[i].objNum)) {
          objects.set(entries[i].objNum, {
            objNum: entries[i].objNum,
            dictRaw: bodyRaw,
            bodyRaw,
            streamBytes: null,
          });
        }
      }
    }
  }

  return objects;
}

function extractSubDict(dictRaw: string, key: string): string | null {
  const keyIdx = dictRaw.indexOf(`/${key}`);
  if (keyIdx < 0) return null;
  let pos = keyIdx + key.length + 1;
  while (pos < dictRaw.length && /\s/.test(dictRaw[pos])) pos++;
  if (dictRaw[pos] === '<' && dictRaw[pos + 1] === '<') {
    let depth = 0;
    const start = pos;
    for (; pos < dictRaw.length; pos++) {
      if (dictRaw[pos] === '<' && dictRaw[pos + 1] === '<') {
        depth++;
        pos++;
      } else if (dictRaw[pos] === '>' && dictRaw[pos + 1] === '>') {
        depth--;
        pos++;
        if (depth === 0) return dictRaw.slice(start, pos + 1);
      }
    }
  }
  const refMatch = /^(\d+)\s+\d+\s+R\b/.exec(dictRaw.slice(pos));
  return refMatch ? `${refMatch[1]} 0 R` : null;
}

function resolveRefDict(
  refOrDict: string | null,
  objects: Map<number, PdfIndirectObj>,
): string | null {
  if (!refOrDict) return null;
  const ref = /^(\d+)\s+\d+\s+R$/.exec(refOrDict.trim());
  if (!ref) return refOrDict;
  const obj = objects.get(Number.parseInt(ref[1], 10));
  return obj ? obj.dictRaw : null;
}

function resolvePageResources(
  pageObj: PdfIndirectObj,
  objects: Map<number, PdfIndirectObj>,
): { fonts: Map<string, ToUnicodeCMap>; xObjects: Map<string, PdfIndirectObj> } {
  const fonts = new Map<string, ToUnicodeCMap>();
  const xObjects = new Map<string, PdfIndirectObj>();
  const visited = new Set<number>();

  let current: PdfIndirectObj | undefined = pageObj;
  while (current && !visited.has(current.objNum)) {
    visited.add(current.objNum);
    const resRaw = resolveRefDict(extractSubDict(current.dictRaw, 'Resources'), objects);
    if (resRaw) {
      const fontDictRaw = resolveRefDict(extractSubDict(resRaw, 'Font'), objects);
      if (fontDictRaw) {
        const fontRefRe = /\/([^\s/<>\[\]()]+)\s+(\d+)\s+\d+\s+R\b/g;
        for (const m of fontDictRaw.matchAll(fontRefRe)) {
          const alias = m[1];
          if (fonts.has(alias)) continue;
          const fontObj = objects.get(Number.parseInt(m[2], 10));
          if (!fontObj) continue;
          const toUniRef = /\/ToUnicode\s+(\d+)\s+\d+\s+R\b/.exec(fontObj.dictRaw);
          if (toUniRef) {
            const cmapObj = objects.get(Number.parseInt(toUniRef[1], 10));
            if (cmapObj?.streamBytes) {
              const cmapText = bytesToLatin1(cmapObj.streamBytes);
              fonts.set(alias, parseToUnicodeCMap(cmapText));
            }
          }
        }
      }

      const xObjDictRaw = resolveRefDict(extractSubDict(resRaw, 'XObject'), objects);
      if (xObjDictRaw) {
        const refRe = /\/([^\s/<>\[\]()]+)\s+(\d+)\s+\d+\s+R\b/g;
        for (const m of xObjDictRaw.matchAll(refRe)) {
          const alias = m[1];
          if (xObjects.has(alias)) continue;
          const target = objects.get(Number.parseInt(m[2], 10));
          if (target?.streamBytes && /\/Subtype\s*\/Form\b/.test(target.dictRaw)) {
            xObjects.set(alias, target);
          }
        }
      }
    }

    const parentMatch = /\/Parent\s+(\d+)\s+\d+\s+R\b/.exec(current.dictRaw);
    current = parentMatch ? objects.get(Number.parseInt(parentMatch[1], 10)) : undefined;
  }

  return { fonts, xObjects };
}

function getContentRefs(dictRaw: string): number[] {
  const idx = dictRaw.indexOf('/Contents');
  if (idx < 0) return [];
  let pos = idx + 9;
  while (pos < dictRaw.length && /\s/.test(dictRaw[pos])) pos++;
  if (dictRaw[pos] === '[') {
    const end = dictRaw.indexOf(']', pos);
    if (end < 0) return [];
    const inner = dictRaw.slice(pos + 1, end);
    return [...inner.matchAll(/(\d+)\s+\d+\s+R\b/g)].map((m) => Number.parseInt(m[1], 10));
  }
  const single = /^(\d+)\s+\d+\s+R\b/.exec(dictRaw.slice(pos));
  return single ? [Number.parseInt(single[1], 10)] : [];
}

function decodePdfLiteralBytes(raw: string): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch !== '\\') {
      out.push(raw.charCodeAt(i) & 0xff);
      continue;
    }
    i += 1;
    if (i >= raw.length) break;
    const esc = raw[i];
    if (esc === 'n') out.push(0x0a);
    else if (esc === 'r') out.push(0x0d);
    else if (esc === 't') out.push(0x09);
    else if (esc === 'b') out.push(0x08);
    else if (esc === 'f') out.push(0x0c);
    else if (esc === '\\' || esc === '(' || esc === ')') out.push(esc.charCodeAt(0));
    else if (esc === '\n') {
      // Line continuation
    } else if (esc === '\r') {
      if (raw[i + 1] === '\n') i++;
    } else if (esc >= '0' && esc <= '7') {
      let oct = esc;
      if (i + 1 < raw.length && raw[i + 1] >= '0' && raw[i + 1] <= '7') {
        oct += raw[++i];
        if (i + 1 < raw.length && raw[i + 1] >= '0' && raw[i + 1] <= '7') {
          oct += raw[++i];
        }
      }
      out.push(Number.parseInt(oct, 8) & 0xff);
    } else {
      out.push(raw.charCodeAt(i) & 0xff);
    }
  }
  return new Uint8Array(out);
}

function decodeBytesWithCMap(rawBytes: Uint8Array, cmap: ToUnicodeCMap | undefined): string {
  if (rawBytes.length >= 2 && rawBytes[0] === 0xfe && rawBytes[1] === 0xff) {
    let out = '';
    for (let i = 2; i + 1 < rawBytes.length; i += 2) {
      out += String.fromCharCode((rawBytes[i] << 8) | rawBytes[i + 1]);
    }
    return out;
  }

  if (cmap) {
    if (cmap.codeByteWidth === 2 && rawBytes.length >= 2 && rawBytes.length % 2 === 0) {
      let out = '';
      for (let i = 0; i + 1 < rawBytes.length; i += 2) {
        const code = (rawBytes[i] << 8) | rawBytes[i + 1];
        out += cmap.twoByte.get(code) ?? cmap.singleByte.get(code) ?? String.fromCharCode(code);
      }
      return out;
    }
    let out = '';
    for (let i = 0; i < rawBytes.length; i++) {
      const code = rawBytes[i];
      out += cmap.singleByte.get(code) ?? String.fromCharCode(code);
    }
    return out;
  }

  return bytesToLatin1(rawBytes);
}

function decodeHexToken(hexRaw: string, cmap: ToUnicodeCMap | undefined): string {
  const clean = hexRaw.replace(/[^0-9a-fA-F]/g, '');
  if (!clean) return '';
  const padded = clean.length % 2 === 0 ? clean : `${clean}0`;
  const rawBytes = new Uint8Array(padded.length / 2);
  for (let i = 0; i < rawBytes.length; i++) {
    rawBytes[i] = Number.parseInt(padded.slice(i * 2, i * 2 + 2), 16);
  }
  return decodeBytesWithCMap(rawBytes, cmap);
}

type Matrix6 = [number, number, number, number, number, number];

function mulMatrix(a: Matrix6, b: Matrix6): Matrix6 {
  return [
    a[0] * b[0] + a[1] * b[2],
    a[0] * b[1] + a[1] * b[3],
    a[2] * b[0] + a[3] * b[2],
    a[2] * b[1] + a[3] * b[3],
    a[4] * b[0] + a[5] * b[2] + b[4],
    a[4] * b[1] + a[5] * b[3] + b[5],
  ];
}

interface TextSpan {
  x: number;
  y: number;
  text: string;
}

type PdfToken =
  | { kind: 'num'; val: number }
  | { kind: 'name'; val: string }
  | { kind: 'str'; val: string }
  | { kind: 'hex'; val: string }
  | { kind: 'array'; items: PdfToken[] }
  | { kind: 'op'; val: string };

function tokenizeContentStream(src: string): PdfToken[] {
  const tokens: PdfToken[] = [];
  let i = 0;
  const len = src.length;

  const readArray = (): PdfToken[] => {
    const items: PdfToken[] = [];
    while (i < len) {
      while (i < len && /[\s\0]/.test(src[i])) i++;
      if (i >= len) break;
      const ch = src[i];
      if (ch === ']') {
        i++;
        break;
      }
      if (ch === '%') {
        while (i < len && src[i] !== '\n' && src[i] !== '\r') i++;
        continue;
      }
      if (ch === '(') {
        items.push({ kind: 'str', val: readLiteral() });
        continue;
      }
      if (ch === '<' && src[i + 1] !== '<') {
        items.push({ kind: 'hex', val: readHex() });
        continue;
      }
      if (ch === '[') {
        i++;
        items.push({ kind: 'array', items: readArray() });
        continue;
      }
      const word = readWord();
      if (!word) {
        i++;
        continue;
      }
      const n = Number(word);
      if (/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(word) && Number.isFinite(n)) {
        items.push({ kind: 'num', val: n });
      } else {
        items.push({ kind: 'op', val: word });
      }
    }
    return items;
  };

  const readLiteral = (): string => {
    i++; // skip '('
    let depth = 1;
    let out = '';
    while (i < len && depth > 0) {
      const ch = src[i++];
      if (ch === '\\') {
        out += ch;
        if (i < len) out += src[i++];
        continue;
      }
      if (ch === '(') {
        depth++;
        out += ch;
      } else if (ch === ')') {
        depth--;
        if (depth > 0) out += ch;
      } else {
        out += ch;
      }
    }
    return out;
  };

  const readHex = (): string => {
    i++; // skip '<'
    const start = i;
    while (i < len && src[i] !== '>') i++;
    const val = src.slice(start, i);
    if (i < len && src[i] === '>') i++;
    return val;
  };

  const readWord = (): string => {
    const start = i;
    while (i < len && !/[\s\0<>\[\]()/%]/.test(src[i])) i++;
    return src.slice(start, i);
  };

  while (i < len) {
    while (i < len && /[\s\0]/.test(src[i])) i++;
    if (i >= len) break;
    const ch = src[i];
    if (ch === '%') {
      while (i < len && src[i] !== '\n' && src[i] !== '\r') i++;
      continue;
    }
    if (ch === '(') {
      tokens.push({ kind: 'str', val: readLiteral() });
      continue;
    }
    if (ch === '<') {
      if (src[i + 1] === '<') {
        i += 2;
        let depth = 1;
        while (i < len && depth > 0) {
          if (src[i] === '<' && src[i + 1] === '<') {
            depth++;
            i += 2;
          } else if (src[i] === '>' && src[i + 1] === '>') {
            depth--;
            i += 2;
          } else {
            i++;
          }
        }
      } else {
        tokens.push({ kind: 'hex', val: readHex() });
      }
      continue;
    }
    if (ch === '[') {
      i++;
      tokens.push({ kind: 'array', items: readArray() });
      continue;
    }
    if (ch === '/') {
      i++;
      tokens.push({ kind: 'name', val: readWord() });
      continue;
    }
    if (ch === ']' || ch === '>' || ch === ')') {
      i++;
      continue;
    }
    const word = readWord();
    if (!word) {
      i++;
      continue;
    }
    const n = Number(word);
    if (/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(word) && Number.isFinite(n)) {
      tokens.push({ kind: 'num', val: n });
    } else {
      tokens.push({ kind: 'op', val: word });
    }
  }

  return tokens;
}

function extractSpansFromStream(
  streamText: string,
  fonts: Map<string, ToUnicodeCMap>,
  xObjects: Map<string, PdfIndirectObj>,
  initialCtm: Matrix6,
  spans: TextSpan[],
  depth: number,
): void {
  if (depth > 4) return;
  const tokens = tokenizeContentStream(streamText);
  const operands: PdfToken[] = [];

  let ctm: Matrix6 = [...initialCtm];
  const stack: Array<{ ctm: Matrix6; fontName: string; fontSize: number; leading: number }> = [];
  let tm: Matrix6 = [1, 0, 0, 1, 0, 0];
  let tlm: Matrix6 = [1, 0, 0, 1, 0, 0];
  let fontName = '';
  let fontSize = 10;
  let leading = 0;

  const pushSpan = (text: string, advanceApprox?: number) => {
    const clean = text.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '').trim();
    if (!clean) return;
    const effective = mulMatrix(tm, ctm);
    spans.push({ x: effective[4], y: effective[5], text: clean });
    if (advanceApprox && advanceApprox > 0) {
      tm = mulMatrix([1, 0, 0, 1, advanceApprox, 0], tm);
    }
  };

  for (const tok of tokens) {
    if (tok.kind !== 'op') {
      operands.push(tok);
      continue;
    }

    const op = tok.val;
    if (op === 'q') {
      stack.push({ ctm: [...ctm], fontName, fontSize, leading });
    } else if (op === 'Q') {
      const saved = stack.pop();
      if (saved) {
        ctm = saved.ctm;
        fontName = saved.fontName;
        fontSize = saved.fontSize;
        leading = saved.leading;
      }
    } else if (op === 'cm' && operands.length >= 6) {
      const vals = operands.slice(-6);
      if (vals.every((v) => v.kind === 'num')) {
        const m: Matrix6 = [vals[0].val, vals[1].val, vals[2].val, vals[3].val, vals[4].val, vals[5].val];
        ctm = mulMatrix(m, ctm);
      }
    } else if (op === 'BT') {
      tm = [1, 0, 0, 1, 0, 0];
      tlm = [1, 0, 0, 1, 0, 0];
    } else if (op === 'Tf' && operands.length >= 2) {
      const fn = operands[operands.length - 2];
      const fs = operands[operands.length - 1];
      if (fn.kind === 'name') fontName = fn.val;
      if (fs.kind === 'num') fontSize = Math.abs(fs.val) || 10;
    } else if (op === 'TL' && operands.length >= 1) {
      const last = operands[operands.length - 1];
      if (last.kind === 'num') leading = last.val;
    } else if (op === 'Tm' && operands.length >= 6) {
      const vals = operands.slice(-6);
      if (vals.every((v) => v.kind === 'num')) {
        tm = [vals[0].val, vals[1].val, vals[2].val, vals[3].val, vals[4].val, vals[5].val];
        tlm = [...tm];
      }
    } else if ((op === 'Td' || op === 'TD') && operands.length >= 2) {
      const txTok = operands[operands.length - 2];
      const tyTok = operands[operands.length - 1];
      if (txTok.kind === 'num' && tyTok.kind === 'num') {
        if (op === 'TD') leading = -tyTok.val;
        tlm = mulMatrix([1, 0, 0, 1, txTok.val, tyTok.val], tlm);
        tm = [...tlm];
      }
    } else if (op === 'T*') {
      tlm = mulMatrix([1, 0, 0, 1, 0, -leading], tlm);
      tm = [...tlm];
    } else if ((op === 'Tj' || op === "'") && operands.length >= 1) {
      if (op === "'") {
        tlm = mulMatrix([1, 0, 0, 1, 0, -leading], tlm);
        tm = [...tlm];
      }
      const arg = operands[operands.length - 1];
      const cmap = fonts.get(fontName);
      if (arg.kind === 'str') {
        pushSpan(decodeBytesWithCMap(decodePdfLiteralBytes(arg.val), cmap));
      } else if (arg.kind === 'hex') {
        pushSpan(decodeHexToken(arg.val, cmap));
      }
    } else if (op === '"' && operands.length >= 3) {
      tlm = mulMatrix([1, 0, 0, 1, 0, -leading], tlm);
      tm = [...tlm];
      const arg = operands[operands.length - 1];
      const cmap = fonts.get(fontName);
      if (arg.kind === 'str') {
        pushSpan(decodeBytesWithCMap(decodePdfLiteralBytes(arg.val), cmap));
      } else if (arg.kind === 'hex') {
        pushSpan(decodeHexToken(arg.val, cmap));
      }
    } else if (op === 'TJ' && operands.length >= 1) {
      const arr = operands[operands.length - 1];
      if (arr.kind === 'array') {
        const cmap = fonts.get(fontName);
        let buf = '';
        for (const item of arr.items) {
          if (item.kind === 'str') {
            buf += decodeBytesWithCMap(decodePdfLiteralBytes(item.val), cmap);
          } else if (item.kind === 'hex') {
            buf += decodeHexToken(item.val, cmap);
          } else if (item.kind === 'num') {
            // Large negative kerning offset represents a word/column gap in PDF text arrays
            if (item.val < -160) {
              if (buf && !buf.endsWith(' ')) {
                buf += item.val < -600 ? '  ' : ' ';
              }
            }
          }
        }
        pushSpan(buf);
      }
    } else if (op === 'Do' && operands.length >= 1) {
      const nameTok = operands[operands.length - 1];
      if (nameTok.kind === 'name') {
        const form = xObjects.get(nameTok.val);
        if (form?.streamBytes) {
          const matMatch = /\/Matrix\s*\[\s*([^\]]+)\s*\]/.exec(form.dictRaw);
          let nextCtm: Matrix6 = [...ctm];
          if (matMatch) {
            const nums = matMatch[1].trim().split(/\s+/).map(Number);
            if (nums.length === 6 && nums.every(Number.isFinite)) {
              nextCtm = mulMatrix(nums as Matrix6, ctm);
            }
          }
          extractSpansFromStream(
            bytesToLatin1(form.streamBytes),
            fonts,
            xObjects,
            nextCtm,
            spans,
            depth + 1,
          );
        }
      }
    }

    operands.length = 0;
  }
}

interface VisualLine {
  y: number;
  minX: number;
  codeX: number | null;
  text: string;
}

function groupPageSpansIntoLines(spans: TextSpan[]): VisualLine[] {
  if (spans.length === 0) return [];
  const sorted = [...spans].sort((a, b) => b.y - a.y || a.x - b.x);
  const bands: Array<{ y: number; items: TextSpan[] }> = [];

  for (const sp of sorted) {
    const existing = bands.find((b) => Math.abs(b.y - sp.y) <= 4.0);
    if (existing) {
      existing.items.push(sp);
    } else {
      bands.push({ y: sp.y, items: [sp] });
    }
  }

  const lines: VisualLine[] = [];
  for (const band of bands) {
    band.items.sort((a, b) => a.x - b.x);
    let text = '';
    let prevX: number | null = null;
    let codeX: number | null = null;
    for (const item of band.items) {
      if (prevX !== null) {
        text += item.x - prevX > 18 ? '  ' : ' ';
      }
      if (codeX === null && /^[A-Z]{2,5}(?:-[A-Z])?\s*\d{3}[A-Z]?$/i.test(item.text.trim())) {
        codeX = item.x;
      }
      text += item.text;
      prevX = item.x + item.text.length * 4;
    }
    const cleanText = text.replace(/\s+/g, ' ').trim();
    if (!cleanText) continue;
    lines.push({
      y: band.y,
      minX: band.items[0].x,
      codeX,
      text: cleanText,
    });
  }

  // Wrapped-title association: merge right-hand grade/credit tokens on an adjacent band (|dy| <= 10pt)
  // when a course row lacks trailing numbers and the adjacent band has no course code.
  const usedMergedIdx = new Set<number>();
  const merged: VisualLine[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (usedMergedIdx.has(i)) continue;
    const line = lines[i];
    const hasCourseCode = COURSE_CODE_START_RE.test(line.text);
    const hasTrailingNum = /\d+(?:[.,]\d+)?\s*$/.test(line.text);
    if (hasCourseCode && !hasTrailingNum) {
      const codeAnchor = line.codeX ?? line.minX;
      for (const offset of [-1, 1]) {
        const j = i + offset;
        if (j < 0 || j >= lines.length || usedMergedIdx.has(j)) continue;
        const neighbor = lines[j];
        if (
          Math.abs(neighbor.y - line.y) <= 10 &&
          !COURSE_CODE_START_RE.test(neighbor.text) &&
          neighbor.minX > codeAnchor + 100 &&
          /\d+(?:[.,]\d+)?/.test(neighbor.text)
        ) {
          usedMergedIdx.add(j);
          merged.push({ ...line, text: `${line.text} ${neighbor.text}`.trim() });
          break;
        }
      }
      if (!merged.some((m) => m.y === line.y && m.minX === line.minX)) {
        merged.push(line);
      }
      continue;
    }
    merged.push(line);
  }

  return merged;
}

function parseRowFromLine(lineText: string): ParsedPdfTranscriptRow | null {
  const headMatch = COURSE_CODE_START_RE.exec(lineText);
  if (!headMatch) return null;

  const termTag = (headMatch[1] ?? '').trim();
  const code = normalizeCourseCode(headMatch[2]);
  if (!code) return null;

  const rest = lineText.slice(headMatch[0].length).trim();
  if (!rest) return null;

  const tokens = rest.split(/\s+/).filter(Boolean);
  if (tokens.length < 2) return null;

  // Walk trailing tokens right-to-left: [qualityPoints] [earnedCredits] [attemptedCredits] [letterGrade]
  const trailingNums: number[] = [];
  let idx = tokens.length - 1;
  while (idx >= 0 && trailingNums.length < 3) {
    const n = parsePdfNum(tokens[idx]);
    if (n === null) break;
    trailingNums.unshift(n);
    idx -= 1;
  }

  const maybeLetterRaw = idx >= 0 ? tokens[idx].toUpperCase() : '';
  const hasLetter = ALL_VALID_LETTERS.has(maybeLetterRaw);
  const letterGrade = hasLetter ? maybeLetterRaw : '';
  if (hasLetter) idx -= 1;

  const rawTitle = tokens.slice(0, idx + 1).join(' ').trim();
  if (!rawTitle && !hasLetter && trailingNums.length === 0) return null;

  let attemptedCredits: number | null = null;
  let earnedCredits: number | null = null;
  let qualityPoints: number | null = null;

  if (trailingNums.length === 3) {
    [attemptedCredits, earnedCredits, qualityPoints] = trailingNums;
  } else if (trailingNums.length === 2) {
    attemptedCredits = trailingNums[0];
    qualityPoints = trailingNums[1];
    if (letterGrade === 'F' || letterGrade === 'NP') {
      earnedCredits = 0;
    }
  } else if (trailingNums.length === 1) {
    attemptedCredits = trailingNums[0];
  }

  if (hasLetter) {
    const isIncomplete = letterGrade === 'I' || letterGrade === 'IP';
    const mapped4 =
      letterGrade in EIU_LETTER_TO_4
        ? EIU_LETTER_TO_4[letterGrade]
        : qualityPoints !== null && attemptedCredits && attemptedCredits > 0
          ? Math.round((qualityPoints / attemptedCredits) * 100) / 100
          : null;
    return {
      termTag,
      code,
      rawTitle,
      letterGrade,
      attemptedCredits,
      earnedCredits,
      qualityPoints,
      grade4: mapped4,
      isGraded: !isIncomplete,
    };
  }

  return {
    termTag,
    code,
    rawTitle,
    letterGrade: '',
    attemptedCredits,
    earnedCredits,
    qualityPoints,
    grade4: null,
    isGraded: false,
  };
}

/**
 * Pure TypeScript parser for EIU AAO's `/api/srm/w-inbangdiemqtmd` printed transcript PDF.
 * Handles `/FlateDecode` streams, `/ObjStm`, Form XObjects, literal/hex strings, `TJ` kerning,
 * `/ToUnicode` CMaps, and per-page coordinate isolation with bounded streaming inflation.
 */
export function parsePrintedTranscriptPdf(pdfBytes: Uint8Array): ParsedPdfTranscriptRow[] {
  if (!pdfBytes || pdfBytes.length < 5 || pdfBytes.length > MAX_PDF_BYTES) {
    return [];
  }
  const hasMagic =
    pdfBytes[0] === 0x25 &&
    pdfBytes[1] === 0x50 &&
    pdfBytes[2] === 0x44 &&
    pdfBytes[3] === 0x46 &&
    pdfBytes[4] === 0x2d;
  if (!hasMagic) {
    return [];
  }

  const objects = parsePdfObjects(pdfBytes);
  const pageObjs = [...objects.values()]
    .filter(
      (obj) => /\/Type\s*\/Page\b(?!s)/.test(obj.dictRaw) && !/\/Type\s*\/Pages\b/.test(obj.dictRaw),
    )
    .sort((a, b) => a.objNum - b.objNum);

  const rows: ParsedPdfTranscriptRow[] = [];

  for (const page of pageObjs) {
    const { fonts, xObjects } = resolvePageResources(page, objects);
    const contentRefs = getContentRefs(page.dictRaw);
    const pageSpans: TextSpan[] = [];
    for (const ref of contentRefs) {
      const contentObj = objects.get(ref);
      if (!contentObj?.streamBytes) continue;
      extractSpansFromStream(
        bytesToLatin1(contentObj.streamBytes),
        fonts,
        xObjects,
        [1, 0, 0, 1, 0, 0],
        pageSpans,
        0,
      );
    }

    const lines = groupPageSpansIntoLines(pageSpans);
    for (const line of lines) {
      const parsed = parseRowFromLine(line.text);
      if (parsed) {
        rows.push(parsed);
      }
    }
  }

  return rows;
}
