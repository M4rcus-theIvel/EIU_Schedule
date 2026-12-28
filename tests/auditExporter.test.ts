import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as fflate from 'fflate';
import * as XLSX from 'xlsx';
import { buildStyledAuditXlsxBytes, sanitizeSheetName } from '../src/registration/auditExporter.ts';
import { reconcileAudit } from '../src/registration/auditParser.ts';
import { getBuiltInAuditProgram } from '../src/registration/builtInAuditPresets.ts';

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

test('buildStyledAuditXlsxBytes satisfies Desktop Excel OOXML invariants and round-trips GPA/values', () => {
  const program = getBuiltInAuditProgram('cit-pm-k2023')!;
  const audit = reconcileAudit({
    program,
    grades: {
      ds_diem_hocky: [
        {
          hoc_ky: 20251,
          ten_hoc_ky: 'HK1 2025-2026',
          dtb_hk_he4: '3.60',
          dtb_hk_he10: '8.70',
          dtb_tich_luy_he_4: '3.60',
          dtb_tich_luy_he_10: '8.70',
          so_tin_chi_dat_tich_luy: 7,
          ds_diem_mon_hoc: [
            { ma_mon: 'POLS 132', so_tin_chi: 3, diem_tk: '9.0', diem_tk_so: '4.0', diem_tk_chu: 'A', ket_qua: 1 },
            { ma_mon: 'CSE 100', so_tin_chi: 4, diem_tk: '8.4', diem_tk_so: '3.5', diem_tk_chu: 'B+', ket_qua: 1 },
            { ma_mon: 'MATH 104', so_tin_chi: 4, diem_tk: '-', ket_qua: null },
          ],
        },
      ],
    },
    currentSessions: [],
    registeredCourseCodes: [],
    openSections: [],
    overrides: { 'COMS 101': { status: 'waived', updatedAt: '2026-01-01T00:00:00Z' } },
    ieltsScore: 6.5,
    nowIso: '2026-12-28T00:00:00Z',
  });

  const bytes = buildStyledAuditXlsxBytes({
    audit,
    studentId: '2331200001',
    studentName: 'Test\x07Student <EIU>',
    ieltsScore: 6.5,
    exportedAtIso: '2026-12-28T00:00:00Z',
  });

  // 1. Inspect raw OOXML entries for strict Desktop Excel schema compliance
  const unzipSync = getUnzipSync();
  const strFromU8 = getStrFromU8();
  const files = unzipSync(bytes);
  const stylesXml = strFromU8(files['xl/styles.xml']);
  const sheet1Xml = strFromU8(files['xl/worksheets/sheet1.xml']);
  const sheet2Xml = strFromU8(files['xl/worksheets/sheet2.xml']);

  // Fills 0=none, 1=gray125
  assert.match(stylesXml, /<fills count="\d+">\s*<fill><patternFill patternType="none"\/><\/fill>\s*<fill><patternFill patternType="gray125"\/><\/fill>/);
  assert.match(stylesXml, /<cellStyleXfs count="1">/);

  const cellXfsMatch = /<cellXfs count="(\d+)">/.exec(stylesXml);
  assert.ok(cellXfsMatch);
  const xfCount = Number(cellXfsMatch[1]);

  for (const xml of [sheet1Xml, sheet2Xml]) {
    // No NaN values or illegal XML 1.0 control chars
    assert.equal(xml.includes('<v>NaN</v>'), false);
    assert.equal(/[\x00-\x08\x0B\x0C\x0E-\x1F]/.test(xml), false);

    // Every style index strictly < cellXfs count
    for (const m of xml.matchAll(/\ss="(\d+)"/g)) {
      assert.ok(Number(m[1]) < xfCount, `Style index ${m[1]} out of range (< ${xfCount})`);
    }

    // Strict OOXML child order: sheetViews -> cols -> sheetData -> autoFilter -> mergeCells
    const iViews = xml.indexOf('<sheetViews>');
    const iCols = xml.indexOf('<cols>');
    const iData = xml.indexOf('<sheetData>');
    const iAuto = xml.indexOf('<autoFilter ');
    const iMerge = xml.indexOf('<mergeCells ');
    assert.ok(iViews >= 0 && iViews < iCols && iCols < iData);
    if (iAuto >= 0) assert.ok(iData < iAuto);
    if (iMerge >= 0) assert.ok(iData < iMerge && (iAuto < 0 || iAuto < iMerge));
  }

  // Sheet 2 AutoFilter bounds ONLY the flat course table rows (less than total rows including GPA table)
  const afMatch = /<autoFilter ref="A1:N(\d+)"\/>/.exec(sheet2Xml);
  assert.ok(afMatch);
  const totalCourseCount = audit.allCourses.length;
  assert.equal(Number(afMatch[1]), totalCourseCount + 1);

  // 2. Round-trip parse with SheetJS
  const xlsx = getXlsx();
  const wb = xlsx.read(bytes, { type: 'array' });
  assert.deepEqual(wb.SheetNames, ['Audit CTDT', 'Tong hop & GPA']);
  const s1Rows = xlsx.utils.sheet_to_json<unknown[]>(wb.Sheets['Audit CTDT'], { header: 1 });
  assert.equal(s1Rows[2]?.[7], 3.6); // GPA 4.0
  assert.equal(s1Rows[2]?.[9], 8.7); // GPA 10.0
  assert.equal(sheet1Xml.includes('Đang đợi điểm'), true);
  assert.equal(sheet2Xml.includes('Đang đợi điểm'), true);
  assert.equal(s1Rows[4]?.[0], 'Đang đợi điểm');
  assert.equal(sanitizeSheetName('Bad:Name/With*Chars?AndVeryLongSuffix123456789').length <= 31, true);
});
