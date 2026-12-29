import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as fflate from 'fflate';
import {
  analyzeHiddenGradeDiscrepancies,
  matchPdfRowsToHiddenCourses,
  pruneCarryForwardEarlyGrades,
} from '../src/grades/earlyGradeResolver.ts';
import { diffGradeChanges, filterGradeChangesForHistory, filterGradeChangesForPush, normalizeTranscript } from '../src/grades/gradeLogic.ts';
import { MAX_STREAM_BYTES, parsePrintedTranscriptPdf } from '../src/grades/pdfTranscriptParser.ts';
import type { EiuGradesData } from '../src/registration/types.ts';
import { decodeBase64ToBytes, encodeBytesBase64 } from '../src/secureChunking.ts';

const fflateMod = (fflate as unknown as { default?: typeof fflate }).default ?? fflate;

function asciiBytes(str: string): Uint8Array {
  const out = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) out[i] = str.charCodeAt(i) & 0xff;
  return out;
}

function concatBytes(parts: Uint8Array[]): Uint8Array {
  const len = parts.reduce((s, p) => s + p.length, 0);
  const out = new Uint8Array(len);
  let pos = 0;
  for (const p of parts) {
    out.set(p, pos);
    pos += p.length;
  }
  return out;
}

function buildMinimalFlatePdf(objs: Array<{ num: number; dict?: string; stream?: string | Uint8Array }>): Uint8Array {
  const chunks: Uint8Array[] = [asciiBytes('%PDF-1.4\n')];
  for (const o of objs) {
    if (o.stream !== undefined) {
      const raw = typeof o.stream === 'string' ? asciiBytes(o.stream) : o.stream;
      const compressed = fflateMod.zlibSync(raw, { level: 6 });
      const header = `${o.num} 0 obj\n<< ${o.dict ?? ''} /Filter /FlateDecode /Length ${compressed.length} >>\nstream\n`;
      chunks.push(asciiBytes(header), compressed, asciiBytes('\nendstream\nendobj\n'));
    } else {
      chunks.push(asciiBytes(`${o.num} 0 obj\n${o.dict ?? ''}\nendobj\n`));
    }
  }
  chunks.push(asciiBytes('%%EOF\n'));
  return concatBytes(chunks);
}

function encodeToHex2Byte(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    out += text.charCodeAt(i).toString(16).padStart(4, '0');
  }
  return `<${out}>`;
}

test('decodeBase64ToBytes handles prefixes, URL-safe chars, padding, and rejects corrupt base64', () => {
  const raw = asciiBytes('%PDF-1.4 test payload');
  const b64 = encodeBytesBase64(raw);
  assert.deepEqual(decodeBase64ToBytes(`data:application/pdf;base64, ${b64}\n`), raw);
  assert.deepEqual(decodeBase64ToBytes(b64.replace(/=+$/, '')), raw);
  assert.throws(() => decodeBase64ToBytes('abcde')); // len % 4 === 1
  assert.throws(() => decodeBase64ToBytes('ab$d')); // invalid char
});

test('parsePrintedTranscriptPdf extracts literal TJ rows matching the EIU HK1 2026-2027 screenshot', () => {
  const content = [
    'BT /F1 9 Tf',
    '1 0 0 1 40 720 Tm [(10.26) -400 (CSE 201) -400 (Data Structures and Algorithms) -500 (B-) -400 (4) -400 (4) -400 (10.8)] TJ',
    '1 0 0 1 40 700 Tm [(10.26) -400 (CSE 203) -400 (Object-Oriented Development) -500 (A) -400 (4) -400 (4) -400 (16.0)] TJ',
    '1 0 0 1 40 680 Tm [(10.26) -400 (FIN 239) -400 (Personal Finance) -500 (B) -400 (4) -400 (4) -400 (12.0)] TJ',
    '1 0 0 1 40 660 Tm [(10.26) -400 (UNIV 112) -400 (Focused Inquiry: Globalization) -500 (B+) -400 (4) -400 (4) -400 (13.2)] TJ',
    '1 0 0 1 40 640 Tm [(10.26) -400 (MATH 104) -400 (Multivariate Calculus) -700 (4) -700 (0.0)] TJ',
    'ET',
  ].join('\n');

  const pdfBytes = buildMinimalFlatePdf([
    { num: 1, dict: '<< /Type /Catalog /Pages 2 0 R >>' },
    { num: 2, dict: '<< /Type /Pages /Kids [3 0 R] /Count 1 >>' },
    { num: 3, dict: '<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>' },
    { num: 4, dict: '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>' },
    { num: 5, stream: content },
  ]);

  const rows = parsePrintedTranscriptPdf(pdfBytes);
  assert.equal(rows.length, 5);

  const univ = rows.find((r) => r.code === 'UNIV 112')!;
  assert.equal(univ.termTag, '10.26');
  assert.equal(univ.letterGrade, 'B+');
  assert.equal(univ.grade4, 3.3);
  assert.equal(univ.attemptedCredits, 4);
  assert.equal(univ.earnedCredits, 4);
  assert.equal(univ.qualityPoints, 13.2);
  assert.equal(univ.isGraded, true);

  const math = rows.find((r) => r.code === 'MATH 104')!;
  assert.equal(math.isGraded, false);
  assert.equal(math.letterGrade, '');
});

