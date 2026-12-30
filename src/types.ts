export interface EiuLoginResponse {
  access_token?: string;
  refresh_token?: string;
  idpc?: string | number | null;
  IDDVPC?: string | number | null;
  userName?: string;
  name?: string;
  FullName?: string | null;
  id?: string | number;
  principal?: string;
  roles?: string;
  error?: string;
  error_description?: string;
  message?: string;
}

export interface EiuSemesterItem {
  hoc_ky: number;
  ten_hoc_ky: string;
  ngay_bat_dau_hk?: string | null;
  ngay_ket_thuc_hk?: string | null;
  is_cvht?: boolean;
  hiendiensv?: number;
}

export interface EiuSemesterData {
  total_items?: number;
  total_pages?: number;
  hoc_ky?: number | null;
  hoc_ky_theo_ngay_hien_tai?: number | null;
  ds_hoc_ky?: EiuSemesterItem[];
}

export interface EiuApiEnvelope<T> {
  result?: boolean;
  code?: number;
  message?: string;
  error?: string;
  data?: T;
}

export interface EiuPeriodSlot {
  tiet: number | string;
  gio_bat_dau: string;
  gio_ket_thuc: string;
  phut_bat_dau?: number;
  phut_ket_thuc?: number;
  so_phut?: number;
}

export interface EiuRawTimetableItem {
  id_tkb?: string | number | null;
  id_to_hoc?: string | number | null;
  ma_mon?: string | null;
  ten_mon?: string | null;
  ten_mon_eg?: string | null;
  so_tin_chi?: string | number | null;
  ma_nhom?: string | null;
  ma_to_th?: string | null;
  ma_phong?: string | null;
  dia_chi_co_so?: string | null;
  ten_dvpc?: string | null;
  gc_kqdk?: string | null;
  ten_giang_vien?: string | null;
  ngay_hoc?: string | null;
  thu_kieu_so?: number | string | null;
  tiet_bat_dau?: number | string | null;
  so_tiet?: number | string | null;
  gio_bat_dau?: string | null;
  gio_ket_thuc?: string | null;
  is_day_bu?: boolean | null;
  is_nghi_day?: boolean | null;
  ly_do_nghi_day?: string | null;
  link_hoc_online?: string | null;
}

export interface EiuWeekItem {
  tuan_hoc_ky?: number;
  tuan_tuyet_doi?: number;
  thong_tin_tuan?: string;
  ngay_bat_dau?: string;
  ngay_ket_thuc?: string;
  ds_thoi_khoa_bieu?: EiuRawTimetableItem[];
}

export interface EiuTimetableData {
  ds_tiet_trong_ngay?: EiuPeriodSlot[];
  ds_tuan_tkb?: EiuWeekItem[];
  thong_bao?: string | null;
}

export interface ClassSession {
  sessionId: string;
  courseGroupKey: string;
  date: string;
  dayOfWeek: number;
  subjectCode: string;
  subjectName: string;
  group: string;
  room: string;
  campus: string;
  lecturer: string;
  startPeriod: number;
  periodCount: number;
  startTime: string;
  endTime: string;
  isMakeup: boolean;
  isCancelled: boolean;
  cancelReason: string;
  onlineLink: string;
  note?: string;
  credits?: number | null;
}

export interface ParsedClassLocation {
  isOnline: boolean;
  headline: string;
  subline: string;
  building: string;
  floor: string;
  roomName: string;
  roomType: string;
}

export type TimetableChangeType =
  | 'makeup_added'
  | 'cancelled'
  | 'uncancelled'
  | 'rescheduled'
  | 'room_or_time_changed'
  | 'details_changed'
  | 'session_added'
  | 'session_removed';

export type TimetableDiffField =
  | 'date'
  | 'time'
  | 'period'
  | 'room'
  | 'campus'
  | 'status'
  | 'lecturer'
  | 'note'
  | 'onlineLink'
  | 'grade10'
  | 'grade4'
  | 'letterGrade'
  | 'result'
  | 'examScore'
  | 'componentScore';

export type GradeNotificationMode = 'all' | 'final_only' | 'off';

export type GradeChangeType =
  | 'grade_posted'
  | 'grade_updated'
  | 'component_updated';

export type ChangeCategory = 'timetable' | 'grade';

export interface TimetableFieldDiff {
  field: TimetableDiffField;
  label: string;
  before: string;
  after: string;
}

export interface TimetableChange {
  type: TimetableChangeType;
  session: ClassSession;
  previous?: ClassSession;
  title: string;
  body: string;
  diffs?: TimetableFieldDiff[];
}

export interface StoredTimetableChange {
  id: string;
  fingerprint: string;
  sessionId: string;
  detectedAt: string;
  read: boolean;
  type: TimetableChangeType | GradeChangeType;
  category?: ChangeCategory;
  semesterCode?: string;
  semesterName?: string;
  courseKey?: string;
  title: string;
  body: string;
  subjectCode: string;
  subjectName: string;
  date: string;
  diffs: TimetableFieldDiff[];
}

export interface ChangeHistoryRecord {
  studentId: string;
  items: StoredTimetableChange[];
}

export type ThemePreference = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

export interface WeekDayGroup {
  date: string;
  dayOfWeek: number;
  dayLabel: string;
  shortDm: string;
  sessions: ClassSession[];
}

export interface WeekGridEvent {
  session: ClassSession;
  startMinutes: number;
  endMinutes: number;
  displayStartTime: string;
  displayEndTime: string;
  laneIndex: number;
  laneCount: number;
}

export interface WeekGridDayColumn {
  date: string;
  dayOfWeek: number;
  dayLabel: string;
  shortLabel: string;
  shortDm: string;
  isToday: boolean;
  events: WeekGridEvent[];
}

export interface WeekGridLayout {
  columns: WeekGridDayColumn[];
  startMinutes: number;
  endMinutes: number;
  hourMarks: number[];
  hasSunday: boolean;
  totalActiveSessions: number;
}

export interface MorningSummaryPlan {
  date: string;
  triggerDate: Date;
  title: string;
  body: string;
}

export type AuthMethod = 'password' | 'google';

export interface AuthSession {
  accessToken: string;
  refreshToken: string;
  idpc: string;
  studentId: string;
  studentName: string;
  authMethod: AuthMethod;
  authSchemaVersion?: number;
}

export interface SavedCredentials {
  username: string;
  password: string;
}

export interface CachedTimetable {
  studentId: string;
  semesterCode: number;
  semesterName: string;
  semesterStartYmd?: string;
  semesterEndYmd?: string;
  sessions: ClassSession[];
  lastSyncedAt: string;
  schemaVersion?: number;
}

export interface MorningTimeConfig {
  hour: number;
  minute: number;
}
