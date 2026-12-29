import * as XLSX from 'xlsx';
import { isExcludedTranscriptCourse, parseNullableCredits } from '../grades/excludedCourses.ts';
import { formatDateInHoChiMinh } from '../timetableLogic.ts';
import type { ClassSession } from '../types.ts';
import {
  CIT_LEGACY_ADVISORY_PREREQS,
  attachTransitiveUnlockCounts,
  getEquivalentCourseCodes,
  normalizeCourseCode,
  parsePrerequisiteText,
} from './builtInAuditPresets.ts';
import type {
  AuditBlock,
  AuditCourseRow,
  AuditProgram,
  AuditWorkbookSheetInfo,
  CourseManualOverrideMap,
  EiuCtdtData,
  EiuGradeCourseItem,
  EiuGradesData,
  OpenCourseSection,
  ReconciledAudit,
  ReconciledBlockSummary,
  ReconciledCourse,
  ReconciledCourseStatus,
  SemesterGpaRecord,
  TranscriptSummary,
} from './types.ts';

type XlsxApi = typeof XLSX;

function getXlsx(): XlsxApi {
  const candidate = XLSX as unknown as { default?: XlsxApi };
  return candidate.default && typeof candidate.default.read === 'function'
    ? candidate.default
    : XLSX;
}

const COURSE_CODE_CELL_RE = /^([A-Z]{2,5}(?:-[A-Z])?\s*\d{3}[A-Z]?)\s*\*?$/i;

function toNullableNumber(val: unknown): number | null {
  if (val === null || val === undefined) return null;
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  const s = String(val).trim();
  if (!s || s === '-' || s === '—' || s.toLowerCase() === 'n/a') return null;
  const normalized = s.replace(',', '.');
  const num = Number(normalized);
  return Number.isFinite(num) ? num : null;
}

function parseIeltsValue(raw: string): number | null {
  const m = /(\d+(?:[.,]\d+)?)/.exec(raw);
  if (!m) return null;
  const num = Number(m[1].replace(',', '.'));
  return Number.isFinite(num) && num >= 3 && num <= 9 ? num : null;
}

function cellStr(val: unknown): string {
  if (val === null || val === undefined) return '';
  return String(val).replace(/\r?\n/g, ' ').replace(/\s+/g, ' ').trim();
}

export function listAuditWorkbookSheets(bytes: Uint8Array): AuditWorkbookSheetInfo[] {
  const xlsx = getXlsx();
  const wb = xlsx.read(bytes, { type: 'array', bookSheets: false });
  const wbSheetsMeta = (wb.Workbook?.Sheets ?? []) as Array<{ name?: string; Hidden?: number }>;

  return wb.SheetNames.map((name, idx) => {
    const meta = wbSheetsMeta[idx];
    const hiddenCode = typeof meta?.Hidden === 'number' ? meta.Hidden : 0;
    const sheet = wb.Sheets[name];
    let estimatedRows = 0;
    if (sheet && sheet['!ref']) {
      const range = xlsx.utils.decode_range(sheet['!ref']);
      estimatedRows = Math.max(0, range.e.r - range.s.r + 1);
    }
    return {
      name,
      isHidden: hiddenCode === 1 || hiddenCode === 2,
      hiddenCode,
      estimatedRows,
    };
  });
}

function extractRequiredSubGroups(text: string): string[] {
  const found = new Set<string>();
  const m = /group\s*([0-9,\s]+(?:and|&)\s*[0-9]+)/i.exec(text);
  if (m) {
    const nums = m[1].match(/\d+/g) ?? [];
    for (const n of nums) found.add(`Group ${n}`);
  }
  return [...found];
}

function detectCoupledSequenceGroup(code: string, rawCode: string, rawName: string): string | undefined {
  if (!rawCode.includes('*') && !rawName.includes('*')) return undefined;
  const m = /^(LNGS-[A-Z]|MUSI)\s*(\d)/.exec(code);
  if (!m) return undefined;
  if (m[1] === 'MUSI') return 'MUSI-SEQ';
  return m[1];
}

