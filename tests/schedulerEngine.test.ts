import assert from 'node:assert/strict';
import { test } from 'node:test';
import { reconcileAudit } from '../src/registration/auditParser.ts';
import { getBuiltInAuditProgram } from '../src/registration/builtInAuditPresets.ts';
import {
  deriveCanonicalSemesterKey,
  findSectionsFittingTimeFilter,
  generateRecommendedSchedules,
  isAuditCourseSuggestible,
} from '../src/registration/schedulerEngine.ts';
import type {
  OpenCourseSection,
  ReconciledAudit,
  ReconciledCourse,
  SchedulerPreferences,
} from '../src/registration/types.ts';

function makeSection(
  id: string,
  code: string,
  group: string,
  day: number,
  startMin: number,
  endMin: number,
  remainingSeats: number | null = 10,
  lecturer = 'GV A',
): OpenCourseSection {
  return {
    idToHoc: id,
    subjectCode: code,
    normalizedCode: code,
    subjectName: code,
    credits: 4,
    group,
    practiceGroup: '',
    className: '',
    capacity: 40,
    registeredCount: remainingSeats === null ? null : 40 - remainingSeats,
    remainingSeats,
    isEnabled: true,
    disabledReason: '',
    isRegistered: false,
    isInCtdt: true,
    isRetake: false,
    source: remainingSeats === null ? 'tkb_hocky_fallback' : 'dkmh_live',
    meetings: [
      {
        dayOfWeek: day,
        startPeriod: Math.round((startMin - 450) / 30) + 1,
        periodCount: Math.round((endMin - startMin) / 30),
        startTime: `${String(Math.floor(startMin / 60)).padStart(2, '0')}:${String(startMin % 60).padStart(2, '0')}`,
        endTime: `${String(Math.floor(endMin / 60)).padStart(2, '0')}:${String(endMin % 60).padStart(2, '0')}`,
        startMinutes: startMin,
        endMinutes: endMin,
        room: 'B3.101',
        lecturer,
        startDateYmd: '',
        endDateYmd: '',
        rawText: '',
      },
    ],
    lecturers: [lecturer],
    rawTkb: '',
  };
}

test('findSectionsFittingTimeFilter defaults to overlap_any and supports fit_only mode', () => {
  // Tuesday 14:30-15:00 = day 3, period 15 (startMinutes=870, endMinutes=900)
  const slotTue1430 = [{ dayOfWeek: 3, period: 15 }];

  const multiDay = makeSection('s-multi', 'CSE 201', '01', 3, 810, 930, 6); // Tue 13:30-15:30
  multiDay.meetings.push({
    ...multiDay.meetings[0],
    dayOfWeek: 5, // + Thu 13:30-15:30
  });

  const open = [
    makeSection('s-4h', 'CSE 100', '01', 3, 780, 1020, 5), // Tue 13:00-17:00 (contains 14:30)
    multiDay, // Tue+Thu 13:30-15:30 (overlaps Tue 14:30)
    makeSection('s-exact', 'CSE 103', '01', 3, 870, 900, 5), // Tue 14:30-15:00 (fits strictly)
    makeSection('s-morning', 'CSE 104', '01', 3, 450, 690, 5), // Tue morning
    makeSection('s-wed', 'CSE 203', '01', 4, 870, 990, 5), // Wed afternoon
    makeSection('s-full', 'CSE 204', '01', 3, 780, 1020, 0), // Full
  ];

  // Default ('overlap_any'): returns ALL available classes that have a session at Tue 14:30
  const overlapHits = findSectionsFittingTimeFilter({
    openSections: open,
    selectedSlots: slotTue1430,
    onlyAvailableSeats: true,
  });
  assert.deepEqual(
    overlapHits.map((h) => h.idToHoc),
    ['s-4h', 's-multi', 's-exact'],
  );

  // Explicit 'fit_only': returns ONLY classes fully contained inside the selected cells
  const fitOnlyHits = findSectionsFittingTimeFilter({
    openSections: open,
    selectedSlots: slotTue1430,
    matchMode: 'fit_only',
    onlyAvailableSeats: true,
  });
  assert.deepEqual(
    fitOnlyHits.map((h) => h.idToHoc),
    ['s-exact'],
  );
});

