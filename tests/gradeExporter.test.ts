import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as fflate from 'fflate';
import * as XLSX from 'xlsx';
import { buildStyledGradesXlsxBytes } from '../src/grades/gradeExporter.ts';
import { normalizeTranscript, simulateWhatIfGpa } from '../src/grades/gradeLogic.ts';
import type { GpaSimulationState } from '../src/grades/types.ts';
import type { EiuGradesData } from '../src/registration/types.ts';

function getUnzipSync() {
  const cand = fflate as unknown as { default?: typeof fflate };
  return cand.default?.unzipSync ?? fflate.unzipSync;
}

function getStrFromU8() {
  const cand = fflate as unknown as { default?: typeof fflate };
  return cand.default?.strFromU8 ?? fflate.strFromU8;
}

function getXlsx() {
  const cand = XLSX as unknown as { default?: typeof XLSX };
  return cand.default?.read ? cand.default : XLSX;
}

function assertOoxmlInvariants(bytes: Uint8Array, expectedSheetCount: number) {
  const unzipSync = getUnzipSync();
  const strFromU8 = getStrFromU8();
  const files = unzipSync(bytes);
  const stylesXml = strFromU8(files['xl/styles.xml']);
  const workbookRelsXml = strFromU8(files['xl/_rels/workbook.xml.rels']);
  const contentTypesXml = strFromU8(files['[Content_Types].xml']);

  assert.match(stylesXml, /<fills count="\d+">\s*<fill><patternFill patternType="none"\/><\/fill>\s*<fill><patternFill patternType="gray125"\/><\/fill>/);
  assert.match(stylesXml, /<cellStyleXfs count="1">/);

  const cellXfsMatch = /<cellXfs count="(\d+)">/.exec(stylesXml);
  assert.ok(cellXfsMatch);
  const xfCount = Number(cellXfsMatch[1]);

  for (let i = 1; i <= expectedSheetCount; i++) {
    const path = `xl/worksheets/sheet${i}.xml`;
    assert.ok(files[path], `Missing ${path}`);
    assert.ok(contentTypesXml.includes(`/${path}`));
    assert.ok(workbookRelsXml.includes(`worksheets/sheet${i}.xml`));

    const xml = strFromU8(files[path]);
    assert.equal(xml.includes('<v>NaN</v>'), false);
    assert.equal(/[\x00-\x08\x0B\x0C\x0E-\x1F]/.test(xml), false);

    for (const m of xml.matchAll(/\ss="(\d+)"/g)) {
      assert.ok(Number(m[1]) < xfCount, `Style index ${m[1]} out of range (< ${xfCount})`);
    }

    const iViews = xml.indexOf('<sheetViews>');
    const iCols = xml.indexOf('<cols>');
    const iData = xml.indexOf('<sheetData>');
    const iAuto = xml.indexOf('<autoFilter ');
    const iMerge = xml.indexOf('<mergeCells ');
    assert.ok(iViews >= 0 && iViews < iCols && iCols < iData);
    if (iAuto >= 0) assert.ok(iData < iAuto);
    if (iMerge >= 0) assert.ok(iData < iMerge && (iAuto < 0 || iAuto < iMerge));
  }

  return files;
}

