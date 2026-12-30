import {
  BUILT_IN_AUDIT_PRESETS,
  getBuiltInAuditProgram,
  getEquivalentCourseCodes,
  normalizeCourseCode,
} from '../registration/builtInAuditPresets.ts';
import type {
  EiuCtdtData,
  OpenOfferingsSnapshot,
  SavedCustomAuditTemplate,
} from '../registration/types.ts';
import { isExcludedTranscriptCourse, parseNullableCredits } from './excludedCourses.ts';
import type { NormalizedTranscript } from './types.ts';

export type CatalogCourseStudentStatus =
  | 'not_taken'
  | 'failed'
  | 'studying'
  | 'waiting'
  | 'passed';

export interface CatalogCourseOption {
  code: string;
  name: string;
  credits: number;
  source: 'ctdt' | 'custom_audit' | 'offerings' | 'preset';
  studentStatus: CatalogCourseStudentStatus;
}

const STATUS_PRIORITY: Record<CatalogCourseStudentStatus, number> = {
  not_taken: 0,
  failed: 1,
  waiting: 2,
  studying: 3,
  passed: 4,
};

const SORT_PRIORITY: Record<CatalogCourseStudentStatus, number> = {
  not_taken: 0,
  failed: 1,
  studying: 2,
  waiting: 3,
  passed: 4,
};

function foldSearchText(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/đ/g, 'd')
    .trim();
}

function foldCompactCode(raw: string): string {
  return foldSearchText(raw).replace(/[\s\-_/]+/g, '');
}

function buildStatusLookup(
  transcript: NormalizedTranscript | null | undefined,
): Map<string, CatalogCourseStudentStatus> {
  const map = new Map<string, CatalogCourseStudentStatus>();
  if (!transcript) return map;

  const setIfHigher = (code: string, next: CatalogCourseStudentStatus) => {
    const prev = map.get(code) ?? 'not_taken';
    if (STATUS_PRIORITY[next] > STATUS_PRIORITY[prev]) {
      map.set(code, next);
    }
  };

  for (const sem of transcript.semesters) {
    for (const c of sem.courses) {
      let mapped: CatalogCourseStudentStatus = 'not_taken';
      if (c.status === 'passed' || c.status === 'exempt_pass') mapped = 'passed';
      else if (c.status === 'studying') mapped = 'studying';
      else if (c.status === 'waiting') mapped = 'waiting';
      else if (c.status === 'failed') mapped = 'failed';
      else continue;

      const equiv = new Set(getEquivalentCourseCodes(c.code));
      if (c.altCode) {
        for (const alt of getEquivalentCourseCodes(c.altCode)) equiv.add(alt);
      }
      for (const code of equiv) {
        setIfHigher(code, mapped);
      }
    }
  }

  return map;
}