test('generateRecommendedSchedules honors pins, busy slots, free days, and attaches backups', () => {
  const open = [
    // CSE 100 primary + backup
    makeSection('c100-a', 'CSE 100', '01', 2, 450, 570, 10),
    makeSection('c100-b', 'CSE 100', '02', 2, 570, 690, 8),
    // CSE 103 on Mon 09:30-11:30 (0 gap after c100-a, 1 extra free day!)
    makeSection('c103-mon', 'CSE 103', '01', 2, 570, 690, 12),
    // CSE 103 on Thu (fewer free days)
    makeSection('c103-thu', 'CSE 103', '02', 5, 450, 570, 12),
    // MATH 103 on Tue morning (blocked by busy slot)
    makeSection('m103-tue', 'MATH 103', '01', 3, 450, 570, 5),
  ];

  const prefs: SchedulerPreferences = {
    pinnedCourseCodes: ['CSE 100'],
    excludedCourseCodes: [],
    minCredits: 8,
    maxCredits: 8,
    preferFreeDays: true,
    minimizeGaps: true,
    shiftPreference: 'any',
    onlyAvailableSeats: true,
    prioritizeUnlocks: true,
    preferredLecturers: [],
    avoidedLecturers: [],
    busySlots: [{ dayOfWeek: 3, period: 1 }],
  };

  const recs = generateRecommendedSchedules({
    audit: null,
    openSections: open,
    preferences: prefs,
    maxResults: 5,
  });
  assert.ok(recs.length >= 1);
  // Best schedule packs both courses onto Monday (5 free weekdays out of 6)
  assert.equal(recs[0].freeWeekdays, 5);
  assert.equal(recs[0].totalGapPeriods, 0);
  assert.ok(recs[0].sections.some((s) => s.idToHoc === 'c100-a'));
  assert.ok(recs[0].sections.some((s) => s.idToHoc === 'c103-mon'));
  assert.equal(recs[0].sections.some((s) => s.idToHoc === 'm103-tue'), false);
  // Backup section attached for CSE 103
  assert.ok((recs[0].backupSectionsByCourse['CSE 103']?.length ?? 0) >= 1);
});

test('deriveCanonicalSemesterKey aligns live DKMH name and fallback code, preserves summer term', () => {
  assert.equal(deriveCanonicalSemesterKey(20262, 'Học kỳ 2', null), '20262');
  assert.equal(
    deriveCanonicalSemesterKey(null, 'Học kỳ 2 - Năm học 2026 - 2027', 20261),
    '20262',
  );
  assert.equal(
    deriveCanonicalSemesterKey(null, 'Học kỳ Hè - Năm học 2026 - 2027', 20262),
    '20263',
  );
  assert.equal(
    deriveCanonicalSemesterKey(null, 'Đợt học đặc biệt', 20262),
    'đợt_học_đặc_biệt',
  );
});

