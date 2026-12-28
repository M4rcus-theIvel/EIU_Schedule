import AsyncStorage from '@react-native-async-storage/async-storage';
import { normalizeCourseCode, suggestPresetIdFromStudentId } from './builtInAuditPresets.ts';
import type {
  EiuCtdtData,
  EiuGradesData,
  OpenOfferingsSnapshot,
  RegistrationUserState,
  SavedCustomAuditTemplate,
  SchedulerPreferences,
  WatchedSectionItem,
} from './types.ts';

const KEY_USER_STATE_PREFIX = 'eiu_reg_state_v1_';
const KEY_VOLATILE_CACHE_PREFIX = 'eiu_reg_volatile_v1_';
const KEY_CUSTOM_TEMPLATES = 'eiu_reg_custom_templates_v1';
const MAX_CUSTOM_TEMPLATES = 10;

export const DEFAULT_SCHEDULER_PREFERENCES: SchedulerPreferences = {
  pinnedCourseCodes: [],
  excludedCourseCodes: [],
  minCredits: 12,
  maxCredits: 20,
  preferFreeDays: true,
  minimizeGaps: true,
  shiftPreference: 'any',
  onlyAvailableSeats: true,
  prioritizeUnlocks: true,
  showExcessElectivesOfCompletedGroups: false,
  estimateWaitingGradeAsPass: true,
  preferredLecturers: [],
  avoidedLecturers: [],
  busySlots: [],
};

export function createDefaultRegistrationState(studentId: string): RegistrationUserState {
  return {
    selectedPresetId: suggestPresetIdFromStudentId(studentId),
    ieltsScore: 6.0,
    manualOverrides: {},
    preferences: { ...DEFAULT_SCHEDULER_PREFERENCES },
    draftPlans: [],
    activeDraftId: null,
    watchlist: [],
    dismissedCoursesBySemester: {},
    waitingGradePassOverrides: {},
  };
}

function normalizeDismissedMap(raw: unknown): Record<string, string[]> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, string[]> = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!key || !Array.isArray(val)) continue;
    const codes = [...new Set(val.map((c) => normalizeCourseCode(typeof c === 'string' ? c : '')).filter(Boolean))];
    if (codes.length > 0) out[key] = codes;
  }
  return out;
}

function normalizeWaitingPassOverrides(raw: unknown): Record<string, boolean> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, boolean> = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    const code = normalizeCourseCode(key);
    if (code && typeof val === 'boolean') {
      out[code] = val;
    }
  }
  return out;
}

export async function loadRegistrationUserState(
  studentId: string,
): Promise<RegistrationUserState> {
  const defaults = createDefaultRegistrationState(studentId);
  try {
    const raw = await AsyncStorage.getItem(`${KEY_USER_STATE_PREFIX}${studentId}`);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<RegistrationUserState>;
    return {
      selectedPresetId:
        typeof parsed.selectedPresetId === 'string' && parsed.selectedPresetId
          ? parsed.selectedPresetId
          : defaults.selectedPresetId,
      ieltsScore:
        typeof parsed.ieltsScore === 'number' && Number.isFinite(parsed.ieltsScore)
          ? parsed.ieltsScore
          : defaults.ieltsScore,
      manualOverrides:
        parsed.manualOverrides && typeof parsed.manualOverrides === 'object'
          ? parsed.manualOverrides
          : {},
      preferences: {
        ...DEFAULT_SCHEDULER_PREFERENCES,
        ...(parsed.preferences ?? {}),
        showExcessElectivesOfCompletedGroups:
          parsed.preferences?.showExcessElectivesOfCompletedGroups === true,
        estimateWaitingGradeAsPass:
          parsed.preferences?.estimateWaitingGradeAsPass !== false,
      },
      draftPlans: Array.isArray(parsed.draftPlans) ? parsed.draftPlans : [],
      activeDraftId: typeof parsed.activeDraftId === 'string' ? parsed.activeDraftId : null,
      watchlist: Array.isArray(parsed.watchlist) ? parsed.watchlist : [],
      dismissedCoursesBySemester: normalizeDismissedMap(parsed.dismissedCoursesBySemester),
      waitingGradePassOverrides: normalizeWaitingPassOverrides(parsed.waitingGradePassOverrides),
    };
  } catch {
    return defaults;
  }
}

