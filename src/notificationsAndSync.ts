import * as BackgroundTask from 'expo-background-task';
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';
import {
  AuthExpiredError,
  bumpAuthEpoch,
  fetchCurrentTimetable,
  signOutGoogleSafely,
} from './eiuApi.ts';
import { fetchExamSemesters, fetchSemesterExamRecord } from './exams/examApi.ts';
import type { CachedExamSchedule } from './exams/types.ts';
import {
  analyzeHiddenGradeDiscrepancies,
  matchPdfRowsToHiddenCourses,
  pruneCarryForwardEarlyGrades,
} from './grades/earlyGradeResolver.ts';
import {
  GRADES_CACHE_SCHEMA_VERSION,
  diffGradeChanges,
  filterGradeChangesForHistory,
  filterGradeChangesForPush,
  normalizeTranscript,
  summarizeGradeAlerts,
} from './grades/gradeLogic.ts';
import { parsePrintedTranscriptPdf } from './grades/pdfTranscriptParser.ts';
import type { CachedGrades } from './grades/types.ts';
import {
  fetchOpenOfferings,
  fetchPrintedTranscriptPdfBytes,
  fetchStudentGrades,
} from './registration/aaoRegistrationApi.ts';
import type { EiuGradesData } from './registration/types.ts';
import {
  clearVolatileRegistrationCache,
  loadRegistrationUserState,
  updateWatchlistItems,
} from './registration/storage.ts';
import {
  appendChangeHistory,
  appendGradeChangeHistory,
  clearAuthSession,
  clearCachedExamSchedule,
  clearCachedGrades,
  clearCachedTimetable,
  clearChangeHistory,
  getAuthExpiredNotified,
  loadAuthSession,
  loadCachedExamSchedule,
  loadCachedGrades,
  loadCachedTimetable,
  loadGradeNotificationMode,
  loadMorningTime,
  saveCachedGrades,
  saveCachedTimetable,
  saveLastAuthMethod,
  setAuthExpiredNotified,
  upsertCachedSemesterExamRecord,
  wipeSavedPassword,
} from './storage.ts';
import {
  TIMETABLE_CACHE_SCHEMA_VERSION,
  buildMorningSummaries,
  diffTimetableChanges,
  formatDateInHoChiMinh,
  selectActiveSemester,
  summarizeChangeAlerts,
} from './timetableLogic.ts';
import type {
  CachedTimetable,
  ClassSession,
  MorningTimeConfig,
  StoredTimetableChange,
} from './types.ts';

export const EIU_TIMETABLE_BACKGROUND_SYNC = 'EIU_TIMETABLE_BACKGROUND_SYNC';

const CHANNEL_CHANGES = 'timetable-changes';
const CHANNEL_MORNING = 'morning-summary';
const CHANNEL_GRADES = 'grade-updates';
const MORNING_PREFIX = 'morning-';

const IS_WEB = Platform.OS === 'web';

