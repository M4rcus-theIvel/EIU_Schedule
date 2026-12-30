import { isExcludedTranscriptCourse, parseNullableCredits } from '../grades/excludedCourses.ts';
import {
  getEquivalentCourseCodes,
  normalizeCourseCode,
} from '../registration/builtInAuditPresets.ts';
import { formatDateInHoChiMinh, formatShortDm, parseEiuDateToYmd } from '../timetableLogic.ts';
import type { EiuApiEnvelope } from '../types.ts';
import type {
  EiuExamScheduleResponseData,
  EiuRawExamItem,
  ExamKind,
  ExamTemporalStatus,
  NormalizedExamItem,
  SemesterExamRecord,
} from './types.ts';

export const EXAMS_CACHE_SCHEMA_VERSION = 1;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function parsePositiveInt(val: unknown): number | null {
  if (val === null || val === undefined) return null;
  if (typeof val === 'number') {
    return Number.isFinite(val) && val > 0 ? Math.floor(val) : null;
  }
  const s = String(val).trim();
  if (!s) return null;
  const n = Number(s.replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : null;
}

function toValidYmd(year: number, month: number, day: number): string {
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return '';
  }
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return '';
  }
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

/**
 * Parses exam date strings preferring DD/MM/YYYY (matching EIU's `LichthiModule` parser)
 * and falling back to generic `parseEiuDateToYmd`.
 */
export function parseExamDateToYmd(raw: string | null | undefined): string {
  if (!raw) return '';
  const s = raw.trim();
  if (!s) return '';

  const dmy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:$|\s|T)/.exec(s);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    const year = Number(dmy[3]);
    const valid = toValidYmd(year, month, day);
    if (valid) return valid;
  }

  return parseEiuDateToYmd(s);
}

function formatDisplayDate(dateYmd: string, rawFallback: string): string {
  if (!dateYmd) return rawFallback.trim() || 'Chưa xếp ngày';
  const [y, m, d] = dateYmd.split('-');
  return `${d}/${m}/${y}`;
}

export function computeExamEpochWindow(
  dateYmd: string,
  rawStartTime: string | null | undefined,
  rawDurationMin: unknown,
  rawPeriodCount: unknown,
): {
  startTime: string;
  endTime: string;
  durationMinutes: number | null;
  periodCount: number | null;
  startEpochMs: number | null;
  endEpochMs: number | null;
} {
  const durationMinutes = parsePositiveInt(rawDurationMin);
  const periodCount = parsePositiveInt(rawPeriodCount);

  let hh = -1;
  let mm = -1;
  let startTime = '';

  if (rawStartTime) {
    const m = /^(\d{1,2}):(\d{2})/.exec(rawStartTime.trim());
    if (m) {
      const hNum = Number(m[1]);
      const mNum = Number(m[2]);
      if (Number.isInteger(hNum) && Number.isInteger(mNum) && hNum >= 0 && hNum <= 23 && mNum >= 0 && mNum <= 59) {
        hh = hNum;
        mm = mNum;
        startTime = `${pad2(hh)}:${pad2(mm)}`;
      }
    }
  }

  if (!dateYmd) {
    return {
      startTime,
      endTime: '',
      durationMinutes,
      periodCount,
      startEpochMs: null,
      endEpochMs: null,
    };
  }

  if (startTime && hh >= 0 && mm >= 0) {
    const parsedStart = Date.parse(`${dateYmd}T${startTime}:00+07:00`);
    if (!Number.isNaN(parsedStart)) {
      const dur = durationMinutes ?? (periodCount ? periodCount * 30 : 90);
      const endEpochMs = parsedStart + dur * 60_000;
      const endTotalMin = (hh * 60 + mm + dur) % 1440;
      const endTime = `${pad2(Math.floor(endTotalMin / 60))}:${pad2(endTotalMin % 60)}`;
      return {
        startTime,
        endTime,
        durationMinutes: durationMinutes ?? dur,
        periodCount,
        startEpochMs: parsedStart,
        endEpochMs,
      };
    }
  }

  const endOfDay = Date.parse(`${dateYmd}T23:59:59+07:00`);
  return {
    startTime: '',
    endTime: '',
    durationMinutes,
    periodCount,
    startEpochMs: null,
    endEpochMs: Number.isNaN(endOfDay) ? null : endOfDay,
  };
}