export async function saveRegistrationUserState(
  studentId: string,
  state: RegistrationUserState,
): Promise<void> {
  try {
    await AsyncStorage.setItem(`${KEY_USER_STATE_PREFIX}${studentId}`, JSON.stringify(state));
  } catch {
    // Gracefully handle storage quota errors
  }
}

export async function loadCustomAuditTemplates(): Promise<SavedCustomAuditTemplate[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY_CUSTOM_TEMPLATES);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedCustomAuditTemplate[]) : [];
  } catch {
    return [];
  }
}

export async function saveCustomAuditTemplate(
  template: SavedCustomAuditTemplate,
): Promise<SavedCustomAuditTemplate[]> {
  const existing = await loadCustomAuditTemplates();
  const filtered = existing.filter((t) => t.id !== template.id);
  const updated = [template, ...filtered].slice(0, MAX_CUSTOM_TEMPLATES);
  try {
    await AsyncStorage.setItem(KEY_CUSTOM_TEMPLATES, JSON.stringify(updated));
  } catch {
    throw new Error('Không đủ bộ nhớ máy để lưu thêm mẫu Audit mới.');
  }
  return updated;
}

export async function deleteCustomAuditTemplate(
  templateId: string,
): Promise<SavedCustomAuditTemplate[]> {
  const existing = await loadCustomAuditTemplates();
  const updated = existing.filter((t) => t.id !== templateId);
  try {
    await AsyncStorage.setItem(KEY_CUSTOM_TEMPLATES, JSON.stringify(updated));
  } catch {
    // Ignore delete failure
  }
  return updated;
}

export interface VolatileRegistrationCache {
  studentId: string;
  grades: EiuGradesData | null;
  ctdt: EiuCtdtData | null;
  offerings: OpenOfferingsSnapshot | null;
  registeredCodes: string[];
  updatedAt: string;
}

export async function loadVolatileRegistrationCache(
  studentId: string,
): Promise<VolatileRegistrationCache | null> {
  try {
    const raw = await AsyncStorage.getItem(`${KEY_VOLATILE_CACHE_PREFIX}${studentId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as VolatileRegistrationCache;
    if (parsed?.studentId !== studentId) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function saveVolatileRegistrationCache(
  cache: VolatileRegistrationCache,
): Promise<void> {
  try {
    await AsyncStorage.setItem(
      `${KEY_VOLATILE_CACHE_PREFIX}${cache.studentId}`,
      JSON.stringify(cache),
    );
  } catch {
    // Ignore cache overflow (large offerings list can still live in memory)
  }
}

export async function clearVolatileRegistrationCache(studentId?: string): Promise<void> {
  try {
    if (studentId) {
      await AsyncStorage.removeItem(`${KEY_VOLATILE_CACHE_PREFIX}${studentId}`);
      return;
    }
    const keys = await AsyncStorage.getAllKeys();
    const toRemove = keys.filter((k) => k.startsWith(KEY_VOLATILE_CACHE_PREFIX));
    if (toRemove.length > 0) {
      await AsyncStorage.multiRemove(toRemove);
    }
  } catch {
    // Ignore cleanup errors
  }
}

export async function resetStudentRegistrationPlanningData(studentId: string): Promise<void> {
  try {
    await AsyncStorage.removeItem(`${KEY_USER_STATE_PREFIX}${studentId}`);
  } catch {
    // Ignore cleanup errors
  }
}

export async function updateWatchlistItems(
  studentId: string,
  updater: (prev: WatchedSectionItem[]) => WatchedSectionItem[],
): Promise<WatchedSectionItem[]> {
  const state = await loadRegistrationUserState(studentId);
  const next = updater(state.watchlist);
  await saveRegistrationUserState(studentId, { ...state, watchlist: next });
  return next;
}