test('isAuditCourseSuggestible and scheduler hide completed groups and dismissed courses cleanly', () => {
  const makeRec = (
    code: string,
    status: ReconciledCourse['status'],
    isBlockCompleted: boolean,
    unlocks = 0,
  ): ReconciledCourse => ({
    row: {
      code,
      name: code,
      credits: 4,
      prerequisitesRaw: '',
      prerequisites: [],
      minIelts: null,
      transitiveUnlockCount: unlocks,
    },
    blockId: isBlockCompleted ? 'done-elec' : 'open-mand',
    blockTitle: isBlockCompleted ? 'Done Elective' : 'Open Core',
    blockKind: isBlockCompleted ? 'elective_bucket' : 'mandatory',
    sectionTitle: isBlockCompleted ? 'GENERAL EDUCATION PROGRAM' : 'ADVANCED PROGRAM',
    status,
    grade10: null,
    grade4: null,
    letterGrade: '',
    semesterCode: '',
    semesterName: '',
    blockedReasons: [],
    advisoryWarnings: [],
    openSectionCount: 1,
    availableSeatSectionCount: 1,
    isBlockCompleted,
    isEffectivelyBlockCompleted: isBlockCompleted,
    isRedundantElectiveSubGroup: false,
  });

  const excessCourse = makeRec('ART 101', 'elective_completed_excess', true, 9);
  const completedRetake = makeRec('MUS 101', 'failed_retake', true, 0);
  const waitingCourse = makeRec('MATH 104', 'waiting_grade', false, 5);
  const openCore = makeRec('CSE 201', 'eligible_open', false, 1);

  assert.equal(isAuditCourseSuggestible(excessCourse), false);
  assert.equal(isAuditCourseSuggestible(completedRetake), false);
  assert.equal(isAuditCourseSuggestible(waitingCourse), false);
  assert.equal(isAuditCourseSuggestible(openCore), true);
  assert.equal(
    isAuditCourseSuggestible(excessCourse, { showExcessElectivesOfCompletedGroups: true }),
    true,
  );
  assert.equal(
    isAuditCourseSuggestible(openCore, { dismissedSet: new Set(['CSE 201']) }),
    false,
  );

  const audit: ReconciledAudit = {
    program: {
      id: 'test',
      source: 'builtin_preset',
      title: 'Test',
      majorCode: 'PM',
      cohortLabel: 'K2023',
      totalRequiredCredits: 8,
      blocks: [],
    },
    blocks: [],
    allCourses: [excessCourse, completedRetake, waitingCourse, openCore],
    totalEarnedCredits: 4,
    totalInProgressCredits: 0,
    totalWaitingGradeCredits: 4,
    totalEstimatedWaitingCredits: 4,
    totalWaivedCredits: 0,
    totalRequiredCredits: 8,
    transcript: {
      cumulativeGpa4: null,
      cumulativeGpa10: null,
      gpaSource: 'none',
      totalEarnedCreditsAao: null,
      passedCourseCount: 0,
      inProgressCourseCount: 0,
      failedRetakeCount: 0,
      semesters: [],
    },
    reconciledAt: '2026-12-28T00:00:00Z',
  };

  const open = [
    makeSection('s-art', 'ART 101', '01', 2, 450, 570, 10),
    makeSection('s-mus', 'MUS 101', '01', 2, 570, 690, 10),
    makeSection('s-m104', 'MATH 104', '01', 3, 450, 570, 10),
    makeSection('s-c201', 'CSE 201', '01', 4, 450, 570, 10),
  ];

  const basePrefs: SchedulerPreferences = {
    pinnedCourseCodes: [],
    excludedCourseCodes: [],
    minCredits: 4,
    maxCredits: 8,
    preferFreeDays: true,
    minimizeGaps: true,
    shiftPreference: 'any',
    onlyAvailableSeats: true,
    prioritizeUnlocks: true,
    showExcessElectivesOfCompletedGroups: false,
    estimateWaitingGradeAsPass: true,
    preferredLecturers: [],
    avoidedLecturers: [],
    busySlots: [],
  };

  // Default: hides ART 101 (completed excess), MUS 101 (completed group retake), MATH 104 (waiting grade)
  const defaultRecs = generateRecommendedSchedules({ audit, openSections: open, preferences: basePrefs });
  assert.ok(defaultRecs.length >= 1);
  assert.deepEqual(
    defaultRecs[0].sections.map((s) => s.normalizedCode),
    ['CSE 201'],
  );

  // Toggling showExcessElectivesOfCompletedGroups includes ART 101, while keeping CSE 201 ranked higher
  const includeRecs = generateRecommendedSchedules({
    audit,
    openSections: open,
    preferences: { ...basePrefs, minCredits: 4, maxCredits: 4, showExcessElectivesOfCompletedGroups: true },
  });
  assert.equal(includeRecs[0].sections[0].normalizedCode, 'CSE 201');
  assert.ok(includeRecs.some((r) => r.sections.some((s) => s.normalizedCode === 'ART 101')));

  // Dismissing CSE 201 removes it immediately
  const dismissedRecs = generateRecommendedSchedules({
    audit,
    openSections: open,
    preferences: { ...basePrefs, showExcessElectivesOfCompletedGroups: false },
    dismissedCourseCodes: ['CSE 201'],
  });
  assert.equal(dismissedRecs.length, 0);
});