function normalizeSingleExamItem(
  raw: EiuRawExamItem,
  semesterCode: number,
  kind: ExamKind,
  isPostponed: boolean,
): NormalizedExamItem | null {
  const code = normalizeCourseCode(String(raw.ma_mon ?? '').trim());
  if (!code) return null;
  const credits = parseNullableCredits(raw.so_tin_chi);
  if (isExcludedTranscriptCourse({ code, credits })) return null;

  const name = String(raw.ten_mon ?? raw.ten_mon_eg ?? code).trim() || code;
  const rawDate = String(raw.ngay_thi ?? '').trim();
  const dateYmd = parseExamDateToYmd(rawDate);
  const startPeriod = parsePositiveInt(raw.tiet_bat_dau);
  const win = computeExamEpochWindow(dateYmd, raw.gio_bat_dau, raw.so_phut, raw.so_tiet);
  const room = String(raw.ma_phong ?? '').trim();
  const campus = [raw.dia_diem_thi, raw.ma_co_so]
    .map((v) => String(v ?? '').trim())
    .filter(Boolean)
    .join(' · ');
  const examGroup = String(raw.nhom_thi ?? raw.ghep_thi ?? '').trim();
  const teamCode = String(raw.to_thi ?? '').trim();
  const classCode = String(raw.ky_hieu_ghep ?? '').trim();
  const idToThi = raw.id_to_thi !== null && raw.id_to_thi !== undefined ? String(raw.id_to_thi).trim() : '';

  const examId = [
    kind,
    idToThi,
    code,
    dateYmd,
    win.startTime,
    room,
    examGroup,
    teamCode,
    isPostponed ? 'p' : 'n',
  ].join('|');

  const notes = [raw.ghi_chu_du_thi, raw.ghi_chu_sv]
    .map((v) => String(v ?? '').trim())
    .filter((v, idx, arr) => Boolean(v) && arr.indexOf(v) === idx)
    .join(' · ');

  return {
    examId,
    semesterCode,
    code,
    name,
    credits,
    kind,
    stageLabel: String(raw.ky_thi ?? '').trim() || (kind === 'midterm' ? 'Giữa kỳ' : 'Cuối kỳ'),
    roundLabel: raw.dot_thi !== null && raw.dot_thi !== undefined ? String(raw.dot_thi).trim() : '',
    dateYmd,
    displayDate: formatDisplayDate(dateYmd, rawDate),
    startTime: win.startTime,
    endTime: win.endTime,
    durationMinutes: win.durationMinutes,
    startPeriod,
    periodCount: win.periodCount,
    startEpochMs: win.startEpochMs,
    endEpochMs: win.endEpochMs,
    room,
    campus,
    format: String(raw.hinh_thuc_thi ?? '').trim(),
    candidateNumber:
      raw.so_bao_danh !== null && raw.so_bao_danh !== undefined ? String(raw.so_bao_danh).trim() : '',
    examGroup,
    teamCode,
    classCode,
    notes,
    banNotice: String(raw.cam_thi ?? '').trim(),
    isPostponed,
  };
}

function sortExams(items: NormalizedExamItem[]): NormalizedExamItem[] {
  return [...items].sort((a, b) => {
    if (a.isPostponed !== b.isPostponed) return a.isPostponed ? 1 : -1;
    const da = a.dateYmd || '9999-99-99';
    const db = b.dateYmd || '9999-99-99';
    if (da !== db) return da.localeCompare(db);
    const ta = a.startTime || '99:99';
    const tb = b.startTime || '99:99';
    if (ta !== tb) return ta.localeCompare(tb);
    if (a.kind !== b.kind) return a.kind === 'midterm' ? -1 : 1;
    return a.code.localeCompare(b.code);
  });
}

