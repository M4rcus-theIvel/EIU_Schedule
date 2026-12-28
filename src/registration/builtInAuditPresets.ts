import type {
  AuditBlock,
  AuditCourseRow,
  AuditPresetDescriptor,
  AuditProgram,
  PrerequisiteAtom,
} from './types.ts';

export const EQUIVALENT_COURSE_GROUPS: readonly (readonly string[])[] = [
  ['CSE 100', 'CSE 101'],
  ['CSE 103', 'CSE 102'],
  ['CSE 104', 'CSE 102'],
  ['CSN 205', 'CSE 205'],
  ['CSW 303', 'CSE 305'],
  ['CSW 304', 'CSE 307'],
  ['CSW 309', 'CSE 442'],
  ['CSW 310', 'CSE 303'],
  ['CSW 330', 'CSE 449'],
  ['CSW 331', 'CSE 457'],
  ['CSW 332', 'CSE 490'],
  ['CSW 405', 'CSE 453'],
  ['CSW 406', 'CSE 483'],
  ['CSW 430', 'CSE 441'],
  ['CSW 433', 'CSE 433'],
  ['CSW 434', 'CSE 434'],
  ['CSW 436', 'CSE 448'],
  ['CSW 437', 'CSE 482'],
  ['CSW 439', 'CSE 450'],
  ['CSN 301', 'CSE 462'],
  ['CSN 302', 'CSE 479'],
  ['CSN 305', 'CSE 470'],
  ['CSN 401', 'CSE 461'],
  ['CSN 402', 'CSE 480'],
  ['CSN 403', 'CSE 467'],
  ['CSN 404', 'CSE 465'],
  ['CSN 405', 'CSE 306'],
  ['CSN 407', 'CSE 469'],
  ['EBS 110', 'EBS 407'],
];

