import * as fflate from 'fflate';
import type { ReconciledAudit, ReconciledCourseStatus } from './types.ts';

function getZipSync(): typeof fflate.zipSync {
  const candidate = fflate as unknown as { default?: typeof fflate };
  return candidate.default?.zipSync ?? fflate.zipSync;
}

function getStrToU8(): typeof fflate.strToU8 {
  const candidate = fflate as unknown as { default?: typeof fflate };
  return candidate.default?.strToU8 ?? fflate.strToU8;
}

// Strip illegal XML 1.0 control chars before escaping entities
function xmlEsc(raw: string): string {
  return String(raw ?? '')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function sanitizeSheetName(name: string): string {
  const cleaned = name.replace(/[\\/?*[\]:]/g, ' ').trim();
  return (cleaned || 'Sheet').slice(0, 31);
}

function colLetter(colIdx: number): string {
  let n = colIdx + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function statusLabel(status: ReconciledCourseStatus): string {
  switch (status) {
    case 'passed':
      return '✓ Đã học (Đạt)';
    case 'waived':
      return '★ Đã miễn';
    case 'in_progress':
      return '⏳ Đang học';
    case 'waiting_grade':
      return '⌛ Đang đợi điểm';
    case 'failed_retake':
      return '✗ Học lại';
    case 'eligible_open':
      return '○ Chưa học (Mở kỳ này)';
    case 'eligible_closed':
      return '○ Chưa học (Chưa mở)';
    case 'blocked_prereq':
      return '⊘ Chưa đủ tiên quyết';
    case 'elective_completed_excess':
      return '— Tự chọn dư';
  }
}

function shortTakenFlag(status: ReconciledCourseStatus): string {
  if (status === 'passed' || status === 'waived') return 'Đã học';
  if (status === 'in_progress') return 'Đang học';
  if (status === 'waiting_grade') return 'Đang đợi điểm';
  if (status === 'failed_retake') return 'Học lại';
  if (status === 'elective_completed_excess') return 'Tự chọn dư';
  return 'Chưa học';
}

/*
 * Style table indices (cellXfs):
 *  0: default
 *  1: title banner (navy #005A9C, white bold 14pt)
 *  2: subtitle banner (light blue #E0F2FE, dark text bold 10pt)
 *  3: section header (#BDD6EE EIU blue, bold 10pt, border)
 *  4: table header (#1E3A5F, white bold 10pt, border, wrap)
 *  5: KPI label (#F1F5F9, bold 10pt, border)
 *  6: KPI number 0.00 (#FFFFFF, bold 11pt, border)
 *  7: KPI text (#FFFFFF, bold 11pt, border)
 *  8: row passed text (#E2F5EA)
 *  9: row passed num 0.00 (#E2F5EA)
 * 10: row waived text (#E0F2FE)
 * 11: row waived num 0.00 (#E0F2FE)
 * 12: row in_progress text (#EFF6FF)
 * 13: row in_progress num 0.00 (#EFF6FF)
 * 14: row failed text (#FEF3C7)
 * 15: row failed num 0.00 (#FEF3C7)
 * 16: row not_taken text (#FFFFFF)
 * 17: row not_taken num 0.00 (#FFFFFF)
 * 18: row excess text (#F8FAFC)
 * 19: row excess num 0.00 (#F8FAFC)
 * 20: block progress summary (#EDF2F7 bold)
 */
const STYLE_STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="5">
    <font><sz val="10"/><color rgb="FF0F172A"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FF0F172A"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
    <font><b/><sz val="14"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FF005A9C"/><name val="Calibri"/></font>
  </fonts>
  <fills count="12">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF005A9C"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFE0F2FE"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFBDD6EE"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF1E3A5F"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF1F5F9"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFE2F5EA"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFEFF6FF"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFEF3C7"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF8FAFC"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFEDF2F7"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFCBD5E1"/></left>
      <right style="thin"><color rgb="FFCBD5E1"/></right>
      <top style="thin"><color rgb="FFCBD5E1"/></top>
      <bottom style="thin"><color rgb="FFCBD5E1"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="21">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="3" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="1" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="1" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="2" fillId="5" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="1" fillId="6" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="2" fontId="4" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="4" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="0" fillId="7" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
    <xf numFmtId="2" fontId="0" fillId="7" borderId="1" xfId="0" applyNumberFormat="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="0" fillId="3" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
    <xf numFmtId="2" fontId="0" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="0" fillId="8" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
    <xf numFmtId="2" fontId="0" fillId="8" borderId="1" xfId="0" applyNumberFormat="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="0" fillId="9" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
    <xf numFmtId="2" fontId="0" fillId="9" borderId="1" xfId="0" applyNumberFormat="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
    <xf numFmtId="2" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="0" fillId="10" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
    <xf numFmtId="2" fontId="0" fillId="10" borderId="1" xfId="0" applyNumberFormat="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="1" fillId="11" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
  </cellXfs>
  <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

function statusStylePair(status: ReconciledCourseStatus): { text: number; num: number } {
  switch (status) {
    case 'passed':
      return { text: 8, num: 9 };
    case 'waived':
      return { text: 10, num: 11 };
    case 'in_progress':
      return { text: 12, num: 13 };
    case 'waiting_grade':
    case 'failed_retake':
      return { text: 14, num: 15 };
    case 'elective_completed_excess':
      return { text: 18, num: 19 };
    default:
      return { text: 16, num: 17 };
  }
}

interface CellSpec {
  value: string | number | null | undefined;
  style: number;
}

class SheetBuilder {
  private rows: Array<{ rowNum: number; height?: number; cells: CellSpec[] }> = [];
  private merges: string[] = [];
  private colWidths: number[];
  private autoFilterRef: string | null = null;
  private freezeTopRow = false;

  constructor(colWidths: number[]) {
    this.colWidths = colWidths;
  }

  get nextRow(): number {
    return this.rows.length + 1;
  }

  setFreezeTopRow(freeze: boolean) {
    this.freezeTopRow = freeze;
  }

  setAutoFilter(ref: string) {
    this.autoFilterRef = ref;
  }

  addRow(cells: CellSpec[], height?: number): number {
    const rowNum = this.rows.length + 1;
    this.rows.push({ rowNum, height, cells });
    return rowNum;
  }

  addMergedRow(text: string, colSpan: number, style: number, height?: number): number {
    const cells: CellSpec[] = Array.from({ length: colSpan }, (_, i) => ({
      value: i === 0 ? text : '',
      style,
    }));
    const rowNum = this.addRow(cells, height);
    if (colSpan > 1) {
      this.merges.push(`A${rowNum}:${colLetter(colSpan - 1)}${rowNum}`);
    }
    return rowNum;
  }

  addMerge(ref: string) {
    this.merges.push(ref);
  }

  toXml(): string {
    const viewsXml = this.freezeTopRow
      ? `<sheetViews><sheetView tabSelected="1" workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`
      : `<sheetViews><sheetView tabSelected="0" workbookViewId="0"/></sheetViews>`;

    const colsXml = `<cols>${this.colWidths
      .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
      .join('')}</cols>`;

    const rowsXml = this.rows
      .map((row) => {
        const htAttr = row.height ? ` ht="${row.height}" customHeight="1"` : '';
        const cellsXml = row.cells
          .map((cell, idx) => {
            const ref = `${colLetter(idx)}${row.rowNum}`;
            if (typeof cell.value === 'number') {
              if (!Number.isFinite(cell.value)) {
                return `<c r="${ref}" s="${cell.style}"/>`;
              }
              return `<c r="${ref}" s="${cell.style}"><v>${cell.value}</v></c>`;
            }
            if (cell.value === null || cell.value === undefined || cell.value === '') {
              return `<c r="${ref}" s="${cell.style}"/>`;
            }
            return `<c r="${ref}" s="${cell.style}" t="inlineStr"><is><t xml:space="preserve">${xmlEsc(cell.value)}</t></is></c>`;
          })
          .join('');
        return `<row r="${row.rowNum}"${htAttr}>${cellsXml}</row>`;
      })
      .join('');

    const autoFilterXml = this.autoFilterRef ? `<autoFilter ref="${this.autoFilterRef}"/>` : '';
    const mergesXml =
      this.merges.length > 0
        ? `<mergeCells count="${this.merges.length}">${this.merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>`
        : '';

    // Strict OOXML element order: sheetViews -> cols -> sheetData -> autoFilter -> mergeCells
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  ${viewsXml}
  ${colsXml}
  <sheetData>${rowsXml}</sheetData>
  ${autoFilterXml}
  ${mergesXml}
</worksheet>`;
  }
}

export interface AuditExportInput {
  audit: ReconciledAudit;
  studentId: string;
  studentName: string;
  ieltsScore: number;
  exportedAtIso?: string;
}

/**
 * Generates a 2-sheet styled OOXML `.xlsx` archive (`Uint8Array`) that opens cleanly
 * in Microsoft Excel Desktop, Google Sheets, and mobile spreadsheet viewers.
 */
export function buildStyledAuditXlsxBytes(input: AuditExportInput): Uint8Array {
  const { audit, studentId, studentName, ieltsScore, exportedAtIso = new Date().toISOString() } = input;
  const sheet1Name = sanitizeSheetName('Audit CTDT');
  const sheet2Name = sanitizeSheetName('Tong hop & GPA');

  // ===== Sheet 1: Structured EIU Audit =====
  const s1 = new SheetBuilder([14, 34, 8, 22, 10, 22, 11, 11, 10, 14, 14]);
  s1.addMergedRow('EASTERN INTERNATIONAL UNIVERSITY · BẢNG AUDIT CHƯƠNG TRÌNH ĐÀO TẠO', 11, 1, 28);
  s1.addMergedRow(
    `${audit.program.title}   |   Xuất lúc: ${exportedAtIso.slice(0, 10)}   |   Nguồn GPA: ${
      audit.transcript.gpaSource === 'aao_official'
        ? 'Bảng điểm chính thức AAO'
        : audit.transcript.gpaSource === 'computed_fallback'
          ? 'Tính từ môn đã đạt'
          : 'Chưa có dữ liệu điểm'
    }`,
    11,
    2,
    20,
  );

  // Student KPI rows
  s1.addRow([
    { value: 'Họ và tên', style: 5 },
    { value: studentName || studentId, style: 7 },
    { value: '', style: 7 },
    { value: 'MSSV', style: 5 },
    { value: studentId, style: 7 },
    { value: '', style: 7 },
    { value: 'GPA Hệ 4.0', style: 5 },
    { value: audit.transcript.cumulativeGpa4, style: 6 },
    { value: 'GPA Hệ 10', style: 5 },
    { value: audit.transcript.cumulativeGpa10, style: 6 },
    { value: '', style: 6 },
  ], 22);
  s1.addMerge(`B3:C3`);
  s1.addMerge(`E3:F3`);
  s1.addMerge(`J3:K3`);

  s1.addRow([
    { value: 'Tín chỉ đạt', style: 5 },
    { value: `${audit.totalEarnedCredits} / ${audit.totalRequiredCredits} TC`, style: 7 },
    { value: '', style: 7 },
    { value: 'Đang học kỳ này', style: 5 },
    { value: `${audit.totalInProgressCredits} TC`, style: 7 },
    { value: '', style: 7 },
    { value: 'IELTS', style: 5 },
    { value: ieltsScore > 0 ? ieltsScore : null, style: 6 },
    { value: 'Môn rớt/Học lại', style: 5 },
    { value: audit.transcript.failedRetakeCount, style: 7 },
    { value: '', style: 7 },
  ], 22);
  s1.addMerge(`B4:C4`);
  s1.addMerge(`E4:F4`);
  s1.addMerge(`J4:K4`);

  s1.addRow([
    { value: 'Đang đợi điểm', style: 5 },
    { value: `${audit.totalWaitingGradeCredits} TC`, style: 7 },
    { value: '', style: 7 },
    { value: 'Tín chỉ miễn', style: 5 },
    { value: `${audit.totalWaivedCredits} TC`, style: 7 },
    { value: '', style: 7 },
    { value: 'Quy tắc TC', style: 5 },
    { value: 'Môn đợi điểm không tính vào TC đạt & TC kỳ này', style: 7 },
    { value: '', style: 7 },
    { value: '', style: 7 },
    { value: '', style: 7 },
  ], 22);
  s1.addMerge(`B5:C5`);
  s1.addMerge(`E5:F5`);
  s1.addMerge(`H5:K5`);

  s1.addRow([], 8);

  const s1Headers = [
    'Mã môn',
    'Tên môn học',
    'TC',
    'Tiên quyết',
    'IELTS',
    'Trạng thái',
    'Điểm 10',
    'Điểm 4',
    'Điểm chữ',
    'Học kỳ',
    'Mở kỳ này',
  ];

  for (const blSum of audit.blocks) {
    const progressText = `${blSum.block.title}   —   ${
      blSum.block.kind === 'elective_bucket' ? 'Tự chọn' : 'Bắt buộc'
    }: đạt ${blSum.earnedCredits}/${blSum.targetCredits} TC${
      blSum.waitingGradeCredits > 0 ? ` (Đợi điểm: ${blSum.waitingGradeCredits} TC)` : ''
    }${
      blSum.missingSubGroups.length > 0 ? ` (Còn thiếu: ${blSum.missingSubGroups.join(', ')})` : ''
    }`;
    s1.addMergedRow(progressText, 11, 3, 21);
    s1.addRow(
      s1Headers.map((h) => ({ value: h, style: 4 })),
      20,
    );

    for (const c of blSum.courses) {
      const st = statusStylePair(c.status);
      const openInfo =
        c.openSectionCount > 0
          ? `${c.openSectionCount} nhóm (${c.availableSeatSectionCount} còn chỗ)`
          : 'Không mở';
      s1.addRow([
        { value: c.row.code, style: st.text },
        { value: `${c.row.name}${c.row.subGroup ? ` [${c.row.subGroup}]` : ''}`, style: st.text },
        { value: c.row.credits, style: st.num },
        { value: c.row.prerequisitesRaw, style: st.text },
        { value: c.row.minIelts, style: st.num },
        { value: statusLabel(c.status), style: st.text },
        { value: c.grade10, style: st.num },
        { value: c.grade4, style: st.num },
        { value: c.letterGrade, style: st.text },
        { value: c.semesterName || c.semesterCode, style: st.text },
        { value: openInfo, style: st.text },
      ]);
    }
    s1.addRow([], 8);
  }

  // ===== Sheet 2: Flat Filterable Table + Semester GPA History =====
  const s2 = new SheetBuilder([24, 28, 12, 13, 34, 8, 13, 23, 10, 10, 10, 16, 15, 22]);
  s2.setFreezeTopRow(true);

  const s2Headers = [
    'Khối',
    'Nhóm',
    'Loại',
    'Mã môn',
    'Tên môn học',
    'TC',
    'Đã/Chưa học',
    'Trạng thái chi tiết',
    'Điểm 10',
    'Điểm 4',
    'Điểm chữ',
    'Học kỳ',
    'Mở kỳ này',
    'Tiên quyết',
  ];
  s2.addRow(
    s2Headers.map((h) => ({ value: h, style: 4 })),
    22,
  );

  for (const blSum of audit.blocks) {
    for (const c of blSum.courses) {
      const st = statusStylePair(c.status);
      s2.addRow([
        { value: blSum.block.sectionTitle, style: st.text },
        { value: blSum.block.title, style: st.text },
        { value: blSum.block.kind === 'elective_bucket' ? 'Tự chọn' : 'Bắt buộc', style: st.text },
        { value: c.row.code, style: st.text },
        { value: c.row.name, style: st.text },
        { value: c.row.credits, style: st.num },
        { value: shortTakenFlag(c.status), style: st.text },
        { value: statusLabel(c.status), style: st.text },
        { value: c.grade10, style: st.num },
        { value: c.grade4, style: st.num },
        { value: c.letterGrade, style: st.text },
        { value: c.semesterName || c.semesterCode, style: st.text },
        { value: c.openSectionCount > 0 ? 'Có mở' : 'Không', style: st.text },
        { value: c.row.prerequisitesRaw, style: st.text },
      ]);
    }
  }
  const lastCourseRow = Math.max(2, s2.nextRow - 1);
  // AutoFilter strictly covers ONLY the flat course table (never the GPA table below)
  s2.setAutoFilter(`A1:N${lastCourseRow}`);

  // Blank separator rows before Semester GPA summary table
  s2.addRow([], 12);
  s2.addRow([], 12);

  const gpaHeaderRow = s2.addMergedRow('THỐNG KÊ GPA THEO HỌC KỲ (AAO)', 6, 3, 21);
  void gpaHeaderRow;
  s2.addRow(
    [
      { value: 'Học kỳ', style: 4 },
      { value: 'GPA HK (Hệ 4)', style: 4 },
      { value: 'GPA HK (Hệ 10)', style: 4 },
      { value: 'TC đạt HK', style: 4 },
      { value: 'GPA Tích lũy (Hệ 4)', style: 4 },
      { value: 'GPA Tích lũy (Hệ 10)', style: 4 },
    ],
    20,
  );
  for (const sem of audit.transcript.semesters) {
    s2.addRow([
      { value: sem.semesterName, style: 16 },
      { value: sem.termGpa4, style: 17 },
      { value: sem.termGpa10, style: 17 },
      { value: sem.termEarnedCredits, style: 17 },
      { value: sem.cumGpa4, style: 17 },
      { value: sem.cumGpa10, style: 17 },
    ]);
  }
  s2.addRow([
    { value: 'TỔNG KẾT TÍCH LŨY HIỆN TẠI', style: 20 },
    { value: null, style: 20 },
    { value: null, style: 20 },
    { value: audit.transcript.totalEarnedCreditsAao ?? audit.totalEarnedCredits, style: 7 },
    { value: audit.transcript.cumulativeGpa4, style: 6 },
    { value: audit.transcript.cumulativeGpa10, style: 6 },
  ], 22);

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="${xmlEsc(sheet1Name)}" sheetId="1" r:id="rId1"/>
    <sheet name="${xmlEsc(sheet2Name)}" sheetId="2" r:id="rId2"/>
  </sheets>
</workbook>`;

  const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const strToU8 = getStrToU8();
  const zipSync = getZipSync();

  return zipSync(
    {
      '[Content_Types].xml': strToU8(contentTypesXml),
      '_rels/.rels': strToU8(rootRelsXml),
      'xl/workbook.xml': strToU8(workbookXml),
      'xl/_rels/workbook.xml.rels': strToU8(workbookRelsXml),
      'xl/styles.xml': strToU8(STYLE_STYLES_XML),
      'xl/worksheets/sheet1.xml': strToU8(s1.toXml()),
      'xl/worksheets/sheet2.xml': strToU8(s2.toXml()),
    },
    { level: 6 },
  );
}
