import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { EXAMS_CACHE_SCHEMA_VERSION, mergeSemesterExamRecord } from './exams/examLogic.ts';
import type { CachedExamSchedule, SemesterExamRecord } from './exams/types.ts';
import { mergeGradeChangeHistory } from './grades/gradeLogic.ts';
import type { CachedGrades, GpaSimulationState, GradeChange } from './grades/types.ts';
import { normalizeCourseCode } from './registration/builtInAuditPresets.ts';
import { joinByteSafeChunks, splitIntoByteSafeChunks } from './secureChunking.ts';
import { mergeChangeHistory } from './timetableLogic.ts';
import type {
  AuthSession,
  CachedTimetable,
  ChangeHistoryRecord,
  GradeNotificationMode,
  MorningTimeConfig,
  SavedCredentials,
  StoredTimetableChange,
  ThemePreference,
  TimetableChange,
} from './types.ts';

function getSecureOptions(): SecureStore.SecureStoreOptions {
  return {
    keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK,
  };
}

function isWebPlatform(): boolean {
  return Platform.OS === 'web';
}

const KEY_SESSION = 'eiu_auth_session';
const KEY_SAVED_CREDS = 'eiu_saved_credentials';
const KEY_CACHED_TIMETABLE = 'eiu_cached_timetable';
const KEY_MORNING_TIME = 'eiu_morning_time';
const KEY_AUTH_EXPIRED_NOTIFIED = 'eiu_auth_expired_notified';
const KEY_THEME_PREF = 'eiu_theme_preference';
const KEY_CHANGE_HISTORY = 'eiu_change_history';
const KEY_LAST_AUTH_METHOD = 'eiu_last_auth_method';
const KEY_CACHED_GRADES = 'eiu_cached_grades_v1';
const KEY_CACHED_EXAMS = 'eiu_cached_exams_v1';
const KEY_GRADE_NOTIF_MODE = 'eiu_grade_notif_mode';
const KEY_GPA_SIM_PREFIX = 'eiu_gpa_sim_v1_';
const MAX_CHANGE_HISTORY_ITEMS = 80;
const MAX_CACHED_EXAM_SEMESTERS = 8;

let historyWriteChain: Promise<void> = Promise.resolve();
let examCacheWriteChain: Promise<void> = Promise.resolve();