if (!IS_WEB) {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

let sessionEpoch = 0;
let inFlightSync: Promise<SyncOutcome> | null = null;
let inFlightGradesSync: Promise<GradesSyncOutcome> | null = null;
const inFlightExamSyncByKey = new Map<string, Promise<ExamSyncOutcome>>();
let lastPrintedPdfCache: {
  studentId: string;
  epoch: number;
  triggerSig: string;
  bytes: Uint8Array;
  fetchedAt: string;
} | null = null;
let channelsInitialized = false;

export function bumpSessionEpoch(): number {
  sessionEpoch += 1;
  inFlightSync = null;
  inFlightGradesSync = null;
  inFlightExamSyncByKey.clear();
  lastPrintedPdfCache = null;
  bumpAuthEpoch();
  return sessionEpoch;
}

function deriveLoaiNganh(data: EiuGradesData): number {
  for (const sem of data.ds_diem_hocky ?? []) {
    for (const item of sem.ds_diem_mon_hoc ?? []) {
      const n = Number(item.loai_nganh);
      if (Number.isFinite(n) && n > 0) return Math.floor(n);
    }
  }
  return 1;
}

export interface PrintedPdfOpenOutcome {
  ok: boolean;
  pdfBytes: Uint8Array | null;
  updatedCache: CachedGrades | null;
  newChanges: StoredTimetableChange[];
  authExpired: boolean;
  error?: string;
}

export interface GradesSyncOutcome {
  ok: boolean;
  cache: CachedGrades | null;
  changeCount: number;
  newChanges: StoredTimetableChange[];
  authExpired: boolean;
  error?: string;
}

export interface ExamSyncOutcome {
  ok: boolean;
  cache: CachedExamSchedule | null;
  authExpired: boolean;
  error?: string;
}

export interface SyncOutcome {
  ok: boolean;
  cache: CachedTimetable | null;
  gradesCache: CachedGrades | null;
  examCache?: CachedExamSchedule | null;
  changeCount: number;
  newChanges: StoredTimetableChange[];
  newGradeChanges: StoredTimetableChange[];
  authExpired: boolean;
  error?: string;
}

export async function ensureNotificationSetup(requestPermission: boolean): Promise<boolean> {
  if (IS_WEB) {
    if (typeof window === 'undefined' || !('Notification' in window)) return false;
    if (Notification.permission === 'granted') return true;
    if (!requestPermission) return false;
    const asked = await Notification.requestPermission();
    return asked === 'granted';
  }

  if (Platform.OS === 'android' && !channelsInitialized) {
    await Notifications.setNotificationChannelAsync(CHANNEL_CHANGES, {
      name: 'Thay đổi lịch học',
      importance: Notifications.AndroidImportance.HIGH,
      sound: 'default',
    });
    await Notifications.setNotificationChannelAsync(CHANNEL_MORNING, {
      name: 'Tóm tắt lịch buổi sáng',
      importance: Notifications.AndroidImportance.HIGH,
      sound: 'default',
    });
    await Notifications.setNotificationChannelAsync(CHANNEL_GRADES, {
      name: 'Cập nhật điểm môn học',
      importance: Notifications.AndroidImportance.HIGH,
      sound: 'default',
    });
    channelsInitialized = true;
  }

  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!requestPermission) return false;
  const asked = await Notifications.requestPermissionsAsync();
  return asked.granted;
}

export async function sendSeatAlertNotification(title: string, body: string): Promise<void> {
  if (IS_WEB) {
    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
      try {
        new Notification(title, { body });
      } catch {
        // Ignore browser notification errors
      }
    }
    return;
  }
  await sendImmediateAlert(title, body);
}

export async function sendGradeAlertNotification(title: string, body: string): Promise<void> {
  if (IS_WEB) {
    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
      try {
        new Notification(title, { body });
      } catch {
        // Ignore browser notification errors
      }
    }
    return;
  }
  await ensureNotificationSetup(false);
  await Notifications.scheduleNotificationAsync({
    content: { title, body, sound: 'default' },
    trigger: Platform.OS === 'android' ? { channelId: CHANNEL_GRADES } : null,
  });
}

async function sendImmediateAlert(title: string, body: string): Promise<void> {
  if (IS_WEB) return;
  await ensureNotificationSetup(false);
  await Notifications.scheduleNotificationAsync({
    content: { title, body, sound: 'default' },
    trigger: Platform.OS === 'android' ? { channelId: CHANNEL_CHANGES } : null,
  });
}

export async function sendTestNotification(): Promise<void> {
  if (IS_WEB) {
    const granted = await ensureNotificationSetup(true);
    if (!granted) {
      throw new Error('Trình duyệt chưa cấp quyền thông báo.');
    }
    new Notification('Kiểm tra thông báo EIU TKB', {
      body: 'Thông báo hoạt động tốt trên trình duyệt!',
    });
    return;
  }
  const granted = await ensureNotificationSetup(true);
  if (!granted) {
    throw new Error('Ứng dụng chưa được cấp quyền thông báo. Vui lòng bật trong Cài đặt máy.');
  }
  await Notifications.scheduleNotificationAsync({
    content: {
      title: 'Kiểm tra thông báo EIU TKB',
      body: 'Thông báo hoạt động tốt! Lịch buổi sáng và cảnh báo thay đổi lịch học sẽ hiện tại đây.',
      sound: 'default',
    },
    trigger: Platform.OS === 'android' ? { channelId: CHANNEL_MORNING } : null,
  });
}

export async function rescheduleMorningNotifications(
  sessions: ClassSession[],
  morningTime: MorningTimeConfig,
): Promise<number> {
  if (IS_WEB) return 0;
  await ensureNotificationSetup(false);
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    scheduled
      .filter((n) => n.identifier.startsWith(MORNING_PREFIX))
      .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
  );

  const plans = buildMorningSummaries(sessions, new Date(), morningTime.hour, morningTime.minute, 28);
  for (const plan of plans) {
    const trigger: Notifications.NotificationTriggerInput =
      Platform.OS === 'android'
        ? {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date: plan.triggerDate,
            channelId: CHANNEL_MORNING,
          }
        : {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date: plan.triggerDate,
          };

    await Notifications.scheduleNotificationAsync({
      identifier: `${MORNING_PREFIX}${plan.date}`,
      content: { title: plan.title, body: plan.body, sound: 'default' },
      trigger,
    });
  }
  return plans.length;
}

