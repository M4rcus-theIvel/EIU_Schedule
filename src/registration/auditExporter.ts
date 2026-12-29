import type { ReconciledAudit, ReconciledCourseStatus } from './types.ts';
import {
  SheetBuilder,
  packXlsxSheets,
  sanitizeSheetName,
} from './xlsxBuilder.ts';

export { sanitizeSheetName };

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
  s1.addMerge('B3:C3');
  s1.addMerge('E3:F3');
  s1.addMerge('J3:K3');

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
  s1.addMerge('B4:C4');
  s1.addMerge('E4:F4');
  s1.addMerge('J4:K4');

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
  s1.addMerge('B5:C5');
  s1.addMerge('E5:F5');
  s1.addMerge('H5:K5');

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

  s2.addMergedRow('THỐNG KÊ GPA THEO HỌC KỲ (AAO)', 6, 3, 21);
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

  return packXlsxSheets([
    { name: sheet1Name, xml: s1.toXml() },
    { name: sheet2Name, xml: s2.toXml() },
  ]);
}