test('parsePrintedTranscriptPdf supports 2-byte CID ToUnicode CMap, multi-page isolation, and wrapped 2-line titles', () => {
  // Identity 2-byte CMap covering ASCII range plus array form example
  const cmap = [
    '/CIDInit /ProcSet findresource begin',
    'beginbfchar',
    '<0020> <0020>',
    '<002B> <002B>',
    '<002D> <002D>',
    '<002E> <002E>',
    'endbfchar',
    'beginbfrange',
    '<0030> <0039> <0030>',
    '<0041> <0044> [<0041> <0042> <0043> <0044>]',
    '<0045> <005A> <0045>',
    '<0061> <007A> <0061>',
    'endbfrange',
    'endcmap',
  ].join('\n');

  // Page 1 has wrapped title at y=700/y=692 with right-hand grade columns centered at y=696
  const page1 = [
    'BT /F1 9 Tf',
    `1 0 0 1 40 700 Tm ${encodeToHex2Byte('10.26 UNIV 112 Focused Inquiry')} Tj`,
    `1 0 0 1 90 691 Tm ${encodeToHex2Byte('Globalization')} Tj`,
    `1 0 0 1 360 696 Tm ${encodeToHex2Byte('B+ 4 4 13.2')} Tj`,
    'ET',
  ].join('\n');

  // Page 2 places a DIFFERENT course at identical y=700 — must NOT merge with Page 1!
  const page2 = [
    'BT /F1 9 Tf',
    `1 0 0 1 40 700 Tm ${encodeToHex2Byte('05.26 CSE 106 Discrete Math A- 4 4 14.8')} Tj`,
    'ET',
  ].join('\n');

  const pdfBytes = buildMinimalFlatePdf([
    { num: 1, dict: '<< /Type /Catalog /Pages 2 0 R >>' },
    { num: 2, dict: '<< /Type /Pages /Kids [3 0 R 7 0 R] /Count 2 /Resources << /Font << /F1 4 0 R >> >> >>' },
    { num: 3, dict: '<< /Type /Page /Parent 2 0 R /Contents 6 0 R >>' },
    { num: 4, dict: '<< /Type /Font /Subtype /Type0 /ToUnicode 5 0 R >>' },
    { num: 5, stream: cmap },
    { num: 6, stream: page1 },
    { num: 7, dict: '<< /Type /Page /Parent 2 0 R /Contents 8 0 R >>' },
    { num: 8, stream: page2 },
  ]);

  const rows = parsePrintedTranscriptPdf(pdfBytes);
  assert.equal(rows.length, 2);
  const univ = rows.find((r) => r.code === 'UNIV 112')!;
  assert.equal(univ.letterGrade, 'B+');
  assert.equal(univ.grade4, 3.3);
  const cse106 = rows.find((r) => r.code === 'CSE 106')!;
  assert.equal(cse106.letterGrade, 'A-');
  assert.equal(cse106.grade4, 3.7);
});

test('parsePrintedTranscriptPdf safely rejects streams exceeding MAX_STREAM_BYTES', () => {
  const big = new Uint8Array(MAX_STREAM_BYTES + 16_384);
  big.fill(0x41); // compresses very small (~5KB) -> true zip-bomb test!
  const bombPdf = buildMinimalFlatePdf([
    { num: 1, dict: '<< /Type /Page /Contents 2 0 R >>' },
    { num: 2, stream: big },
  ]);
  assert.throws(() => parsePrintedTranscriptPdf(bombPdf), /maximum decompressed size/);
});

