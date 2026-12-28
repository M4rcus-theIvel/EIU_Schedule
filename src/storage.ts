import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { joinByteSafeChunks, splitIntoByteSafeChunks } from './secureChunking.ts';
import type {
  AuthSession,
  CachedTimetable,
  MorningTimeConfig,
  SavedCredentials,
} from './types.ts';

const SECURE_OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK,
};

const KEY_SESSION = 'eiu_auth_session';
const KEY_SAVED_CREDS = 'eiu_saved_credentials';
const KEY_CACHED_TIMETABLE = 'eiu_cached_timetable';
const KEY_MORNING_TIME = 'eiu_morning_time';
const KEY_AUTH_EXPIRED_NOTIFIED = 'eiu_auth_expired_notified';

export const DEFAULT_MORNING_TIME: MorningTimeConfig = { hour: 6, minute: 30 };

async function setSecureItem(key: string, value: string): Promise<void> {
  const countKey = `${key}__count`;
  const oldCountRaw = await SecureStore.getItemAsync(countKey, SECURE_OPTIONS);
  const oldCount = oldCountRaw ? Number.parseInt(oldCountRaw, 10) || 0 : 0;

  const chunks = splitIntoByteSafeChunks(value, 1500);
  // Write all new chunks before updating count so a killed background task never points to missing chunks
  for (let i = 0; i < chunks.length; i++) {
    await SecureStore.setItemAsync(`${key}__${i}`, chunks[i], SECURE_OPTIONS);
  }
  await SecureStore.setItemAsync(countKey, String(chunks.length), SECURE_OPTIONS);

  for (let i = chunks.length; i < oldCount; i++) {
    await SecureStore.deleteItemAsync(`${key}__${i}`, SECURE_OPTIONS);
  }
}

async function getSecureItem(key: string): Promise<string | null> {
  const countKey = `${key}__count`;
  const countRaw = await SecureStore.getItemAsync(countKey, SECURE_OPTIONS);
  if (!countRaw) return null;
  const count = Number.parseInt(countRaw, 10);
  if (!Number.isFinite(count) || count <= 0) return null;

  const chunks: string[] = [];
  for (let i = 0; i < count; i++) {
    const part = await SecureStore.getItemAsync(`${key}__${i}`, SECURE_OPTIONS);
    if (part === null) return null;
    chunks.push(part);
  }
  return joinByteSafeChunks(chunks);
}

async function deleteSecureItem(key: string): Promise<void> {
  const countKey = `${key}__count`;
  const countRaw = await SecureStore.getItemAsync(countKey, SECURE_OPTIONS);
  const count = countRaw ? Number.parseInt(countRaw, 10) || 0 : 0;
  for (let i = 0; i < count; i++) {
    await SecureStore.deleteItemAsync(`${key}__${i}`, SECURE_OPTIONS);
  }
  await SecureStore.deleteItemAsync(countKey, SECURE_OPTIONS);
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
