import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  collectExcludedTranscriptKeys,
  isExcludedActivityCourseCode,
  isExcludedTranscriptCourse,
  parseNullableCredits,
} from '../src/grades/excludedCourses.ts';
import {
  diffGradeChanges,
  filterGradeChangesForHistory,
  filterGradeChangesForPush,
  grade10ToEiuScale,
  letterToEiuScale,
  mergeGradeChangeHistory,
  normalizeTranscript,
  simulateWhatIfGpa,
  summarizeGradeAlerts,
} from '../src/grades/gradeLogic.ts';
import type { EiuGradesData } from '../src/registration/types.ts';

test('grade10ToEiuScale matches official EIU Student Handbook cutoffs including 0-100 normalization', () => {
  assert.deepEqual(grade10ToEiuScale(9.5), { letter: 'A', grade4: 4.0, grade10: 9.5 });
  assert.deepEqual(grade10ToEiuScale(90), { letter: 'A', grade4: 4.0, grade10: 9.0 });
  assert.deepEqual(grade10ToEiuScale(8.5), { letter: 'A-', grade4: 3.7, grade10: 8.5 });
  assert.deepEqual(grade10ToEiuScale(8.0), { letter: 'B+', grade4: 3.3, grade10: 8.0 });
  assert.deepEqual(grade10ToEiuScale(7.5), { letter: 'B', grade4: 3.0, grade10: 7.5 });
  assert.deepEqual(grade10ToEiuScale(5.4), { letter: 'D+', grade4: 1.3, grade10: 5.4 });
  assert.deepEqual(grade10ToEiuScale(5.2), { letter: 'D', grade4: 1.0, grade10: 5.2 });
  assert.deepEqual(grade10ToEiuScale(5.0), { letter: 'D-', grade4: 0.7, grade10: 5.0 });
  assert.deepEqual(grade10ToEiuScale(4.99), { letter: 'F', grade4: 0.0, grade10: 4.99 });
  assert.equal(letterToEiuScale('B-').grade4, 2.7);
});

test('normalizeTranscript handles comma decimals, 0 score, W/I/IP precedence over ket_qua=0, component fallback, and numeric semester sort', () => {
  const data: EiuGradesData = {
    ds_diem_hocky: [
      {
        hoc_ky: 9,
        ten_hoc_ky: 'HK cũ 9',
        dtb_hk_he4: '3,00',
        dtb_hk_he10: '7,50',
        so_tin_chi_dat_hk: 4,
        ds_diem_mon_hoc: [
          {
            ma_mon: 'CSE 100',
            ten_mon: 'Intro CS',
            so_tin_chi: 4,
            diem_tk: '0',
            diem_tk_so: '0',
            diem_tk_chu: 'F',
            ket_qua: 0,
            diem_giua_ky: '2,5',
            diem_thi: '0',
          },
          {
            ma_mon: 'ENG 101',
            ten_mon: 'Academic English',
            so_tin_chi: 4,
            diem_tk: '-',
            diem_tk_chu: 'W',
            ket_qua: 0, // Must remain withdrawn, NOT failed
          },
          {
            ma_mon: 'PHYS 101',
            ten_mon: 'Physics',
            so_tin_chi: 4,
            diem_tk: '-',
            diem_tk_chu: 'IP',
            ket_qua: 0, // Must remain waiting, NOT failed
          },
        ],
      },
      {
        hoc_ky: 10,
        ten_hoc_ky: 'HK mới 10',
        dtb_hk_he4: '3,70',
        dtb_hk_he10: '8,80',
        dtb_tich_luy_he_4: '3,70',
        dtb_tich_luy_he_10: '8,80',
        so_tin_chi_dat_hk: 7,
        so_tin_chi_dat_tich_luy: 7,
        ds_diem_mon_hoc: [
          {
            ma_mon: 'CSE 104',
            ten_mon: 'Lập trình II',
            nhom_to: '01',
            so_tin_chi: 4,
            diem_tk: '8,5',
            diem_tk_so: '3,7',
            diem_tk_chu: 'A-',
            diem_thi: '9,0',
            ket_qua: 1,
            ds_diem_thanh_phan: [
              { ky_hieu: 'QT', ten_thanh_phan: 'Quá trình', trong_so: 40, diem_thanh_phan: '8,0' },
              { ky_hieu: 'CK', ten_thanh_phan: 'Cuối kỳ', trong_so: 60, diem_thanh_phan: '9,0' },
            ],
          },
          {
            ma_mon: 'PE 101',
            ten_mon: 'Thể dục',
            so_tin_chi: 3,
            diem_tk: '-',
            diem_tk_chu: 'P',
            ket_qua: 1,
            khong_tinh_diem_tbtl: 1,
          },
        ],
      },
    ],
  };

  const tr = normalizeTranscript(data);
  // Numeric sort puts hoc_ky 10 BEFORE hoc_ky 9 (lexicographic sort would put "9" before "10")
  assert.deepEqual(
    tr.semesters.map((s) => s.semesterCode),
    ['10', '9'],
  );

  const sem10 = tr.semesters[0];
  const cse104 = sem10.courses.find((c) => c.code === 'CSE 104')!;
  // Single occurrence per semester uses semester::code without nhom_to
  assert.equal(cse104.courseKey, '10::CSE 104');
  assert.equal(cse104.grade10, 8.5);
  assert.equal(cse104.grade4, 3.7);
  // ds_diem_thanh_phan present -> NO duplicate fallback exam row appended
  assert.equal(cse104.components.length, 2);

  const pe101 = sem10.courses.find((c) => c.code === 'PE 101')!;
  assert.equal(pe101.status, 'exempt_pass');
  assert.equal(pe101.excludeFromGpa, true);

  const sem9 = tr.semesters[1];
  const cse100 = sem9.courses.find((c) => c.code === 'CSE 100')!;
  assert.equal(cse100.grade10, 0);
  assert.equal(cse100.status, 'failed');
  assert.equal(cse100.hasFinalGrade, true);
  assert.equal(cse100.components.length, 2); // midterm + exam fallback synthesized

  assert.equal(sem9.courses.find((c) => c.code === 'ENG 101')!.status, 'withdrawn');
  assert.equal(sem9.courses.find((c) => c.code === 'PHYS 101')!.status, 'waiting');
});