test('discrepancy analyzer, algebraic fallback, and 2-stage notification lifecycle match EIU screenshots', () => {
  const portalDataWithHiddenUniv: EiuGradesData = {
    ds_diem_hocky: [
      {
        hoc_ky: 20261,
        ten_hoc_ky: 'Học kỳ 1 - Năm học 2026 - 2027',
        dtb_hk_he4: '3.25',
        so_tin_chi_dat_hk: 16,
        dtb_tich_luy_he_4: '3.35',
        so_tin_chi_dat_tich_luy: 96,
        xep_loai_tkb_hk: 'Giỏi',
        ds_diem_mon_hoc: [
          { ma_mon: 'CSE 201', ten_mon: 'Data Structures and Algorithms', so_tin_chi: 4, diem_tk_so: '2.7', diem_tk_chu: 'B-', ket_qua: 1 },
          { ma_mon: 'CSE 203', ten_mon: 'Object-Oriented Development', so_tin_chi: 4, diem_tk_so: '4.0', diem_tk_chu: 'A', ket_qua: 1 },
          { ma_mon: 'FIN 239', ten_mon: 'Personal Finance', so_tin_chi: 4, diem_tk_so: '3.0', diem_tk_chu: 'B', ket_qua: 1 },
          { ma_mon: 'MATH 104', ten_mon: 'Multivariate Calculus', so_tin_chi: 4 },
          { ma_mon: 'UNIV 112', ten_mon: 'Focused Inquiry: Globalization', so_tin_chi: 4 },
        ],
      },
    ],
  };

  // 1. Discrepancy detected (16 TC vs 12 TC, GPA 3.25 vs 3.23)
  const analysis = analyzeHiddenGradeDiscrepancies(portalDataWithHiddenUniv, null);
  assert.equal(analysis.needsPdfFetch, true);
  assert.deepEqual(analysis.mismatchedSemesterCodes, ['20261']);
  assert.ok(analysis.triggerSig.includes('20261:3.25:16:3.35:96'));

  // Algebraic fallback BEFORE PDF matching deduces 4 TC -> ~B+ (3.30)
  const rawTr = normalizeTranscript(portalDataWithHiddenUniv, null);
  const hint = rawTr.semesters[0].hiddenGradeHint;
  assert.ok(hint);
  assert.equal(hint.hiddenCredits, 4);
  assert.equal(hint.impliedGrade4, 3.3);
  assert.equal(hint.impliedLetter, 'B+');
  assert.equal(rawTr.semesters[0].termClassification, 'Giỏi');

  // 2. Match PDF rows -> UNIV 112 gets B+ (3.3), hint clears!
  const matched = matchPdfRowsToHiddenCourses(
    portalDataWithHiddenUniv,
    [
      { termTag: '10.26', code: 'CSE 201', rawTitle: 'Data', letterGrade: 'B-', attemptedCredits: 4, earnedCredits: 4, qualityPoints: 10.8, grade4: 2.7, isGraded: true },
      { termTag: '10.26', code: 'CSE 203', rawTitle: 'OOP', letterGrade: 'A', attemptedCredits: 4, earnedCredits: 4, qualityPoints: 16.0, grade4: 4.0, isGraded: true },
      { termTag: '10.26', code: 'FIN 239', rawTitle: 'Finance', letterGrade: 'B', attemptedCredits: 4, earnedCredits: 4, qualityPoints: 12.0, grade4: 3.0, isGraded: true },
      { termTag: '10.26', code: 'UNIV 112', rawTitle: 'Focused', letterGrade: 'B+', attemptedCredits: 4, earnedCredits: 4, qualityPoints: 13.2, grade4: 3.3, isGraded: true },
      { termTag: '10.26', code: 'MATH 104', rawTitle: 'Calc', letterGrade: '', attemptedCredits: 4, earnedCredits: null, qualityPoints: 0.0, grade4: null, isGraded: false },
    ],
    '2026-12-30T01:00:00Z',
  );
  assert.equal(matched['20261::UNIV 112']?.letterGrade, 'B+');
  assert.equal(matched['20261::UNIV 112']?.grade4, 3.3);
  assert.equal(matched['20261::MATH 104'], undefined);

  const enrichedTr = normalizeTranscript(portalDataWithHiddenUniv, matched);
  assert.equal(enrichedTr.semesters[0].hiddenGradeHint, null);
  const univCourse = enrichedTr.semesters[0].courses.find((c) => c.code === 'UNIV 112')!;
  assert.equal(univCourse.gradeSource, 'printed_pdf');
  assert.ok(univCourse.statusLabel.includes('Điểm sớm (Bản In)'));

  // 3. Initial baseline (previousData = null) emits 0 notifications even with earlyGrades
  assert.deepEqual(diffGradeChanges(null, portalDataWithHiddenUniv, null, matched), []);

  // 4. Post-baseline Stage 1 (waiting -> printed_pdf) emits early alert
  const prevNoUniv: EiuGradesData = {
    ds_diem_hocky: [
      {
        ...portalDataWithHiddenUniv.ds_diem_hocky![0],
        dtb_hk_he4: '3.23',
        so_tin_chi_dat_hk: 12,
      },
    ],
  };
  const stage1 = diffGradeChanges(prevNoUniv, portalDataWithHiddenUniv, {}, matched);
  assert.equal(stage1.length, 1);
  assert.equal(stage1[0].type, 'grade_posted');
  assert.ok(stage1[0].title.includes('Điểm sớm (Bản In)'));
  assert.ok(stage1[0].title.includes('UNIV 112'));
  assert.ok(stage1[0].title.includes('B+'));

  // 5. Stage 2 unlock with SAME B+ / 3.3 + newly unlocked grade10 & components:
  //    'final_only' emits 0 duplicate alerts; 'all' emits 1 component_updated!
  const unlockedSame: EiuGradesData = {
    ds_diem_hocky: [
      {
        ...portalDataWithHiddenUniv.ds_diem_hocky![0],
        ds_diem_mon_hoc: portalDataWithHiddenUniv.ds_diem_hocky![0].ds_diem_mon_hoc!.map((c) =>
          c.ma_mon === 'UNIV 112'
            ? {
                ...c,
                diem_tk: '8.2',
                diem_tk_so: '3.3',
                diem_tk_chu: 'B+',
                ket_qua: 1,
                ds_diem_thanh_phan: [
                  { ky_hieu: 'CK', ten_thanh_phan: 'Cuối kỳ', trong_so: 50, diem_thanh_phan: '8.5' },
                ],
              }
            : c,
        ),
      },
    ],
  };
  assert.equal(Object.keys(pruneCarryForwardEarlyGrades(matched, unlockedSame)).length, 0);

  const stage2Same = diffGradeChanges(portalDataWithHiddenUniv, unlockedSame, matched, {});
  assert.equal(stage2Same.length, 1);
  assert.equal(stage2Same[0].type, 'component_updated');
  assert.equal(filterGradeChangesForPush(stage2Same, 'final_only').length, 0);
  assert.equal(filterGradeChangesForHistory(stage2Same, 'final_only').length, 0);
  assert.equal(filterGradeChangesForPush(stage2Same, 'all').length, 1);

  // 6. Stage 2 unlock where official grade CHANGED (B+ -> A-) emits grade_updated in BOTH modes
  const unlockedChanged: EiuGradesData = {
    ds_diem_hocky: [
      {
        ...portalDataWithHiddenUniv.ds_diem_hocky![0],
        ds_diem_mon_hoc: portalDataWithHiddenUniv.ds_diem_hocky![0].ds_diem_mon_hoc!.map((c) =>
          c.ma_mon === 'UNIV 112'
            ? { ...c, diem_tk_so: '3.7', diem_tk_chu: 'A-', ket_qua: 1 }
            : c,
        ),
      },
    ],
  };
  const stage2Changed = diffGradeChanges(portalDataWithHiddenUniv, unlockedChanged, matched, {});
  assert.equal(stage2Changed.length, 1);
  assert.equal(stage2Changed[0].type, 'grade_updated');
  assert.equal(filterGradeChangesForPush(stage2Changed, 'final_only').length, 1);
});