function enqueueHistoryMutation<T>(task: () => Promise<T>): Promise<T> {
  const next = historyWriteChain.then(task, task);
  historyWriteChain = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

function enqueueExamCacheMutation<T>(task: () => Promise<T>): Promise<T> {
  const next = examCacheWriteChain.then(task, task);
  examCacheWriteChain = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

export const DEFAULT_MORNING_TIME: MorningTimeConfig = { hour: 6, minute: 30 };

async function setSecureItem(key: string, value: string): Promise<void> {
  if (isWebPlatform()) {
    try {
      await AsyncStorage.setItem(key, value);
    } catch {
      // Ignore storage quota/private-mode errors on Web
    }
    return;
  }
  const options = getSecureOptions();
  const countKey = `${key}__count`;
  const oldCountRaw = await SecureStore.getItemAsync(countKey, options);
  const oldCount = oldCountRaw ? Number.parseInt(oldCountRaw, 10) || 0 : 0;

  const chunks = splitIntoByteSafeChunks(value, 1500);
  // Write all new chunks before updating count so a killed background task never points to missing chunks
  for (let i = 0; i < chunks.length; i++) {
    await SecureStore.setItemAsync(`${key}__${i}`, chunks[i], options);
  }
  await SecureStore.setItemAsync(countKey, String(chunks.length), options);

  for (let i = chunks.length; i < oldCount; i++) {
    await SecureStore.deleteItemAsync(`${key}__${i}`, options);
  }
}

async function getSecureItem(key: string): Promise<string | null> {
  if (isWebPlatform()) {
    try {
      return await AsyncStorage.getItem(key);
    } catch {
      return null;
    }
  }
  const options = getSecureOptions();
  const countKey = `${key}__count`;
  const countRaw = await SecureStore.getItemAsync(countKey, options);
  if (!countRaw) return null;
  const count = Number.parseInt(countRaw, 10);
  if (!Number.isFinite(count) || count <= 0) return null;

  const chunks: string[] = [];
  for (let i = 0; i < count; i++) {
    const part = await SecureStore.getItemAsync(`${key}__${i}`, options);
    if (part === null) return null;
    chunks.push(part);
  }
  return joinByteSafeChunks(chunks);
}

async function deleteSecureItem(key: string): Promise<void> {
  if (isWebPlatform()) {
    try {
      await AsyncStorage.removeItem(key);
    } catch {
      // Ignore private-mode errors on Web
    }
    return;
  }
  const options = getSecureOptions();
  const countKey = `${key}__count`;
  const countRaw = await SecureStore.getItemAsync(countKey, options);
  const count = countRaw ? Number.parseInt(countRaw, 10) || 0 : 0;
  for (let i = 0; i < count; i++) {
    await SecureStore.deleteItemAsync(`${key}__${i}`, options);
  }
  await SecureStore.deleteItemAsync(countKey, options);
}

export async function saveAuthSession(session: AuthSession): Promise<void> {
  await setSecureItem(KEY_SESSION, JSON.stringify(session));
}

export async function loadAuthSession(): Promise<AuthSession | null> {
  try {
    const raw = await getSecureItem(KEY_SESSION);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AuthSession>;
    if (!parsed.accessToken || !parsed.studentId || !parsed.authMethod) return null;
    return {
      accessToken: parsed.accessToken,
      refreshToken: parsed.refreshToken ?? '',
      idpc: parsed.idpc ?? '0',
      studentId: parsed.studentId,
      studentName: parsed.studentName ?? parsed.studentId,
      authMethod: parsed.authMethod,
      authSchemaVersion: parsed.authSchemaVersion,
    };
  } catch {
    return null;
  }
}

export async function clearAuthSession(): Promise<void> {
  await deleteSecureItem(KEY_SESSION);
}

export async function savePasswordCredentials(creds: SavedCredentials): Promise<void> {
  await setSecureItem(KEY_SAVED_CREDS, JSON.stringify(creds));
}

export async function loadPasswordCredentials(): Promise<SavedCredentials | null> {
  try {
    const raw = await getSecureItem(KEY_SAVED_CREDS);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedCredentials>;
    if (!parsed.username || !parsed.password) return null;
    return { username: parsed.username, password: parsed.password };
  } catch {
    return null;
  }
}

export async function wipeSavedPassword(): Promise<void> {
  await deleteSecureItem(KEY_SAVED_CREDS);
}

export async function saveLastAuthMethod(method: 'password' | 'google' | null): Promise<void> {
  try {
    if (method === null) {
      await AsyncStorage.removeItem(KEY_LAST_AUTH_METHOD);
    } else {
      await AsyncStorage.setItem(KEY_LAST_AUTH_METHOD, method);
    }
  } catch {
    // Ignore storage errors
  }
}

export async function loadLastAuthMethod(): Promise<'password' | 'google' | null> {
  try {
    const val = await AsyncStorage.getItem(KEY_LAST_AUTH_METHOD);
    return val === 'password' || val === 'google' ? val : null;
  } catch {
    return null;
  }
}

export async function saveCachedTimetable(cache: CachedTimetable): Promise<void> {
  await AsyncStorage.setItem(KEY_CACHED_TIMETABLE, JSON.stringify(cache));
}

export async function loadCachedTimetable(): Promise<CachedTimetable | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY_CACHED_TIMETABLE);
    if (!raw) return null;
    return JSON.parse(raw) as CachedTimetable;
  } catch {
    return null;
  }
}

export async function clearCachedTimetable(): Promise<void> {
  await AsyncStorage.removeItem(KEY_CACHED_TIMETABLE);
}

export async function saveMorningTime(config: MorningTimeConfig): Promise<void> {
  await AsyncStorage.setItem(KEY_MORNING_TIME, JSON.stringify(config));
}