test('diffGradeChanges suppresses initial baseline, scoreless rows, formatting/nhom_to noise, and merges simultaneous final+exam updates', () => {
  const baseline: EiuGradesData = {
    ds_diem_hocky: [
      {
        hoc_ky: 20261,
        ten_hoc_ky: 'HK1 2026-2027',
        ds_diem_mon_hoc: [
          { ma_mon: 'MATH 104', ten_mon: 'Giải tích II', so_tin_chi: 4, diem_tk: '8', diem_tk_so: '3.3', diem_tk_chu: 'B+', ket_qua: 1 },
          { ma_mon: 'CSE 104', ten_mon: 'Lập trình II', so_tin_chi: 4, diem_tk: '-', ket_qua: null },
        ],
      },
    ],
  };

  // Initial sync (previous = null) MUST emit 0 changes
  assert.deepEqual(diffGradeChanges(null, baseline), []);

  // Same scores formatted differently + transient nhom_to + brand-new scoreless registration -> 0 changes
  const noisySame: EiuGradesData = {
    ds_diem_hocky: [
      {
        hoc_ky: 20261,
        ten_hoc_ky: 'HK1 2026-2027',
        ds_diem_mon_hoc: [
          { ma_mon: 'MATH 104', ten_mon: 'Giải tích II', nhom_to: '01', so_tin_chi: 4, diem_tk: '8,00', diem_tk_so: '3,30', diem_tk_chu: 'B+', ket_qua: 1 },
          { ma_mon: 'CSE 104', ten_mon: 'Lập trình II', so_tin_chi: 4, diem_tk: '', ket_qua: null },
          { ma_mon: 'CSE 201', ten_mon: 'Cấu trúc dữ liệu', so_tin_chi: 4, diem_tk: '-', ket_qua: null },
        ],
      },
    ],
  };
  assert.deepEqual(diffGradeChanges(baseline, noisySame), []);

  // Simultaneous exam + final grade posted for CSE 104 + component update on CSE 201
  const updated: EiuGradesData = {
    ds_diem_hocky: [
      {
        hoc_ky: 20261,
        ten_hoc_ky: 'HK1 2026-2027',
        ds_diem_mon_hoc: [
          { ma_mon: 'MATH 104', ten_mon: 'Giải tích II', so_tin_chi: 4, diem_tk: '8.0', diem_tk_so: '3.3', diem_tk_chu: 'B+', ket_qua: 1 },
          {
            ma_mon: 'CSE 104',
            ten_mon: 'Lập trình II',
            so_tin_chi: 4,
            diem_tk: '8.5',
            diem_tk_so: '3.7',
            diem_tk_chu: 'A-',
            diem_thi: '9.0',
            ket_qua: 1,
          },
          {
            ma_mon: 'CSE 201',
            ten_mon: 'Cấu trúc dữ liệu',
            so_tin_chi: 4,
            diem_tk: '-',
            ket_qua: null,
            ds_diem_thanh_phan: [
              { ky_hieu: 'GK', ten_thanh_phan: 'Giữa kỳ', trong_so: 30, diem_thanh_phan: '7.5' },
            ],
          },
        ],
      },
    ],
  };

  const changes = diffGradeChanges(baseline, updated);
  assert.equal(changes.length, 2);

  const posted = changes.find((c) => c.subjectCode === 'CSE 104')!;
  assert.equal(posted.type, 'grade_posted');
  assert.ok(posted.title.includes('8.5'));
  assert.ok(posted.title.includes('A-'));
  assert.ok(posted.body.includes('Đạt'));
  assert.ok(posted.diffs.some((d) => d.field === 'examScore' && d.after === '9'));

  const comp = changes.find((c) => c.subjectCode === 'CSE 201')!;
  assert.equal(comp.type, 'component_updated');
  assert.ok(comp.title.includes('7.5'));

  // Notification mode filtering:
  assert.equal(filterGradeChangesForHistory(changes, 'final_only').length, 1);
  assert.equal(filterGradeChangesForPush(changes, 'final_only').length, 1);
  // 'off' mutes push alerts while preserving in-app history
  assert.equal(filterGradeChangesForPush(changes, 'off').length, 0);
  assert.equal(filterGradeChangesForHistory(changes, 'off').length, 2);
  assert.equal(summarizeGradeAlerts(changes).length, 2);
});

