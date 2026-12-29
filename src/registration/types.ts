export type PrerequisiteKind = 'prereq' | 'prior_study' | 'coreq';

export interface PrerequisiteAtom {
  /** One or more equivalent/alternative course codes (OR semantics within atom) */
  anyOf: string[];
  kind: PrerequisiteKind;
  /** Advisory prerequisites enriched from another cohort do not hard-block */
  source?: 'official' | 'enriched_advisory';
}

export interface AuditCourseRow {
  code: string;
  name: string;
  credits: number;
  prerequisitesRaw: string;
  prerequisites: PrerequisiteAtom[];
  minIelts: number | null;
  subGroup?: string;
  coupledSequenceGroup?: string;
  notes?: string;
  advisoryPrerequisites?: boolean;
  /** Computed transitive downstream unlock count (cycle-safe) */
  transitiveUnlockCount: number;
}

export type AuditBlockKind = 'mandatory' | 'elective_bucket';

export interface AuditBlock {
  id: string;
  sectionTitle: string;
  title: string;
  kind: AuditBlockKind;
  minCredits: number;
  /** Optional rule such as PM electives requiring >=1 course in Group 1, 2, 3 */
  requiredSubGroups: string[];
  courses: AuditCourseRow[];
}

export type AuditProgramSource =
  | 'builtin_preset'
  | 'aao_ctdt'
  | 'excel_import'
  | 'csv_import'
  | 'custom_template';

export interface AuditProgram {
  id: string;
  source: AuditProgramSource;
  title: string;
  majorCode: string;
  cohortLabel: string;
  concentration?: string;
  sheetName?: string;
  totalRequiredCredits: number;
  isReferenceOnly?: boolean;
  blocks: AuditBlock[];
}

export interface AuditPresetDescriptor {
  id: string;
  majorCode: string;
  majorLabel: string;
  cohortLabel: string;
  concentrationLabel?: string;
  title: string;
  totalRequiredCredits: number;
  subtitle: string;
}

export interface SavedCustomAuditTemplate {
  id: string;
  label: string;
  majorCode: string;
  cohortLabel: string;
  savedAt: string;
  program: AuditProgram;
}

export interface AuditWorkbookSheetInfo {
  name: string;
  isHidden: boolean;
  hiddenCode: number;
  estimatedRows: number;
}

export type ReconciledCourseStatus =
  | 'passed'
  | 'waived'
  | 'in_progress'
  | 'waiting_grade'
  | 'failed_retake'
  | 'eligible_open'
  | 'eligible_closed'
  | 'blocked_prereq'
  | 'elective_completed_excess';

export interface CourseManualOverride {
  status: 'waived' | 'passed';
  note?: string;
  updatedAt: string;
}

export type CourseManualOverrideMap = Record<string, CourseManualOverride>;

export interface ReconciledCourse {
  row: AuditCourseRow;
  blockId: string;
  blockTitle: string;
  blockKind: AuditBlockKind;
  sectionTitle: string;
  status: ReconciledCourseStatus;
  matchedCourseCode?: string;
  grade10: number | null;
  grade4: number | null;
  letterGrade: string;
  semesterCode: string;
  semesterName: string;
  blockedReasons: string[];
  advisoryWarnings: string[];
  openSectionCount: number;
  availableSeatSectionCount: number;
  isSequenceComplete?: boolean;
  isBlockCompleted: boolean;
  isEffectivelyBlockCompleted: boolean;
  isRedundantElectiveSubGroup: boolean;
  isEstimatedPass?: boolean;
  manualOverride?: CourseManualOverride;
}

export interface ReconciledBlockSummary {
  block: AuditBlock;
  courses: ReconciledCourse[];
  earnedCredits: number;
  inProgressCredits: number;
  waitingGradeCredits: number;
  estimatedWaitingCredits: number;
  projectedCredits: number;
  remainingCreditsNeeded: number;
  targetCredits: number;
  isCompleted: boolean;
  isEffectivelyCompleted: boolean;
  missingSubGroups: string[];
  projectedMissingSubGroups: string[];
}

export interface SemesterGpaRecord {
  semesterCode: string;
  semesterName: string;
  termGpa4: number | null;
  termGpa10: number | null;
  termEarnedCredits: number | null;
  cumGpa4: number | null;
  cumGpa10: number | null;
  cumEarnedCredits: number | null;
}

export interface TranscriptSummary {
  cumulativeGpa4: number | null;
  cumulativeGpa10: number | null;
  gpaSource: 'aao_official' | 'computed_fallback' | 'none';
  totalEarnedCreditsAao: number | null;
  passedCourseCount: number;
  inProgressCourseCount: number;
  failedRetakeCount: number;
  semesters: SemesterGpaRecord[];
}

export interface ReconciledAudit {
  program: AuditProgram;
  blocks: ReconciledBlockSummary[];
  allCourses: ReconciledCourse[];
  totalEarnedCredits: number;
  totalInProgressCredits: number;
  totalWaitingGradeCredits: number;
  totalEstimatedWaitingCredits: number;
  totalWaivedCredits: number;
  totalRequiredCredits: number;
  transcript: TranscriptSummary;
  reconciledAt: string;
}

