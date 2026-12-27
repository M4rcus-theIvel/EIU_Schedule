export interface EiuLoginResponse {
  access_token?: string;
  refresh_token?: string;
  idpc?: string | number | null;
  userName?: string;
  name?: string;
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
  tiet: number;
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
  ten_giang_vien?: string | null;
  ngay_hoc?: string | null;
  thu_kieu_so?: number | null;
  tiet_bat_dau?: number | null;
  so_tiet?: number | null;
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
}

export type TimetableChangeType =
  | 'makeup_added'
  | 'cancelled'
  | 'uncancelled'
  | 'room_or_time_changed';

export interface TimetableChange {
  type: TimetableChangeType;
  session: ClassSession;
  previous?: ClassSession;
  title: string;
  body: string;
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
}

export interface SavedCredentials {
  username: string;
  password: string;
}

export interface CachedTimetable {
  studentId: string;
  semesterCode: number;
  semesterName: string;
  sessions: ClassSession[];
  lastSyncedAt: string;
}

export interface MorningTimeConfig {
  hour: number;
  minute: number;
}
