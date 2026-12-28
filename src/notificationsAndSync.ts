import * as BackgroundTask from 'expo-background-task';
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';
import { AuthExpiredError, fetchCurrentTimetable, signOutGoogleSafely } from './eiuApi.ts';
import {
  appendChangeHistory,
  clearAuthSession,
  clearCachedTimetable,
  clearChangeHistory,
  getAuthExpiredNotified,
  loadAuthSession,
  loadCachedTimetable,
  loadMorningTime,
  saveCachedTimetable,
  setAuthExpiredNotified,
  wipeSavedPassword,
} from './storage.ts';
import {
  TIMETABLE_CACHE_SCHEMA_VERSION,
  buildMorningSummaries,
  diffTimetableChanges,
  formatDateInHoChiMinh,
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
const MORNING_PREFIX = 'morning-';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

let sessionEpoch = 0;
let inFlightSync: Promise<SyncOutcome> | null = null;
let channelsInitialized = false;

export function bumpSessionEpoch(): number {
  sessionEpoch += 1;
  return sessionEpoch;
}

export interface SyncOutcome {
  ok: boolean;
  cache: CachedTimetable | null;
  changeCount: number;
  newChanges: StoredTimetableChange[];
  authExpired: boolean;
  error?: string;
}

export async function ensureNotificationSetup(requestPermission: boolean): Promise<boolean> {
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
    channelsInitialized = true;
  }

  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!requestPermission) return false;
  const asked = await Notifications.requestPermissionsAsync();
  return asked.granted;
}

async function sendImmediateAlert(title: string, body: string): Promise<void> {
  await ensureNotificationSetup(false);
  await Notifications.scheduleNotificationAsync({
    content: { title, body, sound: 'default' },
    trigger: Platform.OS === 'android' ? { channelId: CHANNEL_CHANGES } : null,
  });
}

export async function sendTestNotification(): Promise<void> {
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

export function syncTimetable(options: { isBackground: boolean }): Promise<SyncOutcome> {
  if (inFlightSync) {
    return inFlightSync;
  }

  const run = async (): Promise<SyncOutcome> => {
    const startEpoch = sessionEpoch;
    try {
      const activeSession = await loadAuthSession();
      if (!activeSession) {
        return { ok: false, cache: null, changeCount: 0, newChanges: [], authExpired: true };
      }
      const expectedStudentId = activeSession.studentId;
      const previousCache = await loadCachedTimetable();

      const fetched = await fetchCurrentTimetable();

      // Guard against logout/account-switch (including re-login as same student) while fetch was in flight
      const latestSession = await loadAuthSession();
      if (startEpoch !== sessionEpoch || !latestSession || latestSession.studentId !== expectedStudentId) {
        return { ok: false, cache: null, changeCount: 0, newChanges: [], authExpired: false };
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
        return { ok: true, cache: previousCache, changeCount: 0, newChanges: [], authExpired: false };
      }

      const detectedAtIso = new Date().toISOString();
      const todayYmd = formatDateInHoChiMinh(new Date());
      const changes = diffTimetableChanges(previousSessions, fetched.sessions, todayYmd);

      const newCache: CachedTimetable = {
        studentId: fetched.studentId,
        semesterCode: fetched.semesterCode,
        semesterName: fetched.semesterName,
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

      return {
        ok: true,
        cache: newCache,
        changeCount: changes.length,
        newChanges: addedChanges,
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
        error: err instanceof Error ? err.message : 'Không thể đồng bộ thời khóa biểu.',
      };
    } finally {
      inFlightSync = null;
    }
  };

  inFlightSync = run();
  return inFlightSync;
}

export async function registerBackgroundSyncTask(): Promise<void> {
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
  try {
    const isRegistered = await TaskManager.isTaskRegisteredAsync(EIU_TIMETABLE_BACKGROUND_SYNC);
    if (isRegistered) {
      await BackgroundTask.unregisterTaskAsync(EIU_TIMETABLE_BACKGROUND_SYNC);
    }
  } catch {
    // Ignore when task wasn't registered (e.g. Expo Go)
  }
  await signOutGoogleSafely();
  try {
    await Notifications.cancelAllScheduledNotificationsAsync();
  } catch {
    // Ignore notification cancellation errors in unsupported environments
  }
  await Promise.all([
    clearAuthSession(),
    wipeSavedPassword(),
    clearCachedTimetable(),
    clearChangeHistory(),
    setAuthExpiredNotified(false),
  ]);
}

// Register task executor at top-level module scope so cold background wakeups find it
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
