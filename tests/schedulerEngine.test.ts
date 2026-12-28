import assert from 'node:assert/strict';
import { test } from 'node:test';
import { reconcileAudit } from '../src/registration/auditParser.ts';
import { getBuiltInAuditProgram } from '../src/registration/builtInAuditPresets.ts';
import {
  deriveCanonicalSemesterKey,
  findSectionsFittingTimeFilter,
  generateRecommendedSchedules,
  getSectionLockKey,
  isAuditCourseSuggestible,
  sanitizeSchedulerPreferences,
  solveRecommendedSchedules,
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

test('sanitizeSchedulerPreferences normalizes, deduplicates equivalents, strips orphan locks, and keeps boolean defaults', () => {
  const defaults: SchedulerPreferences = {
    pinnedCourseCodes: [],
    pinnedSectionIdsByCourse: {},
    excludedCourseCodes: [],
    minCredits: 12,
    maxCredits: 20,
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

  const sanitized = sanitizeSchedulerPreferences(
    {
      pinnedCourseCodes: ['csw430', 'CSE 441', '  cse301  ', 'CSW 430'],
      pinnedSectionIdsByCourse: {
        'CSE 441': ' sec-eq-1__01 ',
        'ORPHAN 999': 'sec-orphan',
        'cse 301': '   ',
      },
      showExcessElectivesOfCompletedGroups: undefined,
      estimateWaitingGradeAsPass: undefined,
    },
    defaults,
  );

  // Equivalent CSE 441 collapses into CSW 430; lock key remaps onto CSW 430; orphan/blank locks are stripped
  assert.deepEqual(sanitized.pinnedCourseCodes, ['CSW 430', 'CSE 301']);
  assert.deepEqual(sanitized.pinnedSectionIdsByCourse, { 'CSW 430': 'sec-eq-1__01' });
  assert.equal(sanitized.showExcessElectivesOfCompletedGroups, false);
  assert.equal(sanitized.estimateWaitingGradeAsPass, true);

  // Non-object / array guards
  const guarded = sanitizeSchedulerPreferences(
    {
      pinnedCourseCodes: 'bad' as unknown as string[],
      pinnedSectionIdsByCourse: ['bad'] as unknown as Record<string, string>,
      showExcessElectivesOfCompletedGroups: true,
      estimateWaitingGradeAsPass: false,
    },
    defaults,
  );
  assert.deepEqual(guarded.pinnedCourseCodes, []);
  assert.deepEqual(guarded.pinnedSectionIdsByCourse, {});
  assert.equal(guarded.showExcessElectivesOfCompletedGroups, true);
  assert.equal(guarded.estimateWaitingGradeAsPass, false);
});

test('solveRecommendedSchedules resolves equivalent mandatory course, falls back on 0-credit section, and keys backups by normalizedCode', () => {
  const auditCourse: ReconciledCourse = {
    row: {
      code: 'CSW 430',
      name: 'Cloud Computing',
      credits: 4,
      prerequisitesRaw: '',
      prerequisites: [],
      minIelts: null,
      transitiveUnlockCount: 0,
    },
    blockId: 'pm-adv-electives',
    blockTitle: 'Major Electives',
    blockKind: 'elective_bucket',
    sectionTitle: 'ADVANCED PROGRAM',
    status: 'eligible_open',
    grade10: null,
    grade4: null,
    letterGrade: '',
    semesterCode: '',
    semesterName: '',
    blockedReasons: [],
    advisoryWarnings: [],
    openSectionCount: 2,
    availableSeatSectionCount: 2,
    isBlockCompleted: false,
    isEffectivelyBlockCompleted: false,
    isRedundantElectiveSubGroup: false,
  };

  const audit: ReconciledAudit = {
    program: {
      id: 'eq-test',
      source: 'builtin_preset',
      title: 'Eq Test',
      majorCode: 'PM',
      cohortLabel: 'K2023',
      totalRequiredCredits: 4,
      blocks: [],
    },
    blocks: [],
    allCourses: [auditCourse],
    totalEarnedCredits: 0,
    totalInProgressCredits: 0,
    totalWaitingGradeCredits: 0,
    totalEstimatedWaitingCredits: 0,
    totalWaivedCredits: 0,
    totalRequiredCredits: 4,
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

  // AAO opens equivalent CSE 441 with 0 credits (missing so_tc coerced to 0)
  const s1 = makeSection('eq-1', 'CSE 441', '01', 2, 450, 570, 10);
  const s2 = makeSection('eq-2', 'CSE 441', '02', 3, 450, 570, 8);
  s1.credits = 0;
  s2.credits = 0;

  const report = solveRecommendedSchedules({
    audit,
    openSections: [s1, s2],
    preferences: {
      pinnedCourseCodes: ['CSW 430'],
      pinnedSectionIdsByCourse: { 'CSW 430': 'eq-1' },
      excludedCourseCodes: ['CSW 430', 'CSE 441'],
      minCredits: 2,
      maxCredits: 2,
      preferFreeDays: true,
      minimizeGaps: true,
      shiftPreference: 'any',
      onlyAvailableSeats: true,
      prioritizeUnlocks: true,
      preferredLecturers: [],
      avoidedLecturers: [],
      busySlots: [],
    },
    dismissedCourseCodes: ['CSW 430', 'CSE 441'],
  });

  // Auto-raises ceiling from 2 TC to 4 TC using Audit credit fallback, overrides dismissals, and stores backups under 'CSE 441'
  assert.equal(report.mandatoryCredits, 4);
  assert.equal(report.autoRaisedMaxCreditsFrom, 2);
  assert.equal(report.effectiveMaxCredits, 4);
  assert.equal(report.diagnostics.length, 0);
  assert.equal(report.recommendations.length, 1);
  assert.deepEqual(
    report.recommendations[0].sections.map((s) => s.idToHoc),
    ['eq-1'],
  );
  assert.deepEqual(
    report.recommendations[0].backupSectionsByCourse['CSE 441']?.map((s) => s.idToHoc),
    ['eq-2'],
  );
});

test('solveRecommendedSchedules strictly enforces mandatory courses and reports exact diagnostics', () => {
  const basePrefs: SchedulerPreferences = {
    pinnedCourseCodes: ['CSE 301'],
    pinnedSectionIdsByCourse: {},
    excludedCourseCodes: [],
    minCredits: 4,
    maxCredits: 12,
    preferFreeDays: true,
    minimizeGaps: true,
    shiftPreference: 'any',
    onlyAvailableSeats: true,
    prioritizeUnlocks: true,
    preferredLecturers: [],
    avoidedLecturers: [],
    busySlots: [],
  };

  // 1. no_open_sections
  const noOpen = solveRecommendedSchedules({
    audit: null,
    openSections: [makeSection('other-1', 'CSE 302', '01', 2, 450, 570, 10)],
    preferences: basePrefs,
  });
  assert.equal(noOpen.recommendations.length, 0);
  assert.equal(noOpen.diagnostics[0].kind, 'no_open_sections');

  // 2. all_full_seats
  const fullSeats = solveRecommendedSchedules({
    audit: null,
    openSections: [makeSection('c301-full', 'CSE 301', '01', 2, 450, 570, 0)],
    preferences: basePrefs,
  });
  assert.equal(fullSeats.recommendations.length, 0);
  assert.equal(fullSeats.diagnostics[0].kind, 'all_full_seats');

  // 3. avoided_lecturer
  const avoidLect = solveRecommendedSchedules({
    audit: null,
    openSections: [makeSection('c301-gv', 'CSE 301', '01', 2, 450, 570, 5, 'Nguyen Van X')],
    preferences: { ...basePrefs, avoidedLecturers: ['Nguyen Van X'] },
  });
  assert.equal(avoidLect.recommendations.length, 0);
  assert.equal(avoidLect.diagnostics[0].kind, 'avoided_lecturer');

  // 4. hits_busy_slots
  const busyHit = solveRecommendedSchedules({
    audit: null,
    openSections: [makeSection('c301-busy', 'CSE 301', '01', 2, 450, 570, 5)],
    preferences: { ...basePrefs, busySlots: [{ dayOfWeek: 2, period: 1 }] },
  });
  assert.equal(busyHit.recommendations.length, 0);
  assert.equal(busyHit.diagnostics[0].kind, 'hits_busy_slots');

  // 5. composite fallback lock key differentiates duplicate idToHoc across groups
  const dupA = makeSection('shared-id', 'CSE 301', '01', 2, 450, 570, null);
  const dupB = makeSection('shared-id', 'CSE 301', '02', 4, 450, 570, null);
  const lockedDup = solveRecommendedSchedules({
    audit: null,
    openSections: [dupA, dupB],
    preferences: {
      ...basePrefs,
      pinnedSectionIdsByCourse: { 'CSE 301': getSectionLockKey(dupB) },
    },
  });
  assert.equal(lockedDup.recommendations.length, 1);
  assert.equal(lockedDup.recommendations[0].sections[0].group, '02');
  assert.deepEqual(
    lockedDup.recommendations[0].backupSectionsByCourse['CSE 301']?.map((s) => s.group),
    ['01'],
  );

  // 6. locked_section_missing
  const missingLock = solveRecommendedSchedules({
    audit: null,
    openSections: [dupA, dupB],
    preferences: {
      ...basePrefs,
      pinnedSectionIdsByCourse: { 'CSE 301': 'shared-id__99' },
    },
  });
  assert.equal(missingLock.recommendations.length, 0);
  assert.equal(missingLock.diagnostics[0].kind, 'locked_section_missing');
  assert.equal(missingLock.diagnostics[0].lockedSectionCourseCode, 'CSE 301');

  // 7. pairwise_time_conflict
  const pairwise = solveRecommendedSchedules({
    audit: null,
    openSections: [
      makeSection('pa-1', 'CSE 301', '01', 2, 450, 570, 5),
      makeSection('pb-1', 'CSE 302', '01', 2, 480, 600, 5),
    ],
    preferences: { ...basePrefs, pinnedCourseCodes: ['CSE 301', 'CSE 302'], minCredits: 8 },
  });
  assert.equal(pairwise.recommendations.length, 0);
  assert.equal(pairwise.diagnostics[0].kind, 'pairwise_time_conflict');

  // 8. multi_way_conflict (no pair conflicts alone, but all 3 cannot coexist on 2 available slots)
  const slot1 = { day: 2, s: 450, e: 570 };
  const slot2 = { day: 3, s: 450, e: 570 };
  const multi = solveRecommendedSchedules({
    audit: null,
    openSections: [
      makeSection('m-a1', 'CSE 301', '01', slot1.day, slot1.s, slot1.e, 5),
      makeSection('m-a2', 'CSE 301', '02', slot2.day, slot2.s, slot2.e, 5),
      makeSection('m-b1', 'CSE 302', '01', slot1.day, slot1.s, slot1.e, 5),
      makeSection('m-b2', 'CSE 302', '02', slot2.day, slot2.s, slot2.e, 5),
      makeSection('m-c1', 'CSE 303', '01', slot1.day, slot1.s, slot1.e, 5),
      makeSection('m-c2', 'CSE 303', '02', slot2.day, slot2.s, slot2.e, 5),
    ],
    preferences: {
      ...basePrefs,
      pinnedCourseCodes: ['CSE 301', 'CSE 302', 'CSE 303'],
      minCredits: 12,
    },
  });
  assert.equal(multi.recommendations.length, 0);
  assert.equal(multi.diagnostics[0].kind, 'multi_way_conflict');

  // 9. below_min_credits
  const belowMin = solveRecommendedSchedules({
    audit: null,
    openSections: [makeSection('solo-1', 'CSE 301', '01', 2, 450, 570, 5)],
    preferences: { ...basePrefs, pinnedCourseCodes: ['CSE 301'], minCredits: 12, maxCredits: 16 },
  });
  assert.equal(belowMin.recommendations.length, 0);
  assert.equal(belowMin.diagnostics[0].kind, 'below_min_credits');
});

test('mandatory course overrides completed elective bucket, dismissed list, and blocked Audit coreq', () => {
  const blockedCoreq: ReconciledCourse = {
    row: {
      code: 'ART 299',
      name: 'Studio Lab',
      credits: 4,
      prerequisitesRaw: 'ART 101',
      prerequisites: [{ anyOf: ['ART 101'], kind: 'coreq', source: 'official' }],
      minIelts: null,
      transitiveUnlockCount: 0,
    },
    blockId: 'done-ge',
    blockTitle: 'Done GE',
    blockKind: 'elective_bucket',
    sectionTitle: 'GENERAL EDUCATION PROGRAM',
    status: 'blocked_prereq',
    grade10: null,
    grade4: null,
    letterGrade: '',
    semesterCode: '',
    semesterName: '',
    blockedReasons: ['Chưa đạt song hành ART 101'],
    advisoryWarnings: [],
    openSectionCount: 1,
    availableSeatSectionCount: 1,
    isBlockCompleted: true,
    isEffectivelyBlockCompleted: true,
    isRedundantElectiveSubGroup: true,
  };

  const audit: ReconciledAudit = {
    program: {
      id: 'override-test',
      source: 'builtin_preset',
      title: 'Override Test',
      majorCode: 'PM',
      cohortLabel: 'K2023',
      totalRequiredCredits: 4,
      blocks: [],
    },
    blocks: [],
    allCourses: [blockedCoreq],
    totalEarnedCredits: 0,
    totalInProgressCredits: 0,
    totalWaitingGradeCredits: 0,
    totalEstimatedWaitingCredits: 0,
    totalWaivedCredits: 0,
    totalRequiredCredits: 4,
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

  const report = solveRecommendedSchedules({
    audit,
    openSections: [makeSection('art-299-1', 'ART 299', '01', 2, 450, 570, 5)],
    preferences: {
      pinnedCourseCodes: ['ART 299'],
      excludedCourseCodes: ['ART 299'],
      minCredits: 4,
      maxCredits: 4,
      preferFreeDays: true,
      minimizeGaps: true,
      shiftPreference: 'any',
      onlyAvailableSeats: true,
      prioritizeUnlocks: true,
      showExcessElectivesOfCompletedGroups: false,
      preferredLecturers: [],
      avoidedLecturers: [],
      busySlots: [],
    },
    dismissedCourseCodes: ['ART 299'],
  });

  assert.equal(report.diagnostics.length, 0);
  assert.equal(report.recommendations.length, 1);
  assert.deepEqual(
    report.recommendations[0].sections.map((s) => s.normalizedCode),
    ['ART 299'],
  );
});
