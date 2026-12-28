import { eiuPeriodToTimeRange } from '../timetableLogic.ts';
import { normalizeCourseCode } from './builtInAuditPresets.ts';
import type {
  EiuDkmhOfferingsData,
  EiuDkmhRawSection,
  EiuTkbHocKyData,
  OpenCourseSection,
  SectionMeeting,
} from './types.ts';

function toFiniteNumber(val: unknown): number | null {
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  if (typeof val === 'string') {
    const cleaned = val.trim().replace(',', '.');
    if (!cleaned) return null;
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function parseDmyToYmd(raw: string): string {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec(raw.trim());
  if (!m) return '';
  const day = Number(m[1]);
  const month = Number(m[2]);
  let year = Number(m[3]);
  if (year < 100) year += 2000;
  if (month < 1 || month > 12 || day < 1 || day > 31) return '';
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function stripHtmlTags(raw: string): string {
  return raw
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/[ \t]+/g, ' ')
    .trim();
}

function parseWeekday(raw: string): number {
  const lower = raw.toLowerCase();
  if (lower.includes('chủ nhật') || lower.includes('chu nhat') || /\bcn\b/.test(lower) || /\bsun\b/.test(lower)) {
    return 8;
  }
  const thuMatch = /(?:thứ|thu)\s*([2-8])/i.exec(raw);
  if (thuMatch) return Number(thuMatch[1]);
  const direct = Number(raw.trim());
  if (Number.isInteger(direct) && direct >= 2 && direct <= 8) return direct;
  return 0;
}

function parseClockMinutes(hhmm: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 24 || min < 0 || min > 59) return null;
  return Math.min(1440, h * 60 + min);
}

/**
 * Parses AQTech HTML `tkb` strings (entries separated by `<hr>`) into structured meetings.
 * Example line: "Thứ 2,từ 07:30 đến 09:30,Ph. B3.204,GV Nguyễn Văn A,15/01/27 đến 25/04/27"
 * or: "Thứ 4,tiết 1 -> 4,Phòng B5.102,GV: Trần Thị B,10/01/27-20/04/27"
 */
export function parseHtmlTkbMeetings(html: string | null | undefined): SectionMeeting[] {
  if (!html) return [];
  const chunks = html
    .split(/<hr\s*\/?>/gi)
    .map((c) => stripHtmlTags(c).replace(/\n+/g, ', ').trim())
    .filter(Boolean);

  const meetings: SectionMeeting[] = [];
  for (const text of chunks) {
    const dayOfWeek = parseWeekday(text);
    if (dayOfWeek === 0) continue;

    let startPeriod = 0;
    let periodCount = 0;
    let startTime = '';
    let endTime = '';
    let startMinutes = 0;
    let endMinutes = 0;

    // 1. Check period format: "tiết 1->4" or "tbd 1, so tiet 4" or "tiết 12 đến 15"
    const periodRange = /tiết\s*(\d{1,2})\s*(?:->|→|-|đến|to)\s*(\d{1,2})/i.exec(text);
    const tbdMatch = /(?:tiết|tbd)\s*(\d{1,2})/i.exec(text);
    const soTietMatch = /số\s*tiết\s*(\d{1,2})/i.exec(text);

    if (periodRange) {
      const p1 = Number(periodRange[1]);
      const p2 = Number(periodRange[2]);
      if (p1 >= 1 && p2 >= p1) {
        startPeriod = p1;
        periodCount = p2 - p1 + 1;
      }
    } else if (tbdMatch && soTietMatch) {
      const p1 = Number(tbdMatch[1]);
      const cnt = Number(soTietMatch[1]);
      if (p1 >= 1 && cnt >= 1) {
        startPeriod = p1;
        periodCount = cnt;
      }
    }

    // 2. Check explicit clock range: "từ 07:30 đến 09:30" or "07:30 - 09:30"
    const clockRange = /(\d{1,2}:\d{2})\s*(?:->|→|-|đến|to)\s*(\d{1,2}:\d{2})/i.exec(text);
    if (clockRange) {
      const sMin = parseClockMinutes(clockRange[1]);
      const eMin = parseClockMinutes(clockRange[2]);
      if (sMin !== null && eMin !== null && eMin > sMin) {
        startMinutes = sMin;
        endMinutes = eMin;
        startTime = `${String(Math.floor(sMin / 60)).padStart(2, '0')}:${String(sMin % 60).padStart(2, '0')}`;
        endTime = `${String(Math.floor(eMin / 60)).padStart(2, '0')}:${String(eMin % 60).padStart(2, '0')}`;
        if (startPeriod === 0) {
          startPeriod = Math.max(1, Math.round((sMin - 450) / 30) + 1);
          periodCount = Math.max(1, Math.round((eMin - sMin) / 30));
        }
      }
    }

    if (startMinutes === 0 && startPeriod >= 1) {
      const range = eiuPeriodToTimeRange(startPeriod, periodCount || 1);
      startTime = range.startTime;
      endTime = range.endTime;
      startMinutes = range.startMinutes;
      endMinutes = range.endMinutes;
    }

    if (endMinutes <= startMinutes) continue;

    // 3. Extract Room
    const roomMatch = /(?:Phòng|Ph\.|Room)\s*[:.]?\s*([^,\n]+?)(?=\s*(?:,|\bGV\b|\bGiảng\b|\d{1,2}\/\d{1,2}\/\d{2,4}|$))/i.exec(text);
    const room = roomMatch ? roomMatch[1].trim() : '';

    // 4. Extract Lecturer
    const gvMatch = /(?:GV|Giảng\s*viên)\s*[:.]?\s*([^,\n]+?)(?=\s*(?:,|\d{1,2}\/\d{1,2}\/\d{2,4}|$))/i.exec(text);
    const lecturer = gvMatch ? gvMatch[1].trim() : '';

    // 5. Extract Date Range
    const dateRange = /(\d{1,2}\/\d{1,2}\/\d{2,4})\s*(?:->|→|-|đến|to)\s*(\d{1,2}\/\d{1,2}\/\d{2,4})/i.exec(text);
    const startDateYmd = dateRange ? parseDmyToYmd(dateRange[1]) : '';
    const endDateYmd = dateRange ? parseDmyToYmd(dateRange[2]) : '';

    meetings.push({
      dayOfWeek,
      startPeriod: Math.max(1, startPeriod || 1),
      periodCount: Math.max(1, periodCount || 1),
      startTime,
      endTime,
      startMinutes,
      endMinutes,
      room,
      lecturer,
      startDateYmd,
      endDateYmd,
      rawText: text,
    });
  }

  return meetings;
}

export function normalizeDkmhOfferings(data: EiuDkmhOfferingsData): OpenCourseSection[] {
  const subjectNameMap = new Map<string, string>();
  for (const s of data.ds_mon_hoc ?? []) {
    const code = normalizeCourseCode(s.ma ?? '');
    if (code && s.ten) subjectNameMap.set(code, s.ten.trim());
  }

  const sections: OpenCourseSection[] = [];
  for (const raw of data.ds_nhom_to ?? []) {
    const section = normalizeSingleDkmhSection(raw, subjectNameMap);
    if (section) sections.push(section);
  }
  return sections;
}

export function normalizeSingleDkmhSection(
  raw: EiuDkmhRawSection,
  subjectNameMap?: Map<string, string>,
): OpenCourseSection | null {
  const idToHoc = String(raw.id_to_hoc ?? '').trim();
  const subjectCode = (raw.ma_mon ?? '').trim();
  const normalizedCode = normalizeCourseCode(subjectCode);
  if (!idToHoc || !normalizedCode) return null;

  const subjectName =
    (raw.ten_mon ?? raw.ten_mon_eg ?? '').trim() ||
    subjectNameMap?.get(normalizedCode) ||
    subjectCode;

  const credits = toFiniteNumber(raw.so_tc ?? raw.so_tin_chi_hp) ?? 0;
  const capacity = toFiniteNumber(raw.sl_cp);
  const registeredCount = toFiniteNumber(raw.sl_dk);
  const remainingRaw = toFiniteNumber(raw.sl_cl);
  const remainingSeats =
    remainingRaw !== null
      ? Math.max(0, Math.floor(remainingRaw))
      : capacity !== null && registeredCount !== null
        ? Math.max(0, Math.floor(capacity - registeredCount))
        : null;

  const meetings = parseHtmlTkbMeetings(raw.tkb);
  const lecturers = [...new Set(meetings.map((m) => m.lecturer).filter(Boolean))];

  return {
    idToHoc,
    subjectCode,
    normalizedCode,
    subjectName,
    credits,
    group: String(raw.nhom_to ?? '').trim(),
    practiceGroup: String(raw.to ?? '').trim(),
    className: String(raw.lop ?? '').trim(),
    capacity,
    registeredCount,
    remainingSeats,
    isEnabled: raw.enable !== false,
    disabledReason: String(raw.gc_enable ?? '').trim(),
    isRegistered: raw.is_dk === true,
    isInCtdt: raw.is_ctdt === true,
    isRetake: raw.is_rot === true,
    source: 'dkmh_live',
    meetings,
    lecturers,
    rawTkb: String(raw.tkb ?? ''),
  };
}

/**
 * Normalizes read-only semester timetable rows (`/api/sch/w-locdstkbhockytheodoituong`)
 * into `OpenCourseSection[]`. Multiple LT/TH rows sharing `id_to_hoc` are merged.
 * `remainingSeats` is ALWAYS `null` because live registration seats are unavailable.
 */
export function normalizeTkbHocKyFallback(data: EiuTkbHocKyData): OpenCourseSection[] {
  const grouped = new Map<string, OpenCourseSection>();

  for (const raw of data.ds_nhom_to ?? []) {
    const idToHoc = String(raw.id_to_hoc ?? '').trim();
    const subjectCode = (raw.ma_mon ?? '').trim();
    const normalizedCode = normalizeCourseCode(subjectCode);
    if (!idToHoc || !normalizedCode) continue;

    const group = String(raw.nhom_to ?? '').trim();
    const key = `${idToHoc}__${group}`;
    let section = grouped.get(key);
    if (!section) {
      section = {
        idToHoc,
        subjectCode,
        normalizedCode,
        subjectName: (raw.ten_mon ?? raw.ten_mon_eg ?? subjectCode).trim(),
        credits: toFiniteNumber(raw.so_tc) ?? 0,
        group,
        practiceGroup: '',
        className: String(raw.lop ?? '').trim(),
        capacity: null,
        registeredCount: toFiniteNumber(raw.sl_dk),
        remainingSeats: null,
        isEnabled: false,
        disabledReason: 'Cổng ĐKMH chưa mở — chỉ xem & xếp lịch nháp',
        isRegistered: false,
        isInCtdt: false,
        isRetake: false,
        source: 'tkb_hocky_fallback',
        meetings: [],
        lecturers: [],
        rawTkb: String(raw.tkb ?? ''),
      };
      grouped.set(key, section);
    }

    const dow = parseWeekday(String(raw.thu ?? ''));
    const startPeriod = Math.floor(toFiniteNumber(raw.tbd) ?? 0);
    const periodCount = Math.floor(toFiniteNumber(raw.so_tiet) ?? 0);
    const parsedStart = raw.tu_gio ? parseClockMinutes(raw.tu_gio) : null;
    const parsedEnd = raw.den_gio ? parseClockMinutes(raw.den_gio) : null;

    if (dow >= 2 && dow <= 8 && (startPeriod >= 1 || (parsedStart !== null && parsedEnd !== null))) {
      const range =
        parsedStart !== null && parsedEnd !== null && parsedEnd > parsedStart
          ? {
              startMinutes: parsedStart,
              endMinutes: parsedEnd,
              startTime: `${String(Math.floor(parsedStart / 60)).padStart(2, '0')}:${String(parsedStart % 60).padStart(2, '0')}`,
              endTime: `${String(Math.floor(parsedEnd / 60)).padStart(2, '0')}:${String(parsedEnd % 60).padStart(2, '0')}`,
            }
          : eiuPeriodToTimeRange(Math.max(1, startPeriod), Math.max(1, periodCount));

      const effectiveStartPeriod =
        startPeriod >= 1 ? startPeriod : Math.max(1, Math.round((range.startMinutes - 450) / 30) + 1);
      const effectivePeriodCount =
        periodCount >= 1 ? periodCount : Math.max(1, Math.round((range.endMinutes - range.startMinutes) / 30));

      const dateRange = /(\d{1,2}\/\d{1,2}\/\d{2,4})\s*(?:->|→|-|đến|to)\s*(\d{1,2}\/\d{1,2}\/\d{2,4})/i.exec(
        stripHtmlTags(String(raw.tkb ?? '')),
      );
      const startDateYmd = dateRange ? parseDmyToYmd(dateRange[1]) : '';
      const endDateYmd = dateRange ? parseDmyToYmd(dateRange[2]) : '';
      const lecturer = String(raw.gv ?? '').trim();
      const room = String(raw.phong ?? '').trim();

      const dup = section.meetings.some(
        (m) =>
          m.dayOfWeek === dow &&
          m.startMinutes === range.startMinutes &&
          m.endMinutes === range.endMinutes &&
          m.room === room,
      );
      if (!dup) {
        section.meetings.push({
          dayOfWeek: dow,
          startPeriod: effectiveStartPeriod,
          periodCount: effectivePeriodCount,
          startTime: range.startTime,
          endTime: range.endTime,
          startMinutes: range.startMinutes,
          endMinutes: range.endMinutes,
          room,
          lecturer,
          startDateYmd,
          endDateYmd,
          rawText: stripHtmlTags(String(raw.tkb ?? '')),
        });
        if (lecturer && !section.lecturers.includes(lecturer)) {
          section.lecturers.push(lecturer);
        }
      }
    } else if (section.meetings.length === 0 && raw.tkb) {
      const parsed = parseHtmlTkbMeetings(raw.tkb);
      for (const m of parsed) {
        section.meetings.push(m);
        if (m.lecturer && !section.lecturers.includes(m.lecturer)) {
          section.lecturers.push(m.lecturer);
        }
      }
    }
  }

  return [...grouped.values()];
}

export function doDateRangesOverlap(
  startA: string,
  endA: string,
  startB: string,
  endB: string,
): boolean {
  // Missing date bounds are treated conservatively as overlapping across the term
  if (!startA || !endA || !startB || !endB) return true;
  return startA <= endB && startB <= endA;
}

/**
 * Half-open interval overlap check (`startA < endB && startB < endA`) so
 * back-to-back classes (e.g. 07:30-09:30 and 09:30-11:30) do not conflict.
 */
export function doMeetingsConflict(a: SectionMeeting, b: SectionMeeting): boolean {
  if (a.dayOfWeek !== b.dayOfWeek) return false;
  if (!doDateRangesOverlap(a.startDateYmd, a.endDateYmd, b.startDateYmd, b.endDateYmd)) {
    return false;
  }
  return a.startMinutes < b.endMinutes && b.startMinutes < a.endMinutes;
}

export function doSectionsConflict(a: OpenCourseSection, b: OpenCourseSection): boolean {
  if (a.meetings.length === 0 || b.meetings.length === 0) return false;
  for (const ma of a.meetings) {
    for (const mb of b.meetings) {
      if (doMeetingsConflict(ma, mb)) return true;
    }
  }
  return false;
}

export function getMeetingPeriods(meeting: SectionMeeting): number[] {
  const periods: number[] = [];
  if (meeting.endMinutes <= meeting.startMinutes) return periods;
  // Floor start & ceil end so non-30-minute meetings still cover every overlapping slot
  const startP = Math.max(1, Math.floor((meeting.startMinutes - 450) / 30) + 1);
  const endP = Math.min(28, Math.ceil((meeting.endMinutes - 450) / 30));
  for (let p = startP; p <= endP; p++) {
    periods.push(p);
  }
  return periods;
}