export function parseAuditWorkbook(
  bytes: Uint8Array,
  preferredSheetName?: string,
  options?: { isCsv?: boolean; titleOverride?: string },
): { program: AuditProgram; sheets: AuditWorkbookSheetInfo[] } {
  const xlsx = getXlsx();
  const wb = xlsx.read(bytes, { type: 'array' });
  const wbSheetsMeta = (wb.Workbook?.Sheets ?? []) as Array<{ name?: string; Hidden?: number }>;

  const sheets: AuditWorkbookSheetInfo[] = wb.SheetNames.map((name, idx) => {
    const meta = wbSheetsMeta[idx];
    const hiddenCode = typeof meta?.Hidden === 'number' ? meta.Hidden : 0;
    const sheet = wb.Sheets[name];
    let estimatedRows = 0;
    if (sheet && sheet['!ref']) {
      const range = xlsx.utils.decode_range(sheet['!ref']);
      estimatedRows = Math.max(0, range.e.r - range.s.r + 1);
    }
    return {
      name,
      isHidden: hiddenCode === 1 || hiddenCode === 2,
      hiddenCode,
      estimatedRows,
    };
  });

  const targetSheetName =
    (preferredSheetName && wb.SheetNames.includes(preferredSheetName) ? preferredSheetName : '') ||
    sheets.find((s) => !s.isHidden)?.name ||
    wb.SheetNames[0];

  if (!targetSheetName) {
    throw new Error('Không tìm thấy trang tính hợp lệ trong file Audit.');
  }

  const sheet = wb.Sheets[targetSheetName];
  const fullMatrix = xlsx.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    blankrows: false,
    defval: '',
  });

  let programTitle = options?.titleOverride?.trim() || `Audit ${targetSheetName.trim()}`;
  let majorCode = targetSheetName.trim().toUpperCase().slice(0, 12) || 'CUSTOM';
  let totalRequiredCredits = 0;
  let currentSection = 'GENERAL';
  let currentSubGroup = '';
  let currentBlock: AuditBlock | null = null;
  const blocks: AuditBlock[] = [];

  const ensureBlock = (kind: AuditBlock['kind'], title: string, minCredits = 0, requiredSubGroups: string[] = []): AuditBlock => {
    const id = `imp-${blocks.length + 1}`;
    const block: AuditBlock = {
      id,
      sectionTitle: currentSection,
      title,
      kind,
      minCredits,
      requiredSubGroups,
      courses: [],
    };
    blocks.push(block);
    currentBlock = block;
    return block;
  };

  for (const rawRow of fullMatrix) {
    // Strictly bound scan to columns A..F (0..5) so right-hand VLOOKUP helper tables (G..Z) are ignored
    const cols = Array.from({ length: 6 }, (_, i) => cellStr(rawRow?.[i]));
    const [a, b, c, d, e] = cols;
    if (!a && !b && !c && !d && !e) continue;

    // Skip footer legend notes
    if (a.startsWith('*') && a.length > 25) continue;

    // Detect major title & total credits
    if (/MAJOR\s*[-–]/i.test(a)) {
      programTitle = a;
      const crMatch = /(\d{2,3})\s*CREDITS/i.exec(a);
      if (crMatch) totalRequiredCredits = Number(crMatch[1]);
      if (/SOFTWARE|KTPM/i.test(a)) majorCode = 'PM';
      else if (/NETWORK|MMT/i.test(a)) majorCode = 'MMT';
      continue;
    }

    // Detect major program sections
    if (/^(GENERAL EDUCATION PROGRAM|ADVANCED PROGRAM|CAPSTONE PROJECT|FOUNDATION CORE|ADVANCED CIT CORE|CONCENTRATION)/i.test(a)) {
      if (/^(GENERAL EDUCATION PROGRAM|ADVANCED PROGRAM|CAPSTONE PROJECT)/i.test(a)) {
        currentSection = a.replace(/\s*[-–]\s*\d+\s*credits/i, '').trim();
        currentSubGroup = '';
        currentBlock = null;
      } else {
        currentSubGroup = '';
        ensureBlock('mandatory', a.trim(), 0, []);
      }
      continue;
    }

    // Detect numbered category headings like "1. Political theory and laws"
    if (/^\d+\.\s+/.test(a) && !COURSE_CODE_CELL_RE.test(a)) {
      currentSubGroup = '';
      ensureBlock('mandatory', a.trim(), 0, []);
      continue;
    }

    // Detect elective buckets: "Electives | at least 4 credits" or "Electives: Choose at least 12 credits"
    if (/^electives?\b/i.test(a)) {
      const combined = `${a} ${b} ${c} ${d}`;
      const minCrMatch = /(?:at least|tối thiểu|chọn)\s*(\d+(?:[.,]\d+)?)\s*(?:credits|tc|tín chỉ)/i.exec(combined);
      const minCredits = minCrMatch ? Number(minCrMatch[1].replace(',', '.')) : 0;
      const reqGroups = extractRequiredSubGroups(combined);
      const prevBlock = currentBlock as AuditBlock | null;
      const baseTitle = prevBlock ? prevBlock.title : currentSection;
      const cleanTitle = baseTitle.includes('(Tự chọn)') ? baseTitle : `${baseTitle} (Tự chọn)`;
      currentSubGroup = '';
      ensureBlock('elective_bucket', cleanTitle, minCredits, reqGroups);
      continue;
    }

    // Detect sub-group headers like "Group 1 Mobile Application Development"
    const groupMatch = /^(Group\s*\d+)\b/i.exec(a);
    if (groupMatch && !COURSE_CODE_CELL_RE.test(a)) {
      currentSubGroup = groupMatch[1].replace(/\s+/g, ' ');
      continue;
    }

    // Skip repeated table headers ("Course | Course name | Credit | Prerequisites | IELTS")
    if (/^(course|mã\s*mh|ma\s*mh)$/i.test(a)) continue;
    if (/^student must declare/i.test(a)) continue;

    // Parse course row
    if (COURSE_CODE_CELL_RE.test(a)) {
      const code = normalizeCourseCode(a);
      if (!code) continue;
      const credits = toNullableNumber(c) ?? 0;
      if (credits <= 0 || credits > 20) continue;

      if (!currentBlock) {
        ensureBlock('mandatory', currentSection || 'Danh sách môn học', 0, []);
      }

      const prereqRaw = d.replace(/\*+$/g, '').trim();
      const ielts = e ? parseIeltsValue(e) : null;
      const coupledSequenceGroup = detectCoupledSequenceGroup(code, a, b);

      const courseRow: AuditCourseRow = {
        code,
        name: (b || code).replace(/\s*\*\s*$/, '').trim(),
        credits,
        prerequisitesRaw: prereqRaw,
        prerequisites: parsePrerequisiteText(prereqRaw, 'official'),
        minIelts: ielts,
        subGroup: currentSubGroup || undefined,
        coupledSequenceGroup,
        notes: coupledSequenceGroup ? 'Học trọn chuỗi môn * mới tính tín chỉ tích lũy' : undefined,
        transitiveUnlockCount: 0,
      };

      const targetBlock: AuditBlock = currentBlock!;
      targetBlock.courses.push(courseRow);
      if (targetBlock.kind === 'mandatory') {
        targetBlock.minCredits += credits;
      }
    }
  }

  const nonEmptyBlocks = blocks.filter((bl) => bl.courses.length > 0);
  if (nonEmptyBlocks.length === 0) {
    throw new Error('Không đọc được danh sách môn học nào từ file Audit. Vui lòng kiểm tra cột Mã môn / Tên môn / Tín chỉ.');
  }

  const computedTotal = nonEmptyBlocks.reduce((sum, bl) => sum + bl.minCredits, 0);
  const program = attachTransitiveUnlockCounts({
    id: `import-${Date.now().toString(36)}`,
    source: options?.isCsv ? 'csv_import' : 'excel_import',
    title: programTitle,
    majorCode,
    cohortLabel: 'Imported',
    sheetName: targetSheetName,
    totalRequiredCredits: totalRequiredCredits > 0 ? totalRequiredCredits : computedTotal,
    blocks: nonEmptyBlocks,
  });

  return { program, sheets };
}