export async function loadMorningTime(): Promise<MorningTimeConfig> {
  try {
    const raw = await AsyncStorage.getItem(KEY_MORNING_TIME);
    if (!raw) return DEFAULT_MORNING_TIME;
    const parsed = JSON.parse(raw) as Partial<MorningTimeConfig>;
    if (
      typeof parsed.hour === 'number' &&
      typeof parsed.minute === 'number' &&
      parsed.hour >= 0 &&
      parsed.hour <= 23 &&
      parsed.minute >= 0 &&
      parsed.minute <= 59
    ) {
      return { hour: Math.floor(parsed.hour), minute: Math.floor(parsed.minute) };
    }
    return DEFAULT_MORNING_TIME;
  } catch {
    return DEFAULT_MORNING_TIME;
  }
}

export async function getAuthExpiredNotified(): Promise<boolean> {
  const val = await AsyncStorage.getItem(KEY_AUTH_EXPIRED_NOTIFIED);
  return val === '1';
}

export async function setAuthExpiredNotified(notified: boolean): Promise<void> {
  if (notified) {
    await AsyncStorage.setItem(KEY_AUTH_EXPIRED_NOTIFIED, '1');
  } else {
    await AsyncStorage.removeItem(KEY_AUTH_EXPIRED_NOTIFIED);
  }
}

export async function loadThemePreference(): Promise<ThemePreference> {
  try {
    const val = await AsyncStorage.getItem(KEY_THEME_PREF);
    if (val === 'light' || val === 'dark' || val === 'system') {
      return val;
    }
    return 'system';
  } catch {
    return 'system';
  }
}

export async function saveThemePreference(pref: ThemePreference): Promise<void> {
  await AsyncStorage.setItem(KEY_THEME_PREF, pref);
}

async function readChangeHistoryInternal(studentId: string): Promise<StoredTimetableChange[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY_CHANGE_HISTORY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Partial<ChangeHistoryRecord>;
    if (!parsed || parsed.studentId !== studentId || !Array.isArray(parsed.items)) {
      return [];
    }
    return parsed.items;
  } catch {
    return [];
  }
}

export async function loadChangeHistory(studentId: string): Promise<StoredTimetableChange[]> {
  return readChangeHistoryInternal(studentId);
}

export function appendChangeHistory(
  studentId: string,
  changes: TimetableChange[],
  detectedAtIso: string,
): Promise<StoredTimetableChange[]> {
  return enqueueHistoryMutation(async () => {
    if (changes.length === 0) return [];
    const existing = await readChangeHistoryInternal(studentId);
    const { merged, added } = mergeChangeHistory(
      existing,
      changes,
      detectedAtIso,
      MAX_CHANGE_HISTORY_ITEMS,
    );
    if (added.length > 0) {
      const record: ChangeHistoryRecord = { studentId, items: merged };
      await AsyncStorage.setItem(KEY_CHANGE_HISTORY, JSON.stringify(record));
    }
    return added;
  });
}

export function appendGradeChangeHistory(
  studentId: string,
  changes: GradeChange[],
  detectedAtIso: string,
): Promise<StoredTimetableChange[]> {
  return enqueueHistoryMutation(async () => {
    if (changes.length === 0) return [];
    const existing = await readChangeHistoryInternal(studentId);
    const { merged, added } = mergeGradeChangeHistory(
      existing,
      changes,
      detectedAtIso,
      MAX_CHANGE_HISTORY_ITEMS,
    );
    if (added.length > 0) {
      const record: ChangeHistoryRecord = { studentId, items: merged };
      await AsyncStorage.setItem(KEY_CHANGE_HISTORY, JSON.stringify(record));
    }
    return added;
  });
}

export function markGradeChangesReadForCourse(
  studentId: string,
  courseKey: string,
  subjectCode: string,
): Promise<StoredTimetableChange[]> {
  return enqueueHistoryMutation(async () => {
    const existing = await readChangeHistoryInternal(studentId);
    const normCode = normalizeCourseCode(subjectCode);
    let mutated = false;
    const updated = existing.map((item) => {
      if (item.read || item.category !== 'grade') return item;
      const matches = item.courseKey
        ? item.courseKey === courseKey
        : Boolean(normCode) && normalizeCourseCode(item.subjectCode) === normCode;
      if (!matches) return item;
      mutated = true;
      return { ...item, read: true };
    });
    if (mutated) {
      const record: ChangeHistoryRecord = { studentId, items: updated };
      await AsyncStorage.setItem(KEY_CHANGE_HISTORY, JSON.stringify(record));
    }
    return updated;
  });
}