function extractEnvelopeNotice(env: EiuApiEnvelope<EiuExamScheduleResponseData> | null | undefined): string {
  if (!env) return '';
  const extra = (env as { thong_bao_ghi_chu?: unknown }).thong_bao_ghi_chu;
  return typeof extra === 'string' ? extra.trim() : '';
}

export function normalizeExamSchedulePayload(params: {
  semesterCode: number;
  semesterName: string;
  finalPayload?: EiuApiEnvelope<EiuExamScheduleResponseData> | null;
  midtermPayload?: EiuApiEnvelope<EiuExamScheduleResponseData> | null;
  fetchedAt?: string;
}): SemesterExamRecord {
  const {
    semesterCode,
    semesterName,
    finalPayload = null,
    midtermPayload = null,
    fetchedAt = new Date().toISOString(),
  } = params;

  const byId = new Map<string, NormalizedExamItem>();
  const addList = (list: EiuRawExamItem[] | undefined, kind: ExamKind, isPostponed: boolean) => {
    if (!Array.isArray(list)) return;
    for (const raw of list) {
      if (!raw) continue;
      const item = normalizeSingleExamItem(raw, semesterCode, kind, isPostponed);
      if (item) byId.set(item.examId, item);
    }
  };

  addList(finalPayload?.data?.ds_lich_thi, 'final', false);
  addList(finalPayload?.data?.ds_lich_hoan_thi, 'final', true);
  addList(midtermPayload?.data?.ds_lich_thi, 'midterm', false);
  addList(midtermPayload?.data?.ds_lich_hoan_thi, 'midterm', true);

  const tuitionNotice = String(
    finalPayload?.data?.thong_bao_no_hoc_phi ?? midtermPayload?.data?.thong_bao_no_hoc_phi ?? '',
  ).trim();
  const generalNotice = [extractEnvelopeNotice(finalPayload), extractEnvelopeNotice(midtermPayload)]
    .filter((v, idx, arr) => Boolean(v) && arr.indexOf(v) === idx)
    .join('\n');
  const postponedTitle = String(
    finalPayload?.data?.title_lich_hoan_thi ?? midtermPayload?.data?.title_lich_hoan_thi ?? '',
  ).trim();

  return {
    semesterCode,
    semesterName: semesterName.trim() || `HK ${semesterCode}`,
    items: sortExams([...byId.values()]),
    tuitionNotice,
    generalNotice,
    postponedTitle,
    fetchedAt,
  };
}

/**
 * Merges a newly fetched exam record into a previous cached record, preserving cached
 * slices for whichever request (`final` or `midterm`) failed transiently.
 */
export function mergeSemesterExamRecord(
  prevRecord: SemesterExamRecord | undefined,
  incoming: {
    record: SemesterExamRecord;
    hasFinalData: boolean;
    hasMidtermData: boolean;
  },
): SemesterExamRecord {
  const { record, hasFinalData, hasMidtermData } = incoming;
  if (!prevRecord || (hasFinalData && hasMidtermData)) {
    return record;
  }

  const byId = new Map<string, NormalizedExamItem>();
  if (hasFinalData) {
    for (const it of record.items) {
      if (it.kind === 'final') byId.set(it.examId, it);
    }
  } else {
    for (const it of prevRecord.items) {
      if (it.kind === 'final') byId.set(it.examId, it);
    }
  }

  if (hasMidtermData) {
    for (const it of record.items) {
      if (it.kind === 'midterm') byId.set(it.examId, it);
    }
  } else {
    for (const it of prevRecord.items) {
      if (it.kind === 'midterm') byId.set(it.examId, it);
    }
  }

  return {
    semesterCode: record.semesterCode,
    semesterName: record.semesterName || prevRecord.semesterName,
    items: sortExams([...byId.values()]),
    tuitionNotice: record.tuitionNotice || prevRecord.tuitionNotice,
    generalNotice: record.generalNotice || prevRecord.generalNotice,
    postponedTitle: record.postponedTitle || prevRecord.postponedTitle,
    fetchedAt: record.fetchedAt,
  };
}

