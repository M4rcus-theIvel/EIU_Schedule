import {
  getEquivalentCourseCodes,
  normalizeCourseCode,
} from './builtInAuditPresets.ts';
import {
  doMeetingsConflict,
  doSectionsConflict,
  getMeetingPeriods,
} from './scheduleParser.ts';
import type {
  MandatoryDiagnostic,
  OpenCourseSection,
  ReconciledAudit,
  ReconciledBlockSummary,
  ReconciledCourse,
  RecommendedSchedule,
  SchedulerPreferences,
  SchedulerSolveReport,
  TimeSlotCell,
} from './types.ts';

function slotKey(dayOfWeek: number, period: number): string {
  return `${dayOfWeek}:${period}`;
}

export function getSectionLockKey(sec: OpenCourseSection): string {
  return sec.group ? `${sec.idToHoc}__${sec.group}` : sec.idToHoc;
}

export function matchesLockedSection(sec: OpenCourseSection, lockToken: string): boolean {
  const trimmed = lockToken.trim();
  if (!trimmed) return false;
  return trimmed.includes('__') ? getSectionLockKey(sec) === trimmed : sec.idToHoc === trimmed;
}

export function positiveCredits(...values: Array<number | null | undefined>): number {
  for (const val of values) {
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
      return val;
    }
  }
  return 0;
}

export function findMatchingPinnedCode(
  courseCode: string,
  pinnedCodes: readonly string[],
): string | null {
  const norm = normalizeCourseCode(courseCode);
  if (!norm) return null;
  const normalizedPins: string[] = [];
  for (const raw of pinnedCodes) {
    const pNorm = normalizeCourseCode(raw);
    if (!pNorm) continue;
    if (pNorm === norm) return pNorm;
    normalizedPins.push(pNorm);
  }
  for (const pNorm of normalizedPins) {
    if (getEquivalentCourseCodes(pNorm).includes(norm)) {
      return pNorm;
    }
  }
  return null;
}

export function groupOpenSectionsByExactCode(
  openSections: readonly OpenCourseSection[],
): Map<string, OpenCourseSection[]> {
  const map = new Map<string, OpenCourseSection[]>();
  for (const sec of openSections) {
    const code = normalizeCourseCode(sec.normalizedCode || sec.subjectCode);
    if (!code) continue;
    const list = map.get(code);
    if (list) list.push(sec);
    else map.set(code, [sec]);
  }
  return map;
}

export function resolveOpenSectionsForCourse(
  courseCode: string,
  byExactCode: ReadonlyMap<string, OpenCourseSection[]>,
): OpenCourseSection[] {
  const norm = normalizeCourseCode(courseCode);
  if (!norm) return [];
  const exact = byExactCode.get(norm);
  if (exact && exact.length > 0) return exact;
  const out: OpenCourseSection[] = [];
  const seenKeys = new Set<string>();
  for (const eq of getEquivalentCourseCodes(norm)) {
    const list = byExactCode.get(eq);
    if (!list) continue;
    for (const sec of list) {
      const key = getSectionLockKey(sec);
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      out.push(sec);
    }
  }
  return out;
}

export function findAuditCourseForOpenCode(
  courseCode: string,
  auditByExactCode: ReadonlyMap<string, ReconciledCourse>,
): ReconciledCourse | undefined {
  const norm = normalizeCourseCode(courseCode);
  if (!norm) return undefined;
  const exact = auditByExactCode.get(norm);
  if (exact) return exact;
  for (const eq of getEquivalentCourseCodes(norm)) {
    const hit = auditByExactCode.get(eq);
    if (hit) return hit;
  }
  return undefined;
}

export function sanitizeSchedulerPreferences(
  raw: Partial<SchedulerPreferences> | undefined,
  defaults: SchedulerPreferences,
): SchedulerPreferences {
  const rawPinned = Array.isArray(raw?.pinnedCourseCodes)
    ? raw.pinnedCourseCodes
    : defaults.pinnedCourseCodes;
  const pinnedCourseCodes: string[] = [];
  for (const item of rawPinned) {
    if (typeof item !== 'string') continue;
    const norm = normalizeCourseCode(item);
    if (!norm) continue;
    if (findMatchingPinnedCode(norm, pinnedCourseCodes)) continue;
    pinnedCourseCodes.push(norm);
  }

  const pinnedSectionIdsByCourse: Record<string, string> = {};
  if (
    raw?.pinnedSectionIdsByCourse &&
    typeof raw.pinnedSectionIdsByCourse === 'object' &&
    !Array.isArray(raw.pinnedSectionIdsByCourse)
  ) {
    for (const [k, v] of Object.entries(raw.pinnedSectionIdsByCourse)) {
      if (typeof v !== 'string') continue;
      const trimmedVal = v.trim();
      if (!trimmedVal) continue;
      const matched = findMatchingPinnedCode(k, pinnedCourseCodes);
      if (!matched) continue;
      if (!pinnedSectionIdsByCourse[matched]) {
        pinnedSectionIdsByCourse[matched] = trimmedVal;
      }
    }
  }

  const excludedCourseCodes = Array.isArray(raw?.excludedCourseCodes)
    ? [...new Set(raw.excludedCourseCodes.map((c) => (typeof c === 'string' ? normalizeCourseCode(c) : '')).filter(Boolean))]
    : [...defaults.excludedCourseCodes];
  const preferredLecturers = Array.isArray(raw?.preferredLecturers)
    ? raw.preferredLecturers.filter((s): s is string => typeof s === 'string').map((s) => s.trim()).filter(Boolean)
    : [...defaults.preferredLecturers];
  const avoidedLecturers = Array.isArray(raw?.avoidedLecturers)
    ? raw.avoidedLecturers.filter((s): s is string => typeof s === 'string').map((s) => s.trim()).filter(Boolean)
    : [...defaults.avoidedLecturers];
  const busySlots = Array.isArray(raw?.busySlots)
    ? raw.busySlots.filter(
        (s): s is TimeSlotCell =>
          Boolean(s) &&
          typeof s === 'object' &&
          typeof s.dayOfWeek === 'number' &&
          typeof s.period === 'number',
      )
    : [...defaults.busySlots];

  return {
    pinnedCourseCodes,
    pinnedSectionIdsByCourse,
    excludedCourseCodes,
    minCredits:
      typeof raw?.minCredits === 'number' && Number.isFinite(raw.minCredits)
        ? Math.max(0, raw.minCredits)
        : defaults.minCredits,
    maxCredits:
      typeof raw?.maxCredits === 'number' && Number.isFinite(raw.maxCredits)
        ? Math.max(0, raw.maxCredits)
        : defaults.maxCredits,
    preferFreeDays:
      typeof raw?.preferFreeDays === 'boolean' ? raw.preferFreeDays : defaults.preferFreeDays,
    minimizeGaps:
      typeof raw?.minimizeGaps === 'boolean' ? raw.minimizeGaps : defaults.minimizeGaps,
    shiftPreference: raw?.shiftPreference ?? defaults.shiftPreference,
    onlyAvailableSeats:
      typeof raw?.onlyAvailableSeats === 'boolean'
        ? raw.onlyAvailableSeats
        : defaults.onlyAvailableSeats,
    prioritizeUnlocks:
      typeof raw?.prioritizeUnlocks === 'boolean'
        ? raw.prioritizeUnlocks
        : defaults.prioritizeUnlocks,
    showExcessElectivesOfCompletedGroups: raw?.showExcessElectivesOfCompletedGroups === true,
    estimateWaitingGradeAsPass: raw?.estimateWaitingGradeAsPass !== false,
    preferredLecturers,
    avoidedLecturers,
    busySlots,
  };
}

