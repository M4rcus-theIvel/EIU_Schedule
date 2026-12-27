import { encodeBytesBase64 } from './secureChunking.ts';
import type {
  ClassSession,
  EiuPeriodSlot,
  EiuSemesterData,
  EiuSemesterItem,
  EiuTimetableData,
  MorningSummaryPlan,
  TimetableChange,
} from './types.ts';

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

export function parseEiuDateToYmd(rawDate: string | null | undefined): string {
  if (!rawDate) return '';
  const s = rawDate.trim();
  if (!s) return '';

  const dmyMatch = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s);
  if (dmyMatch) {
    return `${dmyMatch[3]}-${pad2(Number(dmyMatch[2]))}-${pad2(Number(dmyMatch[1]))}`;
  }

  if (/(Z|[+-]\d{2}:?\d{2})$/i.test(s)) {
    const parsed = new Date(s);
    if (!Number.isNaN(parsed.getTime())) {
      return formatDateInHoChiMinh(parsed);
    }
  }

  const ymdMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (ymdMatch) {
    return `${ymdMatch[1]}-${ymdMatch[2]}-${ymdMatch[3]}`;
  }

  const fallback = new Date(s);
  if (!Number.isNaN(fallback.getTime())) {
    return formatDateInHoChiMinh(fallback);
  }
  return '';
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

function normalizeTime(raw: string | null | undefined): string {
  if (!raw) return '';
  const match = /^(\d{1,2}):(\d{2})/.exec(raw.trim());
  if (!match) return '';
  return `${pad2(Number(match[1]))}:${match[2]}`;
}