export function syncStudentGrades(options?: { isBackground?: boolean }): Promise<GradesSyncOutcome> {
  if (inFlightGradesSync) {
    return inFlightGradesSync;
  }

  let runPromise: Promise<GradesSyncOutcome> | null = null;
  runPromise = (async (): Promise<GradesSyncOutcome> => {
    const startEpoch = sessionEpoch;
    try {
      const activeSession = await loadAuthSession();
      if (!activeSession) {
        return {
          ok: false,
          cache: null,
          changeCount: 0,
          newChanges: [],
          authExpired: true,
        };
      }
      const expectedStudentId = activeSession.studentId;
      const previousCache = await loadCachedGrades();

      const fetchedData = await fetchStudentGrades();

      const latestSession = await loadAuthSession();
      if (startEpoch !== sessionEpoch || !latestSession || latestSession.studentId !== expectedStudentId) {
        return {
          ok: false,
          cache: null,
          changeCount: 0,
          newChanges: [],
          authExpired: false,
        };
      }

      const validPrevious =
        previousCache &&
        previousCache.studentId === expectedStudentId &&
        previousCache.schemaVersion === GRADES_CACHE_SCHEMA_VERSION
          ? previousCache
          : null;

      const prevCount = validPrevious ? normalizeTranscript(validPrevious.data).totalCourseCount : 0;
      const nextCount = normalizeTranscript(fetchedData).totalCourseCount;

      // Guard against transient empty SRM portal responses clobbering a populated cache
      if (validPrevious && prevCount > 0 && nextCount === 0) {
        return {
          ok: true,
          cache: validPrevious,
          changeCount: 0,
          newChanges: [],
          authExpired: false,
        };
      }

      const detectedAtIso = new Date().toISOString();
      const carriedEarly = pruneCarryForwardEarlyGrades(
        validPrevious?.earlyGrades,
        fetchedData,
      );
      const analysis = analyzeHiddenGradeDiscrepancies(
        fetchedData,
        validPrevious?.data ?? null,
        carriedEarly,
      );

      let nextEarlyGrades = carriedEarly;
      let nextTriggerSig: string | undefined = undefined;

      if (analysis.needsPdfFetch) {
        if (validPrevious && validPrevious.earlyTriggerSig === analysis.triggerSig) {
          // Reuse cached result (even if 0 matches) to avoid infinite PDF re-downloads
          nextEarlyGrades = carriedEarly;
          nextTriggerSig = analysis.triggerSig;
        } else {
          try {
            const pdfBytes = await fetchPrintedTranscriptPdfBytes(deriveLoaiNganh(fetchedData));
            const midSession = await loadAuthSession();
            if (startEpoch !== sessionEpoch || !midSession || midSession.studentId !== expectedStudentId) {
              return {
                ok: false,
                cache: null,
                changeCount: 0,
                newChanges: [],
                authExpired: false,
              };
            }
            lastPrintedPdfCache = {
              studentId: expectedStudentId,
              epoch: startEpoch,
              triggerSig: analysis.triggerSig,
              bytes: pdfBytes,
              fetchedAt: detectedAtIso,
            };
            const pdfRows = parsePrintedTranscriptPdf(pdfBytes);
            const matched = matchPdfRowsToHiddenCourses(fetchedData, pdfRows, detectedAtIso);
            nextEarlyGrades = pruneCarryForwardEarlyGrades(
              { ...carriedEarly, ...matched },
              fetchedData,
            );
            nextTriggerSig = analysis.triggerSig;
          } catch {
            // Preserve carried-forward early grades on transient PDF error and retry next sync
            nextEarlyGrades = carriedEarly;
            nextTriggerSig = validPrevious?.earlyTriggerSig;
          }
        }
      } else {
        // Clear trigger signature once discrepancy resolves so future shifts re-trigger cleanly
        nextEarlyGrades = carriedEarly;
        nextTriggerSig = undefined;
      }

      const rawChanges = diffGradeChanges(
        validPrevious ? validPrevious.data : null,
        fetchedData,
        validPrevious?.earlyGrades ?? null,
        nextEarlyGrades,
      );

      const newCache: CachedGrades = {
        studentId: expectedStudentId,
        data: fetchedData,
        lastSyncedAt: detectedAtIso,
        schemaVersion: GRADES_CACHE_SCHEMA_VERSION,
        earlyGrades: nextEarlyGrades,
        earlyTriggerSig: nextTriggerSig,
      };
      await saveCachedGrades(newCache);

      const notifMode = await loadGradeNotificationMode();
      const historyCandidates = filterGradeChangesForHistory(rawChanges, notifMode);
      const pushCandidates = filterGradeChangesForPush(rawChanges, notifMode);

      let addedChanges: StoredTimetableChange[] = [];
      if (historyCandidates.length > 0) {
        try {
          addedChanges = await appendGradeChangeHistory(
            expectedStudentId,
            historyCandidates,
            detectedAtIso,
          );
        } catch {
          addedChanges = [];
        }
      }

      if (pushCandidates.length > 0) {
        const addedFingerprints = new Set(addedChanges.map((item) => item.fingerprint));
        const unnotifiedPush =
          addedChanges.length > 0
            ? pushCandidates.filter((c) => addedFingerprints.has(c.fingerprint))
            : [];
        const alerts = summarizeGradeAlerts(unnotifiedPush);
        for (const alert of alerts) {
          try {
            await sendGradeAlertNotification(alert.title, alert.body);
          } catch {
            // Never fail grade sync if local notification dispatch throws
          }
        }
      }

      return {
        ok: true,
        cache: newCache,
        changeCount: historyCandidates.length,
        newChanges: addedChanges,
        authExpired: false,
      };
    } catch (err: unknown) {
      if (err instanceof AuthExpiredError) {
        if (options?.isBackground && startEpoch === sessionEpoch) {
          const alreadyNotified = await getAuthExpiredNotified();
          if (!alreadyNotified) {
            await setAuthExpiredNotified(true);
            await sendImmediateAlert(
              'Cần đăng nhập lại EIU TKB',
              'Phiên đăng nhập cổng trường đã hết hạn. Mở app để đăng nhập lại và tiếp tục theo dõi lịch học & điểm số.',
            );
          }
        }
        return {
          ok: false,
          cache: null,
          changeCount: 0,
          newChanges: [],
          authExpired: true,
          error: err.message,
        };
      }
      return {
        ok: false,
        cache: null,
        changeCount: 0,
        newChanges: [],
        authExpired: false,
        error: err instanceof Error ? err.message : 'Không thể đồng bộ bảng điểm.',
      };
    } finally {
      if (inFlightGradesSync === runPromise) {
        inFlightGradesSync = null;
      }
    }
  })();

  inFlightGradesSync = runPromise;
  return runPromise;
}

