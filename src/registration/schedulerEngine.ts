import { normalizeCourseCode } from './builtInAuditPresets.ts';
import {
  doMeetingsConflict,
  doSectionsConflict,
  getMeetingPeriods,
} from './scheduleParser.ts';
import type {
  OpenCourseSection,
  ReconciledAudit,
  ReconciledBlockSummary,
  ReconciledCourse,
  RecommendedSchedule,
  SchedulerPreferences,
  TimeSlotCell,
} from './types.ts';

function slotKey(dayOfWeek: number, period: number): string {
  return `${dayOfWeek}:${period}`;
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

function satisfiesCoreqs(chosen: OpenCourseSection[], courseMeta: Map<string, ReconciledCourse>): boolean {
  const chosenCodes = new Set(chosen.map((s) => normalizeCourseCode(s.normalizedCode)));
  for (const sec of chosen) {
    const rec = courseMeta.get(normalizeCourseCode(sec.normalizedCode));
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
 * 2-stage Branch-and-Bound Auto-Scheduler with equivalence pruning, node/time budgets,
 * and automatic Backup Section attachment per course.
 */
export function generateRecommendedSchedules(params: {
  audit: ReconciledAudit | null;
  openSections: OpenCourseSection[];
  preferences: SchedulerPreferences;
  dismissedCourseCodes?: string[];
  maxResults?: number;
  maxNodes?: number;
  maxTimeMs?: number;
}): RecommendedSchedule[] {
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
  const pinnedSet = new Set(preferences.pinnedCourseCodes.map((c) => normalizeCourseCode(c)).filter(Boolean));
  const excludedSet = new Set(
    [...preferences.excludedCourseCodes, ...dismissedCourseCodes]
      .map((c) => normalizeCourseCode(c))
      .filter(Boolean),
  );
  const avoidLects = preferences.avoidedLecturers.map((s) => s.trim().toLowerCase()).filter(Boolean);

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

  // Group eligible sections by normalized course code
  const rawSectionsByCourse = new Map<string, OpenCourseSection[]>();
  for (const sec of openSections) {
    const code = normalizeCourseCode(sec.normalizedCode || sec.subjectCode);
    if (!code || excludedSet.has(code)) continue;
    if (preferences.onlyAvailableSeats && sec.remainingSeats !== null && sec.remainingSeats <= 0) {
      continue;
    }
    if (avoidLects.length > 0 && sec.lecturers.some((g) => avoidLects.some((a) => g.toLowerCase().includes(a)))) {
      continue;
    }
    if (sectionHitsAnyBusySlot(sec, busySet)) continue;

    if (!pinnedSet.has(code) && audit) {
      const rec = courseMeta.get(code);
      if (!rec) continue;
      if (
        !isAuditCourseSuggestible(rec, {
          showExcessElectivesOfCompletedGroups: showExcess,
          dismissedSet: excludedSet,
          pinnedSet,
        })
      ) {
        continue;
      }
    }

    const list = rawSectionsByCourse.get(code) ?? [];
    list.push(sec);
    rawSectionsByCourse.set(code, list);
  }

  // Build candidate courses ordered:
  // pinned -> uncompleted group -> retake/estimated fail -> mandatory -> advanced/capstone -> missing required sub-group -> unlock count -> code
  const candidateCodes = [...rawSectionsByCourse.keys()].sort((a, b) => {
    const aPin = pinnedSet.has(a) ? 1 : 0;
    const bPin = pinnedSet.has(b) ? 1 : 0;
    if (aPin !== bPin) return bPin - aPin;
    const ra = courseMeta.get(a);
    const rb = courseMeta.get(b);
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
  });

  // Cap optional pool to keep branch-and-bound responsive while covering CIT + remaining GE buckets
  const pinnedList = candidateCodes.filter((c) => pinnedSet.has(c));
  const optionalList = candidateCodes.filter((c) => !pinnedSet.has(c)).slice(0, 18);
  const poolCodes = [...pinnedList, ...optionalList];

  if (poolCodes.length === 0) return [];

  const canPickCourseIntoBuckets = (
    chosen: OpenCourseSection[],
    nextCode: string,
    nextCredits: number,
  ): boolean => {
    if (pinnedSet.has(nextCode) || showExcess || !audit) return true;
    const rec = courseMeta.get(nextCode);
    const bl = rec ? blockSummaryById.get(rec.blockId) : undefined;
    if (!rec || !bl || bl.block.kind !== 'elective_bucket') return true;

    let alreadyPickedCredits = 0;
    const pickedSubGroups = new Set<string>();
    for (const s of chosen) {
      const sRec = courseMeta.get(normalizeCourseCode(s.normalizedCode));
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

  // Equivalence-class deduplication per course (pick best representative per time signature)
  const representativesByCourse = new Map<string, OpenCourseSection[]>();
  for (const code of poolCodes) {
    const allForCourse = rawSectionsByCourse.get(code) ?? [];
    const bySig = new Map<string, OpenCourseSection>();
    for (const sec of allForCourse) {
      const sig = sectionTimeSignature(sec);
      const prev = bySig.get(sig);
      if (!prev || (sec.remainingSeats ?? 999) > (prev.remainingSeats ?? 999)) {
        bySig.set(sig, sec);
      }
    }
    representativesByCourse.set(code, [...bySig.values()]);
  }

  const minCredits = Math.max(0, preferences.minCredits);
  const maxCredits = Math.max(minCredits, preferences.maxCredits);

  const startedAt = Date.now();
  let expandedNodes = 0;
  const solutions: RecommendedSchedule[] = [];
  const seenSignatures = new Set<string>();

  const hasConflict = (chosen: OpenCourseSection[], candidate: OpenCourseSection): boolean => {
    for (const c of chosen) {
      if (c.meetings.length === 0 || candidate.meetings.length === 0) continue;
      for (const ma of c.meetings) {
        for (const mb of candidate.meetings) {
          if (doMeetingsConflict(ma, mb)) return true;
        }
      }
    }
    return false;
  };

  const maybeRecord = (chosen: OpenCourseSection[], credits: number) => {
    if (chosen.length === 0) return;
    if (credits < minCredits || credits > maxCredits) return;
    // All pinned courses that actually had open sections must be included
    for (const p of pinnedList) {
      if (!chosen.some((s) => normalizeCourseCode(s.normalizedCode) === p)) return;
    }
    if (!satisfiesCoreqs(chosen, courseMeta)) return;

    const sig = [...chosen]
      .map((s) => `${s.normalizedCode}:${sectionTimeSignature(s)}`)
      .sort()
      .join(';;');
    if (seenSignatures.has(sig)) return;
    seenSignatures.add(sig);

    const metrics = computeScheduleMetrics(chosen, courseMeta, preferences);

    // Attach up to 3 compatible backup sections per course
    const backups: Record<string, OpenCourseSection[]> = {};
    for (const sec of chosen) {
      const others = chosen.filter((x) => x.idToHoc !== sec.idToHoc);
      const candidates = (rawSectionsByCourse.get(normalizeCourseCode(sec.normalizedCode)) ?? [])
        .filter((alt) => alt.idToHoc !== sec.idToHoc)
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

  const dfs = (idx: number, chosen: OpenCourseSection[], credits: number) => {
    expandedNodes += 1;
    if (expandedNodes > maxNodes || Date.now() - startedAt > maxTimeMs) return;

    if (idx === poolCodes.length) {
      maybeRecord(chosen, credits);
      return;
    }

    const code = poolCodes[idx];
    const isPinned = pinnedSet.has(code);
    const reps = representativesByCourse.get(code) ?? [];

    // Early record when credits already satisfy target window and no pinned courses remain
    if (idx >= pinnedList.length && credits >= minCredits && credits <= maxCredits) {
      maybeRecord(chosen, credits);
    }

    // Try picking a section for this course if it fits within maxCredits and elective bucket caps
    for (const sec of reps) {
      const nextCredits = credits + sec.credits;
      if (nextCredits > maxCredits) continue;
      if (!canPickCourseIntoBuckets(chosen, code, sec.credits)) continue;
      if (hasConflict(chosen, sec)) continue;
      chosen.push(sec);
      dfs(idx + 1, chosen, nextCredits);
      chosen.pop();
      if (expandedNodes > maxNodes || Date.now() - startedAt > maxTimeMs) return;
    }

    // Option to skip course (allowed only when not pinned)
    if (!isPinned) {
      dfs(idx + 1, chosen, credits);
    }
  };

  dfs(0, [], 0);

  return solutions
    .sort((a, b) => b.score - a.score)
    .slice(0, maxResults)
    .map((s, i) => ({ ...s, id: `rec-${i + 1}` }));
}
