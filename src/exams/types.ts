import type { EiuSemesterItem } from '../types.ts';

export interface EiuRawExamItem {
  id_to_thi?: string | number | null;
  ma_mon?: string | null;
  ten_mon?: string | null;
  ten_mon_eg?: string | null;
  so_tin_chi?: string | number | null;
  ky_thi?: string | null;
  dot_thi?: string | number | null;
  ngay_thi?: string | null;
  gio_bat_dau?: string | null;
  so_phut?: string | number | null;
  tiet_bat_dau?: string | number | null;
  so_tiet?: string | number | null;
  ma_phong?: string | null;
  dia_diem_thi?: string | null;
  ma_co_so?: string | null;
  hinh_thuc_thi?: string | null;
  so_bao_danh?: string | number | null;
  ghep_thi?: string | null;
  nhom_thi?: string | null;
  to_thi?: string | null;
  ky_hieu_ghep?: string | null;
  si_so?: string | number | null;
  ghi_chu_du_thi?: string | null;
  ghi_chu_sv?: string | null;
  cam_thi?: string | null;
}

export interface EiuExamScheduleResponseData {
  ds_lich_thi?: EiuRawExamItem[];
  ds_lich_hoan_thi?: EiuRawExamItem[];
  title_lich_hoan_thi?: string | null;
  thong_bao_no_hoc_phi?: string | null;
  is_DHMO?: boolean;
}

export type ExamKind = 'midterm' | 'final';
export type ExamTemporalStatus = 'upcoming' | 'today' | 'in_progress' | 'completed';

export interface NormalizedExamItem {
  examId: string;
  semesterCode: number;
  code: string;
  name: string;
  credits: number | null;
  kind: ExamKind;
  stageLabel: string;
  roundLabel: string;
  dateYmd: string;
  displayDate: string;
  startTime: string;
  endTime: string;
  durationMinutes: number | null;
  startPeriod: number | null;
  periodCount: number | null;
  startEpochMs: number | null;
  endEpochMs: number | null;
  room: string;
  campus: string;
  format: string;
  candidateNumber: string;
  examGroup: string;
  teamCode: string;
  classCode: string;
  notes: string;
  banNotice: string;
  isPostponed: boolean;
}

export interface SemesterExamRecord {
  semesterCode: number;
  semesterName: string;
  items: NormalizedExamItem[];
  tuitionNotice: string;
  generalNotice: string;
  postponedTitle: string;
  fetchedAt: string;
}

export interface CachedExamSchedule {
  studentId: string;
  activeSemesterCode: number | null;
  semesters: EiuSemesterItem[];
  bySemester: Record<string, SemesterExamRecord>;
  lastSyncedAt: string;
  schemaVersion: number;
}