/**
 * Fallback Audit builder from the student's live AAO CTĐT (`/api/sch/w-locdsctdtsinhvien`).
 * For legacy CIT courses (`CSE 101..496`, `EBS 405..420`), attaches advisory prerequisites.
 */
export function buildAuditFromAaoCtdt(
  data: EiuCtdtData,
  studentId: string,
  title = 'Chương trình đào tạo từ cổng AAO',
): AuditProgram {
  const blocks: AuditBlock[] = [];
  let totalCredits = 0;

  for (const sem of data.ds_CTDT_hocky ?? []) {
    const items = sem.ds_CTDT_mon_hoc ?? [];
    if (items.length === 0) continue;

    const mandatoryCourses: AuditCourseRow[] = [];
    const electiveCourses: AuditCourseRow[] = [];
    const semLabel = cellStr(sem.ten_hoc_ky) || `Học kỳ ${sem.hoc_ky ?? ''}`.trim();

    for (const item of items) {
      const code = normalizeCourseCode(item.ma_mon ?? '');
      if (!code) continue;
      const rawCredits = parseNullableCredits(item.so_tin_chi, item.so_tin_chi_hp);
      if (isExcludedTranscriptCourse({ code, credits: rawCredits })) continue;
      const credits = rawCredits ?? 0;
      const advisoryRaw = CIT_LEGACY_ADVISORY_PREREQS[code] ?? '';
      const row: AuditCourseRow = {
        code,
        name: cellStr(item.ten_mon ?? item.ten_mon_eg) || code,
        credits,
        prerequisitesRaw: advisoryRaw,
        prerequisites: advisoryRaw ? parsePrerequisiteText(advisoryRaw, 'enriched_advisory') : [],
        minIelts: null,
        advisoryPrerequisites: Boolean(advisoryRaw),
        notes: cellStr(item.ghi_chu_mon_hoc) || undefined,
        transitiveUnlockCount: 0,
      };
      const isMandatory =
        item.mon_bat_buoc === true ||
        item.mon_bat_buoc === 1 ||
        item.mon_bat_buoc === '1' ||
        String(item.mon_bat_buoc ?? '').toLowerCase() === 'x';
      if (isMandatory) {
        mandatoryCourses.push(row);
      } else {
        electiveCourses.push(row);
      }
    }

    if (mandatoryCourses.length > 0) {
      const cr = mandatoryCourses.reduce((s, r) => s + r.credits, 0);
      totalCredits += cr;
      blocks.push({
        id: `aao-${sem.hoc_ky ?? blocks.length}-req`,
        sectionTitle: semLabel,
        title: `${semLabel} (Bắt buộc)`,
        kind: 'mandatory',
        minCredits: cr,
        requiredSubGroups: [],
        courses: mandatoryCourses,
      });
    }
    if (electiveCourses.length > 0) {
      const cr = electiveCourses.reduce((s, r) => s + r.credits, 0);
      totalCredits += cr;
      blocks.push({
        id: `aao-${sem.hoc_ky ?? blocks.length}-elec`,
        sectionTitle: semLabel,
        title: `${semLabel} (Tự chọn / Bổ sung)`,
        kind: 'elective_bucket',
        minCredits: Math.min(cr, 4),
        requiredSubGroups: [],
        courses: electiveCourses,
      });
    }
  }

  return attachTransitiveUnlockCounts({
    id: `aao-ctdt-${studentId || 'user'}`,
    source: 'aao_ctdt',
    title,
    majorCode: 'AAO',
    cohortLabel: studentId ? `MSSV ${studentId.slice(0, 2)}` : 'AAO',
    totalRequiredCredits: totalCredits,
    blocks,
  });
}

