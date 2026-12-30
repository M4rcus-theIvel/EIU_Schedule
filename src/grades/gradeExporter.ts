import { SheetBuilder, packXlsxSheets } from '../registration/xlsxBuilder.ts';
import { sanitizeActiveSimulationInputs } from './gradeLogic.ts';
import type {
  GpaSimulationResult,
  GpaSimulationState,
  NormalizedTranscript,
  NormalizedTranscriptCourse,
  TranscriptCourseStatus,
} from './types.ts';

function statusStylePair(status: TranscriptCourseStatus): { text: number; num: number } {
  switch (status) {
    case 'passed':
      return { text: 8, num: 9 };
    case 'exempt_pass':
      return { text: 10, num: 11 };
    case 'failed':
      return { text: 21, num: 22 };
    case 'studying':
      return { text: 12, num: 13 };
    case 'withdrawn':
      return { text: 18, num: 19 };
    case 'waiting':
    default:
      return { text: 14, num: 15 };
  }
}

function formatComponentsSummary(course: NormalizedTranscriptCourse): string {
  if (course.components.length === 0) {
    return course.examScore !== null ? `Thi: ${course.examScore}` : '';
  }
  return course.components
    .map((c) => {
      const weight = c.weightPct !== null ? ` (${c.weightPct}%)` : '';
      return `${c.label}${weight}: ${c.rawText}`;
    })
    .join(' | ');
}

function formatDelta(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return '—';
  if (val === 0) return '0.00';
  return `${val > 0 ? '+' : ''}${val.toFixed(2)}`;
}

export interface GradesExportInput {
  transcript: NormalizedTranscript;
  studentId: string;
  studentName: string;
  simulation?: {
    state: GpaSimulationState;
    result: GpaSimulationResult;
  } | null;
  exportedAtIso?: string;
}

/**
 * Generates a styled 2-sheet (or 3-sheet when GPA simulation is active) OOXML `.xlsx`
 * transcript archive (`Uint8Array`) without any React Native dependencies.
 */
