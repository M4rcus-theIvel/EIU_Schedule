import { parseNullableCredits } from './grades/excludedCourses.ts';
import { encodeBytesBase64 } from './secureChunking.ts';
import type {
  AuthMethod,
  AuthSession,
  ClassSession,
  EiuApiEnvelope,
  EiuLoginResponse,
  EiuPeriodSlot,
  EiuSemesterData,
  EiuSemesterItem,
  EiuTimetableData,
  MorningSummaryPlan,
  ParsedClassLocation,
  StoredTimetableChange,
  TimetableChange,
  TimetableFieldDiff,
  WeekDayGroup,
  WeekGridDayColumn,
  WeekGridEvent,
  WeekGridLayout,
} from './types.ts';

export const AUTH_SESSION_SCHEMA_VERSION = 2;
export const TIMETABLE_CACHE_SCHEMA_VERSION = 2;

// AQTech static 32-byte key table extracted from aao.eiu.edu.vn bundle (QTMD-V 2026.12P.01)
const SC_TABLE = [
  4, 165, 110, 3, 44, 202, 186, 28,
  118, 177, 32, 94, 219, 6, 199, 27,
  101, 191, 66, 115, 234, 120, 10, 236,
  104, 108, 74, 247, 68, 198, 62, 203,
] as const;

const HCMC_PARTS_FORMATTER = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Ho_Chi_Minh',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function rnd(max: number, rng: () => number): number {
  return Math.max(1, Math.min(max, Math.ceil(rng() * max)));
}

/**
 * Generates AQTech's custom `ua` header matching `bt.gc(U)` on aao.eiu.edu.vn:
 * XOR cipher over "<r1><nowMs><r2><UPPER_22_PATH_AFTER_API>", prepended with (seed + 32),
 * UTF-8 encoded code points, and Base64-encoded.
 */
export function generateUaHeader(
  url: string,
  nowMs: number = Date.now(),
  rng: () => number = Math.random,
): string {
  const afterApi = url.toLowerCase().split('/api/')[1] ?? '';
  const pathKey = afterApi.toUpperCase().slice(0, 22);
  const plaintext = `${rnd(89, rng) + 10}${nowMs}${rnd(89, rng) + 10}${pathKey}`;
  const seed = rnd(31, rng);
  const step = (seed % 3) + 1;

  const key: number[] = [];
  for (let i = 0; i < 10; i++) {
    key.push(SC_TABLE[(seed + i * step) % SC_TABLE.length]);
  }
  key.reverse();

  let rawChars = String.fromCharCode(seed + 32);
  for (let i = 0; i < plaintext.length; i++) {
    rawChars += String.fromCharCode(plaintext.charCodeAt(i) ^ key[i % key.length]);
  }

  return encodeBytesBase64(new TextEncoder().encode(rawChars));
}

export function formatDateInHoChiMinh(date: Date): string {
  const parts = HCMC_PARTS_FORMATTER.formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

function parsePositiveInt(val: unknown): number | null {
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return null;
    const num = Number(trimmed);
    return Number.isInteger(num) && num > 0 ? num : null;
  }
  if (typeof val === 'number') {
    return Number.isInteger(val) && val > 0 ? val : null;
  }
  return null;
}

function toValidYmd(year: number, month: number, day: number): string {
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return '';
  }
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return '';
  }
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

export function parseEiuDateToYmd(rawDate: string | null | undefined): string {
  if (!rawDate) return '';
  const s = rawDate.trim();
  if (!s) return '';

  const aspNetMatch = /^\/Date\((-?\d+)(?:[+-]\d{4})?\)\/$/i.exec(s);
  if (aspNetMatch) {
    const parsed = new Date(Number(aspNetMatch[1]));
    return Number.isNaN(parsed.getTime()) ? '' : formatDateInHoChiMinh(parsed);
  }

  const slashMatch = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:$|\s|T)/.exec(s);
  if (slashMatch) {
    const a = Number(slashMatch[1]);
    const b = Number(slashMatch[2]);
    const y = Number(slashMatch[3]);
    if (a >= 1 && a <= 12 && b >= 13 && b <= 31) {
      return toValidYmd(y, a, b);
    }
    if (a >= 13 && a <= 31 && b >= 1 && b <= 12) {
      return toValidYmd(y, b, a);
    }
    if (a >= 1 && a <= 12 && b >= 1 && b <= 12) {
      return /\b(?:AM|PM)\b/i.test(s) ? toValidYmd(y, a, b) : toValidYmd(y, b, a);
    }
    return '';
  }

  const ymdPrefixMatch = /^(\d{4})-(\d{2})-(\d{2})(?:$|\s|T)/.exec(s);
  if (/(Z|[+-]\d{2}:?\d{2})$/i.test(s)) {
    if (ymdPrefixMatch && !toValidYmd(Number(ymdPrefixMatch[1]), Number(ymdPrefixMatch[2]), Number(ymdPrefixMatch[3]))) {
      return '';
    }
    const parsed = new Date(s);
    return Number.isNaN(parsed.getTime()) ? '' : formatDateInHoChiMinh(parsed);
  }

  if (ymdPrefixMatch) {
    return toValidYmd(Number(ymdPrefixMatch[1]), Number(ymdPrefixMatch[2]), Number(ymdPrefixMatch[3]));
  }

  const fallback = new Date(s);
  if (!Number.isNaN(fallback.getTime())) {
    return formatDateInHoChiMinh(fallback);
  }
  return '';
}