function getMatchingCodes(code: string): string[] {
  return getEquivalentCourseCodes(code);
}

export function isWaitingCourseEstimatedPass(
  courseCode: string,
  globalDefault: boolean,
  overrides?: Record<string, boolean>,
): boolean {
  if (overrides) {
    for (const candidate of getEquivalentCourseCodes(courseCode)) {
      const val = overrides[candidate];
      if (typeof val === 'boolean') return val;
    }
  }
  return globalDefault;
}

interface NormalizedGradeAttempt {
  code: string;
  altCode: string;
  credits: number;
  grade10: number | null;
  grade4: number | null;
  letterGrade: string;
  passed: boolean | null; // null = in progress / ungraded
  excludeFromGpa: boolean;
  semesterCode: string;
  semesterName: string;
}

export function summarizeTranscriptGpa(grades: EiuGradesData | null): TranscriptSummary {
  const semestersRaw = grades?.ds_diem_hocky ?? [];
  const semesters: SemesterGpaRecord[] = [];
  let officialCum4: number | null = null;
  let officialCum10: number | null = null;
  let officialCredits: number | null = null;

  const bestByCourse = new Map<string, NormalizedGradeAttempt>();

  const sortedSems = [...semestersRaw].sort((a, b) =>
    String(a.hoc_ky ?? '').localeCompare(String(b.hoc_ky ?? '')),
  );

  for (const sem of sortedSems) {
    const rawItems = sem.ds_diem_mon_hoc ?? [];
    const hadAnyCodedItem = rawItems.some((it) =>
      Boolean(normalizeCourseCode(it.ma_mon ?? it.ma_mon_hoc ?? '')),
    );
    const visibleItems: Array<{
      item: EiuGradeCourseItem;
      code: string;
      altCode: string;
      credits: number;
    }> = [];
    for (const item of rawItems) {
      const code = normalizeCourseCode(item.ma_mon ?? item.ma_mon_hoc ?? '');
      if (!code) continue;
      const altCode = normalizeCourseCode(item.ma_mon_tt ?? '');
      const rawCredits = parseNullableCredits(item.so_tin_chi, item.so_tin_chi_tt);
      if (isExcludedTranscriptCourse({ code, altCode, credits: rawCredits })) continue;
      visibleItems.push({ item, code, altCode, credits: rawCredits ?? 0 });
    }
    if (hadAnyCodedItem && visibleItems.length === 0) {
      continue;
    }

    const semesterCode = String(sem.hoc_ky ?? '').trim();
    const semesterName = String(sem.ten_hoc_ky ?? '').trim() || `HK ${semesterCode}`;
    const termGpa4 = toNullableNumber(sem.dtb_hk_he4);
    const termGpa10 = toNullableNumber(sem.dtb_hk_he10);
    const termEarnedCredits = toNullableNumber(sem.so_tin_chi_dat_hk);
    const cumGpa4 = toNullableNumber(sem.dtb_tich_luy_he_4);
    const cumGpa10 = toNullableNumber(sem.dtb_tich_luy_he_10);
    const cumEarnedCredits = toNullableNumber(sem.so_tin_chi_dat_tich_luy);

    semesters.push({
      semesterCode,
      semesterName,
      termGpa4,
      termGpa10,
      termEarnedCredits,
      cumGpa4,
      cumGpa10,
      cumEarnedCredits,
    });

    if (cumGpa4 !== null || cumGpa10 !== null) {
      if (cumGpa4 !== null) officialCum4 = cumGpa4;
      if (cumGpa10 !== null) officialCum10 = cumGpa10;
      if (cumEarnedCredits !== null) officialCredits = cumEarnedCredits;
    }

    for (const { item, code, altCode, credits } of visibleItems) {
      const grade10 = toNullableNumber(item.diem_tk);
      const grade4 = toNullableNumber(item.diem_tk_so);
      const letterGrade = String(item.diem_tk_chu ?? '').trim();
      const ketQuaNum = toNullableNumber(item.ket_qua);
      const excludeFromGpa = toNullableNumber(item.khong_tinh_diem_tbtl) === 1;

      let passed: boolean | null = null;
      if (ketQuaNum === 1) passed = true;
      else if (ketQuaNum === 0) passed = false;
      else if (grade10 !== null) passed = grade10 >= 4.0;
      else passed = null; // ungraded / in progress

      const attempt: NormalizedGradeAttempt = {
        code,
        altCode,
        credits,
        grade10,
        grade4,
        letterGrade,
        passed,
        excludeFromGpa,
        semesterCode,
        semesterName,
      };

      const prev = bestByCourse.get(code);
      if (!prev) {
        bestByCourse.set(code, attempt);
      } else if (attempt.passed === true && prev.passed !== true) {
        bestByCourse.set(code, attempt);
      } else if (attempt.passed === true && prev.passed === true) {
        const prevScore = prev.grade10 ?? -1;
        const nextScore = attempt.grade10 ?? -1;
        if (nextScore >= prevScore) bestByCourse.set(code, attempt);
      } else if (prev.passed !== true && attempt.semesterCode >= prev.semesterCode) {
        bestByCourse.set(code, attempt);
      }
    }
  }

  let passedCount = 0;
  let inProgressCount = 0;
  let failedCount = 0;
  let weightedSum4 = 0;
  let weightedDenom4 = 0;
  let weightedSum10 = 0;
  let weightedDenom10 = 0;

  for (const a of bestByCourse.values()) {
    if (a.passed === true) {
      passedCount += 1;
      if (!a.excludeFromGpa && a.credits > 0) {
        if (a.grade4 !== null) {
          weightedSum4 += a.grade4 * a.credits;
          weightedDenom4 += a.credits;
        }
        if (a.grade10 !== null) {
          weightedSum10 += a.grade10 * a.credits;
          weightedDenom10 += a.credits;
        }
      }
    } else if (a.passed === false) {
      failedCount += 1;
    } else {
      inProgressCount += 1;
    }
  }

  const fallback4 = weightedDenom4 > 0 ? Math.round((weightedSum4 / weightedDenom4) * 100) / 100 : null;
  const fallback10 = weightedDenom10 > 0 ? Math.round((weightedSum10 / weightedDenom10) * 100) / 100 : null;

  const hasOfficial = officialCum4 !== null || officialCum10 !== null;
  const hasFallback = fallback4 !== null || fallback10 !== null;

  return {
    cumulativeGpa4: officialCum4 ?? fallback4,
    cumulativeGpa10: officialCum10 ?? fallback10,
    gpaSource: hasOfficial ? 'aao_official' : hasFallback ? 'computed_fallback' : 'none',
    totalEarnedCreditsAao: officialCredits,
    passedCourseCount: passedCount,
    inProgressCourseCount: inProgressCount,
    failedRetakeCount: failedCount,
    semesters: semesters.reverse(),
  };
}