export async function saveCachedGrades(cache: CachedGrades): Promise<void> {
  try {
    await AsyncStorage.setItem(KEY_CACHED_GRADES, JSON.stringify(cache));
  } catch {
    // Gracefully handle storage quota errors
  }
}

export async function loadCachedGrades(): Promise<CachedGrades | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY_CACHED_GRADES);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedGrades>;
    if (!parsed || typeof parsed.studentId !== 'string' || !parsed.data) return null;
    return {
      studentId: parsed.studentId,
      data: parsed.data,
      lastSyncedAt: typeof parsed.lastSyncedAt === 'string' ? parsed.lastSyncedAt : '',
      schemaVersion: typeof parsed.schemaVersion === 'number' ? parsed.schemaVersion : 0,
      earlyGrades:
        parsed.earlyGrades &&
        typeof parsed.earlyGrades === 'object' &&
        !Array.isArray(parsed.earlyGrades)
          ? parsed.earlyGrades
          : undefined,
      earlyTriggerSig:
        typeof parsed.earlyTriggerSig === 'string' ? parsed.earlyTriggerSig : undefined,
    };
  } catch {
    return null;
  }
}

export async function clearCachedGrades(): Promise<void> {
  try {
    await AsyncStorage.removeItem(KEY_CACHED_GRADES);
  } catch {
    // Ignore storage cleanup errors
  }
}

export async function loadCachedExamSchedule(): Promise<CachedExamSchedule | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY_CACHED_EXAMS);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedExamSchedule>;
    if (!parsed || typeof parsed.studentId !== 'string') return null;
    return {
      studentId: parsed.studentId,
      activeSemesterCode:
        typeof parsed.activeSemesterCode === 'number' && Number.isFinite(parsed.activeSemesterCode)
          ? parsed.activeSemesterCode
          : null,
      semesters: Array.isArray(parsed.semesters) ? parsed.semesters : [],
      bySemester:
        parsed.bySemester && typeof parsed.bySemester === 'object' && !Array.isArray(parsed.bySemester)
          ? parsed.bySemester
          : {},
      lastSyncedAt: typeof parsed.lastSyncedAt === 'string' ? parsed.lastSyncedAt : '',
      schemaVersion: typeof parsed.schemaVersion === 'number' ? parsed.schemaVersion : 0,
    };
  } catch {
    return null;
  }
}

export function upsertCachedSemesterExamRecord(params: {
  studentId: string;
  activeSemesterCode?: number | null;
  semesters?: CachedExamSchedule['semesters'];
  record: SemesterExamRecord;
  hasFinalData: boolean;
  hasMidtermData: boolean;
  syncedAtIso: string;
}): Promise<CachedExamSchedule> {
  return enqueueExamCacheMutation(async () => {
    const prevRaw = await loadCachedExamSchedule();
    const prev =
      prevRaw &&
      prevRaw.studentId === params.studentId &&
      prevRaw.schemaVersion === EXAMS_CACHE_SCHEMA_VERSION
        ? prevRaw
        : null;

    const semKey = String(params.record.semesterCode);
    const mergedRecord = mergeSemesterExamRecord(prev?.bySemester[semKey], {
      record: params.record,
      hasFinalData: params.hasFinalData,
      hasMidtermData: params.hasMidtermData,
    });

    const nextActiveCode =
      params.activeSemesterCode !== undefined
        ? params.activeSemesterCode
        : prev?.activeSemesterCode ?? params.record.semesterCode;

    const nextBySemester: Record<string, SemesterExamRecord> = {
      ...(prev?.bySemester ?? {}),
      [semKey]: mergedRecord,
    };

    const allKeys = Object.keys(nextBySemester);
    if (allKeys.length > MAX_CACHED_EXAM_SEMESTERS) {
      const keepKey = nextActiveCode !== null ? String(nextActiveCode) : '';
      const sortedRest = allKeys
        .filter((k) => k !== keepKey)
        .sort((a, b) => {
          const ta = Date.parse(nextBySemester[a]?.fetchedAt ?? '') || 0;
          const tb = Date.parse(nextBySemester[b]?.fetchedAt ?? '') || 0;
          return tb - ta;
        });
      const allowed = new Set<string>();
      if (keepKey && nextBySemester[keepKey]) allowed.add(keepKey);
      for (const k of sortedRest) {
        if (allowed.size >= MAX_CACHED_EXAM_SEMESTERS) break;
        allowed.add(k);
      }
      for (const k of allKeys) {
        if (!allowed.has(k)) delete nextBySemester[k];
      }
    }

    const nextCache: CachedExamSchedule = {
      studentId: params.studentId,
      activeSemesterCode: nextActiveCode,
      semesters:
        params.semesters && params.semesters.length > 0
          ? params.semesters
          : prev?.semesters ?? [],
      bySemester: nextBySemester,
      lastSyncedAt: params.syncedAtIso,
      schemaVersion: EXAMS_CACHE_SCHEMA_VERSION,
    };

    try {
      await AsyncStorage.setItem(KEY_CACHED_EXAMS, JSON.stringify(nextCache));
    } catch {
      // Gracefully handle storage quota errors
    }
    return nextCache;
  });
}