export async function openOrFetchPrintedTranscriptPdf(options?: {
  forceRefresh?: boolean;
}): Promise<PrintedPdfOpenOutcome> {
  if (inFlightGradesSync) {
    try {
      await inFlightGradesSync;
    } catch {
      // Ignore sync failure; proceed with manual PDF fetch
    }
  }

  const startEpoch = sessionEpoch;
  const activeSession = await loadAuthSession();
  if (!activeSession) {
    return {
      ok: false,
      pdfBytes: null,
      updatedCache: null,
      newChanges: [],
      authExpired: true,
      error: 'Phiên đăng nhập đã hết hạn.',
    };
  }
  const expectedStudentId = activeSession.studentId;
  const latestBefore = await loadCachedGrades();
  const validBefore =
    latestBefore && latestBefore.studentId === expectedStudentId ? latestBefore : null;
  const currentSig = validBefore?.earlyTriggerSig ?? '';

  if (
    !options?.forceRefresh &&
    lastPrintedPdfCache &&
    lastPrintedPdfCache.studentId === expectedStudentId &&
    lastPrintedPdfCache.epoch === startEpoch &&
    lastPrintedPdfCache.triggerSig === currentSig
  ) {
    return {
      ok: true,
      pdfBytes: lastPrintedPdfCache.bytes,
      updatedCache: null,
      newChanges: [],
      authExpired: false,
    };
  }

  try {
    const loaiNganh = validBefore ? deriveLoaiNganh(validBefore.data) : 1;
    const pdfBytes = await fetchPrintedTranscriptPdfBytes(loaiNganh);

    const sessionAfter = await loadAuthSession();
    if (
      startEpoch !== sessionEpoch ||
      !sessionAfter ||
      sessionAfter.studentId !== expectedStudentId
    ) {
      return {
        ok: false,
        pdfBytes: null,
        updatedCache: null,
        newChanges: [],
        authExpired: false,
      };
    }

    const freshBeforeSave = await loadCachedGrades();
    const validFresh =
      freshBeforeSave &&
      freshBeforeSave.studentId === expectedStudentId &&
      freshBeforeSave.schemaVersion === GRADES_CACHE_SCHEMA_VERSION
        ? freshBeforeSave
        : null;

    const nowIso = new Date().toISOString();
    let updatedCache: CachedGrades | null = null;
    let addedChanges: StoredTimetableChange[] = [];

    if (validFresh) {
      const analysis = analyzeHiddenGradeDiscrepancies(validFresh.data, null, validFresh.earlyGrades);
      const pdfRows = parsePrintedTranscriptPdf(pdfBytes);
      const carried = pruneCarryForwardEarlyGrades(validFresh.earlyGrades, validFresh.data);
      const matched = matchPdfRowsToHiddenCourses(validFresh.data, pdfRows, nowIso);
      const mergedEarly = pruneCarryForwardEarlyGrades(
        { ...carried, ...matched },
        validFresh.data,
      );

      const newSig = analysis.needsPdfFetch ? analysis.triggerSig : undefined;
      lastPrintedPdfCache = {
        studentId: expectedStudentId,
        epoch: startEpoch,
        triggerSig: newSig ?? '',
        bytes: pdfBytes,
        fetchedAt: nowIso,
      };

      const rawChanges = diffGradeChanges(
        validFresh.data,
        validFresh.data,
        validFresh.earlyGrades ?? null,
        mergedEarly,
      );

      const nextCache: CachedGrades = {
        ...validFresh,
        earlyGrades: mergedEarly,
        earlyTriggerSig: newSig,
      };
      await saveCachedGrades(nextCache);
      updatedCache = nextCache;

      if (rawChanges.length > 0) {
        const notifMode = await loadGradeNotificationMode();
        const historyCandidates = filterGradeChangesForHistory(rawChanges, notifMode);
        const pushCandidates = filterGradeChangesForPush(rawChanges, notifMode);
        if (historyCandidates.length > 0) {
          try {
            addedChanges = await appendGradeChangeHistory(
              expectedStudentId,
              historyCandidates,
              nowIso,
            );
          } catch {
            addedChanges = [];
          }
        }
        if (pushCandidates.length > 0 && addedChanges.length > 0) {
          const addedFps = new Set(addedChanges.map((item) => item.fingerprint));
          const alerts = summarizeGradeAlerts(
            pushCandidates.filter((c) => addedFps.has(c.fingerprint)),
          );
          for (const alert of alerts) {
            try {
              await sendGradeAlertNotification(alert.title, alert.body);
            } catch {
              // Ignore local notification dispatch errors
            }
          }
        }
      }
    } else {
      lastPrintedPdfCache = {
        studentId: expectedStudentId,
        epoch: startEpoch,
        triggerSig: '',
        bytes: pdfBytes,
        fetchedAt: nowIso,
      };
    }

    return {
      ok: true,
      pdfBytes,
      updatedCache,
      newChanges: addedChanges,
      authExpired: false,
    };
  } catch (err: unknown) {
    if (err instanceof AuthExpiredError) {
      return {
        ok: false,
        pdfBytes: null,
        updatedCache: null,
        newChanges: [],
        authExpired: true,
        error: err.message,
      };
    }
    return {
      ok: false,
      pdfBytes: null,
      updatedCache: null,
      newChanges: [],
      authExpired: false,
      error: err instanceof Error ? err.message : 'Không thể tải PDF bảng điểm từ cổng AAO.',
    };
  }
}

