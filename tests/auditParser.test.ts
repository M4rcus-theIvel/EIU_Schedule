import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as XLSX from 'xlsx';
import {
  buildAuditFromAaoCtdt,
  isWaitingCourseEstimatedPass,
  listAuditWorkbookSheets,
  parseAuditWorkbook,
  reconcileAudit,
  summarizeTranscriptGpa,
} from '../src/registration/auditParser.ts';
import { getBuiltInAuditProgram } from '../src/registration/builtInAuditPresets.ts';
import { isAuditCourseSuggestible } from '../src/registration/schedulerEngine.ts';
import type { EiuGradesData } from '../src/registration/types.ts';

function getXlsx() {
  const cand = XLSX as unknown as { default?: typeof XLSX };
  return cand.default?.utils ? cand.default : XLSX;
}

function buildSyntheticAuditWorkbookBytes(): Uint8Array {
  const xlsx = getXlsx();
  const wb = xlsx.utils.book_new();

  const pmRows = [
    ['MAJOR - SOFTWARE ENGINEERING - 180 CREDITS', '', '', '', '', '', 'IGNORED', 'HELPER'],
    ['GENERAL EDUCATION PROGRAM - 76 Credits'],
    ['Course', 'Course name', 'Credit', 'Prerequisites', 'IELTS'],
    ['1. Political theory and laws'],
    ['POLS 132', 'Tư tưởng Hồ Chí Minh', 3, '', ''],
    ['2. Natural sciences and quantitative reasoning'],
    ['MATH 103', 'Đại số tuyến tính', 4, '', '', '', 'FAKE 999', 'NOISE'],
    ['MATH 111', 'Giải tích I', 4, '', ''],
    ['STAT 101', 'Xác suất thống kê I', 4, 'MATH 111 / MATH 103', ''],
    ['Electives', 'at least 4 credits', 'Credit', 'Prerequisites', 'IELTS'],
    ['LNGS-J101', 'Tiếng Nhật 1 *', 4, '', 'IELTS 6.0'],
    ['LNGS-J102', 'Tiếng Nhật 2 *', 4, 'LNGS-J101', ''],
    ['INFO 106', 'Công nghệ số', 4, '', ''],
    ['ADVANCED PROGRAM - 94 Credits'],
    ['Foundation Core'],
    ['CSE 100', 'Nhập môn CNTT', 4, '', ''],
    ['CSE 103', 'Lập trình I', 4, 'CSE 100', ''],
    ['CSE 104', 'Lập trình II', 4, 'CSE 103 (HT)', ''],
    ['Electives', 'Choose at least 8 credits with a least 1 group 1, 2 and 3'],
    ['Group 1 Mobile'],
    ['CSW 430', 'Mobile App', 4, 'CSE 104', ''],
    ['Group 2 Front-end'],
    ['CSW 433', 'Front-end Adv', 4, '', ''],
    ['Group 3 Back-end'],
    ['CSW 436', 'DB Adv', 4, '', ''],
  ];

  const hiddenRows = [
    ['HIDDEN_CODE', 'Should be skipped', 99],
  ];

  const wsVisible = xlsx.utils.aoa_to_sheet(pmRows);
  const wsHidden = xlsx.utils.aoa_to_sheet(hiddenRows);
  xlsx.utils.book_append_sheet(wb, wsVisible, 'PM');
  xlsx.utils.book_append_sheet(wb, wsHidden, 'MMT ');
  wb.Workbook = {
    Sheets: [
      { name: 'PM', Hidden: 0 },
      { name: 'MMT ', Hidden: 1 },
    ],
  };
  const arrBuf = xlsx.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  return new Uint8Array(arrBuf);
}