function buildGradeLookup(grades: EiuGradesData | null): Map<string, NormalizedGradeAttempt> {
  const byCode = new Map<string, NormalizedGradeAttempt>();
  const semesters = [...(grades?.ds_diem_hocky ?? [])].sort((a, b) =>
    String(a.hoc_ky ?? '').localeCompare(String(b.hoc_ky ?? '')),
  );

  const upsert = (key: string, attempt: NormalizedGradeAttempt) => {
    if (!key) return;
    const prev = byCode.get(key);
    if (!prev) {
      byCode.set(key, attempt);
    } else if (attempt.passed === true && prev.passed !== true) {
      byCode.set(key, attempt);
    } else if (attempt.passed === true && prev.passed === true) {
      if ((attempt.grade10 ?? -1) >= (prev.grade10 ?? -1)) {
        byCode.set(key, attempt);
      }
    } else if (prev.passed !== true && attempt.semesterCode >= prev.semesterCode) {
      byCode.set(key, attempt);
    }
  };

  for (const sem of semesters) {
    const semesterCode = String(sem.hoc_ky ?? '').trim();
    const semesterName = String(sem.ten_hoc_ky ?? '').trim() || `HK ${semesterCode}`;
    for (const item of sem.ds_diem_mon_hoc ?? ([] as EiuGradeCourseItem[])) {
      const code = normalizeCourseCode(item.ma_mon ?? item.ma_mon_hoc ?? '');
      if (!code) continue;
      const altCode = normalizeCourseCode(item.ma_mon_tt ?? '');
      const rawCredits = parseNullableCredits(item.so_tin_chi, item.so_tin_chi_tt);
      if (isExcludedTranscriptCourse({ code, altCode, credits: rawCredits })) continue;
      const credits = rawCredits ?? 0;
      const grade10 = toNullableNumber(item.diem_tk);
      const grade4 = toNullableNumber(item.diem_tk_so);
      const letterGrade = String(item.diem_tk_chu ?? '').trim();
      const ketQuaNum = toNullableNumber(item.ket_qua);
      const passed: boolean | null =
        ketQuaNum === 1 ? true : ketQuaNum === 0 ? false : grade10 !== null ? grade10 >= 4.0 : null;

      const attempt: NormalizedGradeAttempt = {
        code,
        altCode,
        credits,
        grade10,
        grade4,
        letterGrade,
        passed,
        excludeFromGpa: toNullableNumber(item.khong_tinh_diem_tbtl) === 1,
        semesterCode,
        semesterName,
      };
      upsert(code, attempt);
      if (altCode) upsert(altCode, attempt);
    }
  }
  return byCode;
}