export function deriveCanonicalSemesterKey(
  offeringsSemesterCode?: number | null,
  offeringsSemesterName?: string | null,
  fallbackTimetableSemesterCode?: number | null,
): string {
  if (
    typeof offeringsSemesterCode === 'number' &&
    Number.isInteger(offeringsSemesterCode) &&
    offeringsSemesterCode > 0
  ) {
    return String(offeringsSemesterCode);
  }
  const name = (offeringsSemesterName ?? '').trim();
  if (name) {
    const matchTerm = /(?:học\s*kỳ|hk)\s*(\d|hè|he)(?=$|\s|[-–/,]).*?(20\d{2})\s*[-–/]\s*20\d{2}/i.exec(name);
    if (matchTerm) {
      const termRaw = matchTerm[1].toLowerCase();
      const termDigit = termRaw === 'hè' || termRaw === 'he' ? '3' : termRaw;
      return `${matchTerm[2]}${termDigit}`;
    }
    const fiveDigit = /\b(20\d{3})\b/.exec(name);
    if (fiveDigit) {
      return fiveDigit[1];
    }
    // Preserve distinct named terms (e.g. summer/special terms) before falling back to timetable code
    return name.toLowerCase().replace(/\s+/g, '_');
  }
  if (
    typeof fallbackTimetableSemesterCode === 'number' &&
    Number.isInteger(fallbackTimetableSemesterCode) &&
    fallbackTimetableSemesterCode > 0
  ) {
    return String(fallbackTimetableSemesterCode);
  }
  return 'default_term';
}

export function isAuditCourseSuggestible(
  course: ReconciledCourse,
  opts?: {
    showExcessElectivesOfCompletedGroups?: boolean;
    dismissedSet?: ReadonlySet<string>;
    pinnedSet?: ReadonlySet<string>;
  },
): boolean {
  if (
    course.status === 'passed' ||
    course.status === 'waived' ||
    course.status === 'in_progress'
  ) {
    return false;
  }
  if (course.status === 'waiting_grade' && course.isEstimatedPass !== false) {
    return false;
  }
  const code = normalizeCourseCode(course.row.code);
  if (opts?.dismissedSet?.has(code)) {
    return false;
  }
  if (course.blockedReasons.length > 0) {
    return false;
  }
  const inCompletedOrRedundant =
    course.isEffectivelyBlockCompleted ||
    course.isBlockCompleted ||
    course.status === 'elective_completed_excess' ||
    course.isRedundantElectiveSubGroup;
  if (
    inCompletedOrRedundant &&
    !opts?.showExcessElectivesOfCompletedGroups &&
    !opts?.pinnedSet?.has(code)
  ) {
    return false;
  }
  return true;
}

function minSubGroupCredits(bl: ReconciledBlockSummary, groupName: string): number {
  let min = Number.POSITIVE_INFINITY;
  for (const c of bl.courses) {
    if (c.row.subGroup === groupName && c.row.credits > 0 && c.row.credits < min) {
      min = c.row.credits;
    }
  }
  return Number.isFinite(min) ? min : 4;
}

export function sectionHitsAnyBusySlot(
  section: OpenCourseSection,
  busySet: Set<string>,
): boolean {
  if (busySet.size === 0) return false;
  for (const m of section.meetings) {
    for (const p of getMeetingPeriods(m)) {
      if (busySet.has(slotKey(m.dayOfWeek, p))) return true;
    }
  }
  return false;
}

export function sectionFitsAllowedSlots(
  section: OpenCourseSection,
  allowedSet: Set<string>,
): boolean {
  if (section.meetings.length === 0) return false;
  if (allowedSet.size === 0) return true;
  for (const m of section.meetings) {
    for (const p of getMeetingPeriods(m)) {
      if (!allowedSet.has(slotKey(m.dayOfWeek, p))) return false;
    }
  }
  return true;
}

export type TimeSlotMatchMode = 'overlap_any' | 'fit_only';