export function resolveTimetableItemDate(
  rawNgayHoc: string | null | undefined,
  weekStartRaw?: string | null,
  weekEndRaw?: string | null,
  thuKieuSo?: number | string | null,
): string {
  const weekStartYmd = parseEiuDateToYmd(weekStartRaw);
  const weekEndYmd = parseEiuDateToYmd(weekEndRaw);

  if (rawNgayHoc) {
    const s = rawNgayHoc.trim();
    const slashMatch = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:$|\s|T)/.exec(s);
    if (slashMatch && weekStartYmd && weekEndYmd && !/\b(?:AM|PM)\b/i.test(s)) {
      const a = Number(slashMatch[1]);
      const b = Number(slashMatch[2]);
      const y = Number(slashMatch[3]);
      if (a >= 1 && a <= 12 && b >= 1 && b <= 12) {
        const dmy = toValidYmd(y, b, a);
        const mdy = toValidYmd(y, a, b);
        const dmyIn = Boolean(dmy && weekStartYmd <= dmy && dmy <= weekEndYmd);
        const mdyIn = Boolean(mdy && weekStartYmd <= mdy && mdy <= weekEndYmd);
        if (mdyIn && !dmyIn) return mdy;
        if (dmyIn && !mdyIn) return dmy;
      }
    }
  }

  const parsed = parseEiuDateToYmd(rawNgayHoc);
  if (parsed) return parsed;

  const thu = parsePositiveInt(thuKieuSo);
  if (weekStartYmd && thu !== null && thu >= 2 && thu <= 8) {
    return addDaysYmd(weekStartYmd, thu - 2);
  }
  return '';
}