export function getExamTemporalStatus(
  item: NormalizedExamItem,
  nowMs: number,
): ExamTemporalStatus {
  // Postponed rows carry original dates and must never read as completed
  if (item.isPostponed) {
    return 'upcoming';
  }
  if (item.endEpochMs !== null && nowMs >= item.endEpochMs) {
    return 'completed';
  }
  if (
    item.startEpochMs !== null &&
    item.endEpochMs !== null &&
    nowMs >= item.startEpochMs &&
    nowMs < item.endEpochMs
  ) {
    return 'in_progress';
  }
  if (item.dateYmd && item.dateYmd === formatDateInHoChiMinh(new Date(nowMs))) {
    return 'today';
  }
  return 'upcoming';
}

export interface CourseFinalExamSummary {
  hasFinalExam: boolean;
  allFinalExamsCompleted: boolean;
  finalExams: NormalizedExamItem[];
  midtermExams: NormalizedExamItem[];
  badgeText: string;
}

export function summarizeCourseFinalExamState(
  exams: NormalizedExamItem[] | undefined | null,
  courseCode: string,
  altCode = '',
  nowMs: number = Date.now(),
): CourseFinalExamSummary {
  if (!exams || exams.length === 0) {
    return {
      hasFinalExam: false,
      allFinalExamsCompleted: false,
      finalExams: [],
      midtermExams: [],
      badgeText: '',
    };
  }

  const equiv = new Set(getEquivalentCourseCodes(courseCode));
  if (altCode) {
    for (const c of getEquivalentCourseCodes(altCode)) equiv.add(c);
  }

  const matching = exams.filter((ex) => equiv.has(normalizeCourseCode(ex.code)));
  const finalExams = matching.filter((ex) => ex.kind === 'final' && !ex.isPostponed);
  const midtermExams = matching.filter((ex) => ex.kind === 'midterm' && !ex.isPostponed);
  const postponedFinals = matching.filter((ex) => ex.kind === 'final' && ex.isPostponed);

  const hasFinalExam = finalExams.length > 0;
  const allFinalExamsCompleted =
    hasFinalExam &&
    finalExams.every((ex) => ex.endEpochMs !== null && nowMs >= ex.endEpochMs);

  let badgeText = '';
  if (finalExams.length > 0) {
    if (allFinalExamsCompleted) {
      const last = finalExams[finalExams.length - 1];
      const dm = last.dateYmd ? formatShortDm(last.dateYmd) : '';
      badgeText = dm ? `Đã thi CK ${dm} · Đợi điểm` : 'Đã thi CK · Đợi điểm';
    } else {
      const nextFinal =
        finalExams.find((ex) => ex.endEpochMs === null || ex.endEpochMs > nowMs) ?? finalExams[0];
      const parts = [
        nextFinal.dateYmd ? `Thi CK: ${formatShortDm(nextFinal.dateYmd)}` : 'Thi CK: Chưa xếp ngày',
        nextFinal.startTime,
        nextFinal.room ? `P.${nextFinal.room}` : '',
      ].filter(Boolean);
      badgeText = parts.join(' · ');
    }
  } else if (postponedFinals.length > 0) {
    badgeText = 'Hoãn thi CK';
  } else if (midtermExams.length > 0) {
    const nextMid =
      midtermExams.find((ex) => ex.endEpochMs === null || ex.endEpochMs > nowMs) ?? midtermExams[0];
    if (nextMid.endEpochMs !== null && nowMs >= nextMid.endEpochMs) {
      const dm = nextMid.dateYmd ? formatShortDm(nextMid.dateYmd) : '';
      badgeText = dm ? `Đã thi GK ${dm}` : 'Đã thi GK';
    } else {
      const parts = [
        nextMid.dateYmd ? `Thi GK: ${formatShortDm(nextMid.dateYmd)}` : 'Thi GK: Chưa xếp ngày',
        nextMid.startTime,
      ].filter(Boolean);
      badgeText = parts.join(' · ');
    }
  }

  return {
    hasFinalExam,
    allFinalExamsCompleted,
    finalExams,
    midtermExams,
    badgeText,
  };
}