export function normalizeCourseCode(raw: string): string {
  const cleaned = raw
    .toUpperCase()
    .replace(/\*/g, '')
    .replace(/\(.*?\)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  // Keep hyphenated language codes compact ("LNGS-J101") and space standard codes ("CSE 100")
  const hyph = /^([A-Z]{2,5}-[A-Z])\s*(\d{3}[A-Z]?)$/.exec(cleaned);
  if (hyph) return `${hyph[1]}${hyph[2]}`;
  const m = /^([A-Z]{2,5})\s*(\d{3}[A-Z]?)$/.exec(cleaned);
  if (m) return `${m[1]} ${m[2]}`;
  return cleaned;
}

const EQUIVALENT_LOOKUP: Map<string, string[]> = (() => {
  const map = new Map<string, Set<string>>();
  for (const group of EQUIVALENT_COURSE_GROUPS) {
    const normalized = group.map((c) => normalizeCourseCode(c)).filter(Boolean);
    for (const c of normalized) {
      if (!map.has(c)) map.set(c, new Set());
      for (const other of normalized) {
        if (other !== c) map.get(c)!.add(other);
      }
    }
  }
  const out = new Map<string, string[]>();
  for (const [k, set] of map.entries()) out.set(k, [...set]);
  return out;
})();

export function getEquivalentCourseCodes(rawCode: string): string[] {
  const norm = normalizeCourseCode(rawCode);
  if (!norm) return [];
  const eq = EQUIVALENT_LOOKUP.get(norm) ?? [];
  return [norm, ...eq];
}

export function parsePrerequisiteText(
  raw: string,
  source: 'official' | 'enriched_advisory' = 'official',
): PrerequisiteAtom[] {
  const trimmed = (raw || '').replace(/\*/g, '').trim();
  if (!trimmed) return [];

  const clauses = trimmed
    .split(/[,;]+/)
    .map((c) => c.trim())
    .filter(Boolean);

  const atoms: PrerequisiteAtom[] = [];
  for (const clause of clauses) {
    let kind: PrerequisiteAtom['kind'] = 'prereq';
    let working = clause;
    if (/\(\s*SH\s*\)/i.test(working)) {
      kind = 'coreq';
      working = working.replace(/\(\s*SH\s*\)/gi, ' ');
    } else if (/\(\s*HT\s*\)/i.test(working) || /ĐKHT\s*:/i.test(working)) {
      kind = 'prior_study';
      working = working.replace(/\(\s*HT\s*\)/gi, ' ').replace(/ĐKHT\s*:/gi, ' ');
    }

    const alternatives = working
      .split(/\s*\/\s*/)
      .map((part) => normalizeCourseCode(part))
      .filter((code) => /^[A-Z]{2,5}(?:-[A-Z])?\s?\d{3}[A-Z]?$/.test(code));

    if (alternatives.length > 0) {
      atoms.push({ anyOf: alternatives, kind, source });
    }
  }
  return atoms;
}

function makeCourse(
  code: string,
  name: string,
  credits: number,
  prereq = '',
  ielts: number | null = null,
  extra?: { subGroup?: string; coupledSequenceGroup?: string; notes?: string },
): AuditCourseRow {
  const cleanCode = normalizeCourseCode(code);
  return {
    code: cleanCode,
    name: name.replace(/\s*\*\s*$/, '').trim(),
    credits,
    prerequisitesRaw: prereq,
    prerequisites: parsePrerequisiteText(prereq, 'official'),
    minIelts: ielts,
    subGroup: extra?.subGroup,
    coupledSequenceGroup: extra?.coupledSequenceGroup,
    notes: extra?.notes,
    transitiveUnlockCount: 0,
  };
}

export function attachTransitiveUnlockCounts(program: AuditProgram): AuditProgram {
  const allRows: AuditCourseRow[] = [];
  const dependents = new Map<string, Set<string>>();

  for (const block of program.blocks) {
    for (const row of block.courses) {
      allRows.push(row);
      if (!dependents.has(row.code)) dependents.set(row.code, new Set());
    }
  }

  for (const row of allRows) {
    for (const atom of row.prerequisites) {
      for (const reqCode of atom.anyOf) {
        if (!dependents.has(reqCode)) dependents.set(reqCode, new Set());
        dependents.get(reqCode)!.add(row.code);
      }
    }
  }

  for (const row of allRows) {
    const visited = new Set<string>();
    const stack = [...(dependents.get(row.code) ?? [])];
    while (stack.length > 0) {
      const next = stack.pop()!;
      if (next === row.code || visited.has(next)) continue;
      visited.add(next);
      const children = dependents.get(next);
      if (children) {
        for (const c of children) {
          if (!visited.has(c) && c !== row.code) stack.push(c);
        }
      }
    }
    row.transitiveUnlockCount = visited.size;
  }

  return program;
}

function buildPoliticalBlock(idPrefix: string): AuditBlock {
  return {
    id: `${idPrefix}-ge-1`,
    sectionTitle: 'GENERAL EDUCATION PROGRAM',
    title: '1. Lý luận chính trị & Pháp luật',
    kind: 'mandatory',
    minCredits: 20,
    requiredSubGroups: [],
    courses: [
      makeCourse('POLS 132', 'Tư tưởng Hồ Chí Minh', 3),
      makeCourse('POLS 133', 'Triết học Mác - Lênin', 4),
      makeCourse('POLS 134', 'Kinh tế chính trị Mác - Lênin', 3),
      makeCourse('POLS 135', 'Chủ nghĩa Xã hội Khoa học', 3),
      makeCourse('POLS 136', 'Lịch sử ĐCS Việt Nam', 3),
      makeCourse('LAWS 122', 'Lý luận nhà nước và pháp luật', 4),
    ],
  };
}

function buildSocialElectiveBlock(idPrefix: string, minCredits: number): AuditBlock {
  return {
    id: `${idPrefix}-ge-2`,
    sectionTitle: 'GENERAL EDUCATION PROGRAM',
    title: '2. Khoa học xã hội & Hành vi (Tự chọn)',
    kind: 'elective_bucket',
    minCredits,
    requiredSubGroups: [],
    courses: [
      makeCourse('BUS 101', 'Quản trị kinh doanh căn bản', 4, '', 6.0),
      makeCourse('ANT 110', 'Nhân học văn hóa', 4),
      makeCourse('CIVI 101', 'Lịch sử văn minh thế giới', 4),
      makeCourse('PSYC 154', 'Tâm lý học', 4),
      makeCourse('SOC 144', 'Xã hội học', 4),
      makeCourse('EBS 110', 'Kinh tế kỹ thuật', 4),
      makeCourse('ECO 110', 'Nguyên lý kinh tế học', 4),
      makeCourse('FIN 239', 'Tài chính cá nhân', 4, '', 6.0),
      makeCourse('IEPS 100', 'Tư duy kinh doanh', 4),
      makeCourse('IREL 101', 'Nhập môn quan hệ quốc tế', 4),
    ],
  };
}

function buildDigitalElectiveBlock(idPrefix: string, sectionNum: number): AuditBlock {
  return {
    id: `${idPrefix}-ge-digital`,
    sectionTitle: 'GENERAL EDUCATION PROGRAM',
    title: `${sectionNum}. Năng lực số (Tự chọn)`,
    kind: 'elective_bucket',
    minCredits: 4,
    requiredSubGroups: [],
    courses: [
      makeCourse('INFO 106', 'Công nghệ số', 4),
      makeCourse('INFO 101', 'Truyền thông, thông tin và xã hội', 4),
      makeCourse('INFO 201', 'Tư duy tính toán', 4),
      makeCourse('DSCI 130', 'Quyền riêng tư dữ liệu và công nghệ', 4),
      makeCourse('DSCI 261', 'Nhập môn khoa học dữ liệu sử dụng Python', 4, 'STAT 202'),
      makeCourse('ECE 106', 'Nhập môn lập trình', 4),
    ],
  };
}

function buildCommLangArtsCourses(includeComs101: boolean): AuditCourseRow[] {
  const rows: AuditCourseRow[] = [
    makeCourse('WRT 122', 'Viết luận tiếng Anh', 4),
    makeCourse('WRT 187', 'Kỹ năng đọc và viết học thuật', 4),
  ];
  if (includeComs101) {
    rows.push(makeCourse('COMS 101', 'Kỹ năng giao tiếp', 4));
  }
  rows.push(
    makeCourse('PHL 255', 'Tư duy phản biện và sáng tạo', 4),
    makeCourse('LNGS-J101', 'Tiếng Nhật 1', 4, '', 6.0, {
      coupledSequenceGroup: 'LNGS-J',
      notes: 'Học trọn chuỗi Tiếng Nhật 1–2–3 mới tính tín chỉ tích lũy',
    }),
    makeCourse('LNGS-J102', 'Tiếng Nhật 2', 4, 'LNGS-J101', null, {
      coupledSequenceGroup: 'LNGS-J',
      notes: 'Học trọn chuỗi Tiếng Nhật 1–2–3 mới tính tín chỉ tích lũy',
    }),
    makeCourse('LNGS-J103', 'Tiếng Nhật 3', 4, 'LNGS-J102', null, {
      coupledSequenceGroup: 'LNGS-J',
      notes: 'Học trọn chuỗi Tiếng Nhật 1–2–3 mới tính tín chỉ tích lũy',
    }),
    makeCourse('LNGS-K101', 'Tiếng Hàn 1', 4, '', 6.0, {
      coupledSequenceGroup: 'LNGS-K',
      notes: 'Học trọn chuỗi Tiếng Hàn 1–2–3 mới tính tín chỉ tích lũy',
    }),
    makeCourse('LNGS-K102', 'Tiếng Hàn 2', 4, 'LNGS-K101', null, {
      coupledSequenceGroup: 'LNGS-K',
      notes: 'Học trọn chuỗi Tiếng Hàn 1–2–3 mới tính tín chỉ tích lũy',
    }),
    makeCourse('LNGS-K103', 'Tiếng Hàn 3', 4, 'LNGS-K102', null, {
      coupledSequenceGroup: 'LNGS-K',
      notes: 'Học trọn chuỗi Tiếng Hàn 1–2–3 mới tính tín chỉ tích lũy',
    }),
    makeCourse('LNGS-C101', 'Tiếng Trung 1', 4, '', 6.0, {
      coupledSequenceGroup: 'LNGS-C',
      notes: 'Học trọn chuỗi Tiếng Trung 1–2–3 mới tính tín chỉ tích lũy',
    }),
    makeCourse('LNGS-C102', 'Tiếng Trung 2', 4, 'LNGS-C101', null, {
      coupledSequenceGroup: 'LNGS-C',
      notes: 'Học trọn chuỗi Tiếng Trung 1–2–3 mới tính tín chỉ tích lũy',
    }),
    makeCourse('LNGS-C103', 'Tiếng Trung 3', 4, 'LNGS-C102', null, {
      coupledSequenceGroup: 'LNGS-C',
      notes: 'Học trọn chuỗi Tiếng Trung 1–2–3 mới tính tín chỉ tích lũy',
    }),
    makeCourse('MUSI 110', 'Lý thuyết Âm nhạc', 4),
    makeCourse('MUSI 203', 'Âm nhạc 1', 4, '', null, {
      coupledSequenceGroup: 'MUSI-SEQ',
      notes: 'Học trọn chuỗi Âm nhạc 1–2–3 mới tính tín chỉ tích lũy',
    }),
    makeCourse('MUSI 204', 'Âm nhạc 2', 4, 'MUSI 203', null, {
      coupledSequenceGroup: 'MUSI-SEQ',
      notes: 'Học trọn chuỗi Âm nhạc 1–2–3 mới tính tín chỉ tích lũy',
    }),
    makeCourse('MUSI 205', 'Âm nhạc 3', 4, 'MUSI 204', null, {
      coupledSequenceGroup: 'MUSI-SEQ',
      notes: 'Học trọn chuỗi Âm nhạc 1–2–3 mới tính tín chỉ tích lũy',
    }),
    makeCourse('ART 101', 'Nghệ thuật trong đời sống xã hội', 4),
  );
  return rows;
}

function buildUniversityElectiveBlock(idPrefix: string): AuditBlock {
  return {
    id: `${idPrefix}-ge-6`,
    sectionTitle: 'GENERAL EDUCATION PROGRAM',
    title: '6. Chuyên đề Đại học (Tự chọn)',
    kind: 'elective_bucket',
    minCredits: 4,
    requiredSubGroups: [],
    courses: [
      makeCourse('MGMT 291', 'Chuyên đề thời sự đương đại', 4),
      makeCourse('UNIV 226', 'Thành phố và cộng đồng thông minh', 4),
      makeCourse('HLTH 130', 'Nghiên cứu sáng tạo về chăm sóc sức khỏe', 4),
      makeCourse('UNIV 101', 'Sự tự chủ và phát triển bản thân', 4),
      makeCourse('PSYC 110', 'Hạnh phúc và phúc lợi', 4),
      makeCourse('UNIV 111', 'Phát triển bền vững', 4),
      makeCourse('UNIV 112', 'Toàn cầu hóa', 4),
      makeCourse('ICPC 200', 'Interdisciplinary Community Project', 4, '', 5.5),
    ],
  };
}

function buildPmK2023Program(): AuditProgram {
  return attachTransitiveUnlockCounts({
    id: 'cit-pm-k2023',
    source: 'builtin_preset',
    title: 'Kỹ thuật phần mềm (PM) · Khóa 2023+ (180 TC)',
    majorCode: 'PM',
    cohortLabel: 'K2023+',
    totalRequiredCredits: 180,
    isReferenceOnly: true,
    blocks: [
      buildPoliticalBlock('pm'),
      buildSocialElectiveBlock('pm', 4),
      {
        id: 'pm-ge-3-req',
        sectionTitle: 'GENERAL EDUCATION PROGRAM',
        title: '3. Khoa học tự nhiên & Định lượng (Bắt buộc)',
        kind: 'mandatory',
        minCredits: 32,
        requiredSubGroups: [],
        courses: [
          makeCourse('MATH 103', 'Đại số tuyến tính', 4),
          makeCourse('MATH 111', 'Giải tích I', 4),
          makeCourse('MATH 112', 'Giải tích II', 4, 'MATH 111'),
          makeCourse('MATH 113', 'Giải tích III', 4, 'MATH 112'),
          makeCourse('MATH 122', 'Phương trình vi phân', 4, 'MATH 113'),
          makeCourse('PHYS 101', 'Vật lý I', 4),
          makeCourse('PHYS 102', 'Vật lý II', 4, 'PHYS 101'),
          makeCourse('STAT 101', 'Xác suất thống kê I', 4, 'MATH 111 / MATH 103'),
        ],
      },
      {
        id: 'pm-ge-3-elec',
        sectionTitle: 'GENERAL EDUCATION PROGRAM',
        title: '3b. Khoa học tự nhiên & Định lượng (Tự chọn)',
        kind: 'elective_bucket',
        minCredits: 8,
        requiredSubGroups: [],
        courses: [
          makeCourse('MATH 104', 'Giải tích đa biến', 4),
          makeCourse('MATH 114', 'Giải tích IV', 4, 'MATH 113'),
          makeCourse('MATH 123', 'Tính toán kỹ thuật', 3, 'MATH 103, MATH 122'),
          makeCourse('MTH 171', 'Toán ứng dụng trong kinh doanh', 4, '', 6.0),
          makeCourse('PHYS 100', 'Vật lý đại cương', 4),
          makeCourse('PHYS 103', 'Vật lý III', 4, 'PHYS 102'),
          makeCourse('CHEM 100', 'Hóa đại cương', 4),
          makeCourse('BIO 110', 'Sinh học tế bào', 4),
          makeCourse('STAT 202', 'Xác suất thống kê II', 4, 'STAT 101 (HT)'),
        ],
      },
      buildDigitalElectiveBlock('pm', 4),
      {
        id: 'pm-ge-5',
        sectionTitle: 'GENERAL EDUCATION PROGRAM',
        title: '5. Giao tiếp, Ngoại ngữ & Nghệ thuật (Tự chọn)',
        kind: 'elective_bucket',
        minCredits: 4,
        requiredSubGroups: [],
        courses: buildCommLangArtsCourses(true),
      },
      buildUniversityElectiveBlock('pm'),
      {
        id: 'pm-adv-foundation',
        sectionTitle: 'ADVANCED PROGRAM',
        title: 'Cơ sở ngành CIT (Foundation Core)',
        kind: 'mandatory',
        minCredits: 48,
        requiredSubGroups: [],
        courses: [
          makeCourse('CSE 100', 'Nhập môn công nghệ thông tin', 4),
          makeCourse('CSE 103', 'Lập trình và giải quyết vấn đề I', 4, 'CSE 100'),
          makeCourse('CSE 104', 'Lập trình và giải quyết vấn đề II', 4, 'CSE 103'),
          makeCourse('CSE 106', 'Toán rời rạc 1', 4, 'MATH 103'),
          makeCourse('CSE 201', 'Cấu trúc dữ liệu và giải thuật', 4, 'CSE 104'),
          makeCourse('CSE 202', 'Toán rời rạc 2', 4, 'CSE 201'),
          makeCourse('CSE 203', 'Lập trình hướng đối tượng', 4, 'CSE 104'),
          makeCourse('CSE 204', 'Mạng máy tính', 4, 'CSE 100'),
          makeCourse('CSE 206', 'Kiến trúc và cấu tạo máy tính', 4, 'CSE 100'),
          makeCourse('CSE 301', 'Cơ sở dữ liệu', 4, 'CSE 201'),
          makeCourse('CSE 302', 'Hệ điều hành', 4, 'CSE 206'),
          makeCourse('CSW 315', 'Lý thuyết tính toán', 4, 'CSE 201, CSE 106'),
        ],
      },
      {
        id: 'pm-adv-core',
        sectionTitle: 'ADVANCED PROGRAM',
        title: 'Chuyên ngành cốt lõi KTPM (Advanced CIT Core)',
        kind: 'mandatory',
        minCredits: 30,
        requiredSubGroups: [],
        courses: [
          makeCourse('CSW 303', 'Kỹ thuật phần mềm', 4, 'CSE 201'),
          makeCourse('CSW 304', 'Lập trình front-end', 4, 'CSE 201'),
          makeCourse('CSW 306', 'Lập trình back-end', 4, 'CSE 301, CSW 304'),
          makeCourse('CSW 307', 'Kỹ thuật yêu cầu', 3, 'CSW 303'),
          makeCourse('CSW 309', 'Phân tích & thiết kế hệ thống thông tin', 4, 'CSE 301, CSW 303'),
          makeCourse('CSW 405', 'Kiểm thử và đảm bảo chất lượng phần mềm', 4, 'CSW 303'),
          makeCourse('CSW 406', 'Kiến trúc phần mềm', 3, 'CSW 303'),
          makeCourse('CSW 400', 'Thực tập tốt nghiệp KTPM', 4, 'CSW 306, CSW 309'),
        ],
      },
      {
        id: 'pm-adv-electives',
        sectionTitle: 'ADVANCED PROGRAM',
        title: 'Tự chọn chuyên ngành KTPM (≥16 TC, tối thiểu 1 môn mỗi Group 1, 2, 3)',
        kind: 'elective_bucket',
        minCredits: 16,
        requiredSubGroups: ['Group 1', 'Group 2', 'Group 3'],
        courses: [
          makeCourse('CSW 430', 'Phát triển ứng dụng di động', 4, 'CSE 201, CSE 203', null, { subGroup: 'Group 1' }),
          makeCourse('CSW 434', 'Phát triển ứng dụng di động nâng cao', 4, 'CSW 430', null, { subGroup: 'Group 1' }),
          makeCourse('CSW 433', 'Lập trình front-end nâng cao', 4, 'CSW 304', null, { subGroup: 'Group 2' }),
          makeCourse('CSW 437', 'Thiết kế trải nghiệm người dùng', 4, 'CSW 304', null, { subGroup: 'Group 2' }),
          makeCourse('CSW 436', 'Cơ sở dữ liệu nâng cao', 4, 'CSE 301', null, { subGroup: 'Group 3' }),
          makeCourse('CSW 431', 'Lập trình back-end nâng cao', 4, 'CSW 306', null, { subGroup: 'Group 3' }),
          makeCourse('CSN 305', 'Điện toán đám mây', 4, 'CSE 204', null, { subGroup: 'Group 4' }),
          makeCourse('CSW 310', 'Phân tích và thiết kế giải thuật', 4, 'CSE 202', null, { subGroup: 'Group 4' }),
          makeCourse('CSW 330', 'Trí tuệ nhân tạo', 4, 'CSE 201', null, { subGroup: 'Group 4' }),
          makeCourse('CSW 331', 'Xử lý ảnh', 4, 'CSE 201', null, { subGroup: 'Group 4' }),
          makeCourse('CSW 332', 'Máy học và ứng dụng', 4, 'CSE 201', null, { subGroup: 'Group 4' }),
          makeCourse('CSW 333', 'Phương pháp nghiên cứu khoa học', 4, 'CSE 103', null, { subGroup: 'Group 4' }),
          makeCourse('CSW 432', 'Kiểm thử tự động', 4, 'CSW 405', null, { subGroup: 'Group 4' }),
          makeCourse('CSW 435', 'Quản lý dự án', 4, '', null, { subGroup: 'Group 4' }),
          makeCourse('CSW 438', 'Phát triển phần mềm và vận hành hệ thống', 4, 'CSW 303', null, { subGroup: 'Group 4' }),
          makeCourse('CSW 439', 'Khai thác dữ liệu', 4, 'CSE 201', null, { subGroup: 'Group 4' }),
          makeCourse('CSW 440', 'Bảo mật phần mềm', 4, 'CSE 204', null, { subGroup: 'Group 4' }),
        ],
      },
      {
        id: 'pm-capstone',
        sectionTitle: 'CAPSTONE PROJECT',
        title: 'Đồ án tốt nghiệp KTPM (10 TC)',
        kind: 'mandatory',
        minCredits: 10,
        requiredSubGroups: [],
        courses: [
          makeCourse('CSW 480', 'Đồ án tốt nghiệp KTPM I', 2, 'CSW 306, CSW 309'),
          makeCourse('CSW 481', 'Đồ án tốt nghiệp KTPM II', 4, 'CSW 480'),
          makeCourse('CSW 482', 'Đồ án tốt nghiệp KTPM III', 4, 'CSW 481'),
        ],
      },
    ],
  });
}

const MMT_ELECTIVE_POOL: Record<string, AuditCourseRow> = {
  'CSW 303': makeCourse('CSW 303', 'Kỹ thuật phần mềm', 4, 'CSE 201'),
  'CSN 405': makeCourse('CSN 405', 'Lập trình mạng', 4, 'CSE 103, CSN 205'),
  'CSW 306': makeCourse('CSW 306', 'Lập trình back-end', 4, 'CSE 301, CSW 304'),
  'CSW 430': makeCourse('CSW 430', 'Phát triển ứng dụng di động', 4, 'CSE 201, CSE 203'),
  'CSN 408': makeCourse('CSN 408', 'Quản trị hệ thống dữ liệu', 4, 'CSE 301, CSN 205'),
  'CSW 330': makeCourse('CSW 330', 'Trí tuệ nhân tạo', 4, 'CSE 201'),
  'CSN 406': makeCourse('CSN 406', 'Quản trị hệ thống mạng nâng cao', 4, 'CSN 306'),
  'CSN 403': makeCourse('CSN 403', 'Bảo mật mạng nâng cao', 4, 'CSN 401'),
  'CSN 409': makeCourse('CSN 409', 'Chuyên đề về mạng máy tính', 4, 'CSN 205'),
  'CSN 410': makeCourse('CSN 410', 'Điều tra số', 4, 'CSN 303'),
  'CSN 404': makeCourse('CSN 404', 'Quản trị và định tuyến mạng', 4, 'CSN 205'),
  'CSN 407': makeCourse('CSN 407', 'Mạng cảm biến không dây', 4, 'CSN 302'),
  'CSN 402': makeCourse('CSN 402', 'Bảo mật web', 4, 'CSN 303'),
  'CSW 332': makeCourse('CSW 332', 'Máy học và ứng dụng', 4, 'CSE 201'),
};

function cloneCourse(row: AuditCourseRow): AuditCourseRow {
  return {
    ...row,
    prerequisites: row.prerequisites.map((p) => ({ ...p, anyOf: [...p.anyOf] })),
  };
}

function buildMmtK2023Program(
  id: string,
  concentrationLabel: string,
  coreCodes: [string, string],
  electiveCodes: string[],
): AuditProgram {
  return attachTransitiveUnlockCounts({
    id,
    source: 'builtin_preset',
    title: `Mạng máy tính & TTDL (MMT) · ${concentrationLabel} · K2023+ (180 TC)`,
    majorCode: 'MMT',
    cohortLabel: 'K2023+',
    concentration: concentrationLabel,
    totalRequiredCredits: 180,
    isReferenceOnly: true,
    blocks: [
      buildPoliticalBlock(id),
      buildSocialElectiveBlock(id, 8),
      {
        id: `${id}-ge-3`,
        sectionTitle: 'GENERAL EDUCATION PROGRAM',
        title: '3. Khoa học tự nhiên & Định lượng (Bắt buộc)',
        kind: 'mandatory',
        minCredits: 20,
        requiredSubGroups: [],
        courses: [
          makeCourse('MATH 103', 'Đại số tuyến tính', 4),
          makeCourse('MATH 111', 'Giải tích I', 4),
          makeCourse('MATH 112', 'Giải tích II', 4, 'MATH 111'),
          makeCourse('PHYS 100', 'Vật lý đại cương', 4),
          makeCourse('STAT 101', 'Xác suất thống kê I', 4, 'MATH 111 / MATH 103'),
        ],
      },
      {
        id: `${id}-ge-4-req`,
        sectionTitle: 'GENERAL EDUCATION PROGRAM',
        title: '4. Giao tiếp (Bắt buộc)',
        kind: 'mandatory',
        minCredits: 4,
        requiredSubGroups: [],
        courses: [makeCourse('COMS 101', 'Kỹ năng giao tiếp', 4)],
      },
      {
        id: `${id}-ge-4-elec`,
        sectionTitle: 'GENERAL EDUCATION PROGRAM',
        title: '4b. Giao tiếp, Ngoại ngữ & Nghệ thuật (Tự chọn)',
        kind: 'elective_bucket',
        minCredits: 4,
        requiredSubGroups: [],
        courses: buildCommLangArtsCourses(false),
      },
      buildDigitalElectiveBlock(id, 5),
      buildUniversityElectiveBlock(id),
      {
        id: `${id}-adv-foundation`,
        sectionTitle: 'ADVANCED PROGRAM',
        title: 'Cơ sở ngành CIT (Foundation Core)',
        kind: 'mandatory',
        minCredits: 40,
        requiredSubGroups: [],
        courses: [
          makeCourse('CSE 100', 'Nhập môn công nghệ thông tin', 4),
          makeCourse('CSE 103', 'Lập trình và giải quyết vấn đề I', 4, 'CSE 100'),
          makeCourse('CSE 104', 'Lập trình và giải quyết vấn đề II', 4, 'CSE 103'),
          makeCourse('CSE 106', 'Toán rời rạc 1', 4, 'MATH 103'),
          makeCourse('CSE 201', 'Cấu trúc dữ liệu và giải thuật', 4, 'CSE 104'),
          makeCourse('CSE 203', 'Lập trình hướng đối tượng', 4, 'CSE 104'),
          makeCourse('CSE 204', 'Mạng máy tính', 4, 'CSE 100'),
          makeCourse('CSE 206', 'Kiến trúc và cấu tạo máy tính', 4, 'CSE 100'),
          makeCourse('CSE 301', 'Cơ sở dữ liệu', 4, 'CSE 201'),
          makeCourse('CSE 302', 'Hệ điều hành', 4, 'CSE 206'),
        ],
      },
      {
        id: `${id}-adv-core`,
        sectionTitle: 'ADVANCED PROGRAM',
        title: 'Chuyên ngành cốt lõi MMT & TTDL',
        kind: 'mandatory',
        minCredits: 46,
        requiredSubGroups: [],
        courses: [
          makeCourse('CSN 205', 'Mạng và truyền thông dữ liệu', 4, 'CSE 204'),
          makeCourse('CSN 301', 'Phân tích & thiết kế hệ thống mạng', 4, 'CSN 205'),
          makeCourse('CSN 302', 'Internet of Things', 4, 'CSE 103, CSE 204'),
          makeCourse('CSN 303', 'Giới thiệu an ninh mạng', 4, 'CSE 204'),
          makeCourse('CSN 304', 'Bảo mật máy tính', 4, 'CSN 303'),
          makeCourse('CSN 305', 'Điện toán đám mây', 4, 'CSE 204'),
          makeCourse('CSN 306', 'Quản trị hệ thống mạng', 4, 'CSE 302, CSN 205'),
          makeCourse('CSN 340', 'Đồ án MMT & TTDL', 2, 'CSN 301, CSN 302, CSN 303'),
          makeCourse('CSN 341', 'Thực tập tốt nghiệp', 4, 'CSN 340'),
          makeCourse('CSN 401', 'Bảo mật mạng', 4, 'CSN 303'),
          makeCourse('CSW 304', 'Lập trình front-end', 4, 'CSE 201'),
          makeCourse('CSW 435', 'Quản lý dự án', 4),
        ],
      },
      {
        id: `${id}-conc-core`,
        sectionTitle: 'CONCENTRATION',
        title: `Chuyên ngành hẹp: ${concentrationLabel} (Bắt buộc)`,
        kind: 'mandatory',
        minCredits: 8,
        requiredSubGroups: [],
        courses: coreCodes.map((c) => cloneCourse(MMT_ELECTIVE_POOL[c])),
      },
      {
        id: `${id}-conc-elec`,
        sectionTitle: 'CONCENTRATION',
        title: `Tự chọn chuyên ngành: ${concentrationLabel} (≥12 TC)`,
        kind: 'elective_bucket',
        minCredits: 12,
        requiredSubGroups: [],
        courses: electiveCodes.map((c) => cloneCourse(MMT_ELECTIVE_POOL[c])),
      },
      {
        id: `${id}-capstone`,
        sectionTitle: 'CAPSTONE PROJECT',
        title: 'Đồ án tốt nghiệp MMT & TTDL (10 TC)',
        kind: 'mandatory',
        minCredits: 10,
        requiredSubGroups: [],
        courses: [
          makeCourse('CSN 494', 'Đồ án tốt nghiệp MMT & TTDL I', 2, 'CSN 341'),
          makeCourse('CSN 495', 'Đồ án tốt nghiệp MMT & TTDL II', 4, 'CSN 494'),
          makeCourse('CSN 496', 'Đồ án tốt nghiệp MMT & TTDL III', 4, 'CSN 495'),
        ],
      },
    ],
  });
}

/**
 * Advisory prerequisite map for CIT cohorts 2018-2022 (`aao-auto-ctdt` enrichment).
 * Marked `enriched_advisory` so mismatches never hard-block older cohorts.
 */
export const CIT_LEGACY_ADVISORY_PREREQS: Readonly<Record<string, string>> = {
  'CSE 102': 'CSE 101 (HT)',
  'CSE 106': 'MATH 103',
  'CSE 107': 'CSE 101 (HT)',
  'CSE 201': 'CSE 104 / CSE 102',
  'CSE 202': 'CSE 201',
  'CSE 203': 'CSE 104 / CSE 102',
  'CSE 204': 'CSE 100 / CSE 101',
  'CSE 205': 'CSE 204',
  'CSE 206': 'CSE 100 / CSE 101',
  'CSE 301': 'CSE 201',
  'CSE 302': 'CSE 206',
  'CSE 303': 'CSE 202',
  'CSE 305': 'CSE 201',
  'CSE 306': 'CSE 204 (HT), CSE 102 (HT)',
  'CSE 307': 'CSE 201',
  'CSE 310': 'CSE 301, CSE 307',
  'CSE 311': 'CSE 310',
  'CSE 320': 'CSE 205',
  'CSE 321': 'CSE 320',
  'CSE 410': 'CSE 311',
  'CSE 420': 'CSE 321',
  'CSE 433': 'CSE 307',
  'CSE 434': 'CSE 441',
  'CSE 441': 'CSE 201, CSE 203',
  'CSE 442': 'CSE 305, CSE 301',
  'CSE 449': 'CSE 201',
  'CSE 450': 'CSE 201',
  'CSE 453': 'CSE 305',
  'CSE 457': 'CSE 201',
  'CSE 460': 'CSE 204, CSE 302',
  'CSE 461': 'CSE 204, CSE 302',
  'CSE 462': 'CSE 205',
  'CSE 467': 'CSE 461',
  'CSE 468': 'CSE 205',
  'CSE 469': 'CSE 204',
  'CSE 470': 'CSE 302, CSE 204',
  'CSE 477': 'CSE 205, CSE 302',
  'CSE 479': 'CSE 102, CSE 204',
  'CSE 480': 'CSE 204',
  'CSE 482': 'CSE 307',
  'CSE 490': 'CSE 201',
  'CSE 491': 'CSE 311, CSE 410',
  'CSE 492': 'CSE 491',
  'CSE 493': 'CSE 492',
  'CSE 494': 'CSE 321, CSE 420',
  'CSE 495': 'CSE 494',
  'CSE 496': 'CSE 495',
  'EBS 410': 'EBS 401 (HT), EBS 405 (HT)',
  'EBS 420': 'EBS 401 (HT), EBS 405 (HT)',
};

export const BUILT_IN_AUDIT_PRESETS: readonly AuditPresetDescriptor[] = [
  {
    id: 'cit-pm-k2023',
    majorCode: 'PM',
    majorLabel: 'Kỹ thuật phần mềm (PM)',
    cohortLabel: 'K2023+',
    title: 'Kỹ thuật phần mềm (PM) · Khóa 2023+',
    totalRequiredCredits: 180,
    subtitle: 'Tham khảo khung CIT 180 TC · Có Group 1,2,3 & chuỗi *',
  },
  {
    id: 'cit-mmt-net-k2023',
    majorCode: 'MMT',
    majorLabel: 'Mạng máy tính & TTDL (MMT)',
    cohortLabel: 'K2023+',
    concentrationLabel: 'Quản trị Mạng & Truyền thông',
    title: 'MMT · Quản trị Mạng · Khóa 2023+',
    totalRequiredCredits: 180,
    subtitle: 'CSN 404, CSN 406 + Tự chọn 12 TC',
  },
  {
    id: 'cit-mmt-sec-k2023',
    majorCode: 'MMT',
    majorLabel: 'Mạng máy tính & TTDL (MMT)',
    cohortLabel: 'K2023+',
    concentrationLabel: 'An ninh Mạng',
    title: 'MMT · An ninh Mạng · Khóa 2023+',
    totalRequiredCredits: 180,
    subtitle: 'CSN 402, CSN 405 + Tự chọn 12 TC',
  },
  {
    id: 'cit-mmt-iot-k2023',
    majorCode: 'MMT',
    majorLabel: 'Mạng máy tính & TTDL (MMT)',
    cohortLabel: 'K2023+',
    concentrationLabel: 'Internet of Things',
    title: 'MMT · Internet of Things · Khóa 2023+',
    totalRequiredCredits: 180,
    subtitle: 'CSW 330, CSN 407 + Tự chọn 12 TC',
  },
  {
    id: 'aao-auto-ctdt',
    majorCode: 'AAO',
    majorLabel: 'Tự động theo CTĐT trên AAO',
    cohortLabel: 'Mọi khóa / Mọi ngành',
    title: 'Tự động kéo CTĐT từ cổng AAO',
    totalRequiredCredits: 0,
    subtitle: 'Hỗ trợ K2018–K2022 & mọi khoa khác của EIU',
  },
];

export function getBuiltInAuditProgram(presetId: string): AuditProgram | null {
  switch (presetId) {
    case 'cit-pm-k2023':
      return buildPmK2023Program();
    case 'cit-mmt-net-k2023':
      return buildMmtK2023Program(
        'cit-mmt-net-k2023',
        'Quản trị Mạng máy tính và truyền thông',
        ['CSN 404', 'CSN 406'],
        [
          'CSW 303', 'CSN 405', 'CSW 306', 'CSW 430', 'CSN 408', 'CSW 330',
          'CSN 403', 'CSN 409', 'CSN 410', 'CSN 407', 'CSN 402', 'CSW 332',
        ],
      );
    case 'cit-mmt-sec-k2023':
      return buildMmtK2023Program(
        'cit-mmt-sec-k2023',
        'An ninh Mạng',
        ['CSN 402', 'CSN 405'],
        [
          'CSW 303', 'CSW 306', 'CSW 430', 'CSN 408', 'CSW 330', 'CSN 406',
          'CSN 403', 'CSN 409', 'CSN 410', 'CSN 404', 'CSN 407', 'CSW 332',
        ],
      );
    case 'cit-mmt-iot-k2023':
      return buildMmtK2023Program(
        'cit-mmt-iot-k2023',
        'Internet of Things',
        ['CSW 330', 'CSN 407'],
        [
          'CSW 303', 'CSN 405', 'CSW 306', 'CSW 430', 'CSN 408', 'CSN 406',
          'CSN 403', 'CSN 409', 'CSN 410', 'CSN 404', 'CSN 402', 'CSW 332',
        ],
      );
    default:
      return null;
  }
}

export function suggestPresetIdFromStudentId(studentId: string): string {
  const digits = /^(\d{2})/.exec((studentId || '').trim());
  if (!digits) return 'cit-pm-k2023';
  const intakeYear = Number(digits[1]);
  if (Number.isInteger(intakeYear) && intakeYear >= 15 && intakeYear <= 22) {
    return 'aao-auto-ctdt';
  }
  return 'cit-pm-k2023';
}