test('mergeGradeChangeHistory records oscillation reverts (8.0 -> 8.5 -> 8.0) without dropping', () => {
  const s1: EiuGradesData = {
    ds_diem_hocky: [
      { hoc_ky: 20261, ds_diem_mon_hoc: [{ ma_mon: 'CSE 104', so_tin_chi: 4, diem_tk: '8.0', diem_tk_so: '3.3', diem_tk_chu: 'B+', ket_qua: 1 }] },
    ],
  };
  const s2: EiuGradesData = {
    ds_diem_hocky: [
      { hoc_ky: 20261, ds_diem_mon_hoc: [{ ma_mon: 'CSE 104', so_tin_chi: 4, diem_tk: '8.5', diem_tk_so: '3.7', diem_tk_chu: 'A-', ket_qua: 1 }] },
    ],
  };
  const up = diffGradeChanges(s1, s2);
  const revert = diffGradeChanges(s2, s1);

  const step1 = mergeGradeChangeHistory([], up, '2026-12-01T01:00:00Z');
  assert.equal(step1.added.length, 1);
  // Same update immediately again -> deduplicated
  const step1Dup = mergeGradeChangeHistory(step1.merged, up, '2026-12-01T02:00:00Z');
  assert.equal(step1Dup.added.length, 0);
  // Revert back to 8.0 -> MUST record
  const step2 = mergeGradeChangeHistory(step1.merged, revert, '2026-12-01T03:00:00Z');
  assert.equal(step2.added.length, 1);
  // Changing back to 8.5 after revert -> MUST record again
  const step3 = mergeGradeChangeHistory(step2.merged, up, '2026-12-01T04:00:00Z');
  assert.equal(step3.added.length, 1);
});