export function syncStudentExamSchedule(options?: {
  semesterCode?: number;
  semesterName?: string;
  preferredActiveSemesterCode?: number;
}): Promise<ExamSyncOutcome> {
  const flightKey = options?.semesterCode != null ? String(options.semesterCode) : 'active';
  const existing = inFlightExamSyncByKey.get(flightKey);
  if (existing) return existing;

  let runPromise: Promise<ExamSyncOutcome> | null = null;
  runPromise = (async (): Promise<ExamSyncOutcome> => {
    const startEpoch = sessionEpoch;
    try {
      const activeSession = await loadAuthSession();
      if (!activeSession) {
        return { ok: false, cache: null, authExpired: true };
      }
      const expectedStudentId = activeSession.studentId;
      const previous = await loadCachedExamSchedule();
      const validPrev = previous && previous.studentId === expectedStudentId ? previous : null;

      let semesters = validPrev?.semesters ?? [];
      let targetCode = options?.semesterCode ?? null;
      let targetName = options?.semesterName ?? '';
      let activeSemesterCode = validPrev?.activeSemesterCode ?? options?.preferredActiveSemesterCode ?? null;

      if (targetCode === null || semesters.length === 0) {
        try {
          const semData = await fetchExamSemesters();
          if (Array.isArray(semData.ds_hoc_ky) && semData.ds_hoc_ky.length > 0) {
            semesters = semData.ds_hoc_ky;
            const todayYmd = formatDateInHoChiMinh(new Date());
            const picked = selectActiveSemester(semData, todayYmd);
            if (picked) {
              activeSemesterCode = picked.hoc_ky;
            }
            if (targetCode === null) {
              const preferred = options?.preferredActiveSemesterCode
                ? semesters.find((s) => s.hoc_ky === options.preferredActiveSemesterCode)
                : undefined;
              if (preferred) {
                targetCode = preferred.hoc_ky;
                targetName = preferred.ten_hoc_ky;
              } else if (picked) {
                targetCode = picked.hoc_ky;
                targetName = picked.ten_hoc_ky;
              }
            } else if (!targetName) {
              targetName = semesters.find((s) => s.hoc_ky === targetCode)?.ten_hoc_ky ?? `HK ${targetCode}`;
            }
          }
        } catch (err) {
          if (err instanceof AuthExpiredError) throw err;
        }
      }

      if (targetCode === null) {
        targetCode = options?.preferredActiveSemesterCode ?? activeSemesterCode;
        targetName = targetName || (targetCode !== null ? `HK ${targetCode}` : '');
      }

      if (targetCode === null) {
        return { ok: true, cache: validPrev, authExpired: false };
      }

      const fetched = await fetchSemesterExamRecord(targetCode, targetName || `HK ${targetCode}`);
      const latestSession = await loadAuthSession();
      if (startEpoch !== sessionEpoch || !latestSession || latestSession.studentId !== expectedStudentId) {
        return { ok: false, cache: null, authExpired: false };
      }

      const updated = await upsertCachedSemesterExamRecord({
        studentId: expectedStudentId,
        activeSemesterCode: activeSemesterCode ?? options?.preferredActiveSemesterCode ?? targetCode,
        semesters,
        record: fetched.record,
        hasFinalData: fetched.hasFinalData,
        hasMidtermData: fetched.hasMidtermData,
        syncedAtIso: new Date().toISOString(),
      });

      return { ok: true, cache: updated, authExpired: false };
    } catch (err: unknown) {
      if (err instanceof AuthExpiredError) {
        return { ok: false, cache: null, authExpired: true, error: err.message };
      }
      return {
        ok: false,
        cache: null,
        authExpired: false,
        error: err instanceof Error ? err.message : 'Không thể đồng bộ lịch thi.',
      };
    } finally {
      if (inFlightExamSyncByKey.get(flightKey) === runPromise) {
        inFlightExamSyncByKey.delete(flightKey);
      }
    }
  })();

  inFlightExamSyncByKey.set(flightKey, runPromise);
  return runPromise;
}

