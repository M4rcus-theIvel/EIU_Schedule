import { summarizeCourseFinalExamState } from '../exams/examLogic.ts';
import { summarizeTranscriptGpa } from '../registration/auditParser.ts';
import {
  getEquivalentCourseCodes,
  normalizeCourseCode,
} from '../registration/builtInAuditPresets.ts';
import type { EiuGradeCourseItem, EiuGradesData } from '../registration/types.ts';
import { formatDateInHoChiMinh, parseEiuDateToYmd } from '../timetableLogic.ts';
import type {
  GradeNotificationMode,
  StoredTimetableChange,
  TimetableFieldDiff,
} from '../types.ts';
import { computeRemainingSemesterHint } from './earlyGradeResolver.ts';
import { isExcludedTranscriptCourse, parseNullableCredits } from './excludedCourses.ts';
import type {
  CourseGradeSource,
  EarlyPdfGradeEntry,
  EiuLetterGrade,
  GpaSimCourseOverride,
  GpaSimCustomCourse,
  GpaSimulationResult,
  GpaSimulationState,
  GradeChange,
  NormalizedGradeComponent,
  NormalizedTranscript,
  NormalizedTranscriptCourse,
  NormalizedTranscriptSemester,
  TranscriptCourseStatus,
  TranscriptRealtimeContext,
} from './types.ts';

export const GRADES_CACHE_SCHEMA_VERSION = 1;

export interface EiuGradeScaleEntry {
  letter: EiuLetterGrade;
  grade4: number;
  min10: number;
  max10: number;
  rep10: number;
}

/**
 * Official EIU Student Handbook 12-tier grading scale (normalized to 0–10;
 * EIU handbook lists the equivalent 0–100 bands: 90–100 = A, 50–51.9 = D-, <50 = F).
 */
export const EIU_GRADE_SCALE: readonly EiuGradeScaleEntry[] = [
  { letter: 'A', grade4: 4.0, min10: 9.0, max10: 10.0, rep10: 9.5 },
  { letter: 'A-', grade4: 3.7, min10: 8.5, max10: 8.99, rep10: 8.7 },
  { letter: 'B+', grade4: 3.3, min10: 8.0, max10: 8.49, rep10: 8.2 },
  { letter: 'B', grade4: 3.0, min10: 7.5, max10: 7.99, rep10: 7.7 },
  { letter: 'B-', grade4: 2.7, min10: 7.0, max10: 7.49, rep10: 7.2 },
  { letter: 'C+', grade4: 2.3, min10: 6.5, max10: 6.99, rep10: 6.7 },
  { letter: 'C', grade4: 2.0, min10: 6.0, max10: 6.49, rep10: 6.2 },
  { letter: 'C-', grade4: 1.7, min10: 5.5, max10: 5.99, rep10: 5.7 },
  { letter: 'D+', grade4: 1.3, min10: 5.3, max10: 5.49, rep10: 5.4 },
  { letter: 'D', grade4: 1.0, min10: 5.2, max10: 5.29, rep10: 5.2 },
  { letter: 'D-', grade4: 0.7, min10: 5.0, max10: 5.19, rep10: 5.0 },
  { letter: 'F', grade4: 0.0, min10: 0.0, max10: 4.99, rep10: 3.0 },
];

const LETTER_TO_ENTRY = new Map<string, EiuGradeScaleEntry>(
  EIU_GRADE_SCALE.map((entry) => [entry.letter, entry]),
);

const NON_GPA_LETTERS = new Set(['P', 'NP', 'W', 'I', 'IP']);

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function parseGradeNumber(val: unknown): number | null {
  if (val === null || val === undefined) return null;
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : null;
  }
  const s = String(val).trim();
  if (!s || s === '-' || s === '—' || s === '--' || s.toLowerCase() === 'n/a') {
    return null;
  }
  const normalized = s.replace(',', '.');
  const num = Number(normalized);
  return Number.isFinite(num) ? num : null;
}

function formatScoreNumber(n: number | null): string {
  if (n === null || !Number.isFinite(n)) return '—';
  const r = round2(n);
  if (Number.isInteger(r)) return String(r);
  return r.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}