export function buildCourseCatalog(params: {
  ctdt?: EiuCtdtData | null;
  customTemplates?: SavedCustomAuditTemplate[];
  offerings?: OpenOfferingsSnapshot | null;
  transcript?: NormalizedTranscript | null;
}): CatalogCourseOption[] {
  const { ctdt = null, customTemplates = [], offerings = null, transcript = null } = params;
  const byCode = new Map<string, Omit<CatalogCourseOption, 'studentStatus'>>();
  const statusByCode = buildStatusLookup(transcript);

  const addEntry = (
    rawCode: string,
    rawName: string,
    rawCredits: unknown,
    source: CatalogCourseOption['source'],
  ) => {
    const code = normalizeCourseCode(rawCode);
    if (!code) return;
    const credits = parseNullableCredits(rawCredits);
    if (credits === null || credits <= 0) return;
    if (isExcludedTranscriptCourse({ code, credits })) return;
    if (byCode.has(code)) return;
    const name = rawName.replace(/\s*\*\s*$/, '').trim() || code;
    byCode.set(code, { code, name, credits, source });
  };

  // 1. Student's own AAO CTĐT (including dual-major `ds_CTDT_hocky_n2`)
  if (ctdt) {
    const semLists = [...(ctdt.ds_CTDT_hocky ?? []), ...(ctdt.ds_CTDT_hocky_n2 ?? [])];
    for (const sem of semLists) {
      for (const item of sem.ds_CTDT_mon_hoc ?? []) {
        addEntry(
          String(item.ma_mon ?? ''),
          String(item.ten_mon ?? item.ten_mon_eg ?? ''),
          item.so_tin_chi ?? item.so_tin_chi_hp,
          'ctdt',
        );
      }
    }
  }

  // 2. Imported / custom Audit templates
  for (const tpl of customTemplates) {
    for (const block of tpl.program?.blocks ?? []) {
      for (const row of block.courses ?? []) {
        addEntry(row.code, row.name, row.credits, 'custom_audit');
      }
    }
  }

  // 3. Cached live open offerings
  for (const sec of offerings?.sections ?? []) {
    addEntry(
      sec.normalizedCode || sec.subjectCode,
      sec.subjectName,
      sec.credits,
      'offerings',
    );
  }

  // 4. Built-in EIU Audit presets (descriptors -> getBuiltInAuditProgram)
  for (const preset of BUILT_IN_AUDIT_PRESETS) {
    const program = getBuiltInAuditProgram(preset.id);
    if (!program) continue;
    for (const block of program.blocks) {
      for (const row of block.courses) {
        addEntry(row.code, row.name, row.credits, 'preset');
      }
    }
  }

  const out: CatalogCourseOption[] = [];
  for (const entry of byCode.values()) {
    let studentStatus: CatalogCourseStudentStatus = 'not_taken';
    for (const cand of getEquivalentCourseCodes(entry.code)) {
      const hit = statusByCode.get(cand);
      if (hit && STATUS_PRIORITY[hit] > STATUS_PRIORITY[studentStatus]) {
        studentStatus = hit;
      }
    }
    out.push({ ...entry, studentStatus });
  }

  out.sort((a, b) => {
    const pa = SORT_PRIORITY[a.studentStatus];
    const pb = SORT_PRIORITY[b.studentStatus];
    if (pa !== pb) return pa - pb;
    return a.code.localeCompare(b.code);
  });

  return out;
}

export function searchCourseCatalog(
  catalog: CatalogCourseOption[],
  rawQuery: string,
  limit = 12,
): CatalogCourseOption[] {
  const safeLimit = Math.max(1, limit);
  const queryFolded = foldSearchText(rawQuery);
  if (!queryFolded) {
    const suggested = catalog.filter(
      (c) => c.studentStatus === 'not_taken' || c.studentStatus === 'failed',
    );
    return (suggested.length > 0 ? suggested : catalog).slice(0, safeLimit);
  }

  const queryCompact = foldCompactCode(rawQuery);
  const scored: Array<{ item: CatalogCourseOption; rank: number }> = [];

  for (const item of catalog) {
    const codeCompact = foldCompactCode(item.code);
    const codeFolded = foldSearchText(item.code);
    const nameFolded = foldSearchText(item.name);

    let rank = -1;
    if (codeCompact === queryCompact) rank = 0;
    else if (queryCompact && codeCompact.startsWith(queryCompact)) rank = 1;
    else if (codeFolded.includes(queryFolded) || (queryCompact && codeCompact.includes(queryCompact))) rank = 2;
    else if (nameFolded.startsWith(queryFolded)) rank = 3;
    else if (nameFolded.includes(queryFolded)) rank = 4;

    if (rank >= 0) {
      scored.push({ item, rank });
    }
  }

  scored.sort((a, b) => {
    if (a.rank !== b.rank) return a.rank - b.rank;
    const pa = SORT_PRIORITY[a.item.studentStatus];
    const pb = SORT_PRIORITY[b.item.studentStatus];
    if (pa !== pb) return pa - pb;
    return a.item.code.localeCompare(b.item.code);
  });

  return scored.slice(0, safeLimit).map((s) => s.item);
}