/* ===== EIU Portal API Payload Types ===== */

export interface EiuGradeComponentItem {
  ky_hieu?: string | null;
  ten_thanh_phan?: string | null;
  trong_so?: string | number | null;
  diem_thanh_phan?: string | number | null;
}

export interface EiuGradeCourseItem {
  ma_mon?: string | null;
  ma_mon_hoc?: string | null;
  ma_mon_tt?: string | null;
  ten_mon?: string | null;
  ten_mon_eg?: string | null;
  nhom_to?: string | null;
  so_tin_chi?: string | number | null;
  so_tin_chi_tt?: string | number | null;
  diem_tk?: string | number | null;
  diem_tk_so?: string | number | null;
  diem_tk_chu?: string | null;
  diem_giua_ky?: string | number | null;
  diem_thi?: string | number | null;
  ds_diem_thanh_phan?: EiuGradeComponentItem[] | null;
  ket_qua?: number | string | null;
  khong_tinh_diem_tbtl?: number | string | null;
  loai_nganh?: number | null;
  ghi_chu?: string | null;
}

export interface EiuGradeSemester {
  hoc_ky?: string | number | null;
  ten_hoc_ky?: string | null;
  dtb_hk_he4?: string | number | null;
  dtb_hk_he10?: string | number | null;
  dtb_tich_luy_he_4?: string | number | null;
  dtb_tich_luy_he_10?: string | number | null;
  so_tin_chi_dat_hk?: string | number | null;
  so_tin_chi_dat_tich_luy?: string | number | null;
  xep_loai_tkb_hk?: string | null;
  xep_loai_tkb_hk_eg?: string | null;
  ds_diem_mon_hoc?: EiuGradeCourseItem[];
}

export interface EiuGradesData {
  ds_diem_hocky?: EiuGradeSemester[];
}

export interface EiuCtdtCourseItem {
  id_mon?: string | number | null;
  ma_mon?: string | null;
  ten_mon?: string | null;
  ten_mon_eg?: string | null;
  so_tin_chi?: string | number | null;
  so_tin_chi_hp?: string | number | null;
  mon_bat_buoc?: number | string | boolean | null;
  mon_cot_loi?: number | string | boolean | null;
  mon_da_hoc?: string | boolean | null;
  mon_da_dat?: string | boolean | null;
  ghi_chu_mon_hoc?: string | null;
  ma_chnganh?: string | null;
}

export interface EiuCtdtSemester {
  hoc_ky?: string | number | null;
  ten_hoc_ky?: string | null;
  ds_CTDT_mon_hoc?: EiuCtdtCourseItem[];
}

export interface EiuCtdtData {
  ds_CTDT_hocky?: EiuCtdtSemester[];
  ds_CTDT_hocky_n2?: EiuCtdtSemester[];
}

export interface EiuDkmhSubjectRef {
  ma: string;
  ten: string;
}

export interface EiuDkmhRawSection {
  id_to_hoc?: string | number | null;
  id_mon?: string | number | null;
  ma_mon?: string | null;
  ten_mon?: string | null;
  ten_mon_eg?: string | null;
  nhom_to?: string | null;
  to?: string | null;
  so_tc?: string | number | null;
  so_tin_chi_hp?: string | number | null;
  lop?: string | null;
  ds_lop?: string[] | null;
  ds_khoa?: string[] | null;
  sl_cp?: number | string | null;
  sl_dk?: number | string | null;
  sl_cl?: number | string | null;
  enable?: boolean | null;
  gc_enable?: string | null;
  is_dk?: boolean | null;
  is_ctdt?: boolean | null;
  is_rot?: boolean | null;
  tkb?: string | null;
  gc_to_hop?: string | null;
}

export interface EiuDkmhOfferingsData {
  hoc_ky_dang_ky?: string | null;
  trong_thoi_gian_dang_ky?: boolean | null;
  ghi_chu_dkmh?: string | null;
  ds_nhom_to?: EiuDkmhRawSection[];
  ds_mon_hoc?: EiuDkmhSubjectRef[];
}

export interface EiuDkmhRegisteredRow {
  id_kqdk?: string | number | null;
  ngay_dang_ky?: string | null;
  enable_xoa?: boolean | null;
  dien_giai_enable_xoa?: string | null;
  to_hoc?: EiuDkmhRawSection | null;
}

export interface EiuDkmhRegisteredData {
  so_tin_chi_min?: number | null;
  ds_kqdkmh?: EiuDkmhRegisteredRow[];
}

export interface EiuDkmhMutationData {
  is_thanh_cong?: boolean | null;
  is_choose?: boolean | null;
  thong_bao_loi?: string | null;
  thong_bao_tien_quyet?: string | null;
  id_to_hoc_xoa?: string | null;
  ket_qua_dang_ky?: EiuDkmhRegisteredRow | null;
}