test('analyzeHiddenGradeDiscrepancies does not false-positive on balanced semesters with F or exempt P courses', () => {
  const balanced: EiuGradesData = {
    ds_diem_hocky: [
      {
        hoc_ky: 20261,
        dtb_hk_he4: '2.00',
        so_tin_chi_dat_hk: 4, // passed MATH 103 (4 TC), PE 101 exempt (not counted in GPA), failed CSE 100 (0)
        ds_diem_mon_hoc: [
          { ma_mon: 'MATH 103', so_tin_chi: 4, diem_tk_so: '2.0', diem_tk_chu: 'C', ket_qua: 1 },
          { ma_mon: 'CSE 100', so_tin_chi: 4, diem_tk_so: '0', diem_tk_chu: 'F', ket_qua: 0 },
          { ma_mon: 'PE 101', so_tin_chi: 2, diem_tk_chu: 'P', ket_qua: 1, khong_tinh_diem_tbtl: 1 },
          { ma_mon: 'UNIV 112', so_tin_chi: 4 },
        ],
      },
    ],
  };
  // 4 + 2 = 6 earned > 4? Wait: exempt PE 101 counts as earned 2 if official includes it, OR here termEarned=4 matches passed-GPA 4!
  const balancedWithPe: EiuGradesData = {
    ds_diem_hocky: [
      {
        hoc_ky: 20261,
        dtb_hk_he4: '2.00',
        so_tin_chi_dat_hk: 6,
        ds_diem_mon_hoc: [
          { ma_mon: 'MATH 103', so_tin_chi: 4, diem_tk_so: '2.0', diem_tk_chu: 'C', ket_qua: 1 },
          { ma_mon: 'CSE 100', so_tin_chi: 4, diem_tk_so: '0', diem_tk_chu: 'F', ket_qua: 0 },
          { ma_mon: 'PE 101', so_tin_chi: 2, diem_tk_chu: 'P', ket_qua: 1, khong_tinh_diem_tbtl: 1 },
          { ma_mon: 'UNIV 112', so_tin_chi: 4 },
        ],
      },
    ],
  };
  assert.equal(analyzeHiddenGradeDiscrepancies(balancedWithPe, null).needsPdfFetch, false);
  // Ensure hiddenCredits === 0 never produces NaN
  const tr = normalizeTranscript(balanced, null);
  assert.equal(tr.semesters[0].hiddenGradeHint, null);
});