export function findSectionsFittingTimeFilter(params: {
  openSections: OpenCourseSection[];
  selectedSlots: TimeSlotCell[];
  matchMode?: TimeSlotMatchMode;
  existingSections?: OpenCourseSection[];
  audit?: ReconciledAudit | null;
  onlyAuditRemaining?: boolean;
  showExcessElectivesOfCompletedGroups?: boolean;
  dismissedCourseCodes?: string[];
  onlyAvailableSeats?: boolean;
  lecturerQuery?: string;
}): OpenCourseSection[] {
  const {
    openSections,
    selectedSlots,
    matchMode = 'overlap_any',
    existingSections = [],
    audit,
    onlyAuditRemaining = false,
    showExcessElectivesOfCompletedGroups = false,
    dismissedCourseCodes = [],
    onlyAvailableSeats = false,
    lecturerQuery = '',
  } = params;

  const allowedSet = new Set(selectedSlots.map((c) => slotKey(c.dayOfWeek, c.period)));
  const dismissedSet = new Set(dismissedCourseCodes.map((c) => normalizeCourseCode(c)).filter(Boolean));
  const q = lecturerQuery.trim().toLowerCase();

  const auditStatusByCode = new Map<string, ReconciledCourse>();
  if (audit) {
    for (const c of audit.allCourses) {
      auditStatusByCode.set(normalizeCourseCode(c.row.code), c);
    }
  }

  return openSections.filter((sec) => {
    const normCode = normalizeCourseCode(sec.normalizedCode);
    if (dismissedSet.has(normCode)) return false;
    if (onlyAvailableSeats && sec.remainingSeats !== null && sec.remainingSeats <= 0) {
      return false;
    }
    if (q) {
      const hitLecturer = sec.lecturers.some((gv) => gv.toLowerCase().includes(q));
      const hitCourse =
        sec.subjectCode.toLowerCase().includes(q) ||
        sec.subjectName.toLowerCase().includes(q);
      if (!hitLecturer && !hitCourse) return false;
    }
    if (onlyAuditRemaining && audit) {
      const rec = auditStatusByCode.get(normCode);
      if (!rec) return false;
      if (
        !isAuditCourseSuggestible(rec, {
          showExcessElectivesOfCompletedGroups,
          dismissedSet,
        })
      ) {
        return false;
      }
    }
    if (allowedSet.size > 0) {
      const matched =
        matchMode === 'fit_only'
          ? sectionFitsAllowedSlots(sec, allowedSet)
          : sectionHitsAnyBusySlot(sec, allowedSet);
      if (!matched) return false;
    }
    for (const fixed of existingSections) {
      if (fixed.normalizedCode === sec.normalizedCode) return false;
      if (doSectionsConflict(fixed, sec)) return false;
    }
    return true;
  });
}

function sectionTimeSignature(sec: OpenCourseSection): string {
  return [...sec.meetings]
    .map((m) => `${m.dayOfWeek}-${m.startMinutes}-${m.endMinutes}`)
    .sort()
    .join('|');
}

function computeScheduleMetrics(
  chosen: OpenCourseSection[],
  courseMeta: Map<string, ReconciledCourse>,
  prefs: SchedulerPreferences,
): {
  freeWeekdays: number;
  totalGapPeriods: number;
  score: number;
  tags: string[];
  reasons: string[];
} {
  const byDay = new Map<number, Array<{ start: number; end: number }>>();
  let earliestPenalty = 0;
  let shiftBonus = 0;
  let lecturerBonus = 0;
  let unlockBonus = 0;
  let priorityBonus = 0;

  const prefLects = prefs.preferredLecturers.map((s) => s.trim().toLowerCase()).filter(Boolean);
  const avoidLects = prefs.avoidedLecturers.map((s) => s.trim().toLowerCase()).filter(Boolean);

  for (const sec of chosen) {
    const rec = courseMeta.get(normalizeCourseCode(sec.normalizedCode));
    if (rec) {
      const inCompletedGroup =
        rec.isEffectivelyBlockCompleted ||
        rec.isBlockCompleted ||
        rec.status === 'elective_completed_excess' ||
        rec.isRedundantElectiveSubGroup;
      if (inCompletedGroup) {
        priorityBonus -= 18;
      } else {
        if (
          rec.status === 'failed_retake' ||
          (rec.status === 'waiting_grade' && rec.isEstimatedPass === false)
        ) {
          priorityBonus += 25;
        } else if (rec.blockKind === 'mandatory') {
          priorityBonus += 12;
        }
        if (/ADVANCED|CAPSTONE/i.test(rec.sectionTitle ?? '')) {
          priorityBonus += 8;
        }
        if (prefs.prioritizeUnlocks) {
          unlockBonus += rec.row.transitiveUnlockCount * 6;
        }
      }
    }

    const lectLower = sec.lecturers.map((g) => g.toLowerCase());
    if (prefLects.some((p) => lectLower.some((g) => g.includes(p)))) {
      lecturerBonus += 18;
    }
    if (avoidLects.some((a) => lectLower.some((g) => g.includes(a)))) {
      lecturerBonus -= 40;
    }

    for (const m of sec.meetings) {
      const list = byDay.get(m.dayOfWeek) ?? [];
      list.push({ start: m.startMinutes, end: m.endMinutes });
      byDay.set(m.dayOfWeek, list);

      if (prefs.shiftPreference === 'morning') {
        shiftBonus += m.endMinutes <= 12 * 60 + 30 ? 8 : -10;
      } else if (prefs.shiftPreference === 'afternoon') {
        shiftBonus += m.startMinutes >= 12 * 60 + 30 ? 8 : -10;
      } else if (prefs.shiftPreference === 'avoid_early') {
        if (m.startMinutes < 8 * 60 + 30) earliestPenalty += 12;
      }
    }
  }

  // Count free weekdays across Mon..Sat (2..7)
  let usedWeekdays = 0;
  for (let dow = 2; dow <= 7; dow++) {
    if ((byDay.get(dow)?.length ?? 0) > 0) usedWeekdays += 1;
  }
  const freeWeekdays = Math.max(0, 6 - usedWeekdays);

  // Intra-day gap periods (30-min units)
  let totalGapPeriods = 0;
  for (const intervals of byDay.values()) {
    const sorted = [...intervals].sort((a, b) => a.start - b.start);
    for (let i = 1; i < sorted.length; i++) {
      const gapMin = sorted[i].start - sorted[i - 1].end;
      if (gapMin > 0) {
        totalGapPeriods += Math.round(gapMin / 30);
      }
    }
  }

  const freeDayScore = prefs.preferFreeDays ? freeWeekdays * 35 : freeWeekdays * 5;
  const gapPenalty = prefs.minimizeGaps ? totalGapPeriods * 3.5 : 0;
  const totalCredits = chosen.reduce((s, x) => s + x.credits, 0);
  const creditScore = totalCredits * 1.5;

  const score = Math.round(
    (freeDayScore + priorityBonus + unlockBonus + lecturerBonus + shiftBonus + creditScore - gapPenalty - earliestPenalty) *
      10,
  ) / 10;

  const tags: string[] = [];
  const reasons: string[] = [];
  if (freeWeekdays >= 2) {
    tags.push(`Nghỉ ${freeWeekdays} ngày/tuần`);
    reasons.push(`Tối ưu gom lịch giúp có ${freeWeekdays} ngày nghỉ trọn vẹn (T2–T7).`);
  }
  if (totalGapPeriods === 0) {
    tags.push('Không chờ trống');
    reasons.push('Các ca học liền mạch, không có tiết trống ngồi chờ giữa ngày.');
  } else {
    tags.push(`${Math.round(totalGapPeriods * 0.5 * 10) / 10}h chờ`);
  }
  if (unlockBonus > 0) {
    tags.push('Mở đường tiên quyết');
    reasons.push('Ưu tiên các môn giúp mở khóa nhiều môn học kỳ tiếp theo.');
  }
  if (lecturerBonus > 0) {
    tags.push('Có GV ưu tiên');
    reasons.push('Bao gồm lớp của giảng viên bạn ưu tiên.');
  }

  return { freeWeekdays, totalGapPeriods, score, tags, reasons };
}

