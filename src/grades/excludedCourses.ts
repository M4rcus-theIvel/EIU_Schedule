import { normalizeCourseCode } from '../registration/builtInAuditPresets.ts';
import type { EiuGradesData } from '../registration/types.ts';

const EXCLUDED_ACTIVITY_CODE_RE =
  /^(?:MET[\s\-_/]*100[A-Z]?|(?:ORI|FEXP|METH)(?:$|[\s\-_/]|\d).*)$/;

function parseSingleNullableNumber(val: unknown): number | null {
  if (val === null || val === undefined) return null;
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : null;
  }
  const s = String(val).trim();
  if (!s || s === '-' || s === '—' || s === '--' || s.toLowerCase() === 'n/a') {
    return null;
  }
  const num = Number(s.replace(',', '.'));
  return Number.isFinite(num) ? num : null;
}

/**
 * Parses primary credit count, falling back only when primary parses to null
 * (handles placeholder strings like "", "-", "--" without discarding valid 0).
 */
export function parseNullableCredits(primary: unknown, fallback?: unknown): number | null {
  const p = parseSingleNullableNumber(primary);
  return p !== null ? p : parseSingleNullableNumber(fallback);
}

export function isExcludedActivityCourseCode(rawCode: string): boolean {
  const norm = normalizeCourseCode(String(rawCode ?? '').trim());
  if (!norm) return false;
  return EXCLUDED_ACTIVITY_CODE_RE.test(norm);
}

export function isExcludedTranscriptCourse(params: {
  code: string;
  altCode?: string;
  credits: number | null | undefined;
}): boolean {
  if (isExcludedActivityCourseCode(params.code)) return true;
  if (params.altCode && isExcludedActivityCourseCode(params.altCode)) return true;
  if (typeof params.credits === 'number' && Number.isFinite(params.credits) && params.credits <= 0) {
    return true;
  }
  return false;
}

/**
 * Collects excluded transcript course keys and codes while subtracting every key
 * and code belonging to kept (> 0 TC, non-safeguard) courses so stale Bell history
 * entries can be hidden without colliding with kept same-code courses.
 */
export function collectExcludedTranscriptKeys(grades: EiuGradesData | null): {
  courseKeys: Set<string>;
  onlyExcludedCodes: Set<string>;
} {
  const keptCourseKeys = new Set<string>();
  const excludedCourseKeys = new Set<string>();
  const keptCodes = new Set<string>();
  const excludedCodes = new Set<string>();

  for (const sem of grades?.ds_diem_hocky ?? []) {
    const semesterCode = String(sem.hoc_ky ?? '').trim();
    const rawItems = sem.ds_diem_mon_hoc ?? [];

    const keptCodeCounts = new Map<string, number>();
    for (const item of rawItems) {
      const code = normalizeCourseCode(String(item.ma_mon ?? item.ma_mon_hoc ?? '').trim());
      if (!code) continue;
      const altCode = normalizeCourseCode(String(item.ma_mon_tt ?? '').trim());
      const rawCredits = parseNullableCredits(item.so_tin_chi, item.so_tin_chi_tt);
      if (isExcludedTranscriptCourse({ code, altCode, credits: rawCredits })) continue;
      keptCodeCounts.set(code, (keptCodeCounts.get(code) ?? 0) + 1);
    }

    for (let idx = 0; idx < rawItems.length; idx++) {
      const item = rawItems[idx];
      const code = normalizeCourseCode(String(item.ma_mon ?? item.ma_mon_hoc ?? '').trim());
      if (!code) continue;
      const altCode = normalizeCourseCode(String(item.ma_mon_tt ?? '').trim());
      const group = String(item.nhom_to ?? '').trim();
      const rawCredits = parseNullableCredits(item.so_tin_chi, item.so_tin_chi_tt);

      if (isExcludedTranscriptCourse({ code, altCode, credits: rawCredits })) {
        excludedCodes.add(code);
        excludedCourseKeys.add(`${semesterCode}::${code}`);
        excludedCourseKeys.add(`${semesterCode}::${code}::${group || idx}`);
      } else {
        keptCodes.add(code);
        const count = keptCodeCounts.get(code) ?? 1;
        const key =
          count > 1
            ? `${semesterCode}::${code}::${group || idx}`
            : `${semesterCode}::${code}`;
        keptCourseKeys.add(key);
      }
    }
  }

  for (const k of keptCourseKeys) {
    excludedCourseKeys.delete(k);
  }

  const onlyExcludedCodes = new Set<string>();
  for (const code of excludedCodes) {
    if (!keptCodes.has(code)) {
      onlyExcludedCodes.add(code);
    }
  }

  return { courseKeys: excludedCourseKeys, onlyExcludedCodes };
}