function foldComponentKey(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export function letterToEiuScale(letter: EiuLetterGrade): {
  letter: EiuLetterGrade;
  grade4: number;
  grade10: number;
} {
  const entry = LETTER_TO_ENTRY.get(letter) ?? EIU_GRADE_SCALE[EIU_GRADE_SCALE.length - 1];
  return {
    letter: entry.letter,
    grade4: entry.grade4,
    grade10: entry.rep10,
  };
}

/**
 * Converts a 0–10 or 0–100 numeric score to the official EIU grading scale.
 * Returns normalized 0–10 `grade10` alongside `letter` and `grade4`.
 */
export function grade10ToEiuScale(rawScore: number): {
  letter: EiuLetterGrade;
  grade4: number;
  grade10: number;
} {
  const safeRaw = Number.isFinite(rawScore) ? rawScore : 0;
  const normalized10 = Math.max(0, Math.min(10, safeRaw > 10.0001 ? safeRaw / 10 : safeRaw));
  const rounded10 = round2(normalized10);
  for (const entry of EIU_GRADE_SCALE) {
    if (rounded10 >= entry.min10) {
      return {
        letter: entry.letter,
        grade4: entry.grade4,
        grade10: rounded10,
      };
    }
  }
  return {
    letter: 'F',
    grade4: 0.0,
    grade10: rounded10,
  };
}

function extractRawCode(item: EiuGradeCourseItem): string {
  return normalizeCourseCode(String(item.ma_mon ?? item.ma_mon_hoc ?? '').trim());
}

function extractComponents(item: EiuGradeCourseItem): {
  components: NormalizedGradeComponent[];
  examScore: number | null;
} {
  const examRaw = parseGradeNumber(item.diem_thi);
  const midtermRaw = parseGradeNumber(item.diem_giua_ky);

  const rawList = Array.isArray(item.ds_diem_thanh_phan) ? item.ds_diem_thanh_phan : [];
  const parsed: NormalizedGradeComponent[] = [];
  const keyCounts = new Map<string, number>();

  for (let i = 0; i < rawList.length; i++) {
    const comp = rawList[i];
    if (!comp) continue;
    const rawSymbol = String(comp.ky_hieu ?? '').trim();
    const rawName = String(comp.ten_thanh_phan ?? '').trim();
    const label = rawName || rawSymbol || `TP ${i + 1}`;
    const baseKey = foldComponentKey(rawSymbol || rawName) || `tp_${i + 1}`;
    const seenCount = (keyCounts.get(baseKey) ?? 0) + 1;
    keyCounts.set(baseKey, seenCount);
    const key = seenCount === 1 ? baseKey : `${baseKey}_${seenCount}`;

    const score = parseGradeNumber(comp.diem_thanh_phan);
    const weightPct = parseGradeNumber(comp.trong_so);
    const rawStr = comp.diem_thanh_phan === null || comp.diem_thanh_phan === undefined
      ? ''
      : String(comp.diem_thanh_phan).trim();

    parsed.push({
      key,
      label,
      weightPct,
      score,
      rawText: score !== null ? formatScoreNumber(score) : rawStr && rawStr !== '-' ? rawStr : '—',
    });
  }

  if (parsed.length > 0) {
    return { components: parsed, examScore: examRaw };
  }

  // Fallback synthesis only when ds_diem_thanh_phan is empty to prevent duplicate exam reporting
  const fallback: NormalizedGradeComponent[] = [];
  if (midtermRaw !== null) {
    fallback.push({
      key: 'giua_ky',
      label: 'Giữa kỳ',
      weightPct: null,
      score: midtermRaw,
      rawText: formatScoreNumber(midtermRaw),
    });
  }
  if (examRaw !== null) {
    fallback.push({
      key: 'diem_thi',
      label: 'Điểm thi',
      weightPct: null,
      score: examRaw,
      rawText: formatScoreNumber(examRaw),
    });
  }
  return { components: fallback, examScore: examRaw };
}

function resolveStatus(params: {
  letterUpper: string;
  ketQuaNum: number | null;
  excludeFromGpa: boolean;
  grade10: number | null;
}): { status: TranscriptCourseStatus; statusLabel: string } {
  const { letterUpper, ketQuaNum, excludeFromGpa, grade10 } = params;

  // Check special withdrawal / incomplete letters BEFORE ket_qua === 0
  if (letterUpper === 'W') {
    return { status: 'withdrawn', statusLabel: 'Rút môn (W)' };
  }
  if (letterUpper === 'I' || letterUpper === 'IP') {
    return { status: 'waiting', statusLabel: `Chưa hoàn tất (${letterUpper})` };
  }

  if (ketQuaNum === 1 || letterUpper === 'P') {
    if (excludeFromGpa || letterUpper === 'P') {
      return { status: 'exempt_pass', statusLabel: 'Đạt (Miễn GPA)' };
    }
    return { status: 'passed', statusLabel: 'Đạt' };
  }

  if (ketQuaNum === 0 || letterUpper === 'NP' || letterUpper === 'F') {
    return { status: 'failed', statusLabel: 'Học lại' };
  }

  if (LETTER_TO_ENTRY.has(letterUpper) && letterUpper !== 'F') {
    if (excludeFromGpa) {
      return { status: 'exempt_pass', statusLabel: 'Đạt (Miễn GPA)' };
    }
    return { status: 'passed', statusLabel: 'Đạt' };
  }

  if (grade10 !== null) {
    const norm10 = grade10 > 10.0001 ? grade10 / 10 : grade10;
    if (norm10 >= 5.0) {
      return excludeFromGpa
        ? { status: 'exempt_pass', statusLabel: 'Đạt (Miễn GPA)' }
        : { status: 'passed', statusLabel: 'Đạt' };
    }
    return { status: 'failed', statusLabel: 'Học lại' };
  }

  return { status: 'waiting', statusLabel: 'Đợi điểm' };
}

function detectScale10Factor(grades: EiuGradesData | null): 10 | 100 {
  if (!grades?.ds_diem_hocky) return 10;
  for (const sem of grades.ds_diem_hocky) {
    const rawItems = sem.ds_diem_mon_hoc ?? [];
    let hasVisibleCourse = false;
    for (const item of rawItems) {
      const code = extractRawCode(item);
      if (!code) continue;
      const altCode = normalizeCourseCode(String(item.ma_mon_tt ?? '').trim());
      const rawCredits = parseNullableCredits(item.so_tin_chi, item.so_tin_chi_tt);
      if (isExcludedTranscriptCourse({ code, altCode, credits: rawCredits })) continue;
      hasVisibleCourse = true;
      const g10 = parseGradeNumber(item.diem_tk);
      if (g10 !== null && g10 > 10.01) {
        return 100;
      }
    }
    if (rawItems.length === 0 || hasVisibleCourse) {
      const term10 = parseGradeNumber(sem.dtb_hk_he10);
      const cum10 = parseGradeNumber(sem.dtb_tich_luy_he_10);
      if ((term10 !== null && term10 > 10.01) || (cum10 !== null && cum10 > 10.01)) {
        return 100;
      }
    }
  }
  return 10;
}

export function normalizeTranscript(
  grades: EiuGradesData | null,
  earlyGrades?: Record<string, EarlyPdfGradeEntry> | null,
  realtimeContext?: TranscriptRealtimeContext,
): NormalizedTranscript {
  const summary = summarizeTranscriptGpa(grades);
  const scale10Factor = detectScale10Factor(grades);
  const rawSems = grades?.ds_diem_hocky ?? [];

  const sortedRawSems = [...rawSems].sort((a, b) => {
    const sa = String(a.hoc_ky ?? '').trim();
    const sb = String(b.hoc_ky ?? '').trim();
    const na = Number(sa);
    const nb = Number(sb);
    if (sa !== '' && sb !== '' && Number.isFinite(na) && Number.isFinite(nb) && na !== nb) {
      return nb - na;
    }
    return sb.localeCompare(sa);
  });

  const semesters: NormalizedTranscriptSemester[] = [];

  for (const sem of sortedRawSems) {
    const semesterCode = String(sem.hoc_ky ?? '').trim();
    const semesterName = String(sem.ten_hoc_ky ?? '').trim() || `HK ${semesterCode}`;
    const rawItems = sem.ds_diem_mon_hoc ?? [];

    // Count normalized codes of non-excluded items only so single occurrences never embed transient `nhom_to`
    const codeCounts = new Map<string, number>();
    for (const item of rawItems) {
      const code = extractRawCode(item);
      if (!code) continue;
      const altCode = normalizeCourseCode(String(item.ma_mon_tt ?? '').trim());
      const rawCredits = parseNullableCredits(item.so_tin_chi, item.so_tin_chi_tt);
      if (isExcludedTranscriptCourse({ code, altCode, credits: rawCredits })) continue;
      codeCounts.set(code, (codeCounts.get(code) ?? 0) + 1);
    }

    const courses: NormalizedTranscriptCourse[] = [];
    // Preserve original `idx` across rawItems so multi-occurrence empty-group keys stay deterministic
    for (let idx = 0; idx < rawItems.length; idx++) {
      const item = rawItems[idx];
      const code = extractRawCode(item);
      if (!code) continue;
      const altCode = normalizeCourseCode(String(item.ma_mon_tt ?? '').trim());
      const rawCredits = parseNullableCredits(item.so_tin_chi, item.so_tin_chi_tt);
      if (isExcludedTranscriptCourse({ code, altCode, credits: rawCredits })) continue;
      const name = String(item.ten_mon ?? item.ten_mon_eg ?? code).trim() || code;
      const group = String(item.nhom_to ?? '').trim();
      const credits = rawCredits ?? 0;
      const grade10 = parseGradeNumber(item.diem_tk);
      const grade4 = parseGradeNumber(item.diem_tk_so);
      const letterGrade = String(item.diem_tk_chu ?? '').trim();
      const letterUpper = letterGrade.toUpperCase();
      const ketQuaNum = parseGradeNumber(item.ket_qua);
      const excludeFromGpa = parseGradeNumber(item.khong_tinh_diem_tbtl) === 1;
      const notes = String(item.ghi_chu ?? '').trim();

      const { components, examScore } = extractComponents(item);
      let effectiveLetter = letterGrade;
      let effectiveLetterUpper = letterUpper;
      let effectiveGrade4 = grade4;

      const officialHasFinal =
        grade10 !== null ||
        grade4 !== null ||
        (letterUpper !== '' && letterUpper !== 'I' && letterUpper !== 'IP');

      const count = codeCounts.get(code) ?? 1;
      const courseKey =
        count > 1
          ? `${semesterCode}::${code}::${group || idx}`
          : `${semesterCode}::${code}`;

      let gradeSource: CourseGradeSource = officialHasFinal ? 'official' : 'none';
      const earlyHit = !officialHasFinal && earlyGrades ? earlyGrades[courseKey] : undefined;
      if (earlyHit && earlyHit.letterGrade) {
        effectiveLetter = earlyHit.letterGrade;
        effectiveLetterUpper = earlyHit.letterGrade.trim().toUpperCase();
        effectiveGrade4 = earlyHit.grade4;
        gradeSource = 'printed_pdf';
      }

      const resolvedStatus = resolveStatus({
        letterUpper: effectiveLetterUpper,
        ketQuaNum: gradeSource === 'printed_pdf' ? null : ketQuaNum,
        excludeFromGpa,
        grade10,
      });
      const status = resolvedStatus.status;
      const statusLabel =
        gradeSource === 'printed_pdf'
          ? `${resolvedStatus.statusLabel} · Điểm sớm (Bản In)`
          : resolvedStatus.statusLabel;

      const hasFinalGrade =
        grade10 !== null ||
        effectiveGrade4 !== null ||
        (effectiveLetterUpper !== '' &&
          effectiveLetterUpper !== 'I' &&
          effectiveLetterUpper !== 'IP');
      const hasAnyScore =
        hasFinalGrade ||
        examScore !== null ||
        components.some((c) => c.score !== null);

      const course: NormalizedTranscriptCourse = {
        courseKey,
        semesterCode,
        semesterName,
        code,
        altCode,
        name,
        group,
        credits,
        grade10,
        grade4: effectiveGrade4,
        letterGrade: effectiveLetter,
        examScore,
        components,
        status,
        statusLabel,
        excludeFromGpa,
        hasFinalGrade,
        hasAnyScore,
        gradeSource,
        notes,
      };
      courses.push(course);
    }

    if (courses.length === 0) continue;

    const semesterObj: NormalizedTranscriptSemester = {
      semesterCode,
      semesterName,
      termGpa4: parseGradeNumber(sem.dtb_hk_he4),
      termGpa10: parseGradeNumber(sem.dtb_hk_he10),
      termEarnedCredits: parseGradeNumber(sem.so_tin_chi_dat_hk),
      cumGpa4: parseGradeNumber(sem.dtb_tich_luy_he_4),
      cumGpa10: parseGradeNumber(sem.dtb_tich_luy_he_10),
      cumEarnedCredits: parseGradeNumber(sem.so_tin_chi_dat_tich_luy),
      termClassification: String(sem.xep_loai_tkb_hk ?? sem.xep_loai_tkb_hk_eg ?? '').trim(),
      hiddenGradeHint: null,
      courses,
    };
    semesters.push(semesterObj);
  }

  // Optional realtime enrichment: synthesize active-semester courses & classify `studying` vs `waiting`
  if (realtimeContext) {
    const nowMs = realtimeContext.nowMs ?? Date.now();
    const todayYmd = formatDateInHoChiMinh(new Date(nowMs));
    const examCache = realtimeContext.examSchedule ?? null;
    const activeSemCode =
      realtimeContext.activeSemesterCode ?? examCache?.activeSemesterCode ?? null;

    if (activeSemCode !== null && Number.isFinite(activeSemCode)) {
      const activeSemStr = String(activeSemCode);
      const activeSemMeta = examCache?.semesters?.find((s) => s.hoc_ky === activeSemCode);
      const endYmd =
        realtimeContext.activeSemesterEndYmd ||
        parseEiuDateToYmd(activeSemMeta?.ngay_ket_thuc_hk) ||
        '';
      const activeSemName =
        realtimeContext.activeSemesterName ||
        activeSemMeta?.ten_hoc_ky ||
        `HK ${activeSemCode}`;

      const activeExams = examCache?.bySemester?.[activeSemStr]?.items ?? [];
      const timetableMatchesActive =
        realtimeContext.timetableSemesterCode != null &&
        realtimeContext.timetableSemesterCode === activeSemCode;
      const matchingSessions = timetableMatchesActive
        ? (realtimeContext.timetableSessions ?? []).filter((s) => !s.isCancelled)
        : [];

      let isActiveSemesterOngoing = false;
      if (endYmd) {
        const endEpoch = Date.parse(`${endYmd}T23:59:59+07:00`);
        isActiveSemesterOngoing = !Number.isNaN(endEpoch) && nowMs <= endEpoch;
      } else {
        const hasFutureSession = matchingSessions.some((s) => Boolean(s.date) && s.date >= todayYmd);
        const hasFutureExam = activeExams.some(
          (ex) => !ex.isPostponed && (ex.endEpochMs === null || ex.endEpochMs > nowMs),
        );
        isActiveSemesterOngoing = hasFutureSession || hasFutureExam;
      }

      // Synthesize active-semester courses present in timetable/exams but not yet listed by SRM grades API
      const candidates = new Map<string, { code: string; name: string; group: string; credits: number | null }>();
      for (const s of matchingSessions) {
        const code = normalizeCourseCode(s.subjectCode);
        if (!code) continue;
        const catalogHit = realtimeContext.catalogCreditsByCode?.get(code);
        const rawCredits =
          s.credits !== undefined && s.credits !== null
            ? s.credits
            : catalogHit?.credits ?? null;
        if (isExcludedTranscriptCourse({ code, credits: rawCredits })) continue;
        const prev = candidates.get(code);
        if (!prev) {
          candidates.set(code, {
            code,
            name: String(s.subjectName || catalogHit?.name || code).trim() || code,
            group: String(s.group ?? '').trim(),
            credits: rawCredits,
          });
        } else if (prev.credits === null && rawCredits !== null) {
          prev.credits = rawCredits;
        }
      }
      for (const ex of activeExams) {
        if (ex.isPostponed) continue;
        const code = normalizeCourseCode(ex.code);
        if (!code) continue;
        const catalogHit = realtimeContext.catalogCreditsByCode?.get(code);
        const rawCredits =
          ex.credits !== undefined && ex.credits !== null
            ? ex.credits
            : catalogHit?.credits ?? null;
        if (isExcludedTranscriptCourse({ code, credits: rawCredits })) continue;
        const prev = candidates.get(code);
        if (!prev) {
          candidates.set(code, {
            code,
            name: String(ex.name || catalogHit?.name || code).trim() || code,
            group: String(ex.examGroup ?? '').trim(),
            credits: rawCredits,
          });
        } else if (prev.credits === null && rawCredits !== null) {
          prev.credits = rawCredits;
        }
      }

      if (candidates.size > 0) {
        let activeSemObj = semesters.find((s) => s.semesterCode === activeSemStr);
        const presentEquiv = new Set<string>();
        if (activeSemObj) {
          for (const c of activeSemObj.courses) {
            for (const eq of getEquivalentCourseCodes(c.code)) presentEquiv.add(eq);
            if (c.altCode) {
              for (const eq of getEquivalentCourseCodes(c.altCode)) presentEquiv.add(eq);
            }
          }
        }

        const toAdd: NormalizedTranscriptCourse[] = [];
        for (const cand of candidates.values()) {
          const isPresent = getEquivalentCourseCodes(cand.code).some((eq) => presentEquiv.has(eq));
          if (isPresent) continue;
          for (const eq of getEquivalentCourseCodes(cand.code)) presentEquiv.add(eq);
          toAdd.push({
            courseKey: `${activeSemStr}::${cand.code}`,
            semesterCode: activeSemStr,
            semesterName: activeSemObj?.semesterName || activeSemName,
            code: cand.code,
            altCode: '',
            name: cand.name,
            group: cand.group,
            credits: cand.credits ?? 0,
            grade10: null,
            grade4: null,
            letterGrade: '',
            examScore: null,
            components: [],
            status: 'waiting',
            statusLabel: 'Đợi điểm',
            excludeFromGpa: false,
            hasFinalGrade: false,
            hasAnyScore: false,
            gradeSource: 'none',
            notes: '',
            isSynthesizedFromTimetable: true,
          });
        }

        if (toAdd.length > 0) {
          if (!activeSemObj) {
            activeSemObj = {
              semesterCode: activeSemStr,
              semesterName: activeSemName,
              termGpa4: null,
              termGpa10: null,
              termEarnedCredits: null,
              cumGpa4: null,
              cumGpa10: null,
              cumEarnedCredits: null,
              termClassification: '',
              hiddenGradeHint: null,
              courses: toAdd,
            };
            semesters.push(activeSemObj);
            semesters.sort((a, b) => {
              const na = Number(a.semesterCode);
              const nb = Number(b.semesterCode);
              if (
                a.semesterCode !== '' &&
                b.semesterCode !== '' &&
                Number.isFinite(na) &&
                Number.isFinite(nb) &&
                na !== nb
              ) {
                return nb - na;
              }
              return b.semesterCode.localeCompare(a.semesterCode);
            });
          } else {
            activeSemObj.courses.push(...toAdd);
          }
        }
      }

      // Refine ungraded status (`studying` vs `waiting`) and attach compact exam badges
      for (const sem of semesters) {
        const semNum = Number(sem.semesterCode);
        const semExams = examCache?.bySemester?.[sem.semesterCode]?.items ?? [];
        for (const c of sem.courses) {
          const examSummary = summarizeCourseFinalExamState(semExams, c.code, c.altCode, nowMs);
          if (examSummary.badgeText && c.status !== 'withdrawn') {
            c.examBadgeText = examSummary.badgeText;
          }
          if (c.status !== 'waiting') continue;
          const letterUpper = c.letterGrade.trim().toUpperCase();
          if (letterUpper === 'I' || letterUpper === 'IP') continue;
          if (!Number.isFinite(semNum) || semNum < activeSemCode) {
            c.status = 'waiting';
            c.statusLabel = 'Đợi điểm';
            continue;
          }
          if (examSummary.hasFinalExam) {
            c.status = examSummary.allFinalExamsCompleted ? 'waiting' : 'studying';
          } else {
            c.status = semNum > activeSemCode || isActiveSemesterOngoing ? 'studying' : 'waiting';
          }
          c.statusLabel = c.status === 'studying' ? 'Đang học' : 'Đợi điểm';
        }
      }
    }
  }

  let passedCount = 0;
  let studyingCount = 0;
  let waitingCount = 0;
  let failedCount = 0;
  let totalCourseCount = 0;
  let computedEarnedFallback = 0;
  const bestStatusByCode = new Map<string, { status: TranscriptCourseStatus; credits: number }>();

  for (const sem of semesters) {
    sem.hiddenGradeHint = computeRemainingSemesterHint(sem);
    for (const c of sem.courses) {
      totalCourseCount += 1;
      if (c.status === 'studying') studyingCount += 1;
      else if (c.status === 'waiting') waitingCount += 1;

      const prevBest = bestStatusByCode.get(c.code);
      const isPassing = c.status === 'passed' || c.status === 'exempt_pass';
      if (!prevBest) {
        bestStatusByCode.set(c.code, { status: c.status, credits: c.credits });
      } else if (isPassing && prevBest.status !== 'passed' && prevBest.status !== 'exempt_pass') {
        bestStatusByCode.set(c.code, { status: c.status, credits: c.credits });
      } else if (
        c.status === 'failed' &&
        prevBest.status !== 'passed' &&
        prevBest.status !== 'exempt_pass'
      ) {
        bestStatusByCode.set(c.code, { status: c.status, credits: c.credits });
      }
    }
  }

  for (const entry of bestStatusByCode.values()) {
    if (entry.status === 'passed' || entry.status === 'exempt_pass') {
      passedCount += 1;
      computedEarnedFallback += entry.credits;
    } else if (entry.status === 'failed') {
      failedCount += 1;
    }
  }

  // Fallback cumulative GPA 4.0 across normalized best attempts (including early printed_pdf rows)
  let cumulativeGpa4 = summary.cumulativeGpa4;
  let gpaSource = summary.gpaSource;
  if (cumulativeGpa4 === null) {
    const bestGpaMap = new Map<string, { grade4: number; credits: number; status: TranscriptCourseStatus }>();
    for (const sem of [...semesters].reverse()) {
      for (const c of sem.courses) {
        if (
          c.credits <= 0 ||
          c.excludeFromGpa ||
          NON_GPA_LETTERS.has(c.letterGrade.trim().toUpperCase()) ||
          c.status !== 'passed'
        ) {
          continue;
        }
        const g4 =
          c.grade4 ??
          (LETTER_TO_ENTRY.get(c.letterGrade.trim().toUpperCase())?.grade4 ?? null);
        if (g4 === null) continue;
        const prev = bestGpaMap.get(c.code);
        if (!prev || g4 >= prev.grade4) {
          bestGpaMap.set(c.code, { grade4: g4, credits: c.credits, status: c.status });
        }
      }
    }
    let wSum = 0;
    let wDen = 0;
    for (const a of bestGpaMap.values()) {
      wSum += a.grade4 * a.credits;
      wDen += a.credits;
    }
    if (wDen > 0) {
      cumulativeGpa4 = round2(wSum / wDen);
      if (gpaSource === 'none') {
        gpaSource = 'computed_fallback';
      }
    }
  }

  return {
    semesters,
    cumulativeGpa4,
    cumulativeGpa10: summary.cumulativeGpa10,
    totalEarnedCredits: summary.totalEarnedCreditsAao ?? computedEarnedFallback,
    gpaSource,
    scale10Factor,
    passedCount,
    studyingCount,
    waitingCount,
    failedCount,
    totalCourseCount,
  };
}

function sameNumberRounded(a: number | null, b: number | null): boolean {
  if (a === null && b === null) return true;
  if (a === null || b === null) return false;
  return round2(a) === round2(b);
}

function formatScoreBadge(course: NormalizedTranscriptCourse): string {
  const numPart = course.grade10 !== null ? formatScoreNumber(course.grade10) : '';
  const letterPart = course.letterGrade ? course.letterGrade.trim() : '';
  if (numPart && letterPart) return `${numPart} (${letterPart})`;
  if (numPart) return numPart;
  if (letterPart) return letterPart;
  if (course.grade4 !== null) return `${formatScoreNumber(course.grade4)}/4`;
  return course.statusLabel;
}

function canonicalPendingStatus(status: TranscriptCourseStatus): TranscriptCourseStatus {
  return status === 'studying' ? 'waiting' : status;
}

function buildAfterSignature(course: NormalizedTranscriptCourse): string {
  const compSig = course.components
    .map((c) => `${c.key}=${c.score === null ? 'n' : round2(c.score)}`)
    .sort()
    .join(',');
  return [
    course.grade10 === null ? 'n' : round2(course.grade10),
    course.grade4 === null ? 'n' : round2(course.grade4),
    course.letterGrade.trim().toUpperCase(),
    canonicalPendingStatus(course.status),
    course.examScore === null ? 'n' : round2(course.examScore),
    compSig,
  ].join(';');
}

export function diffGradeChanges(
  previousData: EiuGradesData | null,
  nextData: EiuGradesData,
  previousEarlyGrades?: Record<string, EarlyPdfGradeEntry> | null,
  nextEarlyGrades?: Record<string, EarlyPdfGradeEntry> | null,
): GradeChange[] {
  // First-sync baseline protection: never alert on historical grades
  if (previousData === null) {
    return [];
  }

  const prevTranscript = normalizeTranscript(previousData, previousEarlyGrades);
  const nextTranscript = normalizeTranscript(nextData, nextEarlyGrades);

  const prevByKey = new Map<string, NormalizedTranscriptCourse>();
  for (const sem of prevTranscript.semesters) {
    for (const c of sem.courses) {
      prevByKey.set(c.courseKey, c);
    }
  }

  const changes: GradeChange[] = [];

  for (const sem of nextTranscript.semesters) {
    for (const next of sem.courses) {
      if (!next.hasAnyScore) continue;
      const prev = prevByKey.get(next.courseKey);

      const finalDiffs: TimetableFieldDiff[] = [];
      const componentDiffs: TimetableFieldDiff[] = [];

      if (prev) {
        const prevCanonStatus = canonicalPendingStatus(prev.status);
        const nextCanonStatus = canonicalPendingStatus(next.status);
        const isUnchangedEarlyUnlock =
          prev.gradeSource === 'printed_pdf' &&
          next.gradeSource === 'official' &&
          prev.letterGrade.trim().toUpperCase() === next.letterGrade.trim().toUpperCase() &&
          sameNumberRounded(prev.grade4, next.grade4) &&
          prevCanonStatus === nextCanonStatus;

        if (!sameNumberRounded(prev.grade10, next.grade10)) {
          const grade10Diff: TimetableFieldDiff = {
            field: 'grade10',
            label: 'Điểm hệ 10',
            before: formatScoreNumber(prev.grade10),
            after: formatScoreNumber(next.grade10),
          };
          // Stage 2 unlock with matching letter/4.0/status routes newly revealed grade10 to componentDiffs
          // so 'final_only' emits zero duplicate final-grade alerts.
          if (isUnchangedEarlyUnlock && prev.grade10 === null && next.grade10 !== null) {
            componentDiffs.push(grade10Diff);
          } else {
            finalDiffs.push(grade10Diff);
          }
        }
        if (!sameNumberRounded(prev.grade4, next.grade4)) {
          finalDiffs.push({
            field: 'grade4',
            label: 'Điểm hệ 4',
            before: formatScoreNumber(prev.grade4),
            after: formatScoreNumber(next.grade4),
          });
        }
        if (prev.letterGrade.trim().toUpperCase() !== next.letterGrade.trim().toUpperCase()) {
          finalDiffs.push({
            field: 'letterGrade',
            label: 'Điểm chữ',
            before: prev.letterGrade || '—',
            after: next.letterGrade || '—',
          });
        }
        const prevCanonStatusForDiff = canonicalPendingStatus(prev.status);
        const nextCanonStatusForDiff = canonicalPendingStatus(next.status);
        if (prevCanonStatusForDiff !== nextCanonStatusForDiff) {
          const involvesFinalStatus =
            prevCanonStatusForDiff !== 'waiting' || nextCanonStatusForDiff !== 'waiting';
          if (involvesFinalStatus) {
            finalDiffs.push({
              field: 'result',
              label: 'Kết quả',
              before: prev.statusLabel,
              after: next.statusLabel,
            });
          }
        }

        const prevCompMap = new Map(prev.components.map((c) => [c.key, c]));
        for (const comp of next.components) {
          const prevComp = prevCompMap.get(comp.key);
          const prevScore = prevComp ? prevComp.score : null;
          if (!sameNumberRounded(prevScore, comp.score)) {
            componentDiffs.push({
              field: comp.key === 'diem_thi' ? 'examScore' : 'componentScore',
              label: comp.label,
              before: formatScoreNumber(prevScore),
              after: formatScoreNumber(comp.score),
            });
          }
        }

        if (next.components.length === 0 && !sameNumberRounded(prev.examScore, next.examScore)) {
          componentDiffs.push({
            field: 'examScore',
            label: 'Điểm thi',
            before: formatScoreNumber(prev.examScore),
            after: formatScoreNumber(next.examScore),
          });
        }
      } else {
        // Brand-new course row appearing WITH scores already populated
        if (next.hasFinalGrade) {
          if (next.grade10 !== null) {
            finalDiffs.push({
              field: 'grade10',
              label: 'Điểm hệ 10',
              before: '—',
              after: formatScoreNumber(next.grade10),
            });
          }
          if (next.grade4 !== null) {
            finalDiffs.push({
              field: 'grade4',
              label: 'Điểm hệ 4',
              before: '—',
              after: formatScoreNumber(next.grade4),
            });
          }
          if (next.letterGrade) {
            finalDiffs.push({
              field: 'letterGrade',
              label: 'Điểm chữ',
              before: '—',
              after: next.letterGrade,
            });
          }
          finalDiffs.push({
            field: 'result',
            label: 'Kết quả',
            before: '—',
            after: next.statusLabel,
          });
        }
        for (const comp of next.components) {
          if (comp.score !== null) {
            componentDiffs.push({
              field: comp.key === 'diem_thi' ? 'examScore' : 'componentScore',
              label: comp.label,
              before: '—',
              after: formatScoreNumber(comp.score),
            });
          }
        }
        if (next.components.length === 0 && next.examScore !== null) {
          componentDiffs.push({
            field: 'examScore',
            label: 'Điểm thi',
            before: '—',
            after: formatScoreNumber(next.examScore),
          });
        }
      }

      if (finalDiffs.length === 0 && componentDiffs.length === 0) continue;

      const afterSig = buildAfterSignature(next);
      const creditsText = next.credits > 0 ? ` (${formatScoreNumber(next.credits)} TC)` : '';

      // Merge simultaneous final + exam/component postings into a single final alert
      if ((!prev || !prev.hasFinalGrade) && next.hasFinalGrade) {
        const type = 'grade_posted' as const;
        const scoreBadge = formatScoreBadge(next);
        const titlePrefix =
          next.gradeSource === 'printed_pdf' ? 'Điểm sớm (Bản In)' : 'Điểm mới';
        changes.push({
          type,
          courseKey: next.courseKey,
          semesterCode: next.semesterCode,
          semesterName: next.semesterName,
          subjectCode: next.code,
          subjectName: next.name,
          title: `${titlePrefix}: ${next.code} · ${scoreBadge}`,
          body: `${next.name}${creditsText} — ${next.statusLabel} · ${next.semesterName}`,
          diffs: [...finalDiffs, ...componentDiffs],
          fingerprint: `grade|${next.courseKey}|${type}|${afterSig}`,
        });
      } else if (prev?.hasFinalGrade && finalDiffs.length > 0) {
        const type = 'grade_updated' as const;
        const beforeBadge = formatScoreBadge(prev);
        const afterBadge = formatScoreBadge(next);
        changes.push({
          type,
          courseKey: next.courseKey,
          semesterCode: next.semesterCode,
          semesterName: next.semesterName,
          subjectCode: next.code,
          subjectName: next.name,
          title: `Cập nhật điểm: ${next.code} · ${beforeBadge} → ${afterBadge}`,
          body: `${next.name}${creditsText} — ${next.statusLabel} · ${next.semesterName}`,
          diffs: [...finalDiffs, ...componentDiffs],
          fingerprint: `grade|${next.courseKey}|${type}|${afterSig}`,
        });
      } else if (componentDiffs.length > 0) {
        const type = 'component_updated' as const;
        const preview = componentDiffs
          .slice(0, 2)
          .map((d) => `${d.label}: ${d.after}`)
          .join(', ');
        changes.push({
          type,
          courseKey: next.courseKey,
          semesterCode: next.semesterCode,
          semesterName: next.semesterName,
          subjectCode: next.code,
          subjectName: next.name,
          title: `Điểm thành phần: ${next.code} · ${preview}`,
          body: `${next.name} · ${next.semesterName} vừa cập nhật điểm chi tiết.`,
          diffs: componentDiffs,
          fingerprint: `grade|${next.courseKey}|${type}|${afterSig}`,
        });
      }
    }
  }

  return changes;
}

export function filterGradeChangesForHistory(
  changes: GradeChange[],
  mode: GradeNotificationMode,
): GradeChange[] {
  if (mode === 'final_only') {
    return changes.filter((c) => c.type !== 'component_updated');
  }
  return changes;
}

export function filterGradeChangesForPush(
  changes: GradeChange[],
  mode: GradeNotificationMode,
): GradeChange[] {
  if (mode === 'off') return [];
  if (mode === 'final_only') {
    return changes.filter((c) => c.type !== 'component_updated');
  }
  return changes;
}

export function summarizeGradeAlerts(
  changes: GradeChange[],
): Array<{ title: string; body: string }> {
  if (changes.length === 0) return [];
  if (changes.length <= 3) {
    return changes.map((c) => ({ title: c.title, body: c.body }));
  }
  const preview = changes
    .slice(0, 3)
    .map((c) => c.title.replace(/^(Điểm mới|Cập nhật điểm|Điểm thành phần):\s*/, ''))
    .join(' | ');
  const more = changes.length - 3;
  return [
    {
      title: `Có ${changes.length} môn cập nhật điểm mới`,
      body: `${preview} (+${more} môn khác). Mở app để xem chi tiết.`,
    },
  ];
}

export function mergeGradeChangeHistory(
  existing: StoredTimetableChange[],
  incoming: GradeChange[],
  detectedAtIso: string,
  maxItems = 80,
): { merged: StoredTimetableChange[]; added: StoredTimetableChange[] } {
  if (incoming.length === 0) {
    return { merged: existing.slice(0, maxItems), added: [] };
  }

  // Oscillation-safe dedupe: compare only against the latest recorded entry per courseKey
  const latestFingerprintByCourse = new Map<string, string>();
  for (const item of existing) {
    if (item.category === 'grade' && item.courseKey && !latestFingerprintByCourse.has(item.courseKey)) {
      latestFingerprintByCourse.set(item.courseKey, item.fingerprint);
    }
  }

  const added: StoredTimetableChange[] = [];
  for (let i = 0; i < incoming.length; i++) {
    const ch = incoming[i];
    if (latestFingerprintByCourse.get(ch.courseKey) === ch.fingerprint) {
      continue;
    }
    latestFingerprintByCourse.set(ch.courseKey, ch.fingerprint);
    added.push({
      id: `grade-${detectedAtIso}-${i}-${ch.courseKey}`,
      fingerprint: ch.fingerprint,
      sessionId: ch.courseKey,
      detectedAt: detectedAtIso,
      read: false,
      type: ch.type,
      category: 'grade',
      semesterCode: ch.semesterCode,
      semesterName: ch.semesterName,
      courseKey: ch.courseKey,
      title: ch.title,
      body: ch.body,
      subjectCode: ch.subjectCode,
      subjectName: ch.subjectName,
      date: '',
      diffs: ch.diffs,
    });
  }

  if (added.length === 0) {
    return { merged: existing.slice(0, maxItems), added: [] };
  }

  return {
    merged: [...added, ...existing].slice(0, maxItems),
    added,
  };
}

function canonicalEquivKey(code: string, altCode: string): string {
  const set = new Set<string>();
  for (const c of getEquivalentCourseCodes(code)) set.add(c);
  if (altCode) {
    for (const c of getEquivalentCourseCodes(altCode)) set.add(c);
  }
  return [...set].sort()[0] ?? normalizeCourseCode(code);
}

interface CanonicalAttempt {
  key: string;
  code: string;
  credits: number;
  status: TranscriptCourseStatus;
  grade4: number | null;
  grade10Norm: number | null; // always normalized to 0..10
  excludeFromGpa: boolean;
  semesterCode: string;
}

function isNonGpaLetter(letter: string): boolean {
  return NON_GPA_LETTERS.has(letter.trim().toUpperCase());
}

export function sanitizeActiveSimulationInputs(
  transcript: NormalizedTranscript,
  sim: GpaSimulationState,
): {
  overrides: GpaSimCourseOverride[];
  customCourses: GpaSimCustomCourse[];
  activeSimCount: number;
} {
  const courseKeyToCanonical = new Map<string, string>();
  const pendingCourseKeys = new Set<string>();
  const activePendingExactCodes = new Set<string>();

  for (const sem of transcript.semesters) {
    for (const c of sem.courses) {
      const canon = canonicalEquivKey(c.code, c.altCode);
      courseKeyToCanonical.set(c.courseKey, canon);
      if (c.status === 'studying' || c.status === 'waiting') {
        pendingCourseKeys.add(c.courseKey);
        activePendingExactCodes.add(normalizeCourseCode(c.code));
        if (c.altCode) activePendingExactCodes.add(normalizeCourseCode(c.altCode));
      }
    }
  }

  const dedupedOverrides = new Map<string, GpaSimCourseOverride>();
  for (const ov of Object.values(sim.overrides ?? {})) {
    if (!ov || ov.credits <= 0) continue;
    if (isExcludedTranscriptCourse({ code: ov.courseCode, credits: ov.credits })) continue;
    const canon =
      courseKeyToCanonical.get(ov.targetKey) ?? canonicalEquivKey(ov.courseCode, '');
    // Drop stale `retake` overrides when the course or its direct equivalent (e.g. CSE 103 <-> CSE 102,
    // without falsely conflating distinct siblings CSE 103 vs CSE 104) is actively studying/waiting
    const isDirectlyPending = getEquivalentCourseCodes(ov.courseCode).some((eq) =>
      activePendingExactCodes.has(eq),
    );
    if (
      ov.mode === 'retake' &&
      isDirectlyPending &&
      !pendingCourseKeys.has(ov.targetKey)
    ) {
      continue;
    }
    const prev = dedupedOverrides.get(canon);
    if (!prev || (ov.mode === 'pending' && prev.mode !== 'pending')) {
      dedupedOverrides.set(canon, ov);
    }
  }

  const overrides = [...dedupedOverrides.values()];
  const customCourses: GpaSimCustomCourse[] = [];
  const seenCustomCanons = new Set<string>();
  for (const c of sim.customCourses ?? []) {
    if (!c || c.credits <= 0) continue;
    const normCode = c.courseCode ? normalizeCourseCode(c.courseCode) : '';
    if (normCode && isExcludedTranscriptCourse({ code: normCode, credits: c.credits })) continue;
    if (normCode) {
      const canon = canonicalEquivKey(normCode, '');
      if (dedupedOverrides.has(canon) || seenCustomCanons.has(canon)) continue;
      seenCustomCanons.add(canon);
      customCourses.push({ ...c, courseCode: normCode });
    } else {
      customCourses.push(c);
    }
  }

  return {
    overrides,
    customCourses,
    activeSimCount: overrides.length + customCourses.length,
  };
}

export function simulateWhatIfGpa(
  transcript: NormalizedTranscript,
  sim: GpaSimulationState,
): GpaSimulationResult {
  const actualGpa4 = transcript.cumulativeGpa4;
  const actualGpa10 = transcript.cumulativeGpa10;
  const actualEarnedCredits = transcript.totalEarnedCredits;
  const scaleMultiplier = transcript.scale10Factor === 100 ? 10 : 1;

  const {
    overrides: overrideList,
    customCourses: customList,
    activeSimCount,
  } = sanitizeActiveSimulationInputs(transcript, sim);

  if (activeSimCount === 0) {
    return {
      actualGpa4,
      actualGpa10,
      actualEarnedCredits,
      projectedGpa4: actualGpa4,
      projectedGpa10: actualGpa10,
      projectedEarnedCredits: actualEarnedCredits,
      deltaGpa4: actualGpa4 !== null ? 0 : null,
      deltaGpa10: actualGpa10 !== null ? 0 : null,
      deltaEarnedCredits: 0,
      activeSimCount: 0,
      ignoredLowerImprovementCodes: [],
    };
  }

  // Chronological order so newer retakes override older failed attempts cleanly
  const chronSems = [...transcript.semesters].reverse();
  const actualMap = new Map<string, CanonicalAttempt>();
  const courseKeyToCanonical = new Map<string, string>();

  for (const sem of chronSems) {
    for (const c of sem.courses) {
      const canon = canonicalEquivKey(c.code, c.altCode);
      courseKeyToCanonical.set(c.courseKey, canon);

      if (c.credits <= 0) continue;
      if (c.excludeFromGpa || isNonGpaLetter(c.letterGrade) || c.status === 'withdrawn' || c.status === 'exempt_pass') {
        continue;
      }

      const norm10 =
        c.grade10 !== null ? (c.grade10 > 10.0001 ? c.grade10 / 10 : c.grade10) : null;
      const derived4 =
        c.grade4 !== null
          ? c.grade4
          : norm10 !== null
            ? grade10ToEiuScale(norm10).grade4
            : null;
      const candidate: CanonicalAttempt = {
        key: canon,
        code: c.code,
        credits: c.credits,
        status: c.status,
        grade4: derived4,
        grade10Norm: norm10,
        excludeFromGpa: c.excludeFromGpa,
        semesterCode: c.semesterCode,
      };

      const prev = actualMap.get(canon);
      if (!prev) {
        actualMap.set(canon, candidate);
      } else if (candidate.status === 'passed' && prev.status !== 'passed') {
        actualMap.set(canon, candidate);
      } else if (candidate.status === 'passed' && prev.status === 'passed') {
        const prevScore = prev.grade4 ?? -1;
        const nextScore = candidate.grade4 ?? -1;
        if (nextScore >= prevScore) {
          actualMap.set(canon, candidate);
        }
      } else if (
        candidate.status === 'failed' &&
        (prev.status === 'waiting' || prev.status === 'studying')
      ) {
        actualMap.set(canon, candidate);
      } else if (candidate.status === prev.status && candidate.semesterCode >= prev.semesterCode) {
        actualMap.set(canon, candidate);
      }
    }
  }

  let passedSum4 = 0;
  let passedDenom4 = 0;
  let passedSum10 = 0;
  let passedDenom10 = 0;
  let attemptedSum4 = 0;
  let attemptedDenom4 = 0;
  let attemptedSum10 = 0;
  let attemptedDenom10 = 0;

  for (const a of actualMap.values()) {
    if (a.status === 'passed') {
      if (a.grade4 !== null) {
        passedSum4 += a.grade4 * a.credits;
        passedDenom4 += a.credits;
        attemptedSum4 += a.grade4 * a.credits;
        attemptedDenom4 += a.credits;
      }
      if (a.grade10Norm !== null) {
        passedSum10 += a.grade10Norm * a.credits;
        passedDenom10 += a.credits;
        attemptedSum10 += a.grade10Norm * a.credits;
        attemptedDenom10 += a.credits;
      }
    } else if (a.status === 'failed') {
      attemptedDenom4 += a.credits;
      attemptedSum4 += (a.grade4 ?? 0) * a.credits;
      attemptedDenom10 += a.credits;
      attemptedSum10 += (a.grade10Norm ?? 0) * a.credits;
    }
  }

  // Pick baseline denominator convention matching AAO official cumulative GPA (tie-break: passed_only)
  let convention: 'passed_only' | 'attempted_best' = 'passed_only';
  if (actualGpa4 !== null && passedDenom4 > 0 && attemptedDenom4 > 0) {
    const errPassed = Math.abs(round2(passedSum4 / passedDenom4) - actualGpa4);
    const errAttempted = Math.abs(round2(attemptedSum4 / attemptedDenom4) - actualGpa4);
    if (errAttempted + 0.005 < errPassed) {
      convention = 'attempted_best';
    }
  }

  let projSum4 = convention === 'attempted_best' ? attemptedSum4 : passedSum4;
  let projDenom4 = convention === 'attempted_best' ? attemptedDenom4 : passedDenom4;
  let projSum10 = convention === 'attempted_best' ? attemptedSum10 : passedSum10;
  let projDenom10 = convention === 'attempted_best' ? attemptedDenom10 : passedDenom10;

  // Weighted numerator residual absorbs rounding drift cleanly and decays as simulated credits grow
  if (projDenom4 > 0 && actualGpa4 !== null) {
    const computed4 = projSum4 / projDenom4;
    if (Math.abs(actualGpa4 - computed4) <= 0.05) {
      projSum4 += (actualGpa4 - computed4) * projDenom4;
    }
  }
  const actual10Norm =
    actualGpa10 !== null ? (scaleMultiplier === 10 ? actualGpa10 / 10 : actualGpa10) : null;
  if (projDenom10 > 0 && actual10Norm !== null) {
    const computed10 = projSum10 / projDenom10;
    if (Math.abs(actual10Norm - computed10) <= 0.5) {
      projSum10 += (actual10Norm - computed10) * projDenom10;
    }
  }

  let projEarned = actualEarnedCredits;
  const ignoredLowerImprovementCodes: string[] = [];

  for (const ov of overrideList) {
    if (ov.credits <= 0) continue;
    const simNorm10 = ov.grade10 > 10.0001 ? ov.grade10 / 10 : ov.grade10;
    const canon =
      courseKeyToCanonical.get(ov.targetKey) ?? canonicalEquivKey(ov.courseCode, '');
    const existing = actualMap.get(canon);

    const isPassingSim = ov.letterGrade !== 'F';

    if (!existing || existing.status === 'waiting' || existing.status === 'studying') {
      if (isPassingSim) {
        projSum4 += ov.grade4 * ov.credits;
        projDenom4 += ov.credits;
        projSum10 += simNorm10 * ov.credits;
        projDenom10 += ov.credits;
        projEarned += ov.credits;
      } else if (convention === 'attempted_best') {
        projSum4 += ov.grade4 * ov.credits;
        projDenom4 += ov.credits;
        projSum10 += simNorm10 * ov.credits;
        projDenom10 += ov.credits;
      }
      continue;
    }

    if (existing.status === 'failed') {
      const old4 = existing.grade4 ?? 0;
      const old10 = existing.grade10Norm ?? 0;
      if (isPassingSim) {
        projEarned += ov.credits;
        if (convention === 'passed_only') {
          projSum4 += ov.grade4 * ov.credits;
          projDenom4 += ov.credits;
          projSum10 += simNorm10 * ov.credits;
          projDenom10 += ov.credits;
        } else {
          projSum4 += (ov.grade4 - old4) * ov.credits;
          projSum10 += (simNorm10 - old10) * ov.credits;
        }
      } else if (convention === 'attempted_best' && ov.grade4 > old4) {
        projSum4 += (ov.grade4 - old4) * ov.credits;
        projSum10 += (simNorm10 - old10) * ov.credits;
      }
      continue;
    }

    // Already passed course: EIU best-attempt rule — no double-counted credits or denominator
    if (existing.status === 'passed') {
      const old4 = existing.grade4 ?? 0;
      const old10 = existing.grade10Norm ?? 0;
      if (ov.grade4 > old4 || (ov.grade4 === old4 && simNorm10 > old10)) {
        projSum4 += (ov.grade4 - old4) * ov.credits;
        projSum10 += (simNorm10 - old10) * ov.credits;
      } else {
        ignoredLowerImprovementCodes.push(ov.courseCode);
      }
    }
  }

  for (const custom of customList) {
    const simNorm10 = custom.grade10 > 10.0001 ? custom.grade10 / 10 : custom.grade10;
    const isPassingSim = custom.letterGrade !== 'F';
    const existing = custom.courseCode
      ? actualMap.get(canonicalEquivKey(custom.courseCode, ''))
      : undefined;

    if (!existing || existing.status === 'waiting' || existing.status === 'studying') {
      if (isPassingSim) {
        projSum4 += custom.grade4 * custom.credits;
        projDenom4 += custom.credits;
        projSum10 += simNorm10 * custom.credits;
        projDenom10 += custom.credits;
        projEarned += custom.credits;
      } else if (convention === 'attempted_best') {
        projSum4 += custom.grade4 * custom.credits;
        projDenom4 += custom.credits;
        projSum10 += simNorm10 * custom.credits;
        projDenom10 += custom.credits;
      }
      continue;
    }

    if (existing.status === 'failed') {
      const old4 = existing.grade4 ?? 0;
      const old10 = existing.grade10Norm ?? 0;
      if (isPassingSim) {
        projEarned += custom.credits;
        if (convention === 'passed_only') {
          projSum4 += custom.grade4 * custom.credits;
          projDenom4 += custom.credits;
          projSum10 += simNorm10 * custom.credits;
          projDenom10 += custom.credits;
        } else {
          projSum4 += (custom.grade4 - old4) * custom.credits;
          projSum10 += (simNorm10 - old10) * custom.credits;
        }
      } else if (convention === 'attempted_best' && custom.grade4 > old4) {
        projSum4 += (custom.grade4 - old4) * custom.credits;
        projSum10 += (simNorm10 - old10) * custom.credits;
      }
      continue;
    }

    if (existing.status === 'passed') {
      const old4 = existing.grade4 ?? 0;
      const old10 = existing.grade10Norm ?? 0;
      if (custom.grade4 > old4 || (custom.grade4 === old4 && simNorm10 > old10)) {
        projSum4 += (custom.grade4 - old4) * custom.credits;
        projSum10 += (simNorm10 - old10) * custom.credits;
      } else if (custom.courseCode) {
        ignoredLowerImprovementCodes.push(custom.courseCode);
      }
    }
  }

  const projectedGpa4 =
    projDenom4 > 0 && Number.isFinite(projSum4 / projDenom4)
      ? round2(Math.max(0, Math.min(4, projSum4 / projDenom4)))
      : null;
  const projectedGpa10 =
    projDenom10 > 0 && Number.isFinite(projSum10 / projDenom10)
      ? round2(Math.max(0, Math.min(10, projSum10 / projDenom10)) * scaleMultiplier)
      : null;

  return {
    actualGpa4,
    actualGpa10,
    actualEarnedCredits,
    projectedGpa4,
    projectedGpa10,
    projectedEarnedCredits: projEarned,
    deltaGpa4:
      actualGpa4 !== null && projectedGpa4 !== null
        ? round2(projectedGpa4 - actualGpa4)
        : null,
    deltaGpa10:
      actualGpa10 !== null && projectedGpa10 !== null
        ? round2(projectedGpa10 - actualGpa10)
        : null,
    deltaEarnedCredits: projEarned - actualEarnedCredits,
    activeSimCount,
    ignoredLowerImprovementCodes,
  };
}