function satisfiesCoreqs(
  chosen: OpenCourseSection[],
  courseMeta: Map<string, ReconciledCourse>,
  requestedPinnedCodes: readonly string[],
): boolean {
  const chosenCodes = new Set(chosen.map((s) => normalizeCourseCode(s.normalizedCode)));
  for (const sec of chosen) {
    if (findMatchingPinnedCode(sec.normalizedCode, requestedPinnedCodes) !== null) {
      continue;
    }
    const rec = findAuditCourseForOpenCode(sec.normalizedCode, courseMeta);
    if (!rec) continue;
    for (const atom of rec.row.prerequisites) {
      if (atom.kind !== 'coreq') continue;
      // Only enforce if the co-req itself is neither passed nor already in progress (blocked_prereq would already be filtered)
      const satisfied = atom.anyOf.some((code) => chosenCodes.has(normalizeCourseCode(code)));
      if (!satisfied && rec.blockedReasons.length > 0) {
        return false;
      }
    }
  }
  return true;
}

/**
 * 2-stage Branch-and-Bound Auto-Scheduler with strict 100% mandatory course/section
 * enforcement, equivalent-code resolution, automatic max-credit raising, equivalence
 * pruning, node/time budgets, conflict diagnostics, and backup section attachment.
 */
export function solveRecommendedSchedules(params: {
  audit: ReconciledAudit | null;
  openSections: OpenCourseSection[];
  preferences: SchedulerPreferences;
  dismissedCourseCodes?: string[];
  maxResults?: number;
  maxNodes?: number;
  maxTimeMs?: number;
}): SchedulerSolveReport {
  const {
    audit,
    openSections,
    preferences,
    dismissedCourseCodes = [],
    maxResults = 5,
    maxNodes = 8000,
    maxTimeMs = 180,
  } = params;

  const showExcess = preferences.showExcessElectivesOfCompletedGroups === true;
  const busySet = new Set(preferences.busySlots.map((c) => slotKey(c.dayOfWeek, c.period)));
  const avoidLects = preferences.avoidedLecturers.map((s) => s.trim().toLowerCase()).filter(Boolean);

  // Normalize & equivalent-deduplicate mandatory courses
  const requestedPinnedCodes: string[] = [];
  for (const raw of preferences.pinnedCourseCodes) {
    const norm = normalizeCourseCode(raw);
    if (!norm) continue;
    if (findMatchingPinnedCode(norm, requestedPinnedCodes)) continue;
    requestedPinnedCodes.push(norm);
  }
  const exactPinnedSet = new Set(requestedPinnedCodes);

  // Map optional section locks onto canonical retained mandatory codes
  const lockedSectionByCourse = new Map<string, string>();
  if (
    preferences.pinnedSectionIdsByCourse &&
    typeof preferences.pinnedSectionIdsByCourse === 'object'
  ) {
    for (const [rawCode, rawToken] of Object.entries(preferences.pinnedSectionIdsByCourse)) {
      if (typeof rawToken !== 'string') continue;
      const token = rawToken.trim();
      if (!token) continue;
      const canonical = findMatchingPinnedCode(rawCode, requestedPinnedCodes);
      if (canonical && !lockedSectionByCourse.has(canonical)) {
        lockedSectionByCourse.set(canonical, token);
      }
    }
  }

  const courseMeta = new Map<string, ReconciledCourse>();
  const blockSummaryById = new Map<string, ReconciledBlockSummary>();
  if (audit) {
    for (const c of audit.allCourses) {
      courseMeta.set(normalizeCourseCode(c.row.code), c);
    }
    for (const b of audit.blocks) {
      blockSummaryById.set(b.block.id, b);
    }
  }

  const allOpenByExactCode = groupOpenSectionsByExactCode(openSections);

  // Track open codes covered by mandatory courses so equivalents aren't picked twice or suppressed by dismissals
  const pinnedCoveredOpenCodes = new Set<string>();
  for (const p of requestedPinnedCodes) {
    pinnedCoveredOpenCodes.add(p);
    for (const sec of resolveOpenSectionsForCourse(p, allOpenByExactCode)) {
      const sNorm = normalizeCourseCode(sec.normalizedCode || sec.subjectCode);
      if (sNorm && (sNorm === p || !exactPinnedSet.has(sNorm))) {
        pinnedCoveredOpenCodes.add(sNorm);
      }
    }
    for (const eq of getEquivalentCourseCodes(p)) {
      if (eq === p || !exactPinnedSet.has(eq)) {
        pinnedCoveredOpenCodes.add(eq);
      }
    }
  }

  const excludedSet = new Set<string>();
  for (const raw of [...preferences.excludedCourseCodes, ...dismissedCourseCodes]) {
    const code = normalizeCourseCode(raw);
    if (!code || pinnedCoveredOpenCodes.has(code)) continue;
    excludedSet.add(code);
  }

  const passesSeatFilter = (sec: OpenCourseSection): boolean =>
    !(preferences.onlyAvailableSeats && sec.remainingSeats !== null && sec.remainingSeats <= 0);
  const passesLecturerFilter = (sec: OpenCourseSection): boolean =>
    avoidLects.length === 0 ||
    !sec.lecturers.some((g) => avoidLects.some((a) => g.toLowerCase().includes(a)));
  const passesBusyFilter = (sec: OpenCourseSection): boolean =>
    !sectionHitsAnyBusySlot(sec, busySet);
  const passesAllFilters = (sec: OpenCourseSection): boolean =>
    passesSeatFilter(sec) && passesLecturerFilter(sec) && passesBusyFilter(sec);

  // Validate mandatory courses strictly and calculate mandatory total credits
  const diagnostics: MandatoryDiagnostic[] = [];
  const mandatoryPrimaryBySlot = new Map<string, OpenCourseSection[]>();
  const backupPoolBySlot = new Map<string, OpenCourseSection[]>();
  let mandatoryCredits = 0;

  for (const p of requestedPinnedCodes) {
    const allOpen = resolveOpenSectionsForCourse(p, allOpenByExactCode);
    const auditRec = findAuditCourseForOpenCode(p, courseMeta);
    const lockToken = lockedSectionByCourse.get(p);
    const lockedCandidate = lockToken
      ? allOpen.find((s) => matchesLockedSection(s, lockToken))
      : undefined;

    mandatoryCredits += positiveCredits(
      lockedCandidate?.credits,
      allOpen[0]?.credits,
      auditRec?.row.credits,
    );

    const allFilterPassing = allOpen.filter(passesAllFilters);
    backupPoolBySlot.set(p, allFilterPassing);

    if (allOpen.length === 0) {
      diagnostics.push({
        kind: 'no_open_sections',
        courseCodes: [p],
        message: `Môn bắt buộc ${p} hiện không có nhóm lớp nào mở trong học kỳ này.`,
      });
      continue;
    }

    if (lockToken) {
      if (!lockedCandidate) {
        diagnostics.push({
          kind: 'locked_section_missing',
          courseCodes: [p],
          lockedSectionCourseCode: p,
          message: `Nhóm lớp đã khóa của môn bắt buộc ${p} không còn tồn tại trong danh sách mở kỳ này — hãy chọn lại nhóm hoặc đổi về Tự động.`,
        });
        continue;
      }

      const otherValidCount = allFilterPassing.filter(
        (s) => s.idToHoc !== lockedCandidate.idToHoc || s.group !== lockedCandidate.group,
      ).length;
      const otherHint =
        otherValidCount > 0 ? ` (môn này vẫn còn ${otherValidCount} nhóm khác hợp lệ)` : '';

      if (!passesSeatFilter(lockedCandidate)) {
        diagnostics.push({
          kind: 'all_full_seats',
          courseCodes: [p],
          lockedSectionCourseCode: p,
          message: `${p} (Nhóm ${lockedCandidate.group || '-'}) đã hết chỗ (0 slot) khi đang bật "Chỉ lớp còn chỗ"${otherHint}.`,
        });
        continue;
      }
      if (!passesLecturerFilter(lockedCandidate)) {
        diagnostics.push({
          kind: 'avoided_lecturer',
          courseCodes: [p],
          lockedSectionCourseCode: p,
          message: `${p} (Nhóm ${lockedCandidate.group || '-'}) thuộc giảng viên bạn đang đặt ở ô "Né GV"${otherHint}.`,
        });
        continue;
      }
      if (!passesBusyFilter(lockedCandidate)) {
        diagnostics.push({
          kind: 'hits_busy_slots',
          courseCodes: [p],
          lockedSectionCourseCode: p,
          message: `${p} (Nhóm ${lockedCandidate.group || '-'}) trùng với ô giờ bận cá nhân bạn đã khóa${otherHint}.`,
        });
        continue;
      }

      mandatoryPrimaryBySlot.set(p, [lockedCandidate]);
      continue;
    }

    const afterSeats = allOpen.filter(passesSeatFilter);
    if (afterSeats.length === 0) {
      diagnostics.push({
        kind: 'all_full_seats',
        courseCodes: [p],
        message: `Tất cả ${allOpen.length} nhóm của môn bắt buộc ${p} đều đã hết chỗ (0 slot) khi đang bật "Chỉ lớp còn chỗ".`,
      });
      continue;
    }
    const afterLect = afterSeats.filter(passesLecturerFilter);
    if (afterLect.length === 0) {
      diagnostics.push({
        kind: 'avoided_lecturer',
        courseCodes: [p],
        message: `Tất cả nhóm còn chỗ của môn bắt buộc ${p} đều thuộc giảng viên nằm trong ô "Né GV".`,
      });
      continue;
    }
    const afterBusy = afterLect.filter(passesBusyFilter);
    if (afterBusy.length === 0) {
      diagnostics.push({
        kind: 'hits_busy_slots',
        courseCodes: [p],
        message: `Tất cả nhóm khả dụng của môn bắt buộc ${p} đều trùng khung giờ bận cá nhân bạn đã khóa.`,
      });
      continue;
    }
    mandatoryPrimaryBySlot.set(p, afterBusy);
  }

  const minCredits = Math.max(0, preferences.minCredits);
  const rawMaxCredits = Math.max(minCredits, preferences.maxCredits);
  const effectiveMaxCredits = Math.max(rawMaxCredits, mandatoryCredits);
  const autoRaisedMaxCreditsFrom = effectiveMaxCredits > rawMaxCredits ? rawMaxCredits : null;

  const sectionsConflictStrictly = (a: OpenCourseSection, b: OpenCourseSection): boolean =>
    doSectionsConflict(a, b) ||
    getSectionLockKey(a) === getSectionLockKey(b) ||
    a.normalizedCode === b.normalizedCode;

  const formatSlotLabel = (slotCode: string): string => {
    const lockToken = lockedSectionByCourse.get(slotCode);
    if (!lockToken) return slotCode;
    const sec = mandatoryPrimaryBySlot.get(slotCode)?.[0];
    return sec ? `${slotCode} (Nhóm ${sec.group || '-'})` : slotCode;
  };

  const collectPairwiseConflicts = (validSlots: readonly string[]): MandatoryDiagnostic[] => {
    const out: MandatoryDiagnostic[] = [];
    for (let i = 0; i < validSlots.length; i++) {
      for (let j = i + 1; j < validSlots.length; j++) {
        const a = validSlots[i];
        const b = validSlots[j];
        const listA = mandatoryPrimaryBySlot.get(a) ?? [];
        const listB = mandatoryPrimaryBySlot.get(b) ?? [];
        if (listA.length === 0 || listB.length === 0) continue;
        const allClash = listA.every((sa) => listB.every((sb) => sectionsConflictStrictly(sa, sb)));
        if (allClash) {
          out.push({
            kind: 'pairwise_time_conflict',
            courseCodes: [a, b],
            message: `Trùng lịch bắt buộc giữa ${formatSlotLabel(a)} và ${formatSlotLabel(b)} — mọi nhóm khả dụng của hai môn đều chồng giờ nhau.`,
          });
        }
      }
    }
    return out;
  };

  if (diagnostics.length > 0) {
    const validSlots = requestedPinnedCodes.filter((p) => mandatoryPrimaryBySlot.has(p));
    diagnostics.push(...collectPairwiseConflicts(validSlots));
    return {
      recommendations: [],
      effectiveMinCredits: minCredits,
      effectiveMaxCredits,
      autoRaisedMaxCreditsFrom,
      mandatoryCredits,
      diagnostics,
    };
  }

  // Group eligible optional sections by normalized course code (excluding any covered mandatory code)
  const optionalSectionsByCode = new Map<string, OpenCourseSection[]>();
  for (const sec of openSections) {
    const code = normalizeCourseCode(sec.normalizedCode || sec.subjectCode);
    if (!code || pinnedCoveredOpenCodes.has(code) || excludedSet.has(code)) continue;
    if (!passesAllFilters(sec)) continue;

    if (audit) {
      const rec = findAuditCourseForOpenCode(code, courseMeta);
      if (!rec) continue;
      if (
        !isAuditCourseSuggestible(rec, {
          showExcessElectivesOfCompletedGroups: showExcess,
          dismissedSet: excludedSet,
          pinnedSet: exactPinnedSet,
        })
      ) {
        continue;
      }
    }

    const list = optionalSectionsByCode.get(code) ?? [];
    list.push(sec);
    optionalSectionsByCode.set(code, list);
  }

  const dedupeRepresentatives = (sections: readonly OpenCourseSection[]): OpenCourseSection[] => {
    const bySig = new Map<string, OpenCourseSection>();
    for (const sec of sections) {
      const sig = sectionTimeSignature(sec);
      const prev = bySig.get(sig);
      if (!prev || (sec.remainingSeats ?? 999) > (prev.remainingSeats ?? 999)) {
        bySig.set(sig, sec);
      }
    }
    return [...bySig.values()];
  };

  // Deduplicate representatives for mandatory slots and sort by ascending rep count (MRV heuristic)
  const mandatoryRepsBySlot = new Map<string, OpenCourseSection[]>();
  for (const p of requestedPinnedCodes) {
    mandatoryRepsBySlot.set(p, dedupeRepresentatives(mandatoryPrimaryBySlot.get(p) ?? []));
  }
  const pinnedSlots = [...requestedPinnedCodes].sort((a, b) => {
    const diff = (mandatoryRepsBySlot.get(a)?.length ?? 0) - (mandatoryRepsBySlot.get(b)?.length ?? 0);
    return diff !== 0 ? diff : a.localeCompare(b);
  });

  // Order optional courses: uncompleted group -> retake/estimated fail -> mandatory -> advanced/capstone -> missing required sub-group -> unlock count -> code
  const optionalList = [...optionalSectionsByCode.keys()]
    .sort((a, b) => {
      const ra = findAuditCourseForOpenCode(a, courseMeta);
      const rb = findAuditCourseForOpenCode(b, courseMeta);
      const aOpenGroup =
        ra &&
        (ra.isEffectivelyBlockCompleted ||
          ra.isBlockCompleted ||
          ra.status === 'elective_completed_excess' ||
          ra.isRedundantElectiveSubGroup)
          ? 0
          : 1;
      const bOpenGroup =
        rb &&
        (rb.isEffectivelyBlockCompleted ||
          rb.isBlockCompleted ||
          rb.status === 'elective_completed_excess' ||
          rb.isRedundantElectiveSubGroup)
          ? 0
          : 1;
      if (aOpenGroup !== bOpenGroup) return bOpenGroup - aOpenGroup;
      const aRetake =
        ra && (ra.status === 'failed_retake' || (ra.status === 'waiting_grade' && ra.isEstimatedPass === false))
          ? 1
          : 0;
      const bRetake =
        rb && (rb.status === 'failed_retake' || (rb.status === 'waiting_grade' && rb.isEstimatedPass === false))
          ? 1
          : 0;
      if (aRetake !== bRetake) return bRetake - aRetake;
      const aMand = ra?.blockKind === 'mandatory' ? 1 : 0;
      const bMand = rb?.blockKind === 'mandatory' ? 1 : 0;
      if (aMand !== bMand) return bMand - aMand;
      const aAdv = ra && /ADVANCED|CAPSTONE/i.test(ra.sectionTitle ?? '') ? 1 : 0;
      const bAdv = rb && /ADVANCED|CAPSTONE/i.test(rb.sectionTitle ?? '') ? 1 : 0;
      if (aAdv !== bAdv) return bAdv - aAdv;
      const aMissSub =
        ra?.row.subGroup &&
        blockSummaryById.get(ra.blockId)?.projectedMissingSubGroups.includes(ra.row.subGroup)
          ? 1
          : 0;
      const bMissSub =
        rb?.row.subGroup &&
        blockSummaryById.get(rb.blockId)?.projectedMissingSubGroups.includes(rb.row.subGroup)
          ? 1
          : 0;
      if (aMissSub !== bMissSub) return bMissSub - aMissSub;
      const uDiff = (rb?.row.transitiveUnlockCount ?? 0) - (ra?.row.transitiveUnlockCount ?? 0);
      if (uDiff !== 0) return uDiff;
      return a.localeCompare(b);
    })
    .slice(0, 18);

  const poolSlots = [...pinnedSlots, ...optionalList];

  if (poolSlots.length === 0) {
    return {
      recommendations: [],
      effectiveMinCredits: minCredits,
      effectiveMaxCredits,
      autoRaisedMaxCreditsFrom,
      mandatoryCredits,
      diagnostics: [],
    };
  }

  const canPickCourseIntoBuckets = (
    chosen: OpenCourseSection[],
    nextCode: string,
    nextCredits: number,
  ): boolean => {
    if (showExcess || !audit) return true;
    const rec = findAuditCourseForOpenCode(nextCode, courseMeta);
    const bl = rec ? blockSummaryById.get(rec.blockId) : undefined;
    if (!rec || !bl || bl.block.kind !== 'elective_bucket') return true;

    let alreadyPickedCredits = 0;
    const pickedSubGroups = new Set<string>();
    for (const s of chosen) {
      const sRec = findAuditCourseForOpenCode(s.normalizedCode, courseMeta);
      if (sRec && sRec.blockId === bl.block.id) {
        alreadyPickedCredits += s.credits;
        if (sRec.row.subGroup) pickedSubGroups.add(sRec.row.subGroup);
      }
    }

    const creditGap = Math.max(0, bl.targetCredits - bl.projectedCredits);
    const remainingSubGroups = bl.projectedMissingSubGroups.filter((g) => !pickedSubGroups.has(g));
    if (remainingSubGroups.length === 0) {
      return alreadyPickedCredits < creditGap;
    }
    const satisfiesMissingSubGroup = Boolean(
      rec.row.subGroup && remainingSubGroups.includes(rec.row.subGroup),
    );
    if (satisfiesMissingSubGroup) return true;

    const reservedForRemaining = remainingSubGroups.reduce(
      (sum, g) => sum + minSubGroupCredits(bl, g),
      0,
    );
    return alreadyPickedCredits + nextCredits <= creditGap - reservedForRemaining;
  };

  const representativesBySlot = new Map<string, OpenCourseSection[]>();
  for (const p of pinnedSlots) {
    representativesBySlot.set(p, mandatoryRepsBySlot.get(p) ?? []);
  }
  for (const code of optionalList) {
    representativesBySlot.set(code, dedupeRepresentatives(optionalSectionsByCode.get(code) ?? []));
  }

  const startedAt = Date.now();
  let expandedNodes = 0;
  let mainBudgetExceeded = false;
  const solutions: RecommendedSchedule[] = [];
  const seenSignatures = new Set<string>();

  const hasConflict = (chosen: OpenCourseSection[], candidate: OpenCourseSection): boolean => {
    for (const c of chosen) {
      if (c.normalizedCode === candidate.normalizedCode) return true;
      if (getSectionLockKey(c) === getSectionLockKey(candidate)) return true;
      if (c.meetings.length === 0 || candidate.meetings.length === 0) continue;
      for (const ma of c.meetings) {
        for (const mb of candidate.meetings) {
          if (doMeetingsConflict(ma, mb)) return true;
        }
      }
    }
    return false;
  };

  const maybeRecord = (
    chosen: OpenCourseSection[],
    chosenSlotBySectionKey: Map<string, string>,
    mandatorySatisfiedCount: number,
    credits: number,
  ) => {
    if (chosen.length === 0) return;
    if (credits < minCredits || credits > effectiveMaxCredits) return;
    if (mandatorySatisfiedCount !== pinnedSlots.length) return;
    if (!satisfiesCoreqs(chosen, courseMeta, requestedPinnedCodes)) return;

    const sig = [...chosen]
      .map((s) => `${s.normalizedCode}:${sectionTimeSignature(s)}`)
      .sort()
      .join(';;');
    if (seenSignatures.has(sig)) return;
    seenSignatures.add(sig);

    const metrics = computeScheduleMetrics(chosen, courseMeta, preferences);

    // Attach up to 3 compatible backup sections per course keyed strictly by sec.normalizedCode
    const backups: Record<string, OpenCourseSection[]> = {};
    for (const sec of chosen) {
      const others = chosen.filter((x) => getSectionLockKey(x) !== getSectionLockKey(sec));
      const slotCode = chosenSlotBySectionKey.get(getSectionLockKey(sec));
      const pool = slotCode
        ? (backupPoolBySlot.get(slotCode) ?? [])
        : (optionalSectionsByCode.get(normalizeCourseCode(sec.normalizedCode)) ?? []);
      const candidates = pool
        .filter((alt) => alt.idToHoc !== sec.idToHoc || alt.group !== sec.group)
        .filter((alt) => !others.some((o) => doSectionsConflict(o, alt)))
        .sort((a, b) => (b.remainingSeats ?? -1) - (a.remainingSeats ?? -1))
        .slice(0, 3);
      if (candidates.length > 0) {
        backups[sec.normalizedCode] = candidates;
      }
    }

    solutions.push({
      id: `sched-${solutions.length + 1}`,
      sections: chosen.slice(),
      backupSectionsByCourse: backups,
      totalCredits: credits,
      freeWeekdays: metrics.freeWeekdays,
      totalGapPeriods: metrics.totalGapPeriods,
      score: metrics.score,
      tags: metrics.tags,
      reasons: metrics.reasons,
    });
  };

  const sectionCreditForDfs = (sec: OpenCourseSection, slotCode: string): number =>
    positiveCredits(sec.credits, findAuditCourseForOpenCode(slotCode, courseMeta)?.row.credits);

  const chosenSlotBySectionKey = new Map<string, string>();
  const dfs = (
    idx: number,
    chosen: OpenCourseSection[],
    mandatorySatisfiedCount: number,
    credits: number,
  ) => {
    expandedNodes += 1;
    if (expandedNodes > maxNodes || Date.now() - startedAt > maxTimeMs) {
      mainBudgetExceeded = true;
      return;
    }

    if (idx === poolSlots.length) {
      maybeRecord(chosen, chosenSlotBySectionKey, mandatorySatisfiedCount, credits);
      return;
    }

    const slotCode = poolSlots[idx];
    const isMandatorySlot = idx < pinnedSlots.length;
    const reps = representativesBySlot.get(slotCode) ?? [];

    // Early record when credits already satisfy target window and all mandatory slots are assigned
    if (!isMandatorySlot && credits >= minCredits && credits <= effectiveMaxCredits) {
      maybeRecord(chosen, chosenSlotBySectionKey, mandatorySatisfiedCount, credits);
    }

    for (const sec of reps) {
      const nextCredits = credits + sectionCreditForDfs(sec, slotCode);
      if (nextCredits > effectiveMaxCredits) continue;
      if (!isMandatorySlot && !canPickCourseIntoBuckets(chosen, slotCode, nextCredits - credits)) {
        continue;
      }
      if (hasConflict(chosen, sec)) continue;
      const lockKey = getSectionLockKey(sec);
      chosen.push(sec);
      if (isMandatorySlot) chosenSlotBySectionKey.set(lockKey, slotCode);
      dfs(idx + 1, chosen, isMandatorySlot ? mandatorySatisfiedCount + 1 : mandatorySatisfiedCount, nextCredits);
      if (isMandatorySlot) chosenSlotBySectionKey.delete(lockKey);
      chosen.pop();
      if (expandedNodes > maxNodes || Date.now() - startedAt > maxTimeMs) {
        mainBudgetExceeded = true;
        return;
      }
    }

    // Skipping is allowed ONLY for optional courses
    if (!isMandatorySlot) {
      dfs(idx + 1, chosen, mandatorySatisfiedCount, credits);
    }
  };

  dfs(0, [], 0, 0);

  if (solutions.length === 0 && pinnedSlots.length > 0) {
    diagnostics.push(...collectPairwiseConflicts(pinnedSlots));

    if (diagnostics.length === 0) {
      // Mandatory-only feasibility check to distinguish multi-way clashes, below-min credits, and budget exhaustion
      const feasStart = Date.now();
      let feasNodes = 0;
      let feasibilityBudgetExceeded = false;
      let firstFeasible: { sections: OpenCourseSection[]; slotMap: Map<string, string>; credits: number } | null = null;
      const feasSlotMap = new Map<string, string>();

      const dfsMandatoryOnly = (idx: number, chosen: OpenCourseSection[], credits: number) => {
        if (firstFeasible) return;
        feasNodes += 1;
        if (feasNodes > 16000 || Date.now() - feasStart > 250) {
          feasibilityBudgetExceeded = true;
          return;
        }
        if (idx === pinnedSlots.length) {
          firstFeasible = {
            sections: chosen.slice(),
            slotMap: new Map(feasSlotMap),
            credits,
          };
          return;
        }
        const slotCode = pinnedSlots[idx];
        const reps = mandatoryRepsBySlot.get(slotCode) ?? [];
        for (const sec of reps) {
          if (hasConflict(chosen, sec)) continue;
          const lockKey = getSectionLockKey(sec);
          chosen.push(sec);
          feasSlotMap.set(lockKey, slotCode);
          dfsMandatoryOnly(idx + 1, chosen, credits + sectionCreditForDfs(sec, slotCode));
          feasSlotMap.delete(lockKey);
          chosen.pop();
          if (firstFeasible) return;
          if (feasNodes > 16000 || Date.now() - feasStart > 250) {
            feasibilityBudgetExceeded = true;
            return;
          }
        }
      };

      dfsMandatoryOnly(0, [], 0);

      if (firstFeasible !== null) {
        const feasible = firstFeasible as {
          sections: OpenCourseSection[];
          slotMap: Map<string, string>;
          credits: number;
        };
        if (feasible.credits < minCredits) {
          diagnostics.push({
            kind: 'below_min_credits',
            courseCodes: pinnedSlots,
            message: `Xếp được đủ ${pinnedSlots.length} môn bắt buộc (${feasible.credits} TC), nhưng không có đủ môn gợi ý khác không trùng lịch để đạt mức Tối thiểu ${minCredits} TC.`,
          });
        } else {
          maybeRecord(feasible.sections, feasible.slotMap, pinnedSlots.length, feasible.credits);
          if (solutions.length === 0) {
            diagnostics.push({
              kind: 'search_budget_exceeded',
              courseCodes: pinnedSlots,
              message: mainBudgetExceeded
                ? 'Số tổ hợp nhóm lớp quá lớn vượt giới hạn tìm kiếm nhanh — hãy thử khóa cụ thể 1–2 nhóm lớp bắt buộc.'
                : 'Không thể hoàn tất xếp lịch với các ràng buộc hiện tại — hãy thử nới lỏng điều kiện.',
            });
          }
        }
      } else if (feasibilityBudgetExceeded) {
        diagnostics.push({
          kind: 'search_budget_exceeded',
          courseCodes: pinnedSlots,
          message:
            'Số tổ hợp nhóm lớp quá lớn vượt giới hạn tìm kiếm nhanh — hãy thử khóa cụ thể 1–2 nhóm lớp bắt buộc.',
        });
      } else {
        diagnostics.push({
          kind: 'multi_way_conflict',
          courseCodes: pinnedSlots,
          message: `Tổ hợp các môn bắt buộc (${pinnedSlots.join(', ')}) đụng lịch chéo nhau nên không thể xếp chung trong cùng một thời khóa biểu.`,
        });
      }
    }
  }

  const recommendations = solutions
    .sort((a, b) => b.score - a.score)
    .slice(0, maxResults)
    .map((s, i) => ({ ...s, id: `rec-${i + 1}` }));

  return {
    recommendations,
    effectiveMinCredits: minCredits,
    effectiveMaxCredits,
    autoRaisedMaxCreditsFrom,
    mandatoryCredits,
    diagnostics,
  };
}

export function generateRecommendedSchedules(params: {
  audit: ReconciledAudit | null;
  openSections: OpenCourseSection[];
  preferences: SchedulerPreferences;
  dismissedCourseCodes?: string[];
  maxResults?: number;
  maxNodes?: number;
  maxTimeMs?: number;
}): RecommendedSchedule[] {
  return solveRecommendedSchedules(params).recommendations;
}