export function reconcileAudit(params: {
  program: AuditProgram;
  grades: EiuGradesData | null;
  currentSessions: ClassSession[];
  registeredCourseCodes: string[];
  openSections: OpenCourseSection[];
  overrides: CourseManualOverrideMap;
  ieltsScore: number;
  estimateWaitingGradeAsPass?: boolean;
  waitingGradePassOverrides?: Record<string, boolean>;
  nowIso?: string;
  todayYmd?: string;
}): ReconciledAudit {
  const {
    program,
    grades,
    currentSessions,
    registeredCourseCodes,
    openSections,
    overrides,
    ieltsScore,
    estimateWaitingGradeAsPass = true,
    waitingGradePassOverrides = {},
    nowIso = new Date().toISOString(),
  } = params;
  const todayYmd = params.todayYmd || formatDateInHoChiMinh(new Date(nowIso));

  const gradeByCode = buildGradeLookup(grades);
  const transcript = summarizeTranscriptGpa(grades);

  const nonCancelledSessions = currentSessions.filter((s) => !s.isCancelled);
  const timetableStillActive = nonCancelledSessions.some((s) => !s.date || s.date >= todayYmd);

  const activeCurrentTermCodes = new Set<string>();
  const pastFinishedSessionCodes = new Set<string>();
  for (const s of nonCancelledSessions) {
    const code = normalizeCourseCode(s.subjectCode);
    if (!code) continue;
    if (timetableStillActive) {
      activeCurrentTermCodes.add(code);
    } else {
      pastFinishedSessionCodes.add(code);
    }
  }
  for (const c of registeredCourseCodes) {
    const code = normalizeCourseCode(c);
    if (code) activeCurrentTermCodes.add(code);
  }

  const openStatsByCode = new Map<string, { total: number; available: number }>();
  for (const sec of openSections) {
    const code = normalizeCourseCode(sec.normalizedCode || sec.subjectCode);
    if (!code) continue;
    const prev = openStatsByCode.get(code) ?? { total: 0, available: 0 };
    prev.total += 1;
    if (sec.remainingSeats === null || sec.remainingSeats > 0) {
      prev.available += 1;
    }
    openStatsByCode.set(code, prev);
  }

  const findGrade = (courseCode: string): NormalizedGradeAttempt | undefined => {
    for (const candidate of getMatchingCodes(courseCode)) {
      const hit = gradeByCode.get(candidate);
      if (hit) return hit;
    }
    return undefined;
  };

  const findOverride = (courseCode: string) => {
    for (const candidate of getMatchingCodes(courseCode)) {
      if (overrides[candidate]) return overrides[candidate];
    }
    return undefined;
  };

  const isCodePassedOrWaived = (courseCode: string): boolean => {
    if (findOverride(courseCode)) return true;
    const g = findGrade(courseCode);
    return g?.passed === true;
  };

  const isCodeInProgress = (courseCode: string): boolean => {
    if (isCodePassedOrWaived(courseCode)) return false;
    for (const candidate of getMatchingCodes(courseCode)) {
      if (activeCurrentTermCodes.has(candidate)) return true;
    }
    return false;
  };

  const isCodeWaitingGrade = (courseCode: string): boolean => {
    if (isCodePassedOrWaived(courseCode) || isCodeInProgress(courseCode)) return false;
    for (const candidate of getMatchingCodes(courseCode)) {
      const g = gradeByCode.get(candidate);
      if (g && g.passed === null) return true;
      if (pastFinishedSessionCodes.has(candidate) && g === undefined) return true;
    }
    return false;
  };

  const isCodeWaitingGradeEstimatedPass = (courseCode: string): boolean =>
    isCodeWaitingGrade(courseCode) &&
    isWaitingCourseEstimatedPass(courseCode, estimateWaitingGradeAsPass, waitingGradePassOverrides);

  const isCodeEverStudied = (courseCode: string): boolean => {
    if (isCodePassedOrWaived(courseCode) || isCodeInProgress(courseCode) || isCodeWaitingGrade(courseCode)) {
      return true;
    }
    return findGrade(courseCode) !== undefined;
  };

  const isCodeOpenThisTerm = (courseCode: string): boolean => {
    for (const candidate of getMatchingCodes(courseCode)) {
      const st = openStatsByCode.get(candidate);
      if (st && st.total > 0) return true;
    }
    return false;
  };

  const getOpenStats = (courseCode: string): { total: number; available: number } => {
    let total = 0;
    let available = 0;
    for (const candidate of getMatchingCodes(courseCode)) {
      const st = openStatsByCode.get(candidate);
      if (st) {
        total += st.total;
        available += st.available;
      }
    }
    return { total, available };
  };

  // Pre-compute coupled `*` sequence completion
  const sequenceMembers = new Map<string, string[]>();
  for (const bl of program.blocks) {
    for (const row of bl.courses) {
      if (row.coupledSequenceGroup) {
        const list = sequenceMembers.get(row.coupledSequenceGroup) ?? [];
        list.push(row.code);
        sequenceMembers.set(row.coupledSequenceGroup, list);
      }
    }
  }
  const sequenceCompleted = new Map<string, boolean>();
  const sequenceProjectedCompleted = new Map<string, boolean>();
  for (const [seqKey, members] of sequenceMembers.entries()) {
    sequenceCompleted.set(seqKey, members.every((m) => isCodePassedOrWaived(m)));
    sequenceProjectedCompleted.set(
      seqKey,
      members.every(
        (m) =>
          isCodePassedOrWaived(m) ||
          isCodeInProgress(m) ||
          isCodeWaitingGradeEstimatedPass(m),
      ),
    );
  }

  const blockSummaries: ReconciledBlockSummary[] = [];
  const allCourses: ReconciledCourse[] = [];
  let totalEarnedCredits = 0;
  let totalInProgressCredits = 0;
  let totalWaitingGradeCredits = 0;
  let totalEstimatedWaitingCredits = 0;
  let totalWaivedCredits = 0;

  for (const block of program.blocks) {
    const coursesOut: ReconciledCourse[] = [];
    let blockEarned = 0;
    let blockInProgress = 0;
    let blockWaitingGrade = 0;
    let blockEstimatedWaiting = 0;
    let blockProjectedCredits = 0;
    const satisfiedSubGroups = new Set<string>();
    const projectedSubGroups = new Set<string>();

    for (const row of block.courses) {
      const override = findOverride(row.code);
      const grade = findGrade(row.code);
      const openStats = getOpenStats(row.code);
      const inProg = isCodeInProgress(row.code);
      const waitingGrade = isCodeWaitingGrade(row.code);
      const isEstimatedPass = waitingGrade
        ? isWaitingCourseEstimatedPass(row.code, estimateWaitingGradeAsPass, waitingGradePassOverrides)
        : undefined;
      const seqDone = row.coupledSequenceGroup
        ? sequenceCompleted.get(row.coupledSequenceGroup) ?? false
        : true;
      const seqProjectedDone = row.coupledSequenceGroup
        ? sequenceProjectedCompleted.get(row.coupledSequenceGroup) ?? false
        : true;

      const blockedReasons: string[] = [];
      const advisoryWarnings: string[] = [];

      if (row.minIelts !== null && ieltsScore > 0 && ieltsScore < row.minIelts) {
        blockedReasons.push(`Yêu cầu IELTS ${row.minIelts.toFixed(1)}`);
      }

      for (const atom of row.prerequisites) {
        const satisfied = atom.anyOf.some((req) => {
          if (atom.kind === 'prereq') return isCodePassedOrWaived(req);
          if (atom.kind === 'prior_study') return isCodeEverStudied(req);
          // coreq (SH): passed, waived, in-progress, waiting estimated pass, OR open this term
          return (
            isCodePassedOrWaived(req) ||
            isCodeInProgress(req) ||
            isCodeWaitingGradeEstimatedPass(req) ||
            isCodeOpenThisTerm(req)
          );
        });
        if (!satisfied) {
          if (atom.kind === 'prereq') {
            const estimatedWaiting = atom.anyOf.filter((req) => isCodeWaitingGradeEstimatedPass(req));
            if (estimatedWaiting.length > 0) {
              advisoryWarnings.push(`Đợi điểm TQ: ${estimatedWaiting.join(' / ')}`);
              continue;
            }
            const unestimatedWaiting = atom.anyOf.filter(
              (req) => isCodeWaitingGrade(req) && !isCodeWaitingGradeEstimatedPass(req),
            );
            if (unestimatedWaiting.length > 0) {
              const msg = `Thiếu ${unestimatedWaiting.join(' / ')} (đợi điểm - đang tắt ước lượng Pass)`;
              if (atom.source === 'enriched_advisory' || row.advisoryPrerequisites) {
                advisoryWarnings.push(msg);
              } else {
                blockedReasons.push(msg);
              }
              continue;
            }
          }
          const suffix = atom.kind === 'prior_study' ? ' (học trước)' : atom.kind === 'coreq' ? ' (song hành)' : '';
          const msg = `Thiếu ${atom.anyOf.join(' / ')}${suffix}`;
          if (atom.source === 'enriched_advisory' || row.advisoryPrerequisites) {
            advisoryWarnings.push(msg);
          } else {
            blockedReasons.push(msg);
          }
        }
      }

      let status: ReconciledCourseStatus;
      if (override?.status === 'waived') {
        status = 'waived';
        if (seqDone) blockEarned += row.credits;
        totalWaivedCredits += row.credits;
        if (row.subGroup) satisfiedSubGroups.add(row.subGroup);
        if (seqProjectedDone) {
          blockProjectedCredits += row.credits;
          if (row.subGroup) projectedSubGroups.add(row.subGroup);
        }
      } else if (override?.status === 'passed' || grade?.passed === true) {
        status = 'passed';
        if (seqDone) blockEarned += row.credits;
        if (row.subGroup) satisfiedSubGroups.add(row.subGroup);
        if (seqProjectedDone) {
          blockProjectedCredits += row.credits;
          if (row.subGroup) projectedSubGroups.add(row.subGroup);
        }
      } else if (inProg) {
        status = 'in_progress';
        blockInProgress += row.credits;
        if (seqProjectedDone) {
          blockProjectedCredits += row.credits;
          if (row.subGroup) projectedSubGroups.add(row.subGroup);
        }
      } else if (waitingGrade) {
        status = 'waiting_grade';
        // 0 credits added to earned or current-term in-progress totals
        blockWaitingGrade += row.credits;
        if (isEstimatedPass) {
          blockEstimatedWaiting += row.credits;
          if (seqProjectedDone) {
            blockProjectedCredits += row.credits;
            if (row.subGroup) projectedSubGroups.add(row.subGroup);
          }
        }
      } else if (grade?.passed === false) {
        status = 'failed_retake';
      } else if (blockedReasons.length > 0) {
        status = 'blocked_prereq';
      } else if (openStats.total > 0) {
        status = 'eligible_open';
      } else {
        status = 'eligible_closed';
      }

      coursesOut.push({
        row,
        blockId: block.id,
        blockTitle: block.title,
        blockKind: block.kind,
        sectionTitle: block.sectionTitle,
        status,
        matchedCourseCode: grade?.code,
        grade10: grade?.grade10 ?? null,
        grade4: grade?.grade4 ?? null,
        letterGrade: grade?.letterGrade ?? '',
        semesterCode: grade?.semesterCode ?? '',
        semesterName: grade?.semesterName ?? '',
        blockedReasons,
        advisoryWarnings,
        openSectionCount: openStats.total,
        availableSeatSectionCount: openStats.available,
        isSequenceComplete: row.coupledSequenceGroup ? seqDone : undefined,
        isBlockCompleted: false,
        isEffectivelyBlockCompleted: false,
        isRedundantElectiveSubGroup: false,
        isEstimatedPass,
        manualOverride: override,
      });
    }

    const missingSubGroups = block.requiredSubGroups.filter((g) => !satisfiedSubGroups.has(g));
    const projectedMissingSubGroups = block.requiredSubGroups.filter((g) => !projectedSubGroups.has(g));
    const targetCredits =
      block.minCredits > 0
        ? block.minCredits
        : block.courses.reduce((s, r) => s + r.credits, 0);

    const minCreditsForSubGroup = (groupName: string): number => {
      let min = Number.POSITIVE_INFINITY;
      for (const r of block.courses) {
        if (r.subGroup === groupName && r.credits > 0 && r.credits < min) {
          min = r.credits;
        }
      }
      return Number.isFinite(min) ? min : 4;
    };

    const reservedSubGroupCredits = projectedMissingSubGroups.reduce(
      (sum, g) => sum + minCreditsForSubGroup(g),
      0,
    );
    const creditGap = Math.max(0, targetCredits - blockProjectedCredits);
    const isCompleted = blockEarned >= targetCredits && missingSubGroups.length === 0;
    const isEffectivelyCompleted =
      blockProjectedCredits >= targetCredits && projectedMissingSubGroups.length === 0;
    const remainingMandatoryCredits = coursesOut.reduce((sum, c) => {
      const covered =
        c.status === 'passed' ||
        c.status === 'waived' ||
        c.status === 'in_progress' ||
        (c.status === 'waiting_grade' && c.isEstimatedPass !== false);
      return covered ? sum : sum + c.row.credits;
    }, 0);
    const remainingCreditsNeeded = isEffectivelyCompleted
      ? 0
      : block.kind === 'elective_bucket'
        ? Math.max(creditGap, reservedSubGroupCredits)
        : remainingMandatoryCredits;
    const nonRequiredSubGroupBudget = Math.max(0, creditGap - reservedSubGroupCredits);

    for (const c of coursesOut) {
      c.isBlockCompleted = isCompleted;
      c.isEffectivelyBlockCompleted = isEffectivelyCompleted;
      c.isRedundantElectiveSubGroup =
        block.kind === 'elective_bucket' &&
        !isEffectivelyCompleted &&
        projectedMissingSubGroups.length > 0 &&
        (!c.row.subGroup || !projectedMissingSubGroups.includes(c.row.subGroup)) &&
        c.row.credits > nonRequiredSubGroupBudget;

      // Mark remaining un-taken courses in officially completed elective buckets as `elective_completed_excess`
      if (
        block.kind === 'elective_bucket' &&
        isCompleted &&
        (c.status === 'eligible_open' || c.status === 'eligible_closed' || c.status === 'blocked_prereq')
      ) {
        c.status = 'elective_completed_excess';
      }
    }

    const cappedEarned = block.kind === 'elective_bucket' ? Math.min(blockEarned, targetCredits) : blockEarned;
    totalEarnedCredits += cappedEarned;
    totalInProgressCredits += blockInProgress;
    totalWaitingGradeCredits += blockWaitingGrade;
    totalEstimatedWaitingCredits += blockEstimatedWaiting;

    blockSummaries.push({
      block,
      courses: coursesOut,
      earnedCredits: blockEarned,
      inProgressCredits: blockInProgress,
      waitingGradeCredits: blockWaitingGrade,
      estimatedWaitingCredits: blockEstimatedWaiting,
      projectedCredits: blockProjectedCredits,
      remainingCreditsNeeded,
      targetCredits,
      isCompleted,
      isEffectivelyCompleted,
      missingSubGroups,
      projectedMissingSubGroups,
    });
    allCourses.push(...coursesOut);
  }

  return {
    program,
    blocks: blockSummaries,
    allCourses,
    totalEarnedCredits,
    totalInProgressCredits,
    totalWaitingGradeCredits,
    totalEstimatedWaitingCredits,
    totalWaivedCredits,
    totalRequiredCredits: program.totalRequiredCredits,
    transcript,
    reconciledAt: nowIso,
  };
}
