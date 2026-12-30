import {
  getEquivalentCourseCodes,
  normalizeCourseCode,
} from '../registration/builtInAuditPresets.ts';
import type { EiuGradeCourseItem, EiuGradesData } from '../registration/types.ts';
import { isExcludedTranscriptCourse, parseNullableCredits } from './excludedCourses.ts';
import type { ParsedPdfTranscriptRow } from './pdfTranscriptParser.ts';
import type {
  DeducedHiddenGradeHint,
  EarlyPdfGradeEntry,
  EiuLetterGrade,
  NormalizedTranscriptSemester,
} from './types.ts';

const NON_GPA_LETTERS = new Set(['P', 'NP', 'W', 'I', 'IP']);

const EIU_4_TO_LETTER: ReadonlyArray<{ letter: EiuLetterGrade; grade4: number }> = [
  { letter: 'A', grade4: 4.0 },
  { letter: 'A-', grade4: 3.7 },
  { letter: 'B+', grade4: 3.3 },
  { letter: 'B', grade4: 3.0 },
  { letter: 'B-', grade4: 2.7 },
  { letter: 'C+', grade4: 2.3 },
  { letter: 'C', grade4: 2.0 },
  { letter: 'C-', grade4: 1.7 },
  { letter: 'D+', grade4: 1.3 },
  { letter: 'D', grade4: 1.0 },
  { letter: 'D-', grade4: 0.7 },
  { letter: 'F', grade4: 0.0 },
];