export interface EiuTkbHocKyRawRow {
  id_to_hoc?: string | number | null;
  ma_mon?: string | null;
  ten_mon?: string | null;
  ten_mon_eg?: string | null;
  nhom_to?: string | null;
  so_tc?: string | number | null;
  so_tiet?: number | string | null;
  tbd?: number | string | null;
  thu?: number | string | null;
  tu_gio?: string | null;
  den_gio?: string | null;
  phong?: string | null;
  gv?: string | null;
  lop?: string | null;
  sl_dk?: number | string | null;
  tkb?: string | null;
  gc_to_hoc?: string | null;
}

export interface EiuTkbHocKyData {
  ds_nhom_to?: EiuTkbHocKyRawRow[];
  thong_bao?: string | null;
}

/* ===== Normalized Offering & Scheduler Models ===== */

export interface SectionMeeting {
  /** 2 = Monday .. 7 = Saturday, 8 = Sunday */
  dayOfWeek: number;
  startPeriod: number;
  periodCount: number;
  startTime: string;
  endTime: string;
  startMinutes: number;
  endMinutes: number;
  room: string;
  lecturer: string;
  startDateYmd: string;
  endDateYmd: string;
  rawText: string;
}

export interface OpenCourseSection {
  idToHoc: string;
  subjectCode: string;
  normalizedCode: string;
  subjectName: string;
  credits: number;
  group: string;
  practiceGroup: string;
  className: string;
  capacity: number | null;
  registeredCount: number | null;
  /** `null` when sourced from semester timetable fallback (live DKMH seats not yet published) */
  remainingSeats: number | null;
  isEnabled: boolean;
  disabledReason: string;
  isRegistered: boolean;
  isInCtdt: boolean;
  isRetake: boolean;
  source: 'dkmh_live' | 'tkb_hocky_fallback';
  meetings: SectionMeeting[];
  lecturers: string[];
  rawTkb: string;
}

export interface OpenOfferingsSnapshot {
  semesterCode: number | null;
  semesterName: string;
  isLiveRegistrationOpen: boolean;
  sourceLabel: string;
  sections: OpenCourseSection[];
  fetchedAt: string;
  note?: string;
}

export interface TimeSlotCell {
  /** 2..8 */
  dayOfWeek: number;
  /** 1..28 (30-min EIU period index) */
  period: number;
}

export type ShiftPreference = 'any' | 'morning' | 'afternoon' | 'avoid_early';

export interface SchedulerPreferences {
  pinnedCourseCodes: string[];
  /** Optional locked section token (`${idToHoc}__${group}` or plain `idToHoc`) keyed by normalized mandatory course code */
  pinnedSectionIdsByCourse?: Record<string, string>;
  excludedCourseCodes: string[];
  minCredits: number;
  maxCredits: number;
  preferFreeDays: boolean;
  minimizeGaps: boolean;
  shiftPreference: ShiftPreference;
  onlyAvailableSeats: boolean;
  prioritizeUnlocks: boolean;
  showExcessElectivesOfCompletedGroups?: boolean;
  estimateWaitingGradeAsPass?: boolean;
  preferredLecturers: string[];
  avoidedLecturers: string[];
  busySlots: TimeSlotCell[];
}

export type MandatoryDiagnosticKind =
  | 'no_open_sections'
  | 'locked_section_missing'
  | 'all_full_seats'
  | 'hits_busy_slots'
  | 'avoided_lecturer'
  | 'pairwise_time_conflict'
  | 'multi_way_conflict'
  | 'below_min_credits'
  | 'search_budget_exceeded';

export interface MandatoryDiagnostic {
  kind: MandatoryDiagnosticKind;
  courseCodes: string[];
  lockedSectionCourseCode?: string;
  message: string;
}

export interface SchedulerSolveReport {
  recommendations: RecommendedSchedule[];
  effectiveMinCredits: number;
  effectiveMaxCredits: number;
  autoRaisedMaxCreditsFrom: number | null;
  mandatoryCredits: number;
  diagnostics: MandatoryDiagnostic[];
}

export interface RecommendedSchedule {
  id: string;
  sections: OpenCourseSection[];
  backupSectionsByCourse: Record<string, OpenCourseSection[]>;
  totalCredits: number;
  freeWeekdays: number;
  totalGapPeriods: number;
  score: number;
  tags: string[];
  reasons: string[];
}

export interface DraftSchedulePlan {
  id: string;
  name: string;
  semesterName: string;
  sectionIds: string[];
  backupSectionIdsByCourse: Record<string, string[]>;
  updatedAt: string;
}

export interface WatchedSectionItem {
  idToHoc: string;
  subjectCode: string;
  subjectName: string;
  group: string;
  addedAt: string;
  lastKnownRemaining: number | null;
  lastCheckedAt?: string;
  lastNotifiedAt?: string;
}

export interface RegistrationUserState {
  selectedPresetId: string;
  ieltsScore: number;
  manualOverrides: CourseManualOverrideMap;
  preferences: SchedulerPreferences;
  draftPlans: DraftSchedulePlan[];
  activeDraftId: string | null;
  watchlist: WatchedSectionItem[];
  dismissedCoursesBySemester?: Record<string, string[]>;
  waitingGradePassOverrides?: Record<string, boolean>;
}