export function buildStyledGradesXlsxBytes(input: GradesExportInput): Uint8Array {
  const {
    transcript,
    studentId,
    studentName,
    simulation = null,
    exportedAtIso = new Date().toISOString(),
  } = input;

  const gpaSourceLabel =
    transcript.gpaSource === 'aao_official'
      ? 'Bảng điểm chính thức AAO'
      : transcript.gpaSource === 'computed_fallback'
        ? 'Tính từ các môn đã đạt'
        : 'Chưa có dữ liệu điểm';

  // ===== Sheet 1: Semester-Grouped Transcript =====
  const s1 = new SheetBuilder([13, 34, 10, 7, 30, 10, 10, 10, 16, 22]);
  s1.addMergedRow('EASTERN INTERNATIONAL UNIVERSITY · BẢNG ĐIỂM SINH VIÊN', 10, 1, 28);
  s1.addMergedRow(
    `Xuất lúc: ${exportedAtIso.slice(0, 10)}   |   Nguồn GPA: ${gpaSourceLabel}   |   Thang điểm: Hệ ${transcript.scale10Factor}`,
    10,
    2,
    20,
  );

  s1.addRow(
    [
      { value: 'Họ và tên', style: 5 },
      { value: studentName || studentId, style: 7 },
      { value: 'MSSV', style: 5 },
      { value: studentId, style: 7 },
      { value: '', style: 7 },
      { value: 'GPA Hệ 4.0', style: 5 },
      { value: transcript.cumulativeGpa4, style: 6 },
      { value: 'GPA Hệ 10', style: 5 },
      { value: transcript.cumulativeGpa10, style: 6 },
      { value: '', style: 6 },
    ],
    22,
  );
  s1.addMerge('D3:E3');
  s1.addMerge('I3:J3');

  s1.addRow(
    [
      { value: 'Tín chỉ đạt', style: 5 },
      { value: `${transcript.totalEarnedCredits} TC`, style: 7 },
      { value: 'Môn Đạt', style: 5 },
      { value: transcript.passedCount, style: 7 },
      { value: '', style: 7 },
      { value: 'Đang học / Đợi điểm', style: 5 },
      {
        value:
          transcript.studyingCount > 0
            ? `${transcript.studyingCount} học / ${transcript.waitingCount} đợi`
            : transcript.waitingCount,
        style: 7,
      },
      { value: 'Học lại', style: 5 },
      { value: transcript.failedCount, style: 7 },
      { value: '', style: 7 },
    ],
    22,
  );
  s1.addMerge('D4:E4');
  s1.addMerge('I4:J4');

  s1.addRow([], 8);

  const s1Headers = [
    'Mã môn',
    'Tên môn học',
    'Nhóm',
    'TC',
    'Điểm TP / Thi',
    'Điểm 10',
    'Điểm 4',
    'Điểm chữ',
    'Kết quả',
    'Ghi chú',
  ];

  for (const sem of transcript.semesters) {
    const gpaParts: string[] = [];
    if (sem.termGpa4 !== null) gpaParts.push(`GPA HK 4.0: ${sem.termGpa4.toFixed(2)}`);
    if (sem.termGpa10 !== null) gpaParts.push(`Hệ ${transcript.scale10Factor}: ${sem.termGpa10.toFixed(2)}`);
    if (sem.termEarnedCredits !== null) gpaParts.push(`TC đạt HK: ${sem.termEarnedCredits}`);
    if (sem.cumGpa4 !== null) gpaParts.push(`Tích lũy 4.0: ${sem.cumGpa4.toFixed(2)}`);
    if (sem.termClassification) gpaParts.push(`Xếp loại: ${sem.termClassification}`);

    const semBanner = gpaParts.length > 0 ? `${sem.semesterName}   —   ${gpaParts.join(' · ')}` : sem.semesterName;
    s1.addMergedRow(semBanner, 10, 3, 21);
    s1.addRow(
      s1Headers.map((h) => ({ value: h, style: 4 })),
      20,
    );

    for (const c of sem.courses) {
      const st = statusStylePair(c.status);
      const noteText = [
        c.gradeSource === 'printed_pdf' ? 'Điểm sớm từ bản In AAO' : '',
        c.excludeFromGpa ? 'Không tính TBTL' : '',
        c.notes,
      ]
        .filter(Boolean)
        .join(' · ');
      s1.addRow([
        { value: c.code, style: st.text },
        { value: c.name, style: st.text },
        { value: c.group, style: st.text },
        { value: c.credits, style: st.num },
        { value: formatComponentsSummary(c), style: st.text },
        { value: c.grade10, style: st.num },
        { value: c.grade4, style: st.num },
        { value: c.letterGrade, style: st.text },
        { value: c.statusLabel, style: st.text },
        { value: noteText, style: st.text },
      ]);
    }
    s1.addRow([], 8);
  }

  // ===== Sheet 2: Flat Filterable Course List + Semester GPA Table =====
  const s2 = new SheetBuilder([20, 13, 34, 9, 7, 28, 10, 10, 10, 16]);
  s2.setFreezeTopRow(true);

  const s2Headers = [
    'Học kỳ',
    'Mã môn',
    'Tên môn học',
    'Nhóm',
    'TC',
    'Điểm TP / Thi',
    'Điểm 10',
    'Điểm 4',
    'Điểm chữ',
    'Kết quả',
  ];
  s2.addRow(
    s2Headers.map((h) => ({ value: h, style: 4 })),
    22,
  );

  for (const sem of transcript.semesters) {
    for (const c of sem.courses) {
      const st = statusStylePair(c.status);
      s2.addRow([
        { value: sem.semesterName, style: st.text },
        { value: c.code, style: st.text },
        { value: c.name, style: st.text },
        { value: c.group, style: st.text },
        { value: c.credits, style: st.num },
        { value: formatComponentsSummary(c), style: st.text },
        { value: c.grade10, style: st.num },
        { value: c.grade4, style: st.num },
        { value: c.letterGrade, style: st.text },
        { value: c.statusLabel, style: st.text },
      ]);
    }
  }
  const lastCourseRow = Math.max(2, s2.nextRow - 1);
  // AutoFilter strictly covers only flat course rows (excluding semester summary table below)
  s2.setAutoFilter(`A1:J${lastCourseRow}`);

  s2.addRow([], 12);
  s2.addRow([], 12);
  s2.addMergedRow('THỐNG KÊ GPA QUA CÁC HỌC KỲ', 6, 3, 21);
  s2.addRow(
    [
      { value: 'Học kỳ', style: 4 },
      { value: 'GPA HK (Hệ 4)', style: 4 },
      { value: `GPA HK (Hệ ${transcript.scale10Factor})`, style: 4 },
      { value: 'TC đạt HK', style: 4 },
      { value: 'GPA Tích lũy (Hệ 4)', style: 4 },
      { value: `GPA Tích lũy (Hệ ${transcript.scale10Factor})`, style: 4 },
    ],
    20,
  );
  for (const sem of transcript.semesters) {
    s2.addRow([
      { value: sem.semesterName, style: 16 },
      { value: sem.termGpa4, style: 17 },
      { value: sem.termGpa10, style: 17 },
      { value: sem.termEarnedCredits, style: 17 },
      { value: sem.cumGpa4, style: 17 },
      { value: sem.cumGpa10, style: 17 },
    ]);
  }
  s2.addRow(
    [
      { value: 'TỔNG KẾT TÍCH LŨY HIỆN TẠI', style: 20 },
      { value: null, style: 20 },
      { value: null, style: 20 },
      { value: transcript.totalEarnedCredits, style: 7 },
      { value: transcript.cumulativeGpa4, style: 6 },
      { value: transcript.cumulativeGpa10, style: 6 },
    ],
    22,
  );

  const sheets: Array<{ name: string; xml: string }> = [
    { name: 'Bang diem theo HK', xml: s1.toXml() },
    { name: 'Danh sach mon & GPA', xml: s2.toXml() },
  ];

  const sanitizedSim = simulation
    ? sanitizeActiveSimulationInputs(transcript, simulation.state)
    : { overrides: [], customCourses: [], activeSimCount: 0 };
  const visibleOverrides = sanitizedSim.overrides;
  const visibleCustomCourses = sanitizedSim.customCourses;

  // ===== Optional Sheet 3: GPA Simulation (only when activeSimCount > 0 and visible rows remain) =====
  if (
    simulation &&
    simulation.result.activeSimCount > 0 &&
    sanitizedSim.activeSimCount > 0
  ) {
    const res = simulation.result;
    const s3 = new SheetBuilder([20, 14, 34, 8, 12, 12, 12]);
    s3.addMergedRow('GIẢ LẬP TÍNH THỬ GPA TÍCH LŨY (WHAT-IF)', 7, 1, 26);
    s3.addMergedRow(
      `MSSV: ${studentId}   |   Số môn giả lập: ${sanitizedSim.activeSimCount}   |   Xuất lúc: ${exportedAtIso.slice(0, 10)}`,
      7,
      2,
      20,
    );

    s3.addRow(
      [
        { value: 'Chỉ số', style: 4 },
        { value: 'Hiện tại', style: 4 },
        { value: 'Dự kiến sau giả lập', style: 4 },
        { value: 'Chênh lệch (Δ)', style: 4 },
        { value: '', style: 4 },
        { value: '', style: 4 },
        { value: '', style: 4 },
      ],
      20,
    );
    s3.addMerge('D3:G3');

    s3.addRow([
      { value: 'GPA Tích lũy (Hệ 4.0)', style: 5 },
      { value: res.actualGpa4, style: 17 },
      { value: res.projectedGpa4, style: 6 },
      { value: formatDelta(res.deltaGpa4), style: 7 },
      { value: '', style: 7 },
      { value: '', style: 7 },
      { value: '', style: 7 },
    ]);
    s3.addMerge('D4:G4');

    s3.addRow([
      { value: `GPA Tích lũy (Hệ ${transcript.scale10Factor})`, style: 5 },
      { value: res.actualGpa10, style: 17 },
      { value: res.projectedGpa10, style: 6 },
      { value: formatDelta(res.deltaGpa10), style: 7 },
      { value: '', style: 7 },
      { value: '', style: 7 },
      { value: '', style: 7 },
    ]);
    s3.addMerge('D5:G5');

    s3.addRow([
      { value: 'Tổng tín chỉ đạt', style: 5 },
      { value: res.actualEarnedCredits, style: 17 },
      { value: res.projectedEarnedCredits, style: 6 },
      { value: `${res.deltaEarnedCredits >= 0 ? '+' : ''}${res.deltaEarnedCredits} TC`, style: 7 },
      { value: '', style: 7 },
      { value: '', style: 7 },
      { value: '', style: 7 },
    ]);
    s3.addMerge('D6:G6');

    s3.addRow([], 10);
    s3.addMergedRow('CHI TIẾT CÁC MÔN ĐANG GIẢ LẬP', 7, 3, 21);
    s3.addRow(
      [
        { value: 'Loại giả lập', style: 4 },
        { value: 'Mã môn', style: 4 },
        { value: 'Tên môn học', style: 4 },
        { value: 'TC', style: 4 },
        { value: 'Điểm chữ', style: 4 },
        { value: 'Điểm 10', style: 4 },
        { value: 'Điểm 4', style: 4 },
      ],
      20,
    );

    const ignoredSet = new Set(res.ignoredLowerImprovementCodes);
    for (const ov of visibleOverrides) {
      const style = ignoredSet.has(ov.courseCode) ? 18 : ov.mode === 'retake' ? 12 : 14;
      const numStyle = ignoredSet.has(ov.courseCode) ? 19 : ov.mode === 'retake' ? 13 : 15;
      s3.addRow([
        {
          value:
            ov.mode === 'retake'
              ? ignoredSet.has(ov.courseCode)
                ? 'Học lại (giữ điểm cũ cao hơn)'
                : 'Học lại / Cải thiện'
              : 'Đợi điểm / Đang học',
          style,
        },
        { value: ov.courseCode, style },
        { value: ov.courseName, style },
        { value: ov.credits, style: numStyle },
        { value: ov.letterGrade, style },
        { value: ov.grade10, style: numStyle },
        { value: ov.grade4, style: numStyle },
      ]);
    }
    for (const custom of visibleCustomCourses) {
      s3.addRow([
        { value: 'Môn dự kiến kỳ tới', style: 8 },
        { value: custom.courseCode || 'DỰ KIẾN', style: 8 },
        { value: custom.name || 'Môn dự kiến', style: 8 },
        { value: custom.credits, style: 9 },
        { value: custom.letterGrade, style: 8 },
        { value: custom.grade10, style: 9 },
        { value: custom.grade4, style: 9 },
      ]);
    }

    sheets.push({ name: 'Gia lap GPA', xml: s3.toXml() });
  }

  return packXlsxSheets(sheets);
}