test('early grade discrepancy analyzer and PDF matcher ignore 0-credit and activity courses', () => {
  const portalData: EiuGradesData = {
    ds_diem_hocky: [
      {
        hoc_ky: 20261,
        ten_hoc_ky: 'HK1 2026-2027',
        dtb_hk_he4: '3.00',
        so_tin_chi_dat_hk: 4,
        ds_diem_mon_hoc: [
          { ma_mon: 'CSE 201', ten_mon: 'DSA', so_tin_chi: 4, diem_tk_so: '3.0', diem_tk_chu: 'B', ket_qua: 1 },
          { ma_mon: 'MET 100', ten_mon: 'Methods', so_tin_chi: 0 },
          { ma_mon: 'ORI 100', ten_mon: 'Orientation', so_tin_chi: null },
          { ma_mon: 'FEXP', ten_mon: 'Field Exp', so_tin_chi: 0 },
          { ma_mon: 'METH 100', ten_mon: 'Seminar', so_tin_chi: 0 },
        ],
      },
      {
        hoc_ky: 20250,
        ten_hoc_ky: 'Định hướng',
        dtb_hk_he4: '4.00',
        so_tin_chi_dat_hk: 2,
        ds_diem_mon_hoc: [
          { ma_mon: 'ORI 100', ten_mon: 'Orientation', so_tin_chi: 0 },
        ],
      },
    ],
  };

  assert.equal(analyzeHiddenGradeDiscrepancies(portalData, null).needsPdfFetch, false);
  const matched = matchPdfRowsToHiddenCourses(
    portalData,
    [
      { termTag: '10.26', code: 'MET 100', rawTitle: 'Methods', letterGrade: 'P', attemptedCredits: 0, earnedCredits: 0, qualityPoints: 0, grade4: null, isGraded: true },
      { termTag: '10.26', code: 'ORI 100', rawTitle: 'Orientation', letterGrade: 'A', attemptedCredits: 0, earnedCredits: 0, qualityPoints: 0, grade4: 4.0, isGraded: true },
      { termTag: '10.26', code: 'FEXP', rawTitle: 'Field Exp', letterGrade: 'P', attemptedCredits: 0, earnedCredits: 0, qualityPoints: 0, grade4: null, isGraded: true },
      { termTag: '10.26', code: 'METH 100', rawTitle: 'Seminar', letterGrade: 'P', attemptedCredits: 0, earnedCredits: 0, qualityPoints: 0, grade4: null, isGraded: true },
    ],
    '2026-12-30T02:00:00Z',
  );
  assert.deepEqual(matched, {});
});