test('simulateWhatIfGpa handles 0 overrides, failed F retake vs passed improvement, equivalent codes, exempt courses, and 0-credit freshmen', () => {
  const grades: EiuGradesData = {
    ds_diem_hocky: [
      {
        hoc_ky: 20251,
        ten_hoc_ky: 'HK1 2025-2026',
        dtb_tich_luy_he_4: '2.50',
        dtb_tich_luy_he_10: '6.85',
        so_tin_chi_dat_tich_luy: 8,
        ds_diem_mon_hoc: [
          { ma_mon: 'CSE 100', ten_mon: 'Intro CS', so_tin_chi: 4, diem_tk: '6.2', diem_tk_so: '2.0', diem_tk_chu: 'C', ket_qua: 1 },
          { ma_mon: 'MATH 103', ten_mon: 'Linear Algebra', so_tin_chi: 4, diem_tk: '7.5', diem_tk_so: '3.0', diem_tk_chu: 'B', ket_qua: 1 },
          { ma_mon: 'CSE 103', ten_mon: 'Prog I', so_tin_chi: 4, diem_tk: '3.0', diem_tk_so: '0', diem_tk_chu: 'F', ket_qua: 0 },
          { ma_mon: 'PE 101', ten_mon: 'Gym', so_tin_chi: 2, diem_tk: '-', diem_tk_chu: 'P', ket_qua: 1, khong_tinh_diem_tbtl: 1 },
        ],
      },
      {
        hoc_ky: 20252,
        ten_hoc_ky: 'HK2 2025-2026',
        ds_diem_mon_hoc: [
          { ma_mon: 'CSE 104', ten_mon: 'Prog II', so_tin_chi: 4, diem_tk: '-', ket_qua: null },
        ],
      },
    ],
  };

  const transcript = normalizeTranscript(grades);
  // 0 overrides -> exact baseline GPA, delta = 0
  const zeroRes = simulateWhatIfGpa(transcript, { overrides: {}, customCourses: [] });
  assert.equal(zeroRes.projectedGpa4, 2.5);
  assert.equal(zeroRes.deltaGpa4, 0);
  assert.equal(zeroRes.deltaEarnedCredits, 0);

  // Retake failed CSE 103 (4 TC -> A / 4.0) adds +4 earned credits;
  // Improve passed CSE 100 via equivalent code CSE 101 (4 TC -> A / 4.0) adds +0 earned credits;
  // Also test lower improvement on MATH 103 (B -> C) is ignored
  const res = simulateWhatIfGpa(transcript, {
    overrides: {
      '20251::CSE 103': {
        targetKey: '20251::CSE 103',
        courseCode: 'CSE 103',
        courseName: 'Prog I',
        credits: 4,
        mode: 'retake',
        letterGrade: 'A',
        grade10: 9.5,
        grade4: 4.0,
      },
      'equivalency::CSE 101': {
        targetKey: 'equivalency::CSE 101',
        courseCode: 'CSE 101',
        courseName: 'Intro CS Equiv',
        credits: 4,
        mode: 'retake',
        letterGrade: 'A',
        grade10: 9.5,
        grade4: 4.0,
      },
      '20251::MATH 103': {
        targetKey: '20251::MATH 103',
        courseCode: 'MATH 103',
        courseName: 'Linear Algebra',
        credits: 4,
        mode: 'retake',
        letterGrade: 'C',
        grade10: 6.2,
        grade4: 2.0,
      },
    },
    customCourses: [],
  });

  // Under passed_only baseline (2.50 = (2.0*4 + 3.0*4)/8):
  // New: (4.0*4 [CSE 100/101] + 3.0*4 [MATH 103 kept] + 4.0*4 [CSE 103 passed]) / 12 = 44 / 12 = 3.67
  assert.equal(res.projectedGpa4, 3.67);
  assert.equal(res.projectedEarnedCredits, 12);
  assert.equal(res.deltaEarnedCredits, 4);
  assert.deepEqual(res.ignoredLowerImprovementCodes, ['MATH 103']);

  // 0-credit freshman returns nulls (never NaN) when 0 passing credits exist
  const emptyTr = normalizeTranscript(null);
  const emptySim = simulateWhatIfGpa(emptyTr, {
    overrides: {},
    customCourses: [{ id: 'c1', name: 'Test F', credits: 4, letterGrade: 'F', grade10: 3.0, grade4: 0.0 }],
  });
  assert.equal(emptySim.projectedGpa4, null);
  assert.equal(emptySim.deltaGpa4, null);
  assert.equal(emptySim.projectedEarnedCredits, 0);

  // 100-pt transcript stays on 0-100 scale when simulating 0-10 inputs
  const scale100Tr = normalizeTranscript({
    ds_diem_hocky: [
      {
        hoc_ky: 20251,
        dtb_tich_luy_he_4: '3.00',
        dtb_tich_luy_he_10: '75.0',
        so_tin_chi_dat_tich_luy: 4,
        ds_diem_mon_hoc: [
          { ma_mon: 'CSE 100', so_tin_chi: 4, diem_tk: '75', diem_tk_so: '3.0', diem_tk_chu: 'B', ket_qua: 1 },
        ],
      },
    ],
  });
  assert.equal(scale100Tr.scale10Factor, 100);
  const scale100Sim = simulateWhatIfGpa(scale100Tr, {
    overrides: {},
    customCourses: [{ id: 'c2', name: 'Next', credits: 4, letterGrade: 'A', grade10: 9.5, grade4: 4.0 }],
  });
  assert.equal(scale100Sim.projectedGpa10, 85); // (75 + 95) / 2 = 85.0
  assert.equal(scale100Sim.deltaGpa10, 10);
});