test('parseAuditWorkbook ignores hidden sheets and right-hand helper columns G..Z', () => {
  const bytes = buildSyntheticAuditWorkbookBytes();
  const sheets = listAuditWorkbookSheets(bytes);
  assert.equal(sheets.length, 2);
  assert.equal(sheets[0].isHidden, false);
  assert.equal(sheets[1].name, 'MMT ');
  assert.equal(sheets[1].isHidden, true);

  const { program } = parseAuditWorkbook(bytes);
  assert.equal(program.majorCode, 'PM');
  assert.equal(program.totalRequiredCredits, 180);

  const allCodes = program.blocks.flatMap((b) => b.courses.map((c) => c.code));
  assert.equal(allCodes.includes('FAKE 999'), false);
  assert.equal(allCodes.includes('HIDDEN_CODE'), false);
  assert.ok(allCodes.includes('POLS 132'));
  assert.ok(allCodes.includes('LNGS-J101'));

  const elec = program.blocks.find((b) => b.kind === 'elective_bucket' && b.minCredits === 8);
  assert.ok(elec);
  assert.deepEqual(elec.requiredSubGroups, ['Group 1', 'Group 2', 'Group 3']);
});

test('reconcileAudit resolves retakes, comma-decimal GPA, IELTS gates, and coupled * sequences', () => {
  const bytes = buildSyntheticAuditWorkbookBytes();
  const { program } = parseAuditWorkbook(bytes);

  const grades: EiuGradesData = {
    ds_diem_hocky: [
      {
        hoc_ky: 20251,
        ten_hoc_ky: 'HK1 2025-2026',
        dtb_hk_he4: '2,50',
        dtb_tich_luy_he_4: '2,50',
        dtb_tich_luy_he_10: '6,80',
        so_tin_chi_dat_tich_luy: 7,
        ds_diem_mon_hoc: [
          { ma_mon: 'POLS 132', so_tin_chi: 3, diem_tk: '8.0', diem_tk_so: '3.5', diem_tk_chu: 'B+', ket_qua: 1 },
          { ma_mon: 'MATH 103', so_tin_chi: 4, diem_tk: '3.0', diem_tk_so: '0', diem_tk_chu: 'F', ket_qua: 0 },
          // Incomplete coupled sequence (only J101 passed, J102 not yet passed)
          { ma_mon: 'LNGS-J101', so_tin_chi: 4, diem_tk: '7.5', diem_tk_so: '3.0', diem_tk_chu: 'B', ket_qua: 1 },
        ],
      },
      {
        hoc_ky: 20252,
        ten_hoc_ky: 'HK2 2025-2026',
        dtb_hk_he4: '3,40',
        dtb_tich_luy_he_4: '3,25',
        dtb_tich_luy_he_10: '8,15',
        so_tin_chi_dat_tich_luy: 11,
        ds_diem_mon_hoc: [
          // Retake MATH 103 passed!
          { ma_mon: 'MATH 103', so_tin_chi: 4, diem_tk: '8.5', diem_tk_so: '3.7', diem_tk_chu: 'A-', ket_qua: 1 },
          // In-progress ungraded course
          { ma_mon: 'CSE 100', so_tin_chi: 4, diem_tk: '-', ket_qua: null },
        ],
      },
    ],
  };

  const summary = summarizeTranscriptGpa(grades);
  assert.equal(summary.gpaSource, 'aao_official');
  assert.equal(summary.cumulativeGpa4, 3.25);
  assert.equal(summary.cumulativeGpa10, 8.15);

  const reconciled = reconcileAudit({
    program,
    grades,
    currentSessions: [],
    registeredCourseCodes: [],
    openSections: [],
    overrides: {},
    ieltsScore: 5.5,
  });

  const byCode = new Map(reconciled.allCourses.map((c) => [c.row.code, c]));
  assert.equal(byCode.get('MATH 103')?.status, 'passed');
  // Ungraded course with no active timetable/registration belongs to previous term -> waiting_grade
  assert.equal(byCode.get('CSE 100')?.status, 'waiting_grade');
  assert.equal(reconciled.totalInProgressCredits, 0);
  assert.equal(reconciled.totalWaitingGradeCredits, 4);
  // STAT 101 has OR prereq MATH 111 / MATH 103 -> satisfied by MATH 103
  assert.equal(byCode.get('STAT 101')?.status, 'eligible_closed');
  // CSE 103 requires CSE 100 (waiting_grade) -> provisionally unlocked with advisory warning
  assert.equal(byCode.get('CSE 103')?.status, 'eligible_closed');
  assert.deepEqual(byCode.get('CSE 103')?.advisoryWarnings, ['Đợi điểm TQ: CSE 100']);
  // Coupled sequence LNGS-J is incomplete so J101 should NOT count credits yet
  const elecGe = reconciled.blocks.find((b) => b.courses.some((c) => c.row.code === 'LNGS-J101'));
  assert.equal(elecGe?.earnedCredits, 0);
});

