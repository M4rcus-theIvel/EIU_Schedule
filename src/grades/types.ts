import type { CachedExamSchedule } from '../exams/types.ts';
import type { EiuGradesData } from '../registration/types.ts';
import type { ClassSession, GradeChangeType, TimetableFieldDiff } from '../types.ts';

export type CourseGradeSource = 'official' | 'printed_pdf' | 'none';

export interface EarlyPdfGradeEntry {
  courseKey: string;
  semesterCode: string;
  code: string;
  letterGrade: string;
  grade4: number | null;
  earnedCredits: number | null;
  qualityPoints: number | null;
  termTag?: string;
  detectedAt: string;
}

export interface DeducedHiddenGradeHint {
  hiddenCredits: number;
  impliedGrade4: number | null;
  impliedLetter: EiuLetterGrade | null;
  candidateCodes: string[];
  message: string;
}

export interface CachedGrades {
  studentId: string;
  data: EiuGradesData;
  lastSyncedAt: string;
  schemaVersion: number;
  earlyGrades?: Record<string, EarlyPdfGradeEntry>;
  earlyTriggerSig?: string;
}

export interface NormalizedGradeComponent {
  key: string;
  label: string;
  weightPct: number | null;
  score: number | null;
  rawText: string;
}

export type TranscriptCourseStatus =
  | 'passed'
  | 'failed'
  | 'studying'
  | 'waiting'
  | 'exempt_pass'
  | 'withdrawn';

export interface TranscriptRealtimeContext {
  nowMs?: number;
  activeSemesterCode?: number | null;
  activeSemesterName?: string | null;
  activeSemesterStartYmd?: string | null;
  activeSemesterEndYmd?: string | null;
  timetableSemesterCode?: number | null;
  timetableSessions?: ClassSession[] | null;
  examSchedule?: CachedExamSchedule | null;
  catalogCreditsByCode?: ReadonlyMap<string, { name: string; credits: number }> | null;
}

export interface NormalizedTranscriptCourse {
  courseKey: string;
  semesterCode: string;
  semesterName: string;
  code: string;
  altCode: string;
  name: string;
  group: string;
  credits: number;
  grade10: number | null;
  grade4: number | null;
  letterGrade: string;
  examScore: number | null;
  components: NormalizedGradeComponent[];
  status: TranscriptCourseStatus;
  statusLabel: string;
  excludeFromGpa: boolean;
  hasFinalGrade: boolean;
  hasAnyScore: boolean;
  gradeSource: CourseGradeSource;
  notes: string;
  isSynthesizedFromTimetable?: boolean;
  examBadgeText?: string;
}

export interface NormalizedTranscriptSemester {
  semesterCode: string;
  semesterName: string;
  termGpa4: number | null;
  termGpa10: number | null;
  termEarnedCredits: number | null;
  cumGpa4: number | null;
  cumGpa10: number | null;
  cumEarnedCredits: number | null;
  termClassification: string;
  hiddenGradeHint: DeducedHiddenGradeHint | null;
  courses: NormalizedTranscriptCourse[];
}

export interface NormalizedTranscript {
  semesters: NormalizedTranscriptSemester[];
  cumulativeGpa4: number | null;
  cumulativeGpa10: number | null;
  totalEarnedCredits: number;
  gpaSource: 'aao_official' | 'computed_fallback' | 'none';
  scale10Factor: 10 | 100;
  passedCount: number;
  studyingCount: number;
  waitingCount: number;
  failedCount: number;
  totalCourseCount: number;
}

export interface GradeChange {
  type: GradeChangeType;
  courseKey: string;
  semesterCode: string;
  semesterName: string;
  subjectCode: string;
  subjectName: string;
  title: string;
  body: string;
  diffs: TimetableFieldDiff[];
  fingerprint: string;
}

export type EiuLetterGrade =
  | 'A'
  | 'A-'
  | 'B+'
  | 'B'
  | 'B-'
  | 'C+'
  | 'C'
  | 'C-'
  | 'D+'
  | 'D'
  | 'D-'
  | 'F';

export interface GpaSimCourseOverride {
  targetKey: string;
  courseCode: string;
  courseName: string;
  credits: number;
  mode: 'pending' | 'retake';
  letterGrade: EiuLetterGrade;
  grade10: number;
  grade4: number;
}

export interface GpaSimCustomCourse {
  id: string;
  courseCode?: string;
  name: string;
  credits: number;
  letterGrade: EiuLetterGrade;
  grade10: number;
  grade4: number;
}

export interface GpaSimulationState {
  overrides: Record<string, GpaSimCourseOverride>;
  customCourses: GpaSimCustomCourse[];
}

export interface GpaSimulationResult {
  actualGpa4: number | null;
  actualGpa10: number | null;
  actualEarnedCredits: number;
  projectedGpa4: number | null;
  projectedGpa10: number | null;
  projectedEarnedCredits: number;
  deltaGpa4: number | null;
  deltaGpa10: number | null;
  deltaEarnedCredits: number;
  activeSimCount: number;
  ignoredLowerImprovementCodes: string[];
}