const LETTER_TO_4_MAP = new Map<string, number>(
  EIU_4_TO_LETTER.map((e) => [e.letter, e.grade4]),
);

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function parseNum(val: unknown): number | null {
  if (val === null || val === undefined) return null;
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  const s = String(val).trim();
  if (!s || s === '-' || s === '—' || s === '--' || s.toLowerCase() === 'n/a') return null;
  const n = Number(s.replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

function nearestEiuLetter(grade4: number | null): EiuLetterGrade | null {
  if (grade4 === null || !Number.isFinite(grade4) || grade4 < 0 || grade4 > 4.08) {
    return null;
  }
  let best: { letter: EiuLetterGrade; dist: number } | null = null;
  for (const entry of EIU_4_TO_LETTER) {
    const dist = Math.abs(entry.grade4 - grade4);
    if (dist <= 0.08 && (!best || dist < best.dist)) {
      best = { letter: entry.letter, dist };
    }
  }
  return best?.letter ?? null;
}

interface RawCourseLite {
  courseKey: string;
  code: string;
  altCode: string;
  credits: number;
  grade10: number | null;
  grade4: number | null;
  letterUpper: string;
  ketQuaNum: number | null;
  excludeFromGpa: boolean;
  hasOfficialFinal: boolean;
  isPassed: boolean;
  isFailed: boolean;
  isWaiting: boolean;
  isGpaCounted: boolean;
}

interface RawSemesterLite {
  semesterCode: string;
  semesterName: string;
  termGpa4: number | null;
  termEarnedCredits: number | null;
  cumGpa4: number | null;
  cumEarnedCredits: number | null;
  courses: RawCourseLite[];
}

function buildRawSemesters(data: EiuGradesData | null): RawSemesterLite[] {
  if (!data?.ds_diem_hocky) return [];
  const out: RawSemesterLite[] = [];

  for (const sem of data.ds_diem_hocky) {
    const semesterCode = String(sem.hoc_ky ?? '').trim();
    const semesterName = String(sem.ten_hoc_ky ?? '').trim() || `HK ${semesterCode}`;
    const rawItems: EiuGradeCourseItem[] = sem.ds_diem_mon_hoc ?? [];

    const codeCounts = new Map<string, number>();
    for (const item of rawItems) {
      const code = normalizeCourseCode(String(item.ma_mon ?? item.ma_mon_hoc ?? '').trim());
      if (!code) continue;
      const altCode = normalizeCourseCode(String(item.ma_mon_tt ?? '').trim());
      const rawCredits = parseNullableCredits(item.so_tin_chi, item.so_tin_chi_tt);
      if (isExcludedTranscriptCourse({ code, altCode, credits: rawCredits })) continue;
      codeCounts.set(code, (codeCounts.get(code) ?? 0) + 1);
    }

    const courses: RawCourseLite[] = [];
    // Preserve original `idx` across rawItems so multi-occurrence empty-group keys match normalizeTranscript
    for (let idx = 0; idx < rawItems.length; idx++) {
      const item = rawItems[idx];
      const code = normalizeCourseCode(String(item.ma_mon ?? item.ma_mon_hoc ?? '').trim());
      if (!code) continue;
      const altCode = normalizeCourseCode(String(item.ma_mon_tt ?? '').trim());
      const rawCredits = parseNullableCredits(item.so_tin_chi, item.so_tin_chi_tt);
      if (isExcludedTranscriptCourse({ code, altCode, credits: rawCredits })) continue;
      const group = String(item.nhom_to ?? '').trim();
      const credits = rawCredits ?? 0;
      const grade10 = parseNum(item.diem_tk);
      const grade4 = parseNum(item.diem_tk_so);
      const letterUpper = String(item.diem_tk_chu ?? '').trim().toUpperCase();
      const ketQuaNum = parseNum(item.ket_qua);
      const excludeFromGpa = parseNum(item.khong_tinh_diem_tbtl) === 1;

      const hasOfficialFinal =
        grade10 !== null ||
        grade4 !== null ||
        (letterUpper !== '' && letterUpper !== 'I' && letterUpper !== 'IP');

      let isPassed = false;
      let isFailed = false;
      let isWaiting = false;

      if (letterUpper === 'W') {
        // withdrawn
      } else if (letterUpper === 'I' || letterUpper === 'IP') {
        isWaiting = true;
      } else if (ketQuaNum === 1 || letterUpper === 'P') {
        isPassed = true;
      } else if (ketQuaNum === 0 || letterUpper === 'NP' || letterUpper === 'F') {
        isFailed = true;
      } else if (LETTER_TO_4_MAP.has(letterUpper) && letterUpper !== 'F') {
        isPassed = true;
      } else if (grade10 !== null) {
        const norm10 = grade10 > 10.0001 ? grade10 / 10 : grade10;
        if (norm10 >= 5.0) isPassed = true;
        else isFailed = true;
      } else {
        isWaiting = true;
      }

      const isGpaCounted =
        !excludeFromGpa &&
        !NON_GPA_LETTERS.has(letterUpper) &&
        credits > 0 &&
        (isPassed || isFailed);

      const courseKey =
        (codeCounts.get(code) ?? 1) > 1
          ? `${semesterCode}::${code}::${group || idx}`
          : `${semesterCode}::${code}`;

      courses.push({
        courseKey,
        code,
        altCode,
        credits,
        grade10,
        grade4: grade4 ?? (letterUpper in Object.fromEntries(LETTER_TO_4_MAP) ? LETTER_TO_4_MAP.get(letterUpper) ?? null : null),
        letterUpper,
        ketQuaNum,
        excludeFromGpa,
        hasOfficialFinal,
        isPassed,
        isFailed,
        isWaiting,
        isGpaCounted,
      });
    }

    if (courses.length === 0) continue;

    out.push({
      semesterCode,
      semesterName,
      termGpa4: parseNum(sem.dtb_hk_he4),
      termEarnedCredits: parseNum(sem.so_tin_chi_dat_hk),
      cumGpa4: parseNum(sem.dtb_tich_luy_he_4),
      cumEarnedCredits: parseNum(sem.so_tin_chi_dat_tich_luy),
      courses,
    });
  }

  return out;
}

/**
 * Retains prior extracted early grades only for courses that still exist in
 * `currentData` and still lack an official final grade.
 */
export function pruneCarryForwardEarlyGrades(
  prevEarly: Record<string, EarlyPdfGradeEntry> | undefined,
  currentData: EiuGradesData,
): Record<string, EarlyPdfGradeEntry> {
  if (!prevEarly) return {};
  const stillUngradedKeys = new Set<string>();
  for (const sem of buildRawSemesters(currentData)) {
    for (const c of sem.courses) {
      if (!c.hasOfficialFinal) {
        stillUngradedKeys.add(c.courseKey);
      }
    }
  }
  const out: Record<string, EarlyPdfGradeEntry> = {};
  for (const [k, entry] of Object.entries(prevEarly)) {
    if (stillUngradedKeys.has(k) && entry && entry.letterGrade) {
      out[k] = entry;
    }
  }
  return out;
}

export interface HiddenGradeAnalysis {
  needsPdfFetch: boolean;
  triggerSig: string;
  mismatchedSemesterCodes: string[];
}

function visibleGradedFingerprint(sem: RawSemesterLite): string {
  return sem.courses
    .filter((c) => c.hasOfficialFinal)
    .map((c) => `${c.code}:${c.grade4 ?? 'n'}:${c.letterUpper}:${c.isPassed ? 1 : c.isFailed ? 0 : 'x'}`)
    .sort()
    .join(',');
}

/**
 * Checks whether any semester shows a discrepancy or inter-sync shift in GPA / earned
 * credits relative to officially visible course rows on `/api/srm/w-locdsdiemsinhvien`.
 */
export function analyzeHiddenGradeDiscrepancies(
  currentData: EiuGradesData,
  previousData: EiuGradesData | null,
  _activeEarlyGrades?: Record<string, EarlyPdfGradeEntry> | null,
): HiddenGradeAnalysis {
  const curSems = buildRawSemesters(currentData);
  const prevMap = new Map(buildRawSemesters(previousData).map((s) => [s.semesterCode, s]));

  const sigParts: string[] = [];
  const mismatchedSemesterCodes: string[] = [];

  for (const sem of curSems) {
    const waitingCourses = sem.courses.filter((c) => !c.hasOfficialFinal && c.isWaiting && c.credits > 0);
    if (waitingCourses.length === 0) continue;

    let visibleEarnedCredits = 0;
    let passedGpaCredits = 0;
    let passedQP4 = 0;
    let attemptedGpaCredits = 0;
    let attemptedQP4 = 0;

    for (const c of sem.courses) {
      if (!c.hasOfficialFinal) continue;
      if (c.isPassed) visibleEarnedCredits += c.credits;
      if (c.isGpaCounted) {
        const g4 = c.grade4 ?? (c.isFailed ? 0 : null);
        if (g4 !== null) {
          attemptedGpaCredits += c.credits;
          attemptedQP4 += g4 * c.credits;
          if (c.isPassed) {
            passedGpaCredits += c.credits;
            passedQP4 += g4 * c.credits;
          }
        }
      }
    }

    const creditMismatch =
      sem.termEarnedCredits !== null && sem.termEarnedCredits > visibleEarnedCredits + 0.01;

    let gpaMismatch = false;
    if (sem.termGpa4 !== null) {
      if (passedGpaCredits === 0 && attemptedGpaCredits === 0) {
        gpaMismatch = true;
      } else {
        const passedOk =
          passedGpaCredits > 0 &&
          Math.abs(round2(passedQP4 / passedGpaCredits) - sem.termGpa4) < 0.02;
        const attemptedOk =
          attemptedGpaCredits > 0 &&
          Math.abs(round2(attemptedQP4 / attemptedGpaCredits) - sem.termGpa4) < 0.02;
        gpaMismatch = !passedOk && !attemptedOk;
      }
    }

    let interSyncShift = false;
    const prevSem = prevMap.get(sem.semesterCode);
    if (prevSem) {
      const summaryChanged =
        prevSem.termGpa4 !== sem.termGpa4 ||
        prevSem.termEarnedCredits !== sem.termEarnedCredits ||
        prevSem.cumGpa4 !== sem.cumGpa4 ||
        prevSem.cumEarnedCredits !== sem.cumEarnedCredits;
      if (summaryChanged && visibleGradedFingerprint(prevSem) === visibleGradedFingerprint(sem)) {
        interSyncShift = true;
      }
    }

    if (creditMismatch || gpaMismatch || interSyncShift) {
      mismatchedSemesterCodes.push(sem.semesterCode);
      sigParts.push(
        `${sem.semesterCode}:${sem.termGpa4 ?? 'n'}:${sem.termEarnedCredits ?? 'n'}:${sem.cumGpa4 ?? 'n'}:${sem.cumEarnedCredits ?? 'n'}`,
      );
    }
  }

  sigParts.sort();
  return {
    needsPdfFetch: mismatchedSemesterCodes.length > 0,
    triggerSig: sigParts.join('|'),
    mismatchedSemesterCodes,
  };
}

/**
 * Computes the remaining algebraic GPA×TC deduction hint for a semester AFTER any
 * extracted `earlyGrades` have already been overlaid onto `sem.courses`.
 */
export function computeRemainingSemesterHint(
  sem: NormalizedTranscriptSemester,
): DeducedHiddenGradeHint | null {
  const waitingCourses = sem.courses.filter(
    (c) =>
      (c.status === 'waiting' || c.status === 'studying') &&
      !c.hasFinalGrade &&
      c.credits > 0 &&
      !NON_GPA_LETTERS.has(c.letterGrade.trim().toUpperCase()),
  );
  if (waitingCourses.length === 0) return null;

  let effEarned = 0;
  let passedGpaCredits = 0;
  let passedQP4 = 0;
  let attemptedGpaCredits = 0;
  let attemptedQP4 = 0;

  for (const c of sem.courses) {
    if (c.status === 'passed' || c.status === 'exempt_pass') {
      effEarned += c.credits;
    }
    const letterUpper = c.letterGrade.trim().toUpperCase();
    const isGpa =
      !c.excludeFromGpa &&
      !NON_GPA_LETTERS.has(letterUpper) &&
      c.credits > 0 &&
      (c.status === 'passed' || c.status === 'failed');
    if (isGpa) {
      const g4 =
        c.grade4 ??
        LETTER_TO_4_MAP.get(letterUpper) ??
        (c.status === 'failed' ? 0 : null);
      if (g4 !== null) {
        attemptedGpaCredits += c.credits;
        attemptedQP4 += g4 * c.credits;
        if (c.status === 'passed') {
          passedGpaCredits += c.credits;
          passedQP4 += g4 * c.credits;
        }
      }
    }
  }

  const candidateCodes = waitingCourses
    .filter((c) => !c.excludeFromGpa)
    .map((c) => c.code);
  const hiddenCredits =
    sem.termEarnedCredits !== null ? round2(sem.termEarnedCredits - effEarned) : 0;

  if (hiddenCredits > 0.01) {
    let impliedGrade4: number | null = null;
    if (sem.termGpa4 !== null) {
      const totalCr = passedGpaCredits + hiddenCredits;
      if (totalCr > 0) {
        const rawG4 = (sem.termGpa4 * totalCr - passedQP4) / hiddenCredits;
        if (Number.isFinite(rawG4) && rawG4 >= -0.05 && rawG4 <= 4.15) {
          impliedGrade4 = round2(Math.max(0, Math.min(4, rawG4)));
        }
      }
    }
    const impliedLetter = nearestEiuLetter(impliedGrade4);
    const gradeDesc =
      impliedGrade4 !== null
        ? impliedLetter
          ? `~${impliedLetter} (${impliedGrade4.toFixed(2)})`
          : `~${impliedGrade4.toFixed(2)}/4`
        : 'chưa đủ dữ liệu suy luận điểm';
    const candidatesText =
      candidateCodes.length === 1
        ? `môn ${candidateCodes[0]}`
        : candidateCodes.length > 1
          ? `nhóm ${candidateCodes.join(', ')}`
          : 'các môn đang đợi điểm';

    return {
      hiddenCredits,
      impliedGrade4,
      impliedLetter,
      candidateCodes,
      message: `Phát hiện ${hiddenCredits} TC đã vào tổng kết kỳ (${gradeDesc}) thuộc ${candidatesText}.`,
    };
  }

  // Guard hiddenCredits <= 0 (never divide by zero): surface GPA-only divergence hint if present
  if (sem.termGpa4 !== null) {
    const passedOk =
      passedGpaCredits > 0 &&
      Math.abs(round2(passedQP4 / passedGpaCredits) - sem.termGpa4) < 0.02;
    const attemptedOk =
      attemptedGpaCredits > 0 &&
      Math.abs(round2(attemptedQP4 / attemptedGpaCredits) - sem.termGpa4) < 0.02;
    if ((passedGpaCredits > 0 || attemptedGpaCredits > 0) && !passedOk && !attemptedOk) {
      return {
        hiddenCredits: 0,
        impliedGrade4: null,
        impliedLetter: null,
        candidateCodes,
        message: 'GPA học kỳ đã biến động so với các môn đang hiển thị — có thể có điểm mới chưa mở khóa chi tiết.',
      };
    }
  }

  return null;
}

function pdfMatchesCode(rowCode: string, course: RawCourseLite): boolean {
  const eq = new Set(getEquivalentCourseCodes(course.code));
  if (course.altCode) {
    for (const c of getEquivalentCourseCodes(course.altCode)) eq.add(c);
  }
  return eq.has(normalizeCourseCode(rowCode));
}

/**
 * Matches parsed rows from EIU's printed PDF (`/api/srm/w-inbangdiemqtmd`) against
 * still-blank courses in chronological order (oldest semester first) to prevent
 * misassigning retaken courses across semesters.
 */
export function matchPdfRowsToHiddenCourses(
  currentData: EiuGradesData,
  pdfRows: ParsedPdfTranscriptRow[],
  detectedAtIso: string,
): Record<string, EarlyPdfGradeEntry> {
  if (pdfRows.length === 0) return {};

  const semsChron = buildRawSemesters(currentData).sort((a, b) => {
    const na = Number(a.semesterCode);
    const nb = Number(b.semesterCode);
    if (Number.isFinite(na) && Number.isFinite(nb) && na !== nb) return na - nb;
    return a.semesterCode.localeCompare(b.semesterCode);
  });

  const consumedIndices = new Set<number>();
  const matched: Record<string, EarlyPdfGradeEntry> = {};

  for (const sem of semsChron) {
    // First consume PDF rows matching officially visible graded sibling courses and learn the semester's termTag (e.g. "10.26")
    const tagCounts = new Map<string, number>();
    for (const c of sem.courses) {
      if (!c.hasOfficialFinal) continue;
      for (let i = 0; i < pdfRows.length; i++) {
        if (consumedIndices.has(i)) continue;
        const pRow = pdfRows[i];
        if (!pRow.isGraded || !pdfMatchesCode(pRow.code, c)) continue;
        const sameLetter =
          !c.letterUpper || !pRow.letterGrade || c.letterUpper === pRow.letterGrade.toUpperCase();
        if (sameLetter) {
          consumedIndices.add(i);
          if (pRow.termTag) {
            tagCounts.set(pRow.termTag, (tagCounts.get(pRow.termTag) ?? 0) + 1);
          }
          break;
        }
      }
    }

    let dominantTag = '';
    let maxTagCount = 0;
    for (const [tag, cnt] of tagCounts.entries()) {
      if (cnt > maxTagCount) {
        maxTagCount = cnt;
        dominantTag = tag;
      }
    }

    // Match ungraded courses in this semester against unconsumed graded PDF rows
    for (const c of sem.courses) {
      if (c.hasOfficialFinal || !c.isWaiting) continue;
      let chosenIdx = -1;

      if (dominantTag) {
        for (let i = 0; i < pdfRows.length; i++) {
          if (consumedIndices.has(i)) continue;
          const pRow = pdfRows[i];
          if (pRow.isGraded && pRow.termTag === dominantTag && pdfMatchesCode(pRow.code, c)) {
            chosenIdx = i;
            break;
          }
        }
      }

      if (chosenIdx < 0) {
        for (let i = 0; i < pdfRows.length; i++) {
          if (consumedIndices.has(i)) continue;
          const pRow = pdfRows[i];
          if (pRow.isGraded && pdfMatchesCode(pRow.code, c)) {
            chosenIdx = i;
            break;
          }
        }
      }

      if (chosenIdx < 0) continue;
      consumedIndices.add(chosenIdx);
      const pRow = pdfRows[chosenIdx];
      const letterUpper = pRow.letterGrade.toUpperCase();
      const grade4 =
        LETTER_TO_4_MAP.get(letterUpper) ??
        pRow.grade4 ??
        (pRow.qualityPoints !== null && pRow.attemptedCredits && pRow.attemptedCredits > 0
          ? round2(pRow.qualityPoints / pRow.attemptedCredits)
          : null);

      matched[c.courseKey] = {
        courseKey: c.courseKey,
        semesterCode: sem.semesterCode,
        code: c.code,
        letterGrade: pRow.letterGrade,
        grade4,
        earnedCredits: pRow.earnedCredits,
        qualityPoints: pRow.qualityPoints,
        termTag: pRow.termTag || undefined,
        detectedAt: detectedAtIso,
      };
    }
  }

  return matched;
}