test('reconcileAudit distinguishes active in_progress vs past-term waiting_grade MATH 104', () => {
  const bytes = buildSyntheticAuditWorkbookBytes();
  const { program } = parseAuditWorkbook(bytes);

  const grades: EiuGradesData = {
    ds_diem_hocky: [
      {
        hoc_ky: 20261,
        ten_hoc_ky: 'HK1 2026-2027',
        ds_diem_mon_hoc: [
          { ma_mon: 'MATH 111', so_tin_chi: 4, diem_tk: '-', ket_qua: null },
        ],
      },
    ],
  };

  // Active current-term session for CSE 100 (>= todayYmd) + finished session check
  const activeAudit = reconcileAudit({
    program,
    grades,
    currentSessions: [
      {
        sessionId: 'tkb:1',
        courseGroupKey: 'CSE100-01',
        date: '2027-01-15',
        dayOfWeek: 6,
        subjectCode: 'CSE 100',
        subjectName: 'Nhập môn CNTT',
        group: '01',
        startPeriod: 1,
        periodCount: 4,
        startTime: '07:30',
        endTime: '09:30',
        room: 'B3.101',
        campus: 'EIU',
        lecturer: 'GV A',
        onlineLink: '',
        note: '',
        isMakeup: false,
        isCancelled: false,
        cancelReason: '',
      },
    ],
    registeredCourseCodes: [],
    openSections: [],
    overrides: {},
    ieltsScore: 6.0,
    todayYmd: '2026-12-28',
  });

  const byCode = new Map(activeAudit.allCourses.map((c) => [c.row.code, c]));
  assert.equal(byCode.get('CSE 100')?.status, 'in_progress');
  assert.equal(byCode.get('MATH 111')?.status, 'waiting_grade');
  assert.equal(activeAudit.totalInProgressCredits, 4);
  assert.equal(activeAudit.totalWaitingGradeCredits, 4);
  assert.equal(activeAudit.totalEarnedCredits, 0);
  // STAT 101 requires MATH 111 / MATH 103 -> provisionally unlocked while waiting for MATH 111 grade
  assert.equal(byCode.get('STAT 101')?.status, 'eligible_closed');
  assert.deepEqual(byCode.get('STAT 101')?.advisoryWarnings, ['Đợi điểm TQ: MATH 111']);

  // Finished semester timetable (all session dates < todayYmd) moves ungraded CSE 100 to waiting_grade
  const endedAudit = reconcileAudit({
    program,
    grades: null,
    currentSessions: [
      {
        sessionId: 'tkb:past',
        courseGroupKey: 'CSE100-01',
        date: '2026-11-10',
        dayOfWeek: 3,
        subjectCode: 'CSE 100',
        subjectName: 'Nhập môn CNTT',
        group: '01',
        startPeriod: 1,
        periodCount: 4,
        startTime: '07:30',
        endTime: '09:30',
        room: 'B3.101',
        campus: 'EIU',
        lecturer: 'GV A',
        onlineLink: '',
        note: '',
        isMakeup: false,
        isCancelled: false,
        cancelReason: '',
      },
    ],
    registeredCourseCodes: [],
    openSections: [],
    overrides: {},
    ieltsScore: 6.0,
    todayYmd: '2026-12-28',
  });

  const endedByCode = new Map(endedAudit.allCourses.map((c) => [c.row.code, c]));
  assert.equal(endedByCode.get('CSE 100')?.status, 'waiting_grade');
  assert.equal(endedAudit.totalInProgressCredits, 0);
  assert.equal(endedAudit.totalWaitingGradeCredits, 4);
});