export function clearCachedExamSchedule(): Promise<void> {
  return enqueueExamCacheMutation(async () => {
    try {
      await AsyncStorage.removeItem(KEY_CACHED_EXAMS);
    } catch {
      // Ignore storage cleanup errors
    }
  });
}

export async function loadGradeNotificationMode(): Promise<GradeNotificationMode> {
  try {
    const val = await AsyncStorage.getItem(KEY_GRADE_NOTIF_MODE);
    if (val === 'all' || val === 'final_only' || val === 'off') {
      return val;
    }
    return 'all';
  } catch {
    return 'all';
  }
}

export async function saveGradeNotificationMode(mode: GradeNotificationMode): Promise<void> {
  try {
    await AsyncStorage.setItem(KEY_GRADE_NOTIF_MODE, mode);
  } catch {
    // Ignore storage write errors
  }
}

export async function loadGpaSimulationState(studentId: string): Promise<GpaSimulationState> {
  const empty: GpaSimulationState = { overrides: {}, customCourses: [] };
  if (!studentId) return empty;
  try {
    const raw = await AsyncStorage.getItem(`${KEY_GPA_SIM_PREFIX}${studentId}`);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<GpaSimulationState>;
    return {
      overrides:
        parsed?.overrides && typeof parsed.overrides === 'object' && !Array.isArray(parsed.overrides)
          ? parsed.overrides
          : {},
      customCourses: Array.isArray(parsed?.customCourses) ? parsed.customCourses : [],
    };
  } catch {
    return empty;
  }
}

export async function saveGpaSimulationState(
  studentId: string,
  state: GpaSimulationState,
): Promise<void> {
  if (!studentId) return;
  try {
    await AsyncStorage.setItem(`${KEY_GPA_SIM_PREFIX}${studentId}`, JSON.stringify(state));
  } catch {
    // Ignore storage write errors
  }
}

export async function clearGpaSimulationState(studentId: string): Promise<void> {
  if (!studentId) return;
  try {
    await AsyncStorage.removeItem(`${KEY_GPA_SIM_PREFIX}${studentId}`);
  } catch {
    // Ignore storage cleanup errors
  }
}

export function markAllChangesRead(studentId: string): Promise<StoredTimetableChange[]> {
  return enqueueHistoryMutation(async () => {
    const existing = await readChangeHistoryInternal(studentId);
    const updated = existing.map((item) => (item.read ? item : { ...item, read: true }));
    const record: ChangeHistoryRecord = { studentId, items: updated };
    await AsyncStorage.setItem(KEY_CHANGE_HISTORY, JSON.stringify(record));
    return updated;
  });
}

export function clearChangeHistory(): Promise<void> {
  return enqueueHistoryMutation(async () => {
    await AsyncStorage.removeItem(KEY_CHANGE_HISTORY);
  });
}