export function normalizeOnlineLink(raw: string | null | undefined): string {
  const s = (raw ?? '').trim();
  if (!s) return '';
  if (/^[a-z][a-z0-9+.-]*:/i.test(s)) {
    return /^https?:\/\/\S+$/i.test(s) ? s : '';
  }
  return /^[\w.-]+\.[a-z]{2,}(?:[/:?#]\S*)?$/i.test(s) ? `https://${s}` : '';
}

export function parseClassLocation(
  room: string | null | undefined,
  campus: string | null | undefined = '',
): ParsedClassLocation {
  const rawRoom = (room ?? '').trim();
  const cleanCampus = (campus ?? '').trim();

  if (!rawRoom) {
    return {
      isOnline: false,
      headline: 'Chưa xếp phòng học',
      subline: cleanCampus || 'Kiểm tra lại sau trên cổng AAO',
      building: '',
      floor: '',
      roomName: '',
      roomType: '',
    };
  }

  if (/^\s*online\b/i.test(rawRoom)) {
    const splitMatch = /^(online[^-]*?)\s*-\s*([A-Za-zÀ-ỹ].*)$/i.exec(rawRoom);
    const primary = splitMatch ? splitMatch[1].trim() : rawRoom;
    const rawExtra = splitMatch ? splitMatch[2].trim() : '';
    const extra = rawExtra.toLowerCase() === primary.toLowerCase() ? '' : rawExtra;
    return {
      isOnline: true,
      headline: `Học trực tuyến (${primary})`,
      subline: [extra, cleanCampus].filter(Boolean).join(' • ') || 'Học online — không đến phòng học tại trường',
      building: '',
      floor: '',
      roomName: primary,
      roomType: extra,
    };
  }

  const blockMatch = /^([A-Za-z0-9_]+)\.B(\d+[A-Za-z]?)(?:\s*-\s*(.+))?$/i.exec(rawRoom);
  if (blockMatch) {
    const roomToken = blockMatch[1];
    const blockCode = blockMatch[2].toUpperCase();
    const building = `Tòa B${blockCode}`;
    const floor = /^[1-9]\d{2}[A-Za-z]?$/.test(roomToken) ? `Tầng ${roomToken[0]}` : '';
    const roomName = `Phòng ${roomToken}`;
    const rawDesc = (blockMatch[3] ?? '').trim();
    const rawBase = `${roomToken}.b${blockCode}`.toLowerCase();
    const roomType =
      rawDesc.toLowerCase() === roomToken.toLowerCase() || rawDesc.toLowerCase() === rawBase
        ? ''
        : rawDesc;
    return {
      isOnline: false,
      headline: [building, floor, roomName].filter(Boolean).join(' • '),
      subline: [roomType, cleanCampus].filter(Boolean).join(' • '),
      building,
      floor,
      roomName,
      roomType,
    };
  }

  const genericSplit = /^([^-]+?)\s*-\s*([A-Za-zÀ-ỹ].*)$/.exec(rawRoom);
  const main = genericSplit ? genericSplit[1].trim() : rawRoom;
  const rawDesc = genericSplit ? genericSplit[2].trim() : '';
  const desc = rawDesc.toLowerCase() === main.toLowerCase() ? '' : rawDesc;
  const roomName = /^(phòng|hội trường|sân|tòa|khu|lab)\b/i.test(main) ? main : `Phòng ${main}`;

  return {
    isOnline: false,
    headline: roomName,
    subline: [desc, cleanCampus].filter(Boolean).join(' • '),
    building: '',
    floor: '',
    roomName,
    roomType: desc,
  };
}

export function parseYmdToUtcDate(dateYmd: string): Date {
  const [y, m, d] = dateYmd.split('-').map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
}

export function addDaysYmd(dateYmd: string, deltaDays: number): string {
  const dt = parseYmdToUtcDate(dateYmd);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

/**
 * Returns 7 YYYY-MM-DD strings (Monday .. Sunday) for the week containing dateYmd.
 */
export function getWeekDatesFromYmd(dateYmd: string): string[] {
  const dt = parseYmdToUtcDate(dateYmd);
  const utcDay = dt.getUTCDay(); // 0=Sun .. 6=Sat
  const offsetFromMonday = utcDay === 0 ? -6 : 1 - utcDay;
  const monday = addDaysYmd(dateYmd, offsetFromMonday);
  return Array.from({ length: 7 }, (_, i) => addDaysYmd(monday, i));
}

export function getDayOfWeekFromYmd(dateYmd: string): number {
  const utcDay = parseYmdToUtcDate(dateYmd).getUTCDay();
  return utcDay === 0 ? 8 : utcDay + 1;
}

export function formatShortDm(dateYmd: string): string {
  const [, m, d] = dateYmd.split('-');
  return `${d}/${m}`;
}

export function formatVietnameseDayLabel(dayOfWeek: number): string {
  if (dayOfWeek === 8) return 'Chủ Nhật';
  return `Thứ ${dayOfWeek}`;
}

export function formatShortWeekdayLabel(dayOfWeek: number): string {
  return dayOfWeek === 8 ? 'CN' : `T${dayOfWeek}`;
}

function fallbackPeriodTime(period: number, isEnd: boolean): string {
  // EIU timetable grid uses 30-minute slots starting at 07:30 for period 1
  const totalMinutes = 7 * 60 + 30 + (period - 1 + (isEnd ? 1 : 0)) * 30;
  const hour = Math.floor(totalMinutes / 60);
  const min = totalMinutes % 60;
  return `${pad2(hour)}:${pad2(min)}`;
}

export function eiuPeriodToTimeRange(
  startPeriod: number,
  periodCount: number,
): { startTime: string; endTime: string; startMinutes: number; endMinutes: number } {
  const safeStart = Number.isFinite(startPeriod) && startPeriod >= 1 ? Math.floor(startPeriod) : 1;
  const safeCount = Number.isFinite(periodCount) && periodCount >= 1 ? Math.floor(periodCount) : 1;
  const startMinutes = Math.max(0, Math.min(1440, 7 * 60 + 30 + (safeStart - 1) * 30));
  const endMinutes = Math.max(
    Math.min(1440, startMinutes + 30),
    Math.min(1440, 7 * 60 + 30 + (safeStart - 1 + safeCount) * 30),
  );
  return {
    startTime: `${pad2(Math.floor(startMinutes / 60))}:${pad2(startMinutes % 60)}`,
    endTime: `${pad2(Math.floor(endMinutes / 60))}:${pad2(endMinutes % 60)}`,
    startMinutes,
    endMinutes,
  };
}

function parseClockMinutes(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const m = /^(\d{1,2}):(\d{2})/.exec(raw.trim());
  if (!m) return null;
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  if (!Number.isInteger(hour) || !Number.isInteger(minute) || hour < 0 || hour > 24 || minute < 0 || minute > 59) {
    return null;
  }
  return Math.min(1440, hour * 60 + minute);
}

function assignOverlapLanes(
  rawEvents: Array<Omit<WeekGridEvent, 'laneIndex' | 'laneCount'>>,
): WeekGridEvent[] {
  if (rawEvents.length === 0) return [];
  const sorted = [...rawEvents].sort((a, b) => {
    if (a.startMinutes !== b.startMinutes) return a.startMinutes - b.startMinutes;
    if (a.endMinutes !== b.endMinutes) return b.endMinutes - a.endMinutes;
    return a.session.subjectCode.localeCompare(b.session.subjectCode);
  });

  // Partition into connected overlap clusters so lane counts stay minimal per cluster
  const clusters: Array<typeof sorted> = [];
  let currentCluster: typeof sorted = [];
  let clusterEnd = -1;

  for (const ev of sorted) {
    if (currentCluster.length === 0 || ev.startMinutes < clusterEnd) {
      currentCluster.push(ev);
      clusterEnd = Math.max(clusterEnd, ev.endMinutes);
    } else {
      clusters.push(currentCluster);
      currentCluster = [ev];
      clusterEnd = ev.endMinutes;
    }
  }
  if (currentCluster.length > 0) clusters.push(currentCluster);

  const result: WeekGridEvent[] = [];
  for (const cluster of clusters) {
    const laneEnds: number[] = [];
    const assigned: Array<{ ev: Omit<WeekGridEvent, 'laneIndex' | 'laneCount'>; laneIndex: number }> = [];

    for (const ev of cluster) {
      let lane = laneEnds.findIndex((endMin) => endMin <= ev.startMinutes);
      if (lane < 0) {
        lane = laneEnds.length;
        laneEnds.push(ev.endMinutes);
      } else {
        laneEnds[lane] = ev.endMinutes;
      }
      assigned.push({ ev, laneIndex: lane });
    }

    const laneCount = Math.max(1, laneEnds.length);
    for (const item of assigned) {
      result.push({
        ...item.ev,
        laneIndex: item.laneIndex,
        laneCount,
      });
    }
  }
  return result;
}

export function computeWeekGridLayout(
  sessions: ClassSession[],
  weekDates: string[],
  todayYmd: string,
): WeekGridLayout {
  const safeDates = weekDates.slice(0, 7);
  const sundayDate = safeDates[6] ?? '';
  const hasSundaySession =
    sundayDate !== '' && sessions.some((s) => s.date === sundayDate);
  const hasSunday = hasSundaySession || (sundayDate !== '' && todayYmd === sundayDate);
  const visibleDates = hasSunday ? safeDates : safeDates.slice(0, 6);

  const eventsByDate = new Map<string, Array<Omit<WeekGridEvent, 'laneIndex' | 'laneCount'>>>();
  let minStart = 7 * 60; // 07:00 default
  let maxEnd = 17 * 60 + 30; // 17:30 default
  let totalActiveSessions = 0;

  for (const d of visibleDates) {
    eventsByDate.set(d, []);
  }

  for (const session of sessions) {
    const bucket = eventsByDate.get(session.date);
    if (!bucket) continue;
    if (!session.isCancelled) totalActiveSessions += 1;

    const fallback = eiuPeriodToTimeRange(session.startPeriod, session.periodCount);
    const parsedStart = parseClockMinutes(session.startTime);
    const parsedEnd = parseClockMinutes(session.endTime);

    let startMinutes = parsedStart ?? fallback.startMinutes;
    let endMinutes = parsedEnd ?? fallback.endMinutes;
    startMinutes = Math.max(0, Math.min(1410, startMinutes));
    if (endMinutes <= startMinutes) {
      endMinutes = Math.min(1440, Math.max(startMinutes + 30, fallback.endMinutes));
    } else {
      endMinutes = Math.min(1440, Math.max(startMinutes + 30, endMinutes));
    }

    const displayStartTime =
      parsedStart !== null
        ? `${pad2(Math.floor(startMinutes / 60))}:${pad2(startMinutes % 60)}`
        : fallback.startTime;
    const displayEndTime =
      parsedEnd !== null && parsedEnd > startMinutes
        ? `${pad2(Math.floor(parsedEnd / 60))}:${pad2(parsedEnd % 60)}`
        : `${pad2(Math.floor(endMinutes / 60))}:${pad2(endMinutes % 60)}`;

    if (startMinutes < minStart) {
      minStart = Math.max(0, Math.floor(startMinutes / 60) * 60);
    }
    if (endMinutes > maxEnd) {
      maxEnd = Math.min(1440, Math.ceil(endMinutes / 60) * 60);
    }

    bucket.push({
      session,
      startMinutes,
      endMinutes,
      displayStartTime,
      displayEndTime,
    });
  }

  const columns: WeekGridDayColumn[] = visibleDates.map((date) => {
    const dow = getDayOfWeekFromYmd(date);
    return {
      date,
      dayOfWeek: dow,
      dayLabel: formatVietnameseDayLabel(dow),
      shortLabel: formatShortWeekdayLabel(dow),
      shortDm: formatShortDm(date),
      isToday: date === todayYmd,
      events: assignOverlapLanes(eventsByDate.get(date) ?? []),
    };
  });

  const hourMarks: number[] = [];
  const firstHour = Math.ceil(minStart / 60) * 60;
  for (let m = firstHour; m <= maxEnd; m += 60) {
    hourMarks.push(m);
  }

  return {
    columns,
    startMinutes: minStart,
    endMinutes: Math.max(minStart + 60, maxEnd),
    hourMarks,
    hasSunday,
    totalActiveSessions,
  };
}

function normalizeTime(raw: string | null | undefined): string {
  if (!raw) return '';
  const match = /^(\d{1,2}):(\d{2})/.exec(raw.trim());
  if (!match) return '';
  return `${pad2(Number(match[1]))}:${match[2]}`;
}

export function normalizeTimetableResponse(data: EiuTimetableData): ClassSession[] {
  const periodMap = new Map<number, EiuPeriodSlot>();
  for (const slot of data.ds_tiet_trong_ngay ?? []) {
    const periodNum = parsePositiveInt(slot.tiet);
    if (periodNum !== null) {
      periodMap.set(periodNum, slot);
    }
  }

  const bySessionId = new Map<string, ClassSession>();

  for (const week of data.ds_tuan_tkb ?? []) {
    for (const raw of week.ds_thoi_khoa_bieu ?? []) {
      const subjectCode = (raw.ma_mon ?? '').trim();
      const subjectName = (raw.ten_mon ?? raw.ten_mon_eg ?? subjectCode).trim();
      const date = resolveTimetableItemDate(
        raw.ngay_hoc,
        week.ngay_bat_dau,
        week.ngay_ket_thuc,
        raw.thu_kieu_so,
      );
      if ((!subjectCode && !subjectName) || !date) {
        continue;
      }

      const startPeriod = parsePositiveInt(raw.tiet_bat_dau) ?? 1;
      const periodCount = parsePositiveInt(raw.so_tiet) ?? 1;
      const endPeriod = startPeriod + periodCount - 1;

      const startTime =
        normalizeTime(raw.gio_bat_dau) ||
        normalizeTime(periodMap.get(startPeriod)?.gio_bat_dau) ||
        fallbackPeriodTime(startPeriod, false);
      const endTime =
        normalizeTime(raw.gio_ket_thuc) ||
        normalizeTime(periodMap.get(endPeriod)?.gio_ket_thuc) ||
        fallbackPeriodTime(endPeriod, true);

      const group = (raw.ma_nhom ?? '').trim();
      const practicalGroup = (raw.ma_to_th ?? '').trim();
      const courseGroupKey = `${String(raw.id_to_hoc ?? subjectCode).trim()}|${group}|${practicalGroup}`;
      const rawId = raw.id_tkb !== undefined && raw.id_tkb !== null ? String(raw.id_tkb).trim() : '';
      // AQTech reuses id_tkb across recurring weekly occurrences; include date and startPeriod to prevent overwriting
      const baseKey = rawId && rawId !== '0' ? `tkb:${rawId}` : `cg:${courseGroupKey}`;
      const sessionId = `${baseKey}|${date}|${startPeriod}`;

      const parsedThu = parsePositiveInt(raw.thu_kieu_so);
      const dayOfWeek =
        parsedThu !== null && parsedThu >= 2 && parsedThu <= 8 ? parsedThu : getDayOfWeekFromYmd(date);

      const rawCredits = parseNullableCredits(raw.so_tin_chi);
      bySessionId.set(sessionId, {
        sessionId,
        courseGroupKey,
        date,
        dayOfWeek,
        subjectCode,
        subjectName,
        group,
        room: (raw.ma_phong ?? '').trim(),
        campus: firstNonEmpty(raw.dia_chi_co_so, raw.ten_dvpc),
        lecturer: (raw.ten_giang_vien ?? '').trim(),
        startPeriod,
        periodCount,
        startTime,
        endTime,
        isMakeup: Boolean(raw.is_day_bu),
        isCancelled: Boolean(raw.is_nghi_day),
        cancelReason: (raw.ly_do_nghi_day ?? '').trim(),
        onlineLink: normalizeOnlineLink(raw.link_hoc_online),
        note: (raw.gc_kqdk ?? '').trim(),
        ...(rawCredits !== null ? { credits: rawCredits } : {}),
      });
    }
  }

  return Array.from(bySessionId.values()).sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    if (a.startPeriod !== b.startPeriod) return a.startPeriod - b.startPeriod;
    if (a.startTime !== b.startTime) return a.startTime.localeCompare(b.startTime);
    return a.subjectCode.localeCompare(b.subjectCode);
  });
}

function semesterBracketsDate(sem: EiuSemesterItem, dateYmd: string): boolean {
  const start = parseEiuDateToYmd(sem.ngay_bat_dau_hk);
  const end = parseEiuDateToYmd(sem.ngay_ket_thuc_hk);
  if (!start || !end) return false;
  return start <= dateYmd && dateYmd <= end;
}

export function selectActiveSemester(
  payload: EiuSemesterData,
  todayYmd: string,
): { hoc_ky: number; ten_hoc_ky: string } | null {
  const list = payload.ds_hoc_ky ?? [];
  if (list.length === 0) {
    if (typeof payload.hoc_ky_theo_ngay_hien_tai === 'number') {
      return {
        hoc_ky: payload.hoc_ky_theo_ngay_hien_tai,
        ten_hoc_ky: `Học kỳ ${payload.hoc_ky_theo_ngay_hien_tai}`,
      };
    }
    return null;
  }

  const portalCurrent = list.find((s) => s.hoc_ky === payload.hoc_ky_theo_ngay_hien_tai);
  if (portalCurrent && semesterBracketsDate(portalCurrent, todayYmd)) {
    return { hoc_ky: portalCurrent.hoc_ky, ten_hoc_ky: portalCurrent.ten_hoc_ky };
  }

  const bracketing = list.find((s) => semesterBracketsDate(s, todayYmd));
  if (bracketing) {
    return { hoc_ky: bracketing.hoc_ky, ten_hoc_ky: bracketing.ten_hoc_ky };
  }

  if (portalCurrent) {
    return { hoc_ky: portalCurrent.hoc_ky, ten_hoc_ky: portalCurrent.ten_hoc_ky };
  }

  return { hoc_ky: list[0].hoc_ky, ten_hoc_ky: list[0].ten_hoc_ky };
}

export function getClassesForDate(sessions: ClassSession[], dateYmd: string): ClassSession[] {
  return sessions.filter((s) => s.date === dateYmd);
}

function norm(val: string | null | undefined): string {
  return (val ?? '').trim();
}

function formatPeriodSpan(session: Pick<ClassSession, 'startPeriod' | 'periodCount'>): string {
  const end = session.startPeriod + session.periodCount - 1;
  return session.periodCount <= 1 ? `Tiết ${session.startPeriod}` : `Tiết ${session.startPeriod}–${end}`;
}

function formatSubjectLabel(session: Pick<ClassSession, 'subjectCode' | 'subjectName'>): string {
  return session.subjectCode ? `${session.subjectName} (${session.subjectCode})` : session.subjectName;
}

function describeRoomCompact(session: Pick<ClassSession, 'room' | 'campus'>): string {
  return norm(session.room) || parseClassLocation(session.room, session.campus).headline;
}

function extractTkbBaseKey(sessionId: string): string {
  if (!sessionId.startsWith('tkb:')) return '';
  const sepIdx = sessionId.indexOf('|');
  return sepIdx > 0 ? sessionId.slice(0, sepIdx) : sessionId;
}

function collectSessionFieldDiffs(
  previous: ClassSession,
  current: ClassSession,
): {
  diffs: TimetableFieldDiff[];
  hasScheduleChange: boolean;
  hasDetailChange: boolean;
} {
  const diffs: TimetableFieldDiff[] = [];
  let hasScheduleChange = false;
  let hasDetailChange = false;

  if (previous.date !== current.date) {
    hasScheduleChange = true;
    diffs.push({
      field: 'date',
      label: 'Ngày',
      before: `${formatVietnameseDayLabel(previous.dayOfWeek)}, ${formatShortDm(previous.date)}`,
      after: `${formatVietnameseDayLabel(current.dayOfWeek)}, ${formatShortDm(current.date)}`,
    });
  }

  if (previous.startTime !== current.startTime || previous.endTime !== current.endTime) {
    hasScheduleChange = true;
    diffs.push({
      field: 'time',
      label: 'Giờ học',
      before: `${previous.startTime}–${previous.endTime}`,
      after: `${current.startTime}–${current.endTime}`,
    });
  }

  if (previous.startPeriod !== current.startPeriod || previous.periodCount !== current.periodCount) {
    hasScheduleChange = true;
    diffs.push({
      field: 'period',
      label: 'Tiết học',
      before: formatPeriodSpan(previous),
      after: formatPeriodSpan(current),
    });
  }

  const prevRoom = norm(previous.room);
  const currRoom = norm(current.room);
  if (prevRoom !== currRoom) {
    hasScheduleChange = true;
    diffs.push({
      field: 'room',
      label: 'Phòng',
      before: prevRoom || 'Chưa xếp',
      after: currRoom || 'Chưa xếp',
    });
  }

  const prevCampus = norm(previous.campus);
  const currCampus = norm(current.campus);
  if (prevCampus !== currCampus) {
    hasScheduleChange = true;
    diffs.push({
      field: 'campus',
      label: 'Cơ sở',
      before: prevCampus || 'Chưa rõ',
      after: currCampus || 'Chưa rõ',
    });
  }

  const prevLecturer = norm(previous.lecturer);
  const currLecturer = norm(current.lecturer);
  if (prevLecturer !== currLecturer) {
    hasDetailChange = true;
    diffs.push({
      field: 'lecturer',
      label: 'Giảng viên',
      before: prevLecturer || 'Đang cập nhật',
      after: currLecturer || 'Đang cập nhật',
    });
  }

  const prevNote = norm(previous.note);
  const currNote = norm(current.note);
  if (prevNote !== currNote) {
    hasDetailChange = true;
    diffs.push({
      field: 'note',
      label: 'Ghi chú',
      before: prevNote || 'Không có',
      after: currNote || 'Không có',
    });
  }

  const prevLink = norm(previous.onlineLink);
  const currLink = norm(current.onlineLink);
  if (prevLink !== currLink) {
    hasDetailChange = true;
    diffs.push({
      field: 'onlineLink',
      label: 'Link học',
      before: prevLink ? 'Link cũ' : 'Chưa có',
      after: currLink ? (prevLink ? 'Đã cập nhật link mới' : 'Đã thêm link mới') : 'Đã gỡ link',
    });
  }

  return { diffs, hasScheduleChange, hasDetailChange };
}

function buildChangeNotification(
  type: TimetableChange['type'],
  session: ClassSession,
  previous?: ClassSession,
  diffs: TimetableFieldDiff[] = [],
): TimetableChange {
  const label = formatSubjectLabel(session);
  const dateDm = formatShortDm(session.date);
  const timeRange = `${session.startTime}–${session.endTime}`;
  const roomText = parseClassLocation(session.room, session.campus).headline;

  if (type === 'makeup_added') {
    return {
      type,
      session,
      previous,
      diffs,
      title: `Lịch dạy bù mới (${dateDm})`,
      body: `${label} · ${timeRange} · ${roomText}`,
    };
  }
  if (type === 'session_added') {
    return {
      type,
      session,
      previous,
      diffs,
      title: `Buổi học mới (${dateDm})`,
      body: `${label} · ${timeRange} · ${roomText}`,
    };
  }
  if (type === 'session_removed') {
    return {
      type,
      session,
      previous,
      diffs,
      title: `Đã gỡ buổi học (${dateDm})`,
      body: `${label} · ${timeRange} · ${roomText}`,
    };
  }
  if (type === 'cancelled') {
    const cleanReason = norm(session.cancelReason);
    const reason = cleanReason ? ` · Lý do: ${cleanReason}` : '';
    return {
      type,
      session,
      previous,
      diffs,
      title: `Báo nghỉ học (${dateDm})`,
      body: `${label} · ${timeRange}${reason}`,
    };
  }
  if (type === 'uncancelled') {
    return {
      type,
      session,
      previous,
      diffs,
      title: `Học lại bình thường (${dateDm})`,
      body: `${label} · ${timeRange} · ${roomText}`,
    };
  }
  if (type === 'rescheduled') {
    const summary = diffs.map((d) => `${d.label}: ${d.before} → ${d.after}`).join(' · ');
    return {
      type,
      session,
      previous,
      diffs,
      title: `Dời ngày học (${dateDm})`,
      body: `${label} · ${summary}`,
    };
  }
  if (type === 'details_changed') {
    const summary = diffs.map((d) => `${d.label}: ${d.after}`).join(' · ');
    return {
      type,
      session,
      previous,
      diffs,
      title: `Cập nhật chi tiết (${dateDm})`,
      body: `${label} · ${summary}`,
    };
  }

  const summary = diffs.map((d) => `${d.label}: ${d.before} → ${d.after}`).join(' · ');
  return {
    type,
    session,
    previous,
    diffs,
    title: `Đổi lịch học (${dateDm})`,
    body: `${label} · ${summary}`,
  };
}

/**
 * Compares previous cached sessions against freshly fetched sessions from today onwards.
 * Initial sync (previous === null) returns no alerts to avoid flooding the user.
 */
export function diffTimetableChanges(
  previous: ClassSession[] | null,
  next: ClassSession[],
  todayYmd: string,
): TimetableChange[] {
  if (previous === null) {
    return [];
  }

  const prevUpcoming = previous.filter((s) => s.date >= todayYmd);
  const nextUpcoming = next.filter((s) => s.date >= todayYmd);

  const prevById = new Map<string, ClassSession>();
  for (const s of prevUpcoming) prevById.set(s.sessionId, s);

  const matchedPrevIds = new Set<string>();
  const matchedNextIds = new Set<string>();
  const changes: TimetableChange[] = [];

  const evaluatePair = (prev: ClassSession, curr: ClassSession): void => {
    const { diffs, hasScheduleChange, hasDetailChange } = collectSessionFieldDiffs(prev, curr);

    if (!prev.isCancelled && curr.isCancelled) {
      const reason = norm(curr.cancelReason);
      const statusDiff: TimetableFieldDiff = {
        field: 'status',
        label: 'Trạng thái',
        before: 'Học bình thường',
        after: reason ? `Nghỉ học (${reason})` : 'Nghỉ học',
      };
      changes.push(buildChangeNotification('cancelled', curr, prev, [statusDiff, ...diffs]));
      return;
    }

    if (prev.isCancelled && !curr.isCancelled) {
      const statusDiff: TimetableFieldDiff = {
        field: 'status',
        label: 'Trạng thái',
        before: 'Nghỉ học',
        after: 'Học lại bình thường',
      };
      changes.push(buildChangeNotification('uncancelled', curr, prev, [statusDiff, ...diffs]));
      return;
    }

    if (!prev.isMakeup && curr.isMakeup && !curr.isCancelled) {
      const statusDiff: TimetableFieldDiff = {
        field: 'status',
        label: 'Trạng thái',
        before: 'Lịch thường',
        after: 'Dạy bù',
      };
      changes.push(buildChangeNotification('makeup_added', curr, prev, [statusDiff, ...diffs]));
      return;
    }

    if (curr.isCancelled) {
      return;
    }

    if (prev.date !== curr.date) {
      changes.push(buildChangeNotification('rescheduled', curr, prev, diffs));
      return;
    }

    if (hasScheduleChange) {
      changes.push(buildChangeNotification('room_or_time_changed', curr, prev, diffs));
      return;
    }

    if (hasDetailChange) {
      changes.push(buildChangeNotification('details_changed', curr, prev, diffs));
    }
  };

  // Pass 1: exact sessionId match
  for (const curr of nextUpcoming) {
    const prev = prevById.get(curr.sessionId);
    if (prev) {
      matchedPrevIds.add(prev.sessionId);
      matchedNextIds.add(curr.sessionId);
      evaluatePair(prev, curr);
    }
  }

  // Pass 2: same-day 1-to-1 courseGroupKey fallback (catches period shifts without id_tkb)
  const pairOneToOne = (
    keyFn: (s: ClassSession) => string,
    filterFn: (s: ClassSession) => boolean,
    skipPair?: (prev: ClassSession, curr: ClassSession) => boolean,
  ): void => {
    const prevBuckets = new Map<string, ClassSession[]>();
    for (const prev of prevUpcoming) {
      if (matchedPrevIds.has(prev.sessionId) || !filterFn(prev)) continue;
      const key = keyFn(prev);
      if (!key) continue;
      const arr = prevBuckets.get(key) ?? [];
      arr.push(prev);
      prevBuckets.set(key, arr);
    }

    const nextBuckets = new Map<string, ClassSession[]>();
    for (const curr of nextUpcoming) {
      if (matchedNextIds.has(curr.sessionId) || !filterFn(curr)) continue;
      const key = keyFn(curr);
      if (!key) continue;
      const arr = nextBuckets.get(key) ?? [];
      arr.push(curr);
      nextBuckets.set(key, arr);
    }

    for (const [key, nextList] of nextBuckets) {
      const prevList = prevBuckets.get(key);
      if (!prevList || prevList.length !== 1 || nextList.length !== 1) continue;
      const prev = prevList[0];
      const curr = nextList[0];
      if (skipPair && skipPair(prev, curr)) continue;
      matchedPrevIds.add(prev.sessionId);
      matchedNextIds.add(curr.sessionId);
      evaluatePair(prev, curr);
    }
  };

  pairOneToOne(
    (s) => `${s.courseGroupKey}::${s.date}`,
    () => true,
  );

  // Pass 3: cross-day reschedules within the same ISO week (never match cancelled sessions or regular->makeup)
  pairOneToOne(
    (s) => {
      const base = extractTkbBaseKey(s.sessionId);
      return base ? `${base}::${getWeekDatesFromYmd(s.date)[0]}` : '';
    },
    (s) => !s.isCancelled,
    (prev, curr) => !prev.isMakeup && curr.isMakeup,
  );

  pairOneToOne(
    (s) => `${s.courseGroupKey}::${getWeekDatesFromYmd(s.date)[0]}`,
    (s) => !s.isCancelled,
    (prev, curr) => !prev.isMakeup && curr.isMakeup,
  );

  // Pass 4: remaining unmatched active sessions in next -> makeup_added or session_added
  for (const curr of nextUpcoming) {
    if (matchedNextIds.has(curr.sessionId) || curr.isCancelled) continue;
    const addDiffs: TimetableFieldDiff[] = [
      {
        field: 'status',
        label: 'Trạng thái',
        before: 'Chưa có lịch',
        after: curr.isMakeup ? 'Lịch dạy bù mới' : 'Buổi học mới',
      },
      {
        field: 'time',
        label: 'Giờ học',
        before: '—',
        after: `${curr.startTime}–${curr.endTime} (${formatPeriodSpan(curr)})`,
      },
      {
        field: 'room',
        label: 'Phòng',
        before: '—',
        after: describeRoomCompact(curr),
      },
    ];
    changes.push(
      buildChangeNotification(curr.isMakeup ? 'makeup_added' : 'session_added', curr, undefined, addDiffs),
    );
  }

  // Pass 5: remaining unmatched active sessions in previous -> session_removed
  for (const prev of prevUpcoming) {
    if (matchedPrevIds.has(prev.sessionId) || prev.isCancelled) continue;
    const removeDiffs: TimetableFieldDiff[] = [
      {
        field: 'status',
        label: 'Trạng thái',
        before: 'Đã xếp lịch',
        after: 'Đã gỡ khỏi TKB',
      },
      {
        field: 'time',
        label: 'Giờ học',
        before: `${prev.startTime}–${prev.endTime}`,
        after: '—',
      },
      {
        field: 'room',
        label: 'Phòng',
        before: describeRoomCompact(prev),
        after: '—',
      },
    ];
    changes.push(buildChangeNotification('session_removed', prev, prev, removeDiffs));
  }

  return changes;
}

export function buildChangeFingerprint(change: TimetableChange): string {
  const diffSig = (change.diffs ?? [])
    .map((d) => `${d.field}:${d.before}=>${d.after}`)
    .join(';');
  return `${change.session.sessionId}|${change.type}|${diffSig}`;
}

export function mergeChangeHistory(
  existing: StoredTimetableChange[],
  incoming: TimetableChange[],
  detectedAtIso: string,
  maxItems: number = 50,
): { merged: StoredTimetableChange[]; added: StoredTimetableChange[] } {
  if (incoming.length === 0) {
    return { merged: existing.slice(0, maxItems), added: [] };
  }
  const seen = new Set(existing.map((item) => item.fingerprint));
  const added: StoredTimetableChange[] = [];

  for (let i = 0; i < incoming.length; i++) {
    const ch = incoming[i];
    const fingerprint = buildChangeFingerprint(ch);
    if (seen.has(fingerprint)) continue;
    seen.add(fingerprint);
    added.push({
      id: `${detectedAtIso}-${i}-${ch.session.sessionId}`,
      fingerprint,
      sessionId: ch.session.sessionId,
      detectedAt: detectedAtIso,
      read: false,
      type: ch.type,
      title: ch.title,
      body: ch.body,
      subjectCode: ch.session.subjectCode,
      subjectName: ch.session.subjectName,
      date: ch.session.date,
      diffs: ch.diffs ?? [],
    });
  }

  if (added.length === 0) {
    return { merged: existing.slice(0, maxItems), added: [] };
  }

  const merged = [...added, ...existing].slice(0, maxItems);
  return { merged, added };
}

export function summarizeChangeAlerts(
  changes: TimetableChange[],
): Array<{ title: string; body: string }> {
  if (changes.length === 0) return [];
  if (changes.length <= 3) {
    return changes.map((c) => ({ title: c.title, body: c.body }));
  }
  const preview = changes
    .slice(0, 2)
    .map((c) => `${c.session.subjectCode || c.session.subjectName} (${formatShortDm(c.session.date)})`)
    .join(', ');
  const more = changes.length - 2;
  return [
    {
      title: `Phát hiện ${changes.length} thay đổi lịch học`,
      body: `${preview} (+${more} thay đổi khác). Mở app để xem chi tiết Trước → Sau.`,
    },
  ];
}

export function groupSessionsByWeekDates(
  sessions: ClassSession[],
  weekDates: string[],
): WeekDayGroup[] {
  const byDate = new Map<string, ClassSession[]>();
  for (const s of sessions) {
    const arr = byDate.get(s.date) ?? [];
    arr.push(s);
    byDate.set(s.date, arr);
  }
  return weekDates.map((date) => {
    const dayOfWeek = getDayOfWeekFromYmd(date);
    const list = (byDate.get(date) ?? []).slice().sort((a, b) => {
      if (a.startPeriod !== b.startPeriod) return a.startPeriod - b.startPeriod;
      if (a.startTime !== b.startTime) return a.startTime.localeCompare(b.startTime);
      return a.subjectCode.localeCompare(b.subjectCode);
    });
    return {
      date,
      dayOfWeek,
      dayLabel: formatVietnameseDayLabel(dayOfWeek),
      shortDm: formatShortDm(date),
      sessions: list,
    };
  });
}

/**
 * Generates local morning summary notification plans ONLY for upcoming days
 * that have at least one active (non-cancelled) class.
 */
export function buildMorningSummaries(
  sessions: ClassSession[],
  now: Date,
  hour: number,
  minute: number,
  maxDays: number = 28,
): MorningSummaryPlan[] {
  const byDate = new Map<string, ClassSession[]>();
  for (const s of sessions) {
    if (s.isCancelled) continue;
    const list = byDate.get(s.date) ?? [];
    list.push(s);
    byDate.set(s.date, list);
  }

  const dates = Array.from(byDate.keys()).sort((a, b) => a.localeCompare(b));
  const plans: MorningSummaryPlan[] = [];

  for (const dateYmd of dates) {
    if (plans.length >= maxDays) break;
    const [y, m, d] = dateYmd.split('-').map(Number);
    const triggerDate = new Date(y, m - 1, d, hour, minute, 0, 0);
    if (triggerDate.getTime() <= now.getTime()) continue;

    const list = (byDate.get(dateYmd) ?? []).sort((a, b) => a.startPeriod - b.startPeriod);
    if (list.length === 0) continue;

    const first = list[0];
    const hasMakeup = list.some((item) => item.isMakeup);
    const makeupTag = hasMakeup ? ' (có dạy bù)' : '';
    const firstLabel = first.subjectCode || first.subjectName;
    const firstRoom = ` • ${parseClassLocation(first.room, first.campus).headline}`;
    const preview = list
      .slice(0, 2)
      .map((s) => `${s.startTime} ${s.subjectCode || s.subjectName}${s.isMakeup ? ' [Dạy bù]' : ''}`)
      .join(' | ');
    const more = list.length > 2 ? ` (+${list.length - 2} môn)` : '';

    plans.push({
      date: dateYmd,
      triggerDate,
      title: `Hôm nay có ${list.length} môn học${makeupTag}`,
      body:
        list.length === 1
          ? `${first.startTime}–${first.endTime} · ${firstLabel}${first.isMakeup ? ' [Dạy bù]' : ''}${firstRoom}`
          : `${preview}${more}${firstRoom}`,
    });
  }

  return plans;
}

function firstNonEmpty(...values: Array<string | number | null | undefined>): string {
  for (const val of values) {
    if (val === null || val === undefined) continue;
    const trimmed = String(val).trim();
    if (trimmed !== '') return trimmed;
  }
  return '';
}

export function parseAuthSessionFromLoginPayload(
  payload: EiuLoginResponse,
  authMethod: AuthMethod,
  fallbackId: string,
  fallbackRefreshToken = '',
): AuthSession {
  const accessToken = firstNonEmpty(payload.access_token);
  if (!accessToken) {
    throw new Error(
      payload.error_description || payload.message || 'Phản hồi đăng nhập không có access_token.',
    );
  }
  const studentId = firstNonEmpty(payload.userName, payload.principal, fallbackId);
  const studentName = firstNonEmpty(payload.name, payload.FullName, studentId);
  // main.js signIn never maps IDDVPC to the idpc header; browser sends "0"
  const idpc = firstNonEmpty(payload.idpc, '0');
  const refreshToken = firstNonEmpty(payload.refresh_token, fallbackRefreshToken);

  return {
    accessToken,
    refreshToken,
    idpc,
    studentId,
    studentName,
    authMethod,
    authSchemaVersion: AUTH_SESSION_SCHEMA_VERSION,
  };
}

export function resolveEffectiveIdpc(
  session: Pick<AuthSession, 'idpc' | 'authSchemaVersion'>,
): string {
  return session.authSchemaVersion === AUTH_SESSION_SCHEMA_VERSION ? session.idpc || '0' : '0';
}

export function assertValidEiuEnvelope<T>(
  envelope: EiuApiEnvelope<T>,
  fallbackMessage: string,
): T {
  if (
    envelope.result === false ||
    (typeof envelope.code === 'number' && envelope.code !== 200) ||
    envelope.data === undefined ||
    envelope.data === null
  ) {
    throw new Error(firstNonEmpty(envelope.message, envelope.error) || fallbackMessage);
  }
  return envelope.data;
}

export function formatNetworkFetchError(err: unknown): string {
  const detail = err instanceof Error && err.message ? err.message : 'Network error';
  return `Không thể kết nối tới cổng EIU (aao.eiu.edu.vn). Vui lòng kiểm tra kết nối Wi-Fi/4G hoặc trạng thái máy chủ trường. (${detail})`;
}