test('reconcileAudit models 2431200164 PM estimated-pass overrides and coupled sequence gating', () => {
  const program = getBuiltInAuditProgram('cit-pm-k2023')!;
  const grades: EiuGradesData = {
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
        ],
      },
      {
        hoc_ky: 20261,
        ten_hoc_ky: 'HK1 2026-2027',
        ds_diem_mon_hoc: [
          { ma_mon: 'MATH 104', so_tin_chi: 4, diem_tk: '-', ket_qua: null },
          { ma_mon: 'UNIV 112', so_tin_chi: 4, diem_tk: '-', ket_qua: null },
          { ma_mon: 'CSE 201', so_tin_chi: 4, diem_tk: '-', ket_qua: null },
        ],
      },
    ],
  };

  // Default: estimateWaitingGradeAsPass = true
  const estOn = reconcileAudit({
    program,
    grades,
    currentSessions: [],
    // LNGS-J101 alone is in_progress (without J102/J103) -> must NOT complete Nhom 5!
    registeredCourseCodes: ['LNGS-J101'],
    openSections: [],
    overrides: {},
    ieltsScore: 6.0,
    estimateWaitingGradeAsPass: true,
    waitingGradePassOverrides: {},
  });

  const blockById = new Map(estOn.blocks.map((b) => [b.block.id, b]));
  const byCodeOn = new Map(estOn.allCourses.map((c) => [c.row.code, c]));

  // Official earned credits stay truthful (do not inflate with waiting-grade courses)
  assert.equal(estOn.totalEarnedCredits, 24);
  assert.equal(estOn.totalWaitingGradeCredits, 12);
  assert.equal(estOn.totalEstimatedWaitingCredits, 12);

  // Nhom 2 (4/4), Nhom 4 (4/4), Nhom 3b (4 + 4 est = 8/8), Nhom 6 (0 + 4 est = 4/4) all completed
  assert.equal(blockById.get('pm-ge-2')?.isEffectivelyCompleted, true);
  assert.equal(blockById.get('pm-ge-digital')?.isEffectivelyCompleted, true);
  assert.equal(blockById.get('pm-ge-3-elec')?.isEffectivelyCompleted, true);
  assert.equal(blockById.get('pm-ge-6')?.isEffectivelyCompleted, true);
  assert.equal(isAuditCourseSuggestible(byCodeOn.get('BUS 101')!), false);
  assert.equal(isAuditCourseSuggestible(byCodeOn.get('INFO 106')!), false);
  assert.equal(isAuditCourseSuggestible(byCodeOn.get('MATH 123')!), false);
  assert.equal(isAuditCourseSuggestible(byCodeOn.get('MGMT 291')!), false);

  // Coupled sequence LNGS-J101 alone must NOT complete Nhom 5
  assert.equal(blockById.get('pm-ge-5')?.isEffectivelyCompleted, false);
  assert.equal(blockById.get('pm-ge-5')?.projectedCredits, 0);
  assert.equal(blockById.get('pm-ge-5')?.remainingCreditsNeeded, 4);

  // CSE 201 waiting estimated Pass provisionally unlocks CSE 202
  assert.equal(byCodeOn.get('CSE 202')?.blockedReasons.length, 0);
  assert.deepEqual(byCodeOn.get('CSE 202')?.advisoryWarnings, ['Đợi điểm TQ: CSE 201']);

  // Override MATH 104 = false and CSE 201 = false
  assert.equal(isWaitingCourseEstimatedPass('MATH 104', true, { 'MATH 104': false }), false);
  assert.equal(isWaitingCourseEstimatedPass('UNIV 112', true, { 'MATH 104': false }), true);

  const estOff = reconcileAudit({
    program,
    grades,
    currentSessions: [],
    registeredCourseCodes: [],
    openSections: [],
    overrides: {},
    ieltsScore: 6.0,
    estimateWaitingGradeAsPass: true,
    waitingGradePassOverrides: { 'MATH 104': false, 'CSE 201': false },
  });

  const blockByIdOff = new Map(estOff.blocks.map((b) => [b.block.id, b]));
  const byCodeOff = new Map(estOff.allCourses.map((c) => [c.row.code, c]));

  // Only Nhom 3b re-opens (4 TC remaining); Nhom 6 stays completed
  assert.equal(blockByIdOff.get('pm-ge-3-elec')?.isEffectivelyCompleted, false);
  assert.equal(blockByIdOff.get('pm-ge-3-elec')?.remainingCreditsNeeded, 4);
  assert.equal(blockByIdOff.get('pm-ge-6')?.isEffectivelyCompleted, true);
  assert.equal(isAuditCourseSuggestible(byCodeOff.get('PHYS 100')!), true);

  // CSE 201 is now suggestible as retake, and CSE 202 is blocked with clear waiting-grade notice
  assert.equal(byCodeOff.get('CSE 201')?.isEstimatedPass, false);
  assert.equal(isAuditCourseSuggestible(byCodeOff.get('CSE 201')!), true);
  assert.equal(byCodeOff.get('CSE 202')?.status, 'blocked_prereq');
  assert.deepEqual(byCodeOff.get('CSE 202')?.blockedReasons, [
    'Thiếu CSE 201 (đợi điểm - đang tắt ước lượng Pass)',
  ]);
});