test('buildStyledGradesXlsxBytes generates valid 2-sheet Excel without simulation and 3-sheet Excel with simulation', () => {
  const grades: EiuGradesData = {
    ds_diem_hocky: [
      {
        hoc_ky: 20251,
        ten_hoc_ky: 'HK1 2025-2026',
        dtb_hk_he4: '3.50',
        dtb_hk_he10: '8.40',
        dtb_tich_luy_he_4: '3.50',
        dtb_tich_luy_he_10: '8.40',
        so_tin_chi_dat_hk: 8,
        so_tin_chi_dat_tich_luy: 8,
        ds_diem_mon_hoc: [
          {
            ma_mon: 'CSE 104',
            ten_mon: 'Lập trình II',
            so_tin_chi: 4,
            diem_tk: '8.5',
            diem_tk_so: '3.7',
            diem_tk_chu: 'A-',
            ket_qua: 1,
            ds_diem_thanh_phan: [
              { ky_hieu: 'QT', ten_thanh_phan: 'Quá trình', trong_so: 40, diem_thanh_phan: '8.0' },
              { ky_hieu: 'CK', ten_thanh_phan: 'Cuối kỳ', trong_so: 60, diem_thanh_phan: '9.0' },
            ],
          },
          {
            ma_mon: 'MATH 103',
            ten_mon: 'Đại số tuyến tính',
            so_tin_chi: 4,
            diem_tk: '3.0',
            diem_tk_so: '0',
            diem_tk_chu: 'F',
            ket_qua: 0,
          },
        ],
      },
    ],
  };

  const transcript = normalizeTranscript(grades);
  const xlsx = getXlsx();
  const strFromU8 = getStrFromU8();

  // 1. Standard 2-sheet workbook (no active simulation)
  const bytes2 = buildStyledGradesXlsxBytes({
    transcript,
    studentId: '2431200164',
    studentName: 'Test\x07Student',
    exportedAtIso: '2026-12-30T00:00:00Z',
  });
  const files2 = assertOoxmlInvariants(bytes2, 2);
  const s2Xml = strFromU8(files2['xl/worksheets/sheet2.xml']);
  const afMatch = /<autoFilter ref="A1:J(\d+)"\/>/.exec(s2Xml);
  assert.ok(afMatch);
  assert.equal(Number(afMatch[1]), transcript.totalCourseCount + 1);

  const wb2 = xlsx.read(bytes2, { type: 'array' });
  assert.deepEqual(wb2.SheetNames, ['Bang diem theo HK', 'Danh sach mon & GPA']);
  const s1Rows = xlsx.utils.sheet_to_json<unknown[]>(wb2.Sheets['Bang diem theo HK'], { header: 1 });
  assert.equal(s1Rows[2]?.[6], 3.5);
  assert.equal(s1Rows[2]?.[8], 8.4);

  // 2. 3-sheet workbook with active What-If GPA simulation
  const simState: GpaSimulationState = {
    overrides: {
      '20251::MATH 103': {
        targetKey: '20251::MATH 103',
        courseCode: 'MATH 103',
        courseName: 'Đại số tuyến tính',
        credits: 4,
        mode: 'retake',
        letterGrade: 'A',
        grade10: 9.5,
        grade4: 4.0,
      },
    },
    customCourses: [
      { id: 'c1', name: 'CSE 201', credits: 4, letterGrade: 'A-', grade10: 8.7, grade4: 3.7 },
    ],
  };
  const simResult = simulateWhatIfGpa(transcript, simState);
  const bytes3 = buildStyledGradesXlsxBytes({
    transcript,
    studentId: '2431200164',
    studentName: 'Test Student',
    simulation: { state: simState, result: simResult },
    exportedAtIso: '2026-12-30T00:00:00Z',
  });
  assertOoxmlInvariants(bytes3, 3);
  const wb3 = xlsx.read(bytes3, { type: 'array' });
  assert.deepEqual(wb3.SheetNames, ['Bang diem theo HK', 'Danh sach mon & GPA', 'Gia lap GPA']);
  const s3Rows = xlsx.utils.sheet_to_json<unknown[]>(wb3.Sheets['Gia lap GPA'], { header: 1 });
  assert.equal(s3Rows[3]?.[1], 3.5);
  assert.equal(s3Rows[3]?.[2], simResult.projectedGpa4);
});