export function syncTimetable(options: { isBackground: boolean }): Promise<SyncOutcome> {
  if (inFlightSync) {
    return inFlightSync;
  }

  let runPromise: Promise<SyncOutcome> | null = null;
  runPromise = (async (): Promise<SyncOutcome> => {
    const startEpoch = sessionEpoch;
    try {
      const activeSession = await loadAuthSession();
      if (!activeSession) {
        return {
          ok: false,
          cache: null,
          gradesCache: null,
          changeCount: 0,
          newChanges: [],
          newGradeChanges: [],
          authExpired: true,
        };
      }
      const expectedStudentId = activeSession.studentId;
      const previousCache = await loadCachedTimetable();

      const fetched = await fetchCurrentTimetable();

      // Guard against logout/account-switch (including re-login as same student) while fetch was in flight
      const latestSession = await loadAuthSession();
      if (startEpoch !== sessionEpoch || !latestSession || latestSession.studentId !== expectedStudentId) {
        return {
          ok: false,
          cache: null,
          gradesCache: null,
          changeCount: 0,
          newChanges: [],
          newGradeChanges: [],
          authExpired: false,
        };
      }

      const previousSessions =
        previousCache &&
        previousCache.studentId === expectedStudentId &&
        previousCache.schemaVersion === TIMETABLE_CACHE_SCHEMA_VERSION &&
        previousCache.semesterCode === fetched.semesterCode
          ? previousCache.sessions
          : null;

      // Guard against transient empty portal responses clobbering a populated cache or emitting mass removals
      if (previousSessions && previousSessions.length > 0 && fetched.sessions.length === 0) {
        let gradesCacheOnEmpty: CachedGrades | null = null;
        let examCacheOnEmpty: CachedExamSchedule | null = null;
        let newGradeChangesOnEmpty: StoredTimetableChange[] = [];
        try {
          const gOut = await syncStudentGrades({ isBackground: options.isBackground });
          if (gOut.ok) {
            gradesCacheOnEmpty = gOut.cache;
            newGradeChangesOnEmpty = gOut.newChanges;
          }
        } catch {
          // Isolated grade sync failure must not fail timetable sync
        }
        try {
          const eOut = await syncStudentExamSchedule({
            preferredActiveSemesterCode: fetched.semesterCode,
          });
          if (eOut.ok) examCacheOnEmpty = eOut.cache;
        } catch {
          // Isolated exam sync failure must not fail timetable sync
        }
        return {
          ok: true,
          cache: previousCache,
          gradesCache: gradesCacheOnEmpty,
          examCache: examCacheOnEmpty,
          changeCount: 0,
          newChanges: [],
          newGradeChanges: newGradeChangesOnEmpty,
          authExpired: false,
        };
      }

      const detectedAtIso = new Date().toISOString();
      const todayYmd = formatDateInHoChiMinh(new Date());
      const changes = diffTimetableChanges(previousSessions, fetched.sessions, todayYmd);

      const newCache: CachedTimetable = {
        studentId: fetched.studentId,
        semesterCode: fetched.semesterCode,
        semesterName: fetched.semesterName,
        ...(fetched.semesterStartYmd ? { semesterStartYmd: fetched.semesterStartYmd } : {}),
        ...(fetched.semesterEndYmd ? { semesterEndYmd: fetched.semesterEndYmd } : {}),
        sessions: fetched.sessions,
        lastSyncedAt: detectedAtIso,
        schemaVersion: TIMETABLE_CACHE_SCHEMA_VERSION,
      };
      await saveCachedTimetable(newCache);
      await setAuthExpiredNotified(false);

      let addedChanges: StoredTimetableChange[] = [];
      if (changes.length > 0) {
        try {
          addedChanges = await appendChangeHistory(expectedStudentId, changes, detectedAtIso);
        } catch {
          addedChanges = [];
        }
      }

      const morningTime = await loadMorningTime();
      await rescheduleMorningNotifications(fetched.sessions, morningTime);

      const alerts = summarizeChangeAlerts(changes);
      for (const alert of alerts) {
        await sendImmediateAlert(alert.title, alert.body);
      }

      // Isolated grade sync & update alerts (SRM failures never break timetable sync)
      let gradesCache: CachedGrades | null = null;
      let examCache: CachedExamSchedule | null = null;
      let newGradeChanges: StoredTimetableChange[] = [];
      try {
        const gradesOutcome = await syncStudentGrades({ isBackground: options.isBackground });
        if (gradesOutcome.ok) {
          gradesCache = gradesOutcome.cache;
          newGradeChanges = gradesOutcome.newChanges;
        }
      } catch {
        // Isolated grade sync errors must never fail timetable sync
      }

      // Isolated exam schedule sync (EPM failures never break timetable sync)
      try {
        const examOutcome = await syncStudentExamSchedule({
          preferredActiveSemesterCode: fetched.semesterCode,
        });
        if (examOutcome.ok) {
          examCache = examOutcome.cache;
        }
      } catch {
        // Isolated exam sync errors must never fail timetable sync
      }

      // Isolated watchlist seat check (skips network completely when watchlist is empty)
      try {
        const regState = await loadRegistrationUserState(expectedStudentId);
        if (regState.watchlist.length > 0) {
          const offerings = await fetchOpenOfferings(fetched.semesterCode);
          const latestAfter = await loadAuthSession();
          if (
            startEpoch === sessionEpoch &&
            latestAfter &&
            latestAfter.studentId === expectedStudentId &&
            offerings.isLiveRegistrationOpen
          ) {
            const byId = new Map(offerings.sections.map((s) => [s.idToHoc, s]));
            const nowIso = new Date().toISOString();
            const openedNow: Array<{ code: string; name: string; group: string; remaining: number }> = [];

            await updateWatchlistItems(expectedStudentId, (prev) =>
              prev.map((item) => {
                const live = byId.get(item.idToHoc);
                if (!live || live.remainingSeats === null) return item;
                const prevRem = item.lastKnownRemaining ?? 0;
                if (live.remainingSeats > 0 && prevRem <= 0) {
                  openedNow.push({
                    code: item.subjectCode,
                    name: item.subjectName,
                    group: item.group,
                    remaining: live.remainingSeats,
                  });
                  return {
                    ...item,
                    lastKnownRemaining: live.remainingSeats,
                    lastCheckedAt: nowIso,
                    lastNotifiedAt: nowIso,
                  };
                }
                return {
                  ...item,
                  lastKnownRemaining: live.remainingSeats,
                  lastCheckedAt: nowIso,
                };
              }),
            );

            for (const o of openedNow) {
              await sendSeatAlertNotification(
                `Có chỗ trống: ${o.code} (${o.group})`,
                `${o.name} hiện còn ${o.remaining} slot trống. Mở app để xác nhận đăng ký ngay!`,
              );
            }
          }
        }
      } catch {
        // Watchlist check errors must never fail timetable sync
      }

      return {
        ok: true,
        cache: newCache,
        gradesCache,
        examCache,
        changeCount: changes.length,
        newChanges: addedChanges,
        newGradeChanges,
        authExpired: false,
      };
    } catch (err: unknown) {
      if (err instanceof AuthExpiredError) {
        if (options.isBackground && startEpoch === sessionEpoch) {
          const alreadyNotified = await getAuthExpiredNotified();
          if (!alreadyNotified) {
            await setAuthExpiredNotified(true);
            await sendImmediateAlert(
              'Cần đăng nhập lại EIU TKB',
              'Phiên đăng nhập cổng trường đã hết hạn. Mở app để đăng nhập lại và tiếp tục theo dõi lịch học.',
            );
          }
        }
        return {
          ok: false,
          cache: null,
          gradesCache: null,
          changeCount: 0,
          newChanges: [],
          newGradeChanges: [],
          authExpired: true,
          error: err.message,
        };
      }
      return {
        ok: false,
        cache: null,
        gradesCache: null,
        changeCount: 0,
        newChanges: [],
        newGradeChanges: [],
        authExpired: false,
        error: err instanceof Error ? err.message : 'Không thể đồng bộ thời khóa biểu.',
      };
    } finally {
      if (inFlightSync === runPromise) {
        inFlightSync = null;
      }
    }
  })();

  inFlightSync = runPromise;
  return runPromise;
}