export function normalizeTimetableResponse(data: EiuTimetableData): ClassSession[] {
  const periodMap = new Map<number, EiuPeriodSlot>();
  for (const slot of data.ds_tiet_trong_ngay ?? []) {
    if (typeof slot.tiet === 'number') {
      periodMap.set(slot.tiet, slot);
    }
  }

  const bySessionId = new Map<string, ClassSession>();

  for (const week of data.ds_tuan_tkb ?? []) {
    for (const raw of week.ds_thoi_khoa_bieu ?? []) {
      const subjectCode = (raw.ma_mon ?? '').trim();
      const subjectName = (raw.ten_mon ?? raw.ten_mon_eg ?? subjectCode).trim();
      const date = parseEiuDateToYmd(raw.ngay_hoc);
      if ((!subjectCode && !subjectName) || !date) {
        continue;
      }

      const startPeriod = typeof raw.tiet_bat_dau === 'number' && raw.tiet_bat_dau > 0 ? raw.tiet_bat_dau : 1;
      const periodCount = typeof raw.so_tiet === 'number' && raw.so_tiet > 0 ? raw.so_tiet : 1;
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
      const sessionId = rawId && rawId !== '0' ? rawId : `${courseGroupKey}|${date}|${startPeriod}`;

      const dayOfWeek =
        typeof raw.thu_kieu_so === 'number' && raw.thu_kieu_so >= 2 && raw.thu_kieu_so <= 8
          ? raw.thu_kieu_so
          : getDayOfWeekFromYmd(date);

      bySessionId.set(sessionId, {
        sessionId,
        courseGroupKey,
        date,
        dayOfWeek,
        subjectCode,
        subjectName,
        group,
        room: (raw.ma_phong ?? '').trim(),
        campus: (raw.dia_chi_co_so ?? '').trim(),
        lecturer: (raw.ten_giang_vien ?? '').trim(),
        startPeriod,
        periodCount,
        startTime,
        endTime,
        isMakeup: Boolean(raw.is_day_bu),
        isCancelled: Boolean(raw.is_nghi_day),
        cancelReason: (raw.ly_do_nghi_day ?? '').trim(),
        onlineLink: (raw.link_hoc_online ?? '').trim(),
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

function buildChangeNotification(
  type: TimetableChange['type'],
  session: ClassSession,
  previous?: ClassSession,
): TimetableChange {
  const label = session.subjectCode ? `${session.subjectName} (${session.subjectCode})` : session.subjectName;
  const dateDm = formatShortDm(session.date);
  const timeRange = `${session.startTime}–${session.endTime}`;
  const roomText = session.room ? `Phòng ${session.room}` : 'Chưa có phòng';

  if (type === 'makeup_added') {
    return {
      type,
      session,
      previous,
      title: `🟣 Lịch dạy bù mới (${dateDm})`,
      body: `${label} • ${timeRange} • ${roomText}`,
    };
  }
  if (type === 'cancelled') {
    const reason = session.cancelReason ? ` • Lý do: ${session.cancelReason}` : '';
    return {
      type,
      session,
      previous,
      title: `🔴 Báo nghỉ học (${dateDm})`,
      body: `${label} • ${timeRange}${reason}`,
    };
  }
  if (type === 'uncancelled') {
    return {
      type,
      session,
      previous,
      title: `🟢 Học lại bình thường (${dateDm})`,
      body: `${label} • ${timeRange} • ${roomText}`,
    };
  }

  const changes: string[] = [];
  if (previous && previous.date !== session.date) {
    changes.push(`Ngày ${formatShortDm(previous.date)} → ${dateDm}`);
  }
  if (previous && (previous.startTime !== session.startTime || previous.endTime !== session.endTime)) {
    changes.push(`Giờ ${previous.startTime}–${previous.endTime} → ${timeRange}`);
  }
  if (previous && previous.room !== session.room) {
    changes.push(`Phòng ${previous.room || '—'} → ${session.room || '—'}`);
  }
  return {
    type,
    session,
    previous,
    title: `🔄 Đổi lịch học (${dateDm})`,
    body: `${label} • ${changes.join(', ')}`,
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
  const unmatchedNext: ClassSession[] = [];
  const changes: TimetableChange[] = [];

  const evaluatePair = (prev: ClassSession, curr: ClassSession): void => {
    if (!prev.isCancelled && curr.isCancelled) {
      changes.push(buildChangeNotification('cancelled', curr, prev));
      return;
    }
    if (prev.isCancelled && !curr.isCancelled) {
      changes.push(buildChangeNotification('uncancelled', curr, prev));
      return;
    }
    if (!prev.isMakeup && curr.isMakeup && !curr.isCancelled) {
      changes.push(buildChangeNotification('makeup_added', curr, prev));
      return;
    }
    if (
      !curr.isCancelled &&
      (prev.room !== curr.room ||
        prev.date !== curr.date ||
        prev.startTime !== curr.startTime ||
        prev.endTime !== curr.endTime)
    ) {
      changes.push(buildChangeNotification('room_or_time_changed', curr, prev));
    }
  };

  for (const curr of nextUpcoming) {
    const prev = prevById.get(curr.sessionId);
    if (prev) {
      matchedPrevIds.add(prev.sessionId);
      evaluatePair(prev, curr);
    } else {
      unmatchedNext.push(curr);
    }
  }

  // Secondary match: catch same-day period moves when EIU omits id_tkb
  const unmatchedPrevByCourseDay = new Map<string, ClassSession[]>();
  for (const prev of prevUpcoming) {
    if (matchedPrevIds.has(prev.sessionId)) continue;
    const key = `${prev.courseGroupKey}::${prev.date}`;
    const arr = unmatchedPrevByCourseDay.get(key) ?? [];
    arr.push(prev);
    unmatchedPrevByCourseDay.set(key, arr);
  }

  const unmatchedNextByCourseDay = new Map<string, ClassSession[]>();
  for (const curr of unmatchedNext) {
    const key = `${curr.courseGroupKey}::${curr.date}`;
    const arr = unmatchedNextByCourseDay.get(key) ?? [];
    arr.push(curr);
    unmatchedNextByCourseDay.set(key, arr);
  }

  for (const curr of unmatchedNext) {
    const key = `${curr.courseGroupKey}::${curr.date}`;
    const prevList = unmatchedPrevByCourseDay.get(key) ?? [];
    const nextList = unmatchedNextByCourseDay.get(key) ?? [];
    if (prevList.length === 1 && nextList.length === 1) {
      evaluatePair(prevList[0], curr);
      continue;
    }
    if (curr.isMakeup && !curr.isCancelled) {
      changes.push(buildChangeNotification('makeup_added', curr));
    }
  }

  return changes;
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
    const firstRoom = first.room ? ` • Phòng ${first.room}` : '';
    const preview = list
      .slice(0, 2)
      .map((s) => `${s.startTime} ${s.subjectCode || s.subjectName}${s.isMakeup ? ' [Dạy bù]' : ''}`)
      .join(' | ');
    const more = list.length > 2 ? ` (+${list.length - 2} môn)` : '';

    plans.push({
      date: dateYmd,
      triggerDate,
      title: `📅 Hôm nay có ${list.length} môn học${makeupTag}`,
      body:
        list.length === 1
          ? `${first.startTime}–${first.endTime} • ${firstLabel}${first.isMakeup ? ' [Dạy bù]' : ''}${firstRoom}`
          : `${preview}${more}${firstRoom}`,
    });
  }

  return plans;
}