test('buildStyledGradesXlsxBytes omits 0-credit semesters and stale excluded overrides from Sheet 3', () => {
  const grades: EiuGradesData = {
    ds_diem_hocky: [
      {
        hoc_ky: 20250,
        ten_hoc_ky: 'Định hướng 0 TC',
        ds_diem_mon_hoc: [
          { ma_mon: 'ORI 100', ten_mon: 'Orientation', so_tin_chi: 0, diem_tk_chu: 'P', ket_qua: 1 },
        ],
      },
      {
        hoc_ky: 20261,
        ten_hoc_ky: 'HK1 2026-2027',
        dtb_hk_he4: '3.70',
        so_tin_chi_dat_hk: 4,
        ds_diem_mon_hoc: [
          { ma_mon: 'CSE 201', ten_mon: 'DSA', so_tin_chi: 4, diem_tk: '8.5', diem_tk_so: '3.7', diem_tk_chu: 'A-', ket_qua: 1 },
          { ma_mon: 'MET 100', ten_mon: 'Methods', so_tin_chi: 0, diem_tk_chu: 'P', ket_qua: 1 },
        ],
      },
    ],
  };

  const transcript = normalizeTranscript(grades);
  const staleSimState: GpaSimulationState = {
    overrides: {
      '20261::MET 100': {
        targetKey: '20261::MET 100',
        courseCode: 'MET 100',
        courseName: 'Methods',
        credits: 4,
        mode: 'pending',
        letterGrade: 'A',
        grade10: 9.5,
        grade4: 4.0,
      },
      '20261::PE 100': {
        targetKey: '20261::PE 100',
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
  };
  const bytes = buildStyledGradesXlsxBytes({
    transcript,
    studentId: '2431200164',
    studentName: 'Student',
    // Even if a direct caller passes activeSimCount > 0, excluded overrides must not emit Sheet 3
    simulation: {
      state: staleSimState,
      result: { ...simulateWhatIfGpa(transcript, staleSimState), activeSimCount: 2 },
    },
    exportedAtIso: '2026-12-30T02:00:00Z',
  });

  const xlsx = getXlsx();
  const strFromU8 = getStrFromU8();
  const files = assertOoxmlInvariants(bytes, 2);
  const wb = xlsx.read(bytes, { type: 'array' });
  assert.deepEqual(wb.SheetNames, ['Bang diem theo HK', 'Danh sach mon & GPA']);
  assert.equal(strFromU8(files['xl/worksheets/sheet1.xml']).includes('ORI 100'), false);
  assert.equal(strFromU8(files['xl/worksheets/sheet1.xml']).includes('MET 100'), false);
  assert.equal(strFromU8(files['xl/worksheets/sheet1.xml']).includes('Định hướng 0 TC'), false);
});

test('buildStyledGradesXlsxBytes supports studying style and deduplicates Sheet 3 rows identically to activeSimCount', () => {
  const grades: EiuGradesData = {
    ds_diem_hocky: [
      {
        hoc_ky: 20251,
        dtb_tich_luy_he_4: '2.00',
        so_tin_chi_dat_tich_luy: 4,
        ds_diem_mon_hoc: [
          { ma_mon: 'CSE 100', ten_mon: 'Intro CS', so_tin_chi: 4, diem_tk: '6.2', diem_tk_so: '2.0', diem_tk_chu: 'C', ket_qua: 1 },
        ],
      },
      {
        hoc_ky: 20261,
        ten_hoc_ky: 'HK1 2026-2027',
        ds_diem_mon_hoc: [
          { ma_mon: 'CSE 201', ten_mon: 'DSA', so_tin_chi: 4, diem_tk: '-', ket_qua: null },
        ],
      },
    ],
  };

  const tr = normalizeTranscript(grades, null, {
    activeSemesterCode: 20261,
    activeSemesterEndYmd: '2027-01-30',
    nowMs: Date.parse('2026-12-30T10:00:00+07:00'),
  });
  assert.equal(tr.studyingCount, 1);

  const simState: GpaSimulationState = {
    overrides: {},
    customCourses: [
      { id: 'c1', courseCode: 'CSE 101', name: 'CSE 101', credits: 4, letterGrade: 'A', grade10: 9.5, grade4: 4.0 },
      { id: 'c2', courseCode: 'CSE 100', name: 'CSE 100 dup', credits: 4, letterGrade: 'A', grade10: 9.5, grade4: 4.0 },
    ],
  };
  const simRes = simulateWhatIfGpa(tr, simState);
  assert.equal(simRes.activeSimCount, 1);

  const bytes = buildStyledGradesXlsxBytes({
    transcript: tr,
    studentId: '2431200164',
    studentName: 'Student',
    simulation: { state: simState, result: simRes },
    exportedAtIso: '2026-12-30T10:00:00Z',
  });

  const xlsx = getXlsx();
  const strFromU8 = getStrFromU8();
  const files = assertOoxmlInvariants(bytes, 3);
  assert.equal(strFromU8(files['xl/worksheets/sheet1.xml']).includes('Đang học'), true);
  const wb = xlsx.read(bytes, { type: 'array' });
  const s3Rows = xlsx.utils.sheet_to_json<unknown[]>(wb.Sheets['Gia lap GPA'], { header: 1 });
  assert.equal(s3Rows[9]?.[1], 'CSE 101');
  assert.equal(s3Rows.length, 10);
});
