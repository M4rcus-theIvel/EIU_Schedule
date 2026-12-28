import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  findSectionsFittingTimeFilter,
  generateRecommendedSchedules,
} from '../src/registration/schedulerEngine.ts';
import type { OpenCourseSection, SchedulerPreferences } from '../src/registration/types.ts';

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