export async function registerBackgroundSyncTask(): Promise<void> {
  if (IS_WEB) return;
  try {
    const isRegistered = await TaskManager.isTaskRegisteredAsync(EIU_TIMETABLE_BACKGROUND_SYNC);
    if (!isRegistered) {
      await BackgroundTask.registerTaskAsync(EIU_TIMETABLE_BACKGROUND_SYNC, {
        minimumInterval: 60,
      });
    }
  } catch {
    // Graceful no-op in Expo Go or unsupported simulators
  }
}

export async function logoutAndCleanup(): Promise<void> {
  bumpSessionEpoch();
  if (!IS_WEB) {
    try {
      const isRegistered = await TaskManager.isTaskRegisteredAsync(EIU_TIMETABLE_BACKGROUND_SYNC);
      if (isRegistered) {
        await BackgroundTask.unregisterTaskAsync(EIU_TIMETABLE_BACKGROUND_SYNC);
      }
    } catch {
      // Ignore when task wasn't registered (e.g. Expo Go)
    }
    try {
      await Notifications.cancelAllScheduledNotificationsAsync();
    } catch {
      // Ignore notification cancellation errors in unsupported environments
    }
  }
  await signOutGoogleSafely();
  // Preserve studentId-scoped Audit, custom templates, waivers, draft plans, GPA simulations, and watchlist across token expiry / logout
  await Promise.all([
    clearAuthSession(),
    wipeSavedPassword(),
    saveLastAuthMethod(null),
    clearCachedTimetable(),
    clearCachedGrades(),
    clearCachedExamSchedule(),
    clearChangeHistory(),
    clearVolatileRegistrationCache(),
    setAuthExpiredNotified(false),
  ]);
}

// Register task executor at top-level module scope on native so cold background wakeups find it
if (!IS_WEB) {
  TaskManager.defineTask(EIU_TIMETABLE_BACKGROUND_SYNC, async () => {
    try {
      const outcome = await syncTimetable({ isBackground: true });
      return outcome.ok || outcome.authExpired
        ? BackgroundTask.BackgroundTaskResult.Success
        : BackgroundTask.BackgroundTaskResult.Failed;
    } catch {
      return BackgroundTask.BackgroundTaskResult.Failed;
    }
  });
}