test('summarizeTranscriptGpa and buildAuditFromAaoCtdt ignore 0-credit and activity courses', () => {
  const freshmanGrades: EiuGradesData = {
    ds_diem_hocky: [
      {
        hoc_ky: 20261,
        ten_hoc_ky: 'HK1 2026-2027',
        dtb_hk_he4: '0',
        dtb_tich_luy_he_4: '0',
        dtb_tich_luy_he_10: '0',
        so_tin_chi_dat_tich_luy: 0,
        ds_diem_mon_hoc: [
          { ma_mon: 'ORI 100', ten_mon: 'Orientation', so_tin_chi: 0, diem_tk_chu: 'P', ket_qua: 1 },
          { ma_mon: 'MET 100', ten_mon: 'Methods', so_tin_chi: 0, diem_tk_chu: 'P', ket_qua: 1 },
        ],
      },
    ],
  };

  const summary = summarizeTranscriptGpa(freshmanGrades);
  assert.equal(summary.cumulativeGpa4, null);
  assert.equal(summary.cumulativeGpa10, null);
  assert.equal(summary.gpaSource, 'none');
  assert.equal(summary.passedCourseCount, 0);
  assert.equal(summary.totalEarnedCreditsAao, null);
  assert.deepEqual(summary.semesters, []);

  const audit = buildAuditFromAaoCtdt(
    {
      ds_CTDT_hocky: [
        {
          hoc_ky: 1,
          ten_hoc_ky: 'HK1',
          ds_CTDT_mon_hoc: [
            { ma_mon: 'ORI 100', ten_mon: 'Orientation', so_tin_chi: 0, mon_bat_buoc: 1 },
            { ma_mon: 'MET 100', ten_mon: 'Methods', so_tin_chi: null, mon_bat_buoc: 1 },
            { ma_mon: 'FEXP 100', ten_mon: 'Field Exp', so_tin_chi: 0, mon_bat_buoc: 1 },
            { ma_mon: 'CSE 100', ten_mon: 'Intro CS', so_tin_chi: 4, mon_bat_buoc: 1 },
          ],
        },
      ],
    },
    '2631200001',
  );
  const codes = audit.blocks.flatMap((b) => b.courses.map((c) => c.code));
  assert.deepEqual(codes, ['CSE 100']);
});