test('generateRecommendedSchedules caps Nhom 5 to 1 course and reserves Group 1-3 credits in pm-adv-electives', () => {
  const program = getBuiltInAuditProgram('cit-pm-k2023')!;
  const open: OpenCourseSection[] = [
    // Completed-group excess courses that must never show up
    makeSection('ex-bus', 'BUS 101', '01', 2, 450, 570, 10),
    makeSection('ex-info', 'INFO 106', '01', 2, 570, 690, 10),
    makeSection('ex-m123', 'MATH 123', '01', 2, 780, 900, 10),
    makeSection('ex-mgmt', 'MGMT 291', '01', 2, 900, 1020, 10),
    // 8 open courses in Nhom 5 (only 4 TC needed!)
    makeSection('g5-1', 'WRT 122', '01', 3, 450, 570, 10),
    makeSection('g5-2', 'WRT 187', '01', 3, 570, 690, 10),
    makeSection('g5-3', 'COMS 101', '01', 3, 780, 900, 10),
    makeSection('g5-4', 'PHL 255', '01', 3, 900, 1020, 10),
    makeSection('g5-5', 'LNGS-J101', '01', 4, 450, 570, 10),
    makeSection('g5-6', 'LNGS-K101', '01', 4, 570, 690, 10),
    makeSection('g5-7', 'LNGS-C101', '01', 4, 780, 900, 10),
    makeSection('g5-8', 'MUSI 203', '01', 4, 900, 1020, 10),
    // CIT Foundation Core (mandatory)
    makeSection('cit-202', 'CSE 202', '01', 5, 450, 570, 10),
    makeSection('cit-206', 'CSE 206', '01', 5, 570, 690, 10),
    makeSection('cit-315', 'CSW 315', '01', 5, 780, 900, 10),
    // Major electives (Group 1 + Group 4s)
    makeSection('adv-g1', 'CSW 430', '01', 6, 450, 570, 10),
    makeSection('adv-g4a', 'CSN 305', '01', 6, 570, 690, 10),
    makeSection('adv-g4b', 'CSW 331', '01', 6, 780, 900, 10),
    makeSection('adv-g4c', 'CSW 332', '01', 6, 900, 1020, 10),
  ];

  const audit = reconcileAudit({
    program,
    grades: {
      ds_diem_hocky: [
        {
          hoc_ky: 20254,
          ten_hoc_ky: 'HK4 2025-2026',
          ds_diem_mon_hoc: [
            { ma_mon: 'FIN 239', so_tin_chi: 4, diem_tk: '8.0', diem_tk_so: '3.0', diem_tk_chu: 'B', ket_qua: 1 },
            { ma_mon: 'ECE 106', so_tin_chi: 4, diem_tk: '8.0', diem_tk_so: '3.0', diem_tk_chu: 'B', ket_qua: 1 },
            { ma_mon: 'MATH 114', so_tin_chi: 4, diem_tk: '9.0', diem_tk_so: '3.7', diem_tk_chu: 'A-', ket_qua: 1 },
            { ma_mon: 'CSE 100', so_tin_chi: 4, diem_tk: '8.5', diem_tk_so: '3.3', diem_tk_chu: 'B+', ket_qua: 1 },
            { ma_mon: 'CSE 103', so_tin_chi: 4, diem_tk: '9.5', diem_tk_so: '4.0', diem_tk_chu: 'A', ket_qua: 1 },
            { ma_mon: 'CSE 104', so_tin_chi: 4, diem_tk: '9.5', diem_tk_so: '4.0', diem_tk_chu: 'A', ket_qua: 1 },
            { ma_mon: 'CSE 106', so_tin_chi: 4, diem_tk: '9.0', diem_tk_so: '3.7', diem_tk_chu: 'A-', ket_qua: 1 },
            { ma_mon: 'CSE 204', so_tin_chi: 4, diem_tk: '8.5', diem_tk_so: '3.3', diem_tk_chu: 'B+', ket_qua: 1 },
          ],
        },
        {
          hoc_ky: 20261,
          ten_hoc_ky: 'HK1 2026-2027',
          ds_diem_mon_hoc: [
            { ma_mon: 'MATH 104', so_tin_chi: 4, diem_tk: '-', ket_qua: null },
            { ma_mon: 'UNIV 112', so_tin_chi: 4, diem_tk: '-', ket_qua: null },
            { ma_mon: 'CSE 201', so_tin_chi: 4, diem_tk: '-', ket_qua: null },
            { ma_mon: 'CSE 203', so_tin_chi: 4, diem_tk: '-', ket_qua: null },
          ],
        },
      ],
    },
    currentSessions: [],
    registeredCourseCodes: [],
    openSections: open,
    overrides: {},
    ieltsScore: 6.0,
    estimateWaitingGradeAsPass: true,
    waitingGradePassOverrides: {},
  });

  const recs = generateRecommendedSchedules({
    audit,
    openSections: open,
    preferences: {
      pinnedCourseCodes: [],
      excludedCourseCodes: [],
      minCredits: 12,
      maxCredits: 16,
      preferFreeDays: true,
      minimizeGaps: true,
      shiftPreference: 'any',
      onlyAvailableSeats: true,
      prioritizeUnlocks: true,
      showExcessElectivesOfCompletedGroups: false,
      estimateWaitingGradeAsPass: true,
      preferredLecturers: [],
      avoidedLecturers: [],
      busySlots: [],
    },
    maxResults: 5,
  });

  assert.ok(recs.length >= 1);
  const blockByCourse = new Map(audit.allCourses.map((c) => [c.row.code, c]));
  for (const rec of recs) {
    let g5Count = 0;
    let advG4Count = 0;
    for (const s of rec.sections) {
      assert.equal(['BUS 101', 'INFO 106', 'MATH 123', 'MGMT 291'].includes(s.normalizedCode), false);
      const meta = blockByCourse.get(s.normalizedCode);
      if (meta?.blockId === 'pm-ge-5') g5Count += 1;
      if (meta?.blockId === 'pm-adv-electives' && meta.row.subGroup === 'Group 4') advG4Count += 1;
    }
    // Nhom 5 only needs 4 TC -> strictly at most 1 course per schedule
    assert.ok(g5Count <= 1, `Expected <= 1 Nhom 5 course, got ${g5Count}`);
    // pm-adv-electives (16 TC) must reserve 12 TC for missing Groups 1, 2, 3 -> at most 1 Group 4 course
    assert.ok(advG4Count <= 1, `Expected <= 1 Group 4 elective, got ${advG4Count}`);
  }
});