test('excluded 0-credit and activity/orientation courses are omitted safely without colliding with kept courses', () => {
  // Credit parsing: preserves 0, falls back on placeholder strings
  assert.equal(parseNullableCredits(0, 4), 0);
  assert.equal(parseNullableCredits('0,0', 4), 0);
  assert.equal(parseNullableCredits('', 4), 4);
  assert.equal(parseNullableCredits('-', 4), 4);
  assert.equal(parseNullableCredits('--', 4), 4);
  assert.equal(parseNullableCredits(undefined, null), null);

  // Safeguard code matching (strict on MET 100, prefix on ORI/FEXP/METH)
  for (const code of ['MET 100', 'MET100', 'MET-100', 'MET 100A', 'ORI', 'ORI 100', 'ORI-100', 'FEXP', 'FEXP 101', 'METH', 'METH 100']) {
    assert.equal(isExcludedActivityCourseCode(code), true, `Expected excluded: ${code}`);
    assert.equal(isExcludedTranscriptCourse({ code, credits: null }), true);
  }
  for (const code of ['MET 201', 'MTH 171', 'PE 101', 'CSE 201', 'ORIGAMI']) {
    assert.equal(isExcludedActivityCourseCode(code), false, `Expected kept: ${code}`);
  }
  assert.equal(isExcludedTranscriptCourse({ code: 'CSE 201', credits: null }), false);
  assert.equal(isExcludedTranscriptCourse({ code: 'MET 201', credits: 3 }), false);
  assert.equal(isExcludedTranscriptCourse({ code: 'PE 101', credits: 2 }), false);
  assert.equal(isExcludedTranscriptCourse({ code: 'PE 100', credits: 0 }), true);

  const grades: EiuGradesData = {
    ds_diem_hocky: [
      {
        hoc_ky: 20250,
        ten_hoc_ky: 'Định hướng 2025',
        dtb_hk_he10: '85',
        ds_diem_mon_hoc: [
          { ma_mon: 'ORI 100', ten_mon: 'Orientation', so_tin_chi: 0, diem_tk: '90', ket_qua: 1 },
          { ma_mon: 'MET 100', ten_mon: 'Methods', so_tin_chi: '0,0', diem_tk: '85', ket_qua: 1 },
        ],
      },
      {
        hoc_ky: 20261,
        ten_hoc_ky: 'HK1 2026-2027',
        dtb_hk_he4: '3.50',
        dtb_hk_he10: '8.50',
        dtb_tich_luy_he_4: '3.50',
        dtb_tich_luy_he_10: '8.50',
        so_tin_chi_dat_hk: 4,
        so_tin_chi_dat_tich_luy: 4,
        ds_diem_mon_hoc: [
          { ma_mon: 'FEXP', ten_mon: 'Field Exp', so_tin_chi: '-', so_tin_chi_tt: 0, ket_qua: null },
          { ma_mon: 'METH 101', ten_mon: 'Method Seminar', so_tin_chi: null, ket_qua: 1 },
          { ma_mon: 'PE 100', ten_mon: 'PE zero', nhom_to: '01', so_tin_chi: 0, diem_tk: '8', ket_qua: 1 },
          { ma_mon: 'PE 100', ten_mon: 'PE two', nhom_to: '02', so_tin_chi: 2, diem_tk: '8', diem_tk_so: '3.3', diem_tk_chu: 'B+', ket_qua: 1 },
          { ma_mon: 'CSE 201', ten_mon: 'DSA', so_tin_chi: '-', so_tin_chi_tt: 4, diem_tk: '8.5', diem_tk_so: '3.7', diem_tk_chu: 'A-', ket_qua: 1 },
        ],
      },
    ],
  };

  const tr = normalizeTranscript(grades);
  // Entire 0-TC orientation semester is omitted AND its 85/90 scores do NOT flip scale10Factor to 100
  assert.deepEqual(tr.semesters.map((s) => s.semesterCode), ['20261']);
  assert.equal(tr.scale10Factor, 10);
  assert.equal(tr.totalCourseCount, 2);
  assert.equal(tr.passedCount, 2);
  assert.equal(tr.waitingCount, 0);
  assert.equal(tr.failedCount, 0);
  assert.deepEqual(
    tr.semesters[0].courses.map((c) => c.courseKey),
    ['20261::PE 100', '20261::CSE 201'],
  );

  // Diff ignores updates on excluded 0-TC / activity rows completely
  const prevNoAct: EiuGradesData = {
    ds_diem_hocky: [
      {
        hoc_ky: 20261,
        ten_hoc_ky: 'HK1 2026-2027',
        ds_diem_mon_hoc: [
          { ma_mon: 'PE 100', ten_mon: 'PE two', nhom_to: '02', so_tin_chi: 2, diem_tk: '8', diem_tk_so: '3.3', diem_tk_chu: 'B+', ket_qua: 1 },
          { ma_mon: 'CSE 201', ten_mon: 'DSA', so_tin_chi: 4, diem_tk: '8.5', diem_tk_so: '3.7', diem_tk_chu: 'A-', ket_qua: 1 },
        ],
      },
    ],
  };
  assert.deepEqual(diffGradeChanges(prevNoAct, grades), []);

  // What-If GPA simulator ignores stale overrides for MET 100 or 0-TC courses
  const staleSim = simulateWhatIfGpa(tr, {
    overrides: {
      '20250::MET 100': {
        targetKey: '20250::MET 100',
        courseCode: 'MET 100',
        courseName: 'Methods',
        credits: 4,
        mode: 'pending',
        letterGrade: 'A',
        grade10: 9.5,
        grade4: 4.0,
      },
      '20261::PE 100::01': {
        targetKey: '20261::PE 100::01',
        courseCode: 'PE 100',
        courseName: 'PE zero',
        credits: 0,
        mode: 'pending',
        letterGrade: 'A',
        grade10: 9.5,
        grade4: 4.0,
      },
    },
    customCourses: [],
  });
  assert.equal(staleSim.activeSimCount, 0);
  assert.equal(staleSim.projectedGpa4, 3.5);

  // Key collision test (a): same semester PE 100 (0 TC, 01) + PE 100 (2 TC, 02)
  const excludedKeys = collectExcludedTranscriptKeys(grades);
  assert.equal(excludedKeys.courseKeys.has('20261::PE 100'), false);
  assert.equal(excludedKeys.courseKeys.has('20261::PE 100::01'), true);
  assert.equal(excludedKeys.onlyExcludedCodes.has('PE 100'), false);
  assert.equal(excludedKeys.onlyExcludedCodes.has('ORI 100'), true);
  assert.equal(excludedKeys.onlyExcludedCodes.has('MET 100'), true);

  // Index-shift collision test (b): excluded at idx=0 followed by two kept empty-group rows at idx=1 and idx=2
  const shiftGrades: EiuGradesData = {
    ds_diem_hocky: [
      {
        hoc_ky: 20261,
        ds_diem_mon_hoc: [
          { ma_mon: 'LAB 101', so_tin_chi: 0, nhom_to: '' },
          { ma_mon: 'LAB 101', so_tin_chi: 2, nhom_to: '', diem_tk: '8', diem_tk_so: '3.3', diem_tk_chu: 'B+', ket_qua: 1 },
          { ma_mon: 'LAB 101', so_tin_chi: 2, nhom_to: '', diem_tk: '9', diem_tk_so: '4.0', diem_tk_chu: 'A', ket_qua: 1 },
        ],
      },
    ],
  };
  const shiftTr = normalizeTranscript(shiftGrades);
  assert.deepEqual(
    shiftTr.semesters[0].courses.map((c) => c.courseKey),
    ['20261::LAB 101::1', '20261::LAB 101::2'],
  );
  const shiftExcluded = collectExcludedTranscriptKeys(shiftGrades);
  assert.equal(shiftExcluded.courseKeys.has('20261::LAB 101::1'), false);
  assert.equal(shiftExcluded.courseKeys.has('20261::LAB 101::2'), false);
  assert.equal(shiftExcluded.courseKeys.has('20261::LAB 101::0'), true);
  assert.equal(shiftExcluded.onlyExcludedCodes.has('LAB 101'), false);
});
