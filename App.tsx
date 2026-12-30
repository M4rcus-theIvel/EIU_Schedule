import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  AppState,
  Dimensions,
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  StatusBar as RNStatusBar,
  StyleSheet,
  Text,
  TextInput,
  useColorScheme,
  View,
} from 'react-native';
import { AnimatedSegmentedBar } from './src/components/AnimatedSegmentedBar.tsx';
import { ChangeHistoryModal, type ChangeHistoryFilter } from './src/components/ChangeHistoryModal.tsx';
import { ClassCard } from './src/components/ClassCard.tsx';
import { ExamScheduleView } from './src/components/ExamScheduleView.tsx';
import { GradesTabView, type GradeFocusTarget } from './src/components/GradesTabView.tsx';
import {
  BellIcon,
  CalendarTabIcon,
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CloseIcon,
  CompassRegIcon,
  GradesTabIcon,
  MoonIcon,
  RefreshIcon,
  SlidersIcon,
  SunIcon,
} from './src/components/Icons.tsx';
import { AmbientBackdrop, GlassSurface } from './src/components/LiquidGlass.tsx';
import { RegistrationHubView } from './src/components/registration/RegistrationHubView.tsx';
import { WeekAgendaView } from './src/components/WeekAgendaView.tsx';
import type { CachedExamSchedule } from './src/exams/types.ts';
import { buildCourseCatalog } from './src/grades/courseCatalog.ts';
import { collectExcludedTranscriptKeys, isExcludedActivityCourseCode } from './src/grades/excludedCourses.ts';
import { normalizeTranscript } from './src/grades/gradeLogic.ts';
import type { CachedGrades, TranscriptRealtimeContext } from './src/grades/types.ts';
import { fetchStudentCtdt } from './src/registration/aaoRegistrationApi.ts';
import { normalizeCourseCode } from './src/registration/builtInAuditPresets.ts';
import {
  loadCustomAuditTemplates,
  loadVolatileRegistrationCache,
  saveVolatileRegistrationCache,
} from './src/registration/storage.ts';
import type {
  EiuCtdtData,
  OpenOfferingsSnapshot,
  SavedCustomAuditTemplate,
} from './src/registration/types.ts';
import {
  EIU_FORGET_PASS_URL,
  GoogleAudienceRejectedError,
  GoogleCancelledError,
  GoogleNotConfiguredError,
  ensureGoogleSigninConfigured,
  getAuthEpoch,
  getCustomGoogleWebClientId,
  getEffectiveGoogleWebClientId,
  getGoogleAuthDiagnostics,
  isGoogleSignInConfigured,
  loginWithGoogleInteractive,
  loginWithPassword,
  restoreOrAutoLoginSession,
  saveCustomGoogleWebClientId,
} from './src/eiuApi.ts';
import {
  bumpSessionEpoch,
  ensureNotificationSetup,
  logoutAndCleanup,
  openOrFetchPrintedTranscriptPdf,
  registerBackgroundSyncTask,
  rescheduleMorningNotifications,
  sendTestNotification,
  syncStudentExamSchedule,
  syncStudentGrades,
  syncTimetable,
  type GradesSyncOutcome,
} from './src/notificationsAndSync.ts';
import { exportPdfBytes } from './src/registration/fileExport.ts';
import {
  DEFAULT_MORNING_TIME,
  clearChangeHistory,
  loadAuthSession,
  loadCachedExamSchedule,
  loadCachedGrades,
  loadCachedTimetable,
  loadChangeHistory,
  loadGradeNotificationMode,
  loadMorningTime,
  loadThemePreference,
  markAllChangesRead,
  markGradeChangesReadForCourse,
  saveGradeNotificationMode,
  saveMorningTime,
  saveThemePreference,
} from './src/storage.ts';
import { getAppTheme } from './src/theme.ts';
import {
  addDaysYmd,
  formatDateInHoChiMinh,
  formatShortDm,
  formatShortWeekdayLabel,
  formatVietnameseDayLabel,
  getClassesForDate,
  getDayOfWeekFromYmd,
  getWeekDatesFromYmd,
} from './src/timetableLogic.ts';
import type {
  AuthSession,
  CachedTimetable,
  GradeNotificationMode,
  MorningTimeConfig,
  ResolvedTheme,
  StoredTimetableChange,
  ThemePreference,
} from './src/types.ts';
import { openExternalUrl } from './src/utils/links.ts';

type ViewMode = 'day' | 'week' | 'exam';
type AppMainTab = 'timetable' | 'grades' | 'registration';

const ANDROID_TOP_INSET =
  Platform.OS === 'android' ? Math.max(RNStatusBar.currentHeight ?? 0, 36) : 0;

const MORNING_PRESETS: MorningTimeConfig[] = [
  { hour: 6, minute: 0 },
  { hour: 6, minute: 30 },
  { hour: 7, minute: 0 },
  { hour: 7, minute: 30 },
];

const THEME_OPTIONS: Array<{ value: ThemePreference; label: string }> = [
  { value: 'system', label: 'Tự động' },
  { value: 'light', label: 'Sáng' },
  { value: 'dark', label: 'Tối' },
];

const GRADE_NOTIF_OPTIONS: Array<{ value: GradeNotificationMode; label: string }> = [
  { value: 'all', label: 'Mọi cập nhật' },
  { value: 'final_only', label: 'Chỉ tổng kết' },
  { value: 'off', label: 'Tắt' },
];

const AUTO_SYNC_COOLDOWN_MS = 15 * 60 * 1000;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatTimeConfig(cfg: MorningTimeConfig): string {
  return `${pad2(cfg.hour)}:${pad2(cfg.minute)}`;
}

function formatSyncedAt(iso: string | undefined): string {
  if (!iso) return 'Chưa đồng bộ';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return 'Chưa đồng bộ';
  return `${pad2(dt.getHours())}:${pad2(dt.getMinutes())} ${pad2(dt.getDate())}/${pad2(dt.getMonth() + 1)}`;
}

function shiftMorningTime(cfg: MorningTimeConfig, deltaMinutes: number): MorningTimeConfig {
  const total = (((cfg.hour * 60 + cfg.minute + deltaMinutes) % 1440) + 1440) % 1440;
  return { hour: Math.floor(total / 60), minute: total % 60 };
}

export default function App() {
  const systemScheme = useColorScheme();
  const [themePreference, setThemePreference] = useState<ThemePreference>('system');
  const resolvedMode: ResolvedTheme =
    themePreference === 'system' ? (systemScheme === 'dark' ? 'dark' : 'light') : themePreference;
  const theme = useMemo(() => getAppTheme(resolvedMode), [resolvedMode]);

  const [booting, setBooting] = useState(true);
  const [session, setSession] = useState<AuthSession | null>(null);
  const [cache, setCache] = useState<CachedTimetable | null>(null);
  const [gradesCache, setGradesCache] = useState<CachedGrades | null>(null);
  const [examCache, setExamCache] = useState<CachedExamSchedule | null>(null);
  const [catalogCtdt, setCatalogCtdt] = useState<EiuCtdtData | null>(null);
  const [catalogOfferings, setCatalogOfferings] = useState<OpenOfferingsSnapshot | null>(null);
  const [catalogCustomTemplates, setCatalogCustomTemplates] = useState<SavedCustomAuditTemplate[]>([]);
  const [gradeNotifMode, setGradeNotifMode] = useState<GradeNotificationMode>('all');
  const [morningTime, setMorningTime] = useState<MorningTimeConfig>(DEFAULT_MORNING_TIME);
  const [changeHistory, setChangeHistory] = useState<StoredTimetableChange[]>([]);
  const [focusGradeTarget, setFocusGradeTarget] = useState<GradeFocusTarget | null>(null);
  const [historyInitialFilter, setHistoryInitialFilter] = useState<ChangeHistoryFilter>('all');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const catalogFetchInFlightRef = useRef<string | null>(null);

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberPassword, setRememberPassword] = useState(true);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');

  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState('');
  const [authExpiredBanner, setAuthExpiredBanner] = useState(false);

  const todayYmd = formatDateInHoChiMinh(new Date(nowMs));
  const [selectedDate, setSelectedDate] = useState(todayYmd);
  const [viewMode, setViewMode] = useState<ViewMode>('day');
  const [activeTab, setActiveTab] = useState<AppMainTab>('timetable');

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [googleGuideOpen, setGoogleGuideOpen] = useState(false);
  const [googleGuideMessage, setGoogleGuideMessage] = useState('');
  const [customGoogleClientId, setCustomGoogleClientId] = useState('');
  const [googleConfigMsg, setGoogleConfigMsg] = useState('');

  const sessionRef = useRef<AuthSession | null>(null);
  sessionRef.current = session;
  const syncingRef = useRef(false);
  syncingRef.current = syncing;
  const authExpiredBannerRef = useRef(false);
  authExpiredBannerRef.current = authExpiredBanner;
  const lastSyncAttemptTsRef = useRef(0);

  const translateX = useRef(new Animated.Value(0)).current;
  const contentOpacity = useRef(new Animated.Value(1)).current;
  const pullUpY = useRef(new Animated.Value(0)).current;
  const activeAnimRef = useRef<Animated.CompositeAnimation | null>(null);
  const currentDragXRef = useRef(0);
  const stageWidthRef = useRef(Math.max(280, Dimensions.get('window').width - 32));
  const gestureAxisRef = useRef<'x' | 'y' | null>(null);
  const lastTodayJumpTsRef = useRef(0);
  const pullUpVisibleRef = useRef(false);
  const pullUpArmedRef = useRef(false);
  const scrollMetricsRef = useRef({
    offsetY: 0,
    contentHeight: 0,
    viewportHeight: 0,
    hasContentSize: false,
    hasLayout: false,
  });

  const [pullUpVisible, setPullUpVisible] = useState(false);
  const [pullUpArmed, setPullUpArmed] = useState(false);

  const setPullUpState = useCallback((visible: boolean, armed: boolean) => {
    if (pullUpVisibleRef.current !== visible) {
      pullUpVisibleRef.current = visible;
      setPullUpVisible(visible);
    }
    if (pullUpArmedRef.current !== armed) {
      pullUpArmedRef.current = armed;
      setPullUpArmed(armed);
    }
  }, []);

  const isScrollAtBottom = useCallback(() => {
    const m = scrollMetricsRef.current;
    if (!m.hasContentSize || !m.hasLayout || m.viewportHeight <= 0) return false;
    return m.offsetY >= Math.max(0, m.contentHeight - m.viewportHeight) - 12;
  }, []);

  const stopActiveAnimation = useCallback(() => {
    if (activeAnimRef.current) {
      activeAnimRef.current.stop();
      activeAnimRef.current = null;
    }
  }, []);

  const refreshLocalState = useCallback(async (studentId: string) => {
    const [storedCache, storedGrades, storedExams, storedHistory, storedRegCache, storedTemplates] =
      await Promise.all([
        loadCachedTimetable(),
        loadCachedGrades(),
        loadCachedExamSchedule(),
        loadChangeHistory(studentId),
        loadVolatileRegistrationCache(studentId),
        loadCustomAuditTemplates(),
      ]);
    if (storedCache && storedCache.studentId === studentId) {
      setCache(storedCache);
    }
    if (storedGrades && storedGrades.studentId === studentId) {
      setGradesCache(storedGrades);
    }
    if (storedExams && storedExams.studentId === studentId) {
      setExamCache(storedExams);
    }
    if (storedRegCache && storedRegCache.studentId === studentId) {
      if (storedRegCache.ctdt) setCatalogCtdt(storedRegCache.ctdt);
      if (storedRegCache.offerings) setCatalogOfferings(storedRegCache.offerings);
    }
    setCatalogCustomTemplates(storedTemplates);
    setChangeHistory(storedHistory);
  }, []);

  const ensureCatalogLoaded = useCallback(async () => {
    const active = sessionRef.current;
    if (!active) return;
    const studentId = active.studentId;
    if (catalogFetchInFlightRef.current === studentId) return;

    const [storedReg, storedTemplates] = await Promise.all([
      loadVolatileRegistrationCache(studentId),
      loadCustomAuditTemplates(),
    ]);
    if (sessionRef.current?.studentId !== studentId) return;
    setCatalogCustomTemplates(storedTemplates);
    if (storedReg?.offerings) setCatalogOfferings(storedReg.offerings);
    if (storedReg?.ctdt) {
      setCatalogCtdt(storedReg.ctdt);
      return;
    }

    catalogFetchInFlightRef.current = studentId;
    const startEpoch = getAuthEpoch();
    try {
      const fetchedCtdt = await fetchStudentCtdt();
      if (startEpoch !== getAuthEpoch() || sessionRef.current?.studentId !== studentId) {
        return;
      }
      setCatalogCtdt(fetchedCtdt);
      const latest = await loadVolatileRegistrationCache(studentId);
      await saveVolatileRegistrationCache({
        studentId,
        grades: latest?.grades ?? gradesCache?.data ?? null,
        ctdt: fetchedCtdt,
        offerings: latest?.offerings ?? null,
        registeredCodes: latest?.registeredCodes ?? [],
        updatedAt: new Date().toISOString(),
      });
    } catch (err) {
      if (err instanceof Error && err.name === 'AuthExpiredError') {
        setAuthExpiredBanner(true);
      }
    } finally {
      if (catalogFetchInFlightRef.current === studentId) {
        catalogFetchInFlightRef.current = null;
      }
    }
  }, [gradesCache]);

  const runSync = useCallback(
    async (_isRefresh = false) => {
      lastSyncAttemptTsRef.current = Date.now();
      setSyncing(true);
      setSyncError('');
      const outcome = await syncTimetable({ isBackground: false });
      setSyncing(false);
      if (outcome.ok && outcome.cache) {
        setCache(outcome.cache);
        if (outcome.gradesCache) {
          setGradesCache(outcome.gradesCache);
        }
        if (outcome.examCache) {
          setExamCache(outcome.examCache);
        }
        setAuthExpiredBanner(false);
        const [latestHistory, freshSession, latestGrades, latestExams] = await Promise.all([
          loadChangeHistory(outcome.cache.studentId),
          loadAuthSession(),
          outcome.gradesCache ? Promise.resolve(outcome.gradesCache) : loadCachedGrades(),
          outcome.examCache ? Promise.resolve(outcome.examCache) : loadCachedExamSchedule(),
        ]);
        setChangeHistory(latestHistory);
        if (latestGrades && latestGrades.studentId === outcome.cache.studentId) {
          setGradesCache(latestGrades);
        }
        if (latestExams && latestExams.studentId === outcome.cache.studentId) {
          setExamCache(latestExams);
        }
        if (freshSession && freshSession.studentId === outcome.cache.studentId) {
          setSession(freshSession);
        }
        return;
      }
      if (outcome.authExpired) {
        const currentId = sessionRef.current?.studentId ?? '';
        if (currentId) {
          setUsername((prev) => prev || currentId);
        }
        setAuthExpiredBanner(true);
        setSyncError(outcome.error || 'Phiên đăng nhập đã hết hạn.');
      } else if (outcome.error) {
        setSyncError(outcome.error);
      }
    },
    [],
  );

  const runExamSync = useCallback(async (semesterCode?: number, semesterName?: string) => {
    const active = sessionRef.current;
    if (!active) return;
    setSyncing(true);
    try {
      const outcome = await syncStudentExamSchedule({
        semesterCode,
        semesterName,
        preferredActiveSemesterCode: cache?.semesterCode,
      });
      if (outcome.authExpired) {
        setAuthExpiredBanner(true);
      } else if (outcome.ok && outcome.cache && outcome.cache.studentId === active.studentId) {
        setExamCache(outcome.cache);
      }
    } finally {
      setSyncing(false);
    }
  }, [cache?.semesterCode]);

  const handleSelectExamSemester = useCallback(
    (semesterCode: number, semesterName: string) => {
      if (examCache?.bySemester?.[String(semesterCode)]) {
        return;
      }
      void runExamSync(semesterCode, semesterName);
    },
    [examCache?.bySemester, runExamSync],
  );

  const runGradesSync = useCallback(async (): Promise<GradesSyncOutcome> => {
    const outcome = await syncStudentGrades({ isBackground: false });
    if (outcome.ok && outcome.cache) {
      setGradesCache(outcome.cache);
      const latestHistory = await loadChangeHistory(outcome.cache.studentId);
      setChangeHistory(latestHistory);
    } else if (outcome.authExpired) {
      setAuthExpiredBanner(true);
    }
    return outcome;
  }, []);

  const handleOpenPrintedPdf = useCallback(async (): Promise<{ ok: boolean; message?: string }> => {
    const active = sessionRef.current;
    if (!active) {
      return { ok: false, message: 'Chưa đăng nhập.' };
    }
    const outcome = await openOrFetchPrintedTranscriptPdf();
    if (outcome.authExpired) {
      setAuthExpiredBanner(true);
      return { ok: false, message: outcome.error || 'Phiên đăng nhập đã hết hạn.' };
    }
    if (outcome.updatedCache && outcome.updatedCache.studentId === active.studentId) {
      setGradesCache(outcome.updatedCache);
      if (outcome.newChanges.length > 0) {
        const latestHistory = await loadChangeHistory(active.studentId);
        setChangeHistory(latestHistory);
      }
    }
    if (!outcome.ok || !outcome.pdfBytes) {
      return { ok: false, message: outcome.error || 'Không tải được file PDF bảng điểm.' };
    }
    try {
      const exported = await exportPdfBytes(
        outcome.pdfBytes,
        `EIU_InBangDiem_${active.studentId}.pdf`,
      );
      return {
        ok: true,
        message:
          exported.method === 'web_open'
            ? 'Đã mở bản In PDF bảng điểm gốc từ cổng AAO.'
            : exported.method === 'web_download'
              ? `Đã tải xuống ${exported.filename} (bản In PDF gốc).`
              : `Đã xuất ${exported.filename} để xem hoặc lưu trên máy.`,
      };
    } catch (err: unknown) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : 'Không thể mở file PDF trên thiết bị này.',
      };
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    // Preload Google Sign-In SDK (GIS script on Web) before user clicks login button
    ensureGoogleSigninConfigured();
    if (Platform.OS === 'web') {
      setCustomGoogleClientId(getCustomGoogleWebClientId());
    }
    (async () => {
      const [
        restored,
        storedCache,
        storedGrades,
        storedExams,
        storedMorning,
        storedTheme,
        storedGradeNotif,
      ] = await Promise.all([
        restoreOrAutoLoginSession(),
        loadCachedTimetable(),
        loadCachedGrades(),
        loadCachedExamSchedule(),
        loadMorningTime(),
        loadThemePreference(),
        loadGradeNotificationMode(),
      ]);
      if (!mounted) return;
      setThemePreference(storedTheme);
      setMorningTime(storedMorning);
      setGradeNotifMode(storedGradeNotif);
      const storedSession = restored.session;
      if (storedSession) {
        setSession(storedSession);
        if (storedCache && storedCache.studentId === storedSession.studentId) {
          setCache(storedCache);
        }
        if (storedGrades && storedGrades.studentId === storedSession.studentId) {
          setGradesCache(storedGrades);
        }
        if (storedExams && storedExams.studentId === storedSession.studentId) {
          setExamCache(storedExams);
        }
        const [storedHistory, storedRegCache, storedTemplates] = await Promise.all([
          loadChangeHistory(storedSession.studentId),
          loadVolatileRegistrationCache(storedSession.studentId),
          loadCustomAuditTemplates(),
        ]);
        if (!mounted) return;
        if (storedRegCache && storedRegCache.studentId === storedSession.studentId) {
          if (storedRegCache.ctdt) setCatalogCtdt(storedRegCache.ctdt);
          if (storedRegCache.offerings) setCatalogOfferings(storedRegCache.offerings);
        }
        setCatalogCustomTemplates(storedTemplates);
        setChangeHistory(storedHistory);
        setBooting(false);
        void ensureNotificationSetup(true);
        void registerBackgroundSyncTask();
        void runSync(false);
      } else {
        if (restored.prefillUsername) {
          setUsername(restored.prefillUsername);
        }
        setBooting(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [runSync]);

  // Foreground-only 30-second realtime clock for `studying -> waiting` exam transitions & midnight todayYmd rollover
  useEffect(() => {
    let appActive = AppState.currentState !== 'background' && AppState.currentState !== 'inactive';
    const id = setInterval(() => {
      if (!appActive) return;
      if (Platform.OS === 'web' && typeof document !== 'undefined' && document.visibilityState !== 'visible') {
        return;
      }
      setNowMs(Date.now());
    }, 30_000);
    const sub = AppState.addEventListener('change', (nextState) => {
      appActive = nextState === 'active';
      if (appActive) {
        setNowMs(Date.now());
      }
    });
    return () => {
      clearInterval(id);
      sub.remove();
    };
  }, []);

  // Reload cached timetable/grades and background-detected changes when returning to foreground
  // and politely trigger sync if last attempt was >= 15 minutes ago
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active' && sessionRef.current) {
        void refreshLocalState(sessionRef.current.studentId);
        if (
          !authExpiredBannerRef.current &&
          !syncingRef.current &&
          Date.now() - lastSyncAttemptTsRef.current >= AUTO_SYNC_COOLDOWN_MS
        ) {
          void runSync(false);
        }
      }
    });
    return () => {
      sub.remove();
    };
  }, [refreshLocalState, runSync]);

  // Polite foreground interval on Web so open tabs detect grade updates every 15 minutes
  useEffect(() => {
    if (Platform.OS !== 'web' || !session) return;
    const id = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
        return;
      }
      if (
        !authExpiredBannerRef.current &&
        !syncingRef.current &&
        Date.now() - lastSyncAttemptTsRef.current >= AUTO_SYNC_COOLDOWN_MS
      ) {
        void runSync(false);
      }
    }, AUTO_SYNC_COOLDOWN_MS);
    return () => clearInterval(id);
  }, [session, runSync]);

  const runDirectionalTransition = useCallback(
    (direction: 1 | -1, onMidpoint: () => void, releaseVx = 0) => {
      const w = stageWidthRef.current || 360;
      const baseDrag = Math.abs(currentDragXRef.current);
      const exitX =
        direction > 0
          ? -Math.max(baseDrag + 40, w * 0.34)
          : Math.max(baseDrag + 40, w * 0.34);
      const enterX = -exitX * 0.55;

      stopActiveAnimation();
      const exitAnim = Animated.parallel([
        Animated.timing(translateX, {
          toValue: exitX,
          duration: 105,
          useNativeDriver: true,
        }),
        Animated.timing(contentOpacity, {
          toValue: 0.32,
          duration: 105,
          useNativeDriver: true,
        }),
      ]);
      activeAnimRef.current = exitAnim;
      exitAnim.start(({ finished }) => {
        if (!finished) return;
        onMidpoint();
        currentDragXRef.current = 0;
        translateX.setValue(enterX);
        const enterAnim = Animated.parallel([
          Animated.spring(translateX, {
            toValue: 0,
            damping: 26,
            stiffness: 310,
            mass: 0.75,
            velocity: Math.min(2.4, Math.abs(releaseVx)),
            useNativeDriver: true,
          }),
          Animated.timing(contentOpacity, {
            toValue: 1,
            duration: 165,
            useNativeDriver: true,
          }),
        ]);
        activeAnimRef.current = enterAnim;
        enterAnim.start(() => {
          if (activeAnimRef.current === enterAnim) {
            activeAnimRef.current = null;
          }
        });
      });
    },
    [contentOpacity, stopActiveAnimation, translateX],
  );

  const animateShift = useCallback(
    (deltaUnits: number, releaseVx = 0) => {
      const deltaDays = viewMode === 'day' ? deltaUnits : deltaUnits * 7;
      const dir: 1 | -1 = deltaUnits > 0 ? 1 : -1;
      runDirectionalTransition(
        dir,
        () => setSelectedDate((prev) => addDaysYmd(prev, deltaDays)),
        releaseVx,
      );
    },
    [runDirectionalTransition, viewMode],
  );

  const animateToDate = useCallback(
    (targetYmd: string) => {
      if (targetYmd === selectedDate) {
        currentDragXRef.current = 0;
        translateX.setValue(0);
        contentOpacity.setValue(1);
        return;
      }
      const dir: 1 | -1 = targetYmd > selectedDate ? 1 : -1;
      runDirectionalTransition(dir, () => setSelectedDate(targetYmd), 0);
    },
    [contentOpacity, runDirectionalTransition, selectedDate, translateX],
  );

  const triggerJumpToToday = useCallback(() => {
    const now = Date.now();
    if (now - lastTodayJumpTsRef.current < 600) return;
    lastTodayJumpTsRef.current = now;
    animateToDate(todayYmd);
  }, [animateToDate, todayYmd]);

  const springReset = useCallback(() => {
    stopActiveAnimation();
    currentDragXRef.current = 0;
    const anim = Animated.parallel([
      Animated.spring(translateX, {
        toValue: 0,
        damping: 24,
        stiffness: 300,
        mass: 0.78,
        useNativeDriver: true,
      }),
      Animated.timing(contentOpacity, {
        toValue: 1,
        duration: 120,
        useNativeDriver: true,
      }),
      Animated.spring(pullUpY, {
        toValue: 0,
        damping: 22,
        stiffness: 300,
        mass: 0.78,
        useNativeDriver: true,
      }),
    ]);
    activeAnimRef.current = anim;
    anim.start(() => {
      if (activeAnimRef.current === anim) {
        activeAnimRef.current = null;
      }
    });
    setPullUpState(false, false);
  }, [contentOpacity, pullUpY, setPullUpState, stopActiveAnimation, translateX]);

  const swipeHandlerRef = useRef({
    viewMode,
    selectedDate,
    todayYmd,
    animateShift,
    triggerJumpToToday,
    springReset,
    stopActiveAnimation,
    canPullUpToToday: (() => false) as () => boolean,
    setPullUpState,
  });
  swipeHandlerRef.current = {
    viewMode,
    selectedDate,
    todayYmd,
    animateShift,
    triggerJumpToToday,
    springReset,
    stopActiveAnimation,
    canPullUpToToday: () =>
      viewMode === 'day' && selectedDate !== todayYmd && isScrollAtBottom(),
    setPullUpState,
  };

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_evt, gs) => {
        if (swipeHandlerRef.current.viewMode === 'exam') return false;
        if (Math.abs(gs.dx) > 16 && Math.abs(gs.dx) > 1.45 * Math.abs(gs.dy)) {
          gestureAxisRef.current = 'x';
          return true;
        }
        if (
          Platform.OS !== 'web' &&
          swipeHandlerRef.current.canPullUpToToday() &&
          gs.dy < -18 &&
          Math.abs(gs.dy) > 1.45 * Math.abs(gs.dx)
        ) {
          gestureAxisRef.current = 'y';
          return true;
        }
        return false;
      },
      onMoveShouldSetPanResponder: (_evt, gs) => {
        if (swipeHandlerRef.current.viewMode === 'exam') return false;
        if (Math.abs(gs.dx) > 16 && Math.abs(gs.dx) > 1.45 * Math.abs(gs.dy)) {
          gestureAxisRef.current = 'x';
          return true;
        }
        if (
          swipeHandlerRef.current.canPullUpToToday() &&
          gs.dy < -18 &&
          Math.abs(gs.dy) > 1.45 * Math.abs(gs.dx)
        ) {
          gestureAxisRef.current = 'y';
          return true;
        }
        return false;
      },
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        swipeHandlerRef.current.stopActiveAnimation();
      },
      onPanResponderMove: (_evt, gs) => {
        if (gestureAxisRef.current === 'y') {
          const dy = Math.max(-86, Math.min(0, gs.dy * 0.48));
          pullUpY.setValue(dy);
          swipeHandlerRef.current.setPullUpState(true, gs.dy <= -64);
          return;
        }
        const w = stageWidthRef.current || 360;
        const drag = Math.max(-w * 0.72, Math.min(w * 0.72, gs.dx * 0.82));
        currentDragXRef.current = drag;
        translateX.setValue(drag);
        contentOpacity.setValue(Math.max(0.68, 1 - Math.abs(drag) / (w * 1.6)));
      },
      onPanResponderRelease: (_evt, gs) => {
        const axis = gestureAxisRef.current;
        gestureAxisRef.current = null;
        if (axis === 'y') {
          const shouldJump = gs.dy <= -64 || (gs.dy <= -30 && gs.vy <= -0.55);
          Animated.spring(pullUpY, {
            toValue: 0,
            damping: 22,
            stiffness: 300,
            mass: 0.78,
            useNativeDriver: true,
          }).start();
          swipeHandlerRef.current.setPullUpState(false, false);
          if (shouldJump) {
            swipeHandlerRef.current.triggerJumpToToday();
          }
          return;
        }
        if (gs.dx <= -52 || gs.vx <= -0.42) {
          swipeHandlerRef.current.animateShift(1, gs.vx);
        } else if (gs.dx >= 52 || gs.vx >= 0.42) {
          swipeHandlerRef.current.animateShift(-1, gs.vx);
        } else {
          swipeHandlerRef.current.springReset();
        }
      },
      onPanResponderTerminate: () => {
        gestureAxisRef.current = null;
        swipeHandlerRef.current.springReset();
      },
    }),
  ).current;

  const handleSetTheme = async (nextPref: ThemePreference) => {
    setThemePreference(nextPref);
    try {
      await saveThemePreference(nextPref);
    } catch {
      // Non-fatal UI preference write error
    }
  };

  const handleQuickToggleTheme = () => {
    const nextPref: ThemePreference = resolvedMode === 'dark' ? 'light' : 'dark';
    void handleSetTheme(nextPref);
  };

  const handleSetGradeNotifMode = async (mode: GradeNotificationMode) => {
    setGradeNotifMode(mode);
    await saveGradeNotificationMode(mode);
  };

  const handlePasswordLogin = async () => {
    setAuthError('');
    setAuthBusy(true);
    try {
      bumpSessionEpoch();
      const newSession = await loginWithPassword(username, password, rememberPassword);
      setGradesCache(null);
      setExamCache(null);
      setCatalogCtdt(null);
      setCatalogOfferings(null);
      setFocusGradeTarget(null);
      setSession(newSession);
      setPassword('');
      setAuthExpiredBanner(false);
      setChangeHistory([]);
      setSelectedDate(formatDateInHoChiMinh(new Date()));
      await ensureNotificationSetup(true);
      await registerBackgroundSyncTask();
      await runSync(false);
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : 'Đăng nhập thất bại.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleGoogleLogin = async () => {
    setAuthError('');
    if (!isGoogleSignInConfigured()) {
      setGoogleGuideMessage(
        'Bản build này chưa được điền biến môi trường Google Client ID. Bạn có thể cấu hình theo 3 bước bên dưới hoặc đặt mật khẩu AAO qua email trường để dùng ngay.',
      );
      setGoogleGuideOpen(true);
      return;
    }
    setAuthBusy(true);
    try {
      bumpSessionEpoch();
      const newSession = await loginWithGoogleInteractive();
      setGradesCache(null);
      setExamCache(null);
      setCatalogCtdt(null);
      setCatalogOfferings(null);
      setFocusGradeTarget(null);
      setSession(newSession);
      setAuthExpiredBanner(false);
      setChangeHistory([]);
      setSelectedDate(formatDateInHoChiMinh(new Date()));
      await ensureNotificationSetup(true);
      await registerBackgroundSyncTask();
      await runSync(false);
    } catch (err: unknown) {
      if (err instanceof GoogleCancelledError) return;
      if (err instanceof GoogleNotConfiguredError || err instanceof GoogleAudienceRejectedError) {
        setGoogleGuideMessage(err.message);
        setGoogleGuideOpen(true);
        return;
      }
      setAuthError(err instanceof Error ? err.message : 'Đăng nhập Google thất bại.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleUpdateMorningTime = async (nextTime: MorningTimeConfig) => {
    setMorningTime(nextTime);
    await saveMorningTime(nextTime);
    if (cache?.sessions) {
      try {
        await rescheduleMorningNotifications(cache.sessions, nextTime);
      } catch {
        // Ignore if permissions denied; UI already displays updated target time
      }
    }
  };

  const handleTestNotification = async () => {
    try {
      await sendTestNotification();
      Alert.alert('Đã gửi', 'Kiểm tra thanh thông báo của điện thoại.');
    } catch (err: unknown) {
      Alert.alert('Chưa thể gửi', err instanceof Error ? err.message : 'Không rõ lỗi.');
    }
  };

  const handleMarkAllChangesRead = async () => {
    if (!session) return;
    const updated = await markAllChangesRead(session.studentId);
    setChangeHistory(updated);
  };

  const handleMarkGradeCourseRead = useCallback(
    async (courseKey: string, subjectCode: string) => {
      if (!sessionRef.current) return;
      const updated = await markGradeChangesReadForCourse(
        sessionRef.current.studentId,
        courseKey,
        subjectCode,
      );
      setChangeHistory(updated);
    },
    [],
  );

  const handleClearChanges = async () => {
    await clearChangeHistory();
    setChangeHistory([]);
  };

  const handleLogout = async () => {
    setSettingsOpen(false);
    setHistoryOpen(false);
    await logoutAndCleanup();
    setSession(null);
    setCache(null);
    setGradesCache(null);
    setExamCache(null);
    setCatalogCtdt(null);
    setCatalogOfferings(null);
    setFocusGradeTarget(null);
    setChangeHistory([]);
    setAuthExpiredBanner(false);
    setSyncError('');
    setAuthError('');
  };

  const sessions = cache?.sessions ?? [];
  const googleDiagnostics = useMemo(() => getGoogleAuthDiagnostics(), [googleGuideOpen]);
  const baseCourseCatalog = useMemo(
    () =>
      buildCourseCatalog({
        ctdt: catalogCtdt,
        customTemplates: catalogCustomTemplates,
        offerings: catalogOfferings,
      }),
    [catalogCtdt, catalogCustomTemplates, catalogOfferings],
  );
  const catalogCreditsByCode = useMemo(() => {
    const map = new Map<string, { name: string; credits: number }>();
    for (const item of baseCourseCatalog) {
      map.set(item.code, { name: item.name, credits: item.credits });
    }
    return map;
  }, [baseCourseCatalog]);
  const realtimeContext = useMemo<TranscriptRealtimeContext>(
    () => ({
      nowMs,
      activeSemesterCode: cache?.semesterCode ?? examCache?.activeSemesterCode ?? null,
      activeSemesterName: cache?.semesterName ?? null,
      activeSemesterStartYmd: cache?.semesterStartYmd ?? null,
      activeSemesterEndYmd: cache?.semesterEndYmd ?? null,
      timetableSemesterCode: cache?.semesterCode ?? null,
      timetableSessions: sessions,
      examSchedule: examCache,
      catalogCreditsByCode,
    }),
    [nowMs, cache, examCache, sessions, catalogCreditsByCode],
  );
  const liveTranscript = useMemo(
    () => normalizeTranscript(gradesCache?.data ?? null, gradesCache?.earlyGrades ?? null, realtimeContext),
    [gradesCache, realtimeContext],
  );
  const courseCatalog = useMemo(
    () =>
      buildCourseCatalog({
        ctdt: catalogCtdt,
        customTemplates: catalogCustomTemplates,
        offerings: catalogOfferings,
        transcript: liveTranscript,
      }),
    [catalogCtdt, catalogCustomTemplates, catalogOfferings, liveTranscript],
  );
  const dayClasses = useMemo(
    () => getClassesForDate(sessions, selectedDate),
    [sessions, selectedDate],
  );
  const weekDates = useMemo(() => getWeekDatesFromYmd(selectedDate), [selectedDate]);
  const excludedGradeHistoryKeys = useMemo(
    () => collectExcludedTranscriptKeys(gradesCache?.data ?? null),
    [gradesCache],
  );
  const visibleChangeHistory = useMemo(
    () =>
      changeHistory.filter((item) => {
        if (item.category !== 'grade') return true;
        if (isExcludedActivityCourseCode(item.subjectCode)) return false;
        if (item.courseKey && excludedGradeHistoryKeys.courseKeys.has(item.courseKey)) {
          return false;
        }
        if (!item.courseKey) {
          const normCode = normalizeCourseCode(item.subjectCode);
          if (normCode && excludedGradeHistoryKeys.onlyExcludedCodes.has(normCode)) {
            return false;
          }
        }
        return true;
      }),
    [changeHistory, excludedGradeHistoryKeys],
  );
  const unreadCount = useMemo(
    () => visibleChangeHistory.reduce((sum, item) => sum + (item.read ? 0 : 1), 0),
    [visibleChangeHistory],
  );
  const unreadTimetableCount = useMemo(
    () =>
      visibleChangeHistory.reduce(
        (sum, item) => sum + (!item.read && item.category !== 'grade' ? 1 : 0),
        0,
      ),
    [visibleChangeHistory],
  );
  const unreadGradeCount = useMemo(
    () =>
      visibleChangeHistory.reduce(
        (sum, item) => sum + (!item.read && item.category === 'grade' ? 1 : 0),
        0,
      ),
    [visibleChangeHistory],
  );
  const unreadGradeCourseKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const item of visibleChangeHistory) {
      if (!item.read && item.category === 'grade' && item.courseKey) {
        keys.add(item.courseKey);
      }
    }
    return keys;
  }, [visibleChangeHistory]);

  const dayIndicators = useMemo(() => {
    const map = new Map<string, { hasClass: boolean; hasMakeup: boolean }>();
    for (const s of sessions) {
      if (s.isCancelled) continue;
      const curr = map.get(s.date) ?? { hasClass: false, hasMakeup: false };
      curr.hasClass = true;
      if (s.isMakeup) curr.hasMakeup = true;
      map.set(s.date, curr);
    }
    return map;
  }, [sessions]);

  if (booting) {
    return (
      <View style={styles.flex}>
        <AmbientBackdrop theme={theme} />
        <StatusBar style={theme.isDark ? 'light' : 'dark'} />
        <SafeAreaView style={styles.centerScreen}>
          <ActivityIndicator size="large" color={theme.accent} />
          <Text style={[styles.bootText, { color: theme.textSecondary }]}>
            Đang tải EIU Thời Khóa Biểu...
          </Text>
        </SafeAreaView>
      </View>
    );
  }

  if (!session) {
    return (
      <View style={styles.flex}>
        <AmbientBackdrop theme={theme} />
        <StatusBar style={theme.isDark ? 'light' : 'dark'} />
        <SafeAreaView style={styles.flex}>
          <KeyboardAvoidingView
            style={styles.flex}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
            <ScrollView
              contentContainerStyle={styles.loginContainer}
              keyboardShouldPersistTaps="handled"
            >
              <View style={styles.loginTopRow}>
                <Text style={[styles.brandCode, { color: theme.accent }]}>EIU · AAO</Text>
                <Pressable
                  onPress={handleQuickToggleTheme}
                  accessibilityLabel={
                    theme.isDark ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'
                  }
                >
                  <GlassSurface
                    theme={theme}
                    variant="chrome"
                    radius={17}
                    contentStyle={styles.headerIconInner}
                  >
                    {theme.isDark ? (
                      <SunIcon size={15} color={theme.textPrimary} />
                    ) : (
                      <MoonIcon size={15} color={theme.textPrimary} />
                    )}
                  </GlassSurface>
                </Pressable>
              </View>

              <View style={styles.brandBanner}>
                <Text style={[styles.brandTitle, { color: theme.textPrimary }]}>
                  Thời Khóa Biểu
                </Text>
                <Text style={[styles.brandSubtitle, { color: theme.textSecondary }]}>
                  Tự đồng bộ lịch học từ aao.eiu.edu.vn, theo dõi mọi thay đổi Trước → Sau và nhắc
                  lịch mỗi sáng.
                </Text>
              </View>

              <GlassSurface
                theme={theme}
                variant="modal"
                radius={28}
                contentStyle={styles.loginCardInner}
              >
                <Text style={[styles.inputLabel, { color: theme.textSecondary }]}>
                  Tài khoản / MSSV
                </Text>
                <View style={styles.inputWrap}>
                  <TextInput
                    style={[
                      styles.input,
                      {
                        color: theme.textPrimary,
                        backgroundColor: theme.inputBg,
                        borderColor: theme.inputBorder,
                      },
                    ]}
                    value={username}
                    onChangeText={setUsername}
                    placeholder="Ví dụ: 2431200164"
                    placeholderTextColor={theme.textMuted}
                    autoCapitalize="none"
                    autoCorrect={false}
                    editable={!authBusy}
                  />
                </View>

                <Text style={[styles.inputLabel, { color: theme.textSecondary }]}>
                  Mật khẩu cổng AAO
                </Text>
                <View style={styles.passwordRow}>
                  <TextInput
                    style={[
                      styles.input,
                      styles.flex,
                      {
                        color: theme.textPrimary,
                        backgroundColor: theme.inputBg,
                        borderColor: theme.inputBorder,
                      },
                    ]}
                    value={password}
                    onChangeText={setPassword}
                    placeholder="Nhập mật khẩu"
                    placeholderTextColor={theme.textMuted}
                    secureTextEntry={!showPassword}
                    autoCapitalize="none"
                    editable={!authBusy}
                  />
                  <Pressable
                    style={[
                      styles.eyeButton,
                      {
                        backgroundColor: theme.isDark
                          ? 'rgba(255, 255, 255, 0.12)'
                          : 'rgba(15, 23, 42, 0.08)',
                        borderColor: theme.inputBorder,
                      },
                    ]}
                    onPress={() => setShowPassword((prev) => !prev)}
                    hitSlop={8}
                  >
                    <Text style={[styles.eyeText, { color: theme.textPrimary }]}>
                      {showPassword ? 'Ẩn' : 'Hiện'}
                    </Text>
                  </Pressable>
                </View>

                <View style={styles.checkboxGroup}>
                  <Pressable
                    style={styles.checkboxRow}
                    onPress={() => setRememberPassword((prev) => !prev)}
                  >
                    <View
                      style={[
                        styles.checkboxBox,
                        { borderColor: theme.textMuted },
                        rememberPassword && {
                          backgroundColor: theme.accentStrong,
                          borderColor: theme.accentStrong,
                        },
                      ]}
                    >
                      {rememberPassword ? <CheckIcon size={12} color="#FFFFFF" /> : null}
                    </View>
                    <Text style={[styles.checkboxLabel, { color: theme.textSecondary }]}>
                      Tự động đăng nhập cho những lần mở app sau
                    </Text>
                  </Pressable>
                  {Platform.OS === 'web' ? (
                    <Text style={[styles.checkboxSubWarn, { color: theme.textMuted }]}>
                      Lưu trên trình duyệt cá nhân này để tự gia hạn phiên (tắt nếu dùng máy tính chung)
                    </Text>
                  ) : null}
                </View>

                {authError ? (
                  <Text style={[styles.errorText, { color: theme.dangerText }]}>{authError}</Text>
                ) : null}

                <Pressable
                  style={[styles.primaryBtnWrap, authBusy && styles.btnDisabled]}
                  onPress={handlePasswordLogin}
                  disabled={authBusy}
                >
                  <LinearGradient
                    colors={theme.primaryBtnBg}
                    style={[styles.primaryBtn, { borderColor: theme.primaryBtnBorder }]}
                  >
                    {authBusy ? (
                      <ActivityIndicator color="#FFFFFF" />
                    ) : (
                      <Text style={styles.primaryBtnText}>Đăng nhập AAO</Text>
                    )}
                  </LinearGradient>
                </Pressable>

                <View style={styles.dividerRow}>
                  <View style={[styles.dividerLine, { backgroundColor: theme.inputBorder }]} />
                  <Text style={[styles.dividerText, { color: theme.textMuted }]}>hoặc</Text>
                  <View style={[styles.dividerLine, { backgroundColor: theme.inputBorder }]} />
                </View>

                <Pressable
                  style={[
                    styles.googleBtn,
                    {
                      backgroundColor: theme.isDark
                        ? 'rgba(255, 255, 255, 0.10)'
                        : 'rgba(255, 255, 255, 0.85)',
                      borderColor: theme.chromeBorder,
                    },
                    authBusy && styles.btnDisabled,
                  ]}
                  onPress={handleGoogleLogin}
                  disabled={authBusy}
                >
                  <Text style={[styles.googleBtnText, { color: theme.textPrimary }]}>
                    Đăng nhập bằng tài khoản Google
                  </Text>
                </Pressable>

                {Platform.OS === 'ios' ? (
                  <Pressable
                    style={styles.linkBtn}
                    onPress={() => {
                      const diag = getGoogleAuthDiagnostics();
                      setGoogleGuideMessage(
                        diag.isConfigured
                          ? 'Bản .ipa đã nhúng iOS Client ID. Nếu vẫn không đăng nhập được, đối chiếu Bundle ID thực tế bên dưới với iOS OAuth Client ID trên Google Cloud Console.'
                          : 'Bản .ipa này CHƯA được nhúng EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID khi build trên GitHub Actions. Xem 3 bước bên dưới để build lại IPA có hỗ trợ Google Sign-In.',
                      );
                      setGoogleGuideOpen(true);
                    }}
                  >
                    <Text style={[styles.linkBtnText, { color: theme.textMuted }]}>
                      Kiểm tra cấu hình Google Sign-In trên iOS (Bundle ID / IPA)
                    </Text>
                  </Pressable>
                ) : null}

                {Platform.OS === 'web' ? (
                  <Pressable
                    style={styles.linkBtn}
                    onPress={() => {
                      setGoogleConfigMsg('');
                      setCustomGoogleClientId(getCustomGoogleWebClientId());
                      setGoogleGuideMessage(
                        isGoogleSignInConfigured()
                          ? 'Đã phát hiện Google Web Client ID. Nếu popup báo lỗi origin_mismatch, hãy thêm origin bên dưới vào Authorized JavaScript origins trên Google Cloud Console.'
                          : 'Chưa cấu hình Google Web Client ID. Dán Client ID loại Web application (*.apps.googleusercontent.com) bên dưới hoặc thêm vào file .env.',
                      );
                      setGoogleGuideOpen(true);
                    }}
                  >
                    <Text style={[styles.linkBtnText, { color: theme.textMuted }]}>
                      Cấu hình Google Sign-In trên Web (Client ID / Origin)
                    </Text>
                  </Pressable>
                ) : null}

                <Pressable
                  style={styles.linkBtn}
                  onPress={() => openExternalUrl(EIU_FORGET_PASS_URL)}
                >
                  <Text style={[styles.linkBtnText, { color: theme.accent }]}>
                    Quên / Chưa có mật khẩu AAO? Đặt qua email trường
                  </Text>
                </Pressable>
              </GlassSurface>
            </ScrollView>
          </KeyboardAvoidingView>

          <Modal
            visible={googleGuideOpen}
            transparent
            animationType="fade"
            onRequestClose={() => setGoogleGuideOpen(false)}
          >
            <View style={[styles.modalBackdrop, { backgroundColor: theme.scrim }]}>
              <GlassSurface
                theme={theme}
                variant="modal"
                radius={28}
                contentStyle={styles.modalCardInner}
              >
                <View style={styles.modalHead}>
                  <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>
                    Cấu hình Google Sign-In
                  </Text>
                  <Pressable onPress={() => setGoogleGuideOpen(false)} hitSlop={8}>
                    <CloseIcon size={16} color={theme.textSecondary} />
                  </Pressable>
                </View>
                <Text style={[styles.modalBody, { color: theme.textSecondary }]}>
                  {googleGuideMessage}
                </Text>
                <GlassSurface
                  theme={theme}
                  variant="well"
                  radius={16}
                  shadow={false}
                  contentStyle={styles.guideBox}
                >
                  <Text style={[styles.guideStep, { color: theme.textSecondary }]}>
                    1. Tạo OAuth Project tại console.cloud.google.com
                  </Text>
                  <Text style={[styles.guideStep, { color: theme.textSecondary }]}>
                    2. Tạo 3 Client IDs: Web, Android (vn.edu.eiu.tkb + SHA-1 EAS), và iOS
                    (vn.edu.eiu.tkb)
                  </Text>
                  <Text style={[styles.guideStep, { color: theme.textSecondary }]}>
                    3. Điền EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID & EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID khi
                    build (xem README.md)
                  </Text>
                  {Platform.OS === 'ios' ? (
                    <>
                      <Text style={[styles.guideStep, { color: theme.accentText }]} selectable>
                        Bundle ID thực tế trên iPhone này:{' '}
                        {googleDiagnostics.runtimeBundleId || googleDiagnostics.expectedBundleId}
                      </Text>
                      <Text style={[styles.guideStep, { color: theme.textMuted }]}>
                        Trạng thái iOS Client ID trong bản .ipa:{' '}
                        {googleDiagnostics.isConfigured
                          ? 'Đã nhúng hợp lệ'
                          : 'Chưa có (đang dùng placeholder)'}
                      </Text>
                      {googleDiagnostics.hasSideloadBundleSuffix ? (
                        <Text style={[styles.guideStep, { color: theme.makeupText }]}>
                          Phát hiện hậu tố sideload từ Apple ID miễn phí — hãy cập nhật Bundle ID trên Google Cloud Console khớp đúng giá trị ở trên.
                        </Text>
                      ) : null}
                      <Text style={[styles.guideStep, { color: theme.textMuted }]}>
                        Khi build lại trên GitHub Actions: điền google_ios_client_id trực tiếp lúc bấm Run workflow, hoặc thêm EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID vào Settings → Actions → Variables / Secrets.
                      </Text>
                    </>
                  ) : null}
                  {Platform.OS === 'web' ? (
                    <>
                      <Text style={[styles.guideStep, { color: theme.accentText }]} selectable>
                        Origin Web hiện tại:{' '}
                        {(globalThis as unknown as { location?: { origin?: string } }).location?.origin ||
                          'http://localhost:8081'}
                      </Text>
                      <Text style={[styles.guideStep, { color: theme.textMuted }]} selectable>
                        Client ID đang dùng: {getEffectiveGoogleWebClientId() || '(chưa có)'}
                      </Text>
                    </>
                  ) : null}
                </GlassSurface>
                {Platform.OS === 'web' ? (
                  <View style={styles.webClientConfigWrap}>
                    <TextInput
                      style={[
                        styles.input,
                        {
                          color: theme.textPrimary,
                          backgroundColor: theme.inputBg,
                          borderColor: theme.inputBorder,
                        },
                      ]}
                      value={customGoogleClientId}
                      onChangeText={setCustomGoogleClientId}
                      placeholder="Dán Web Client ID (*.apps.googleusercontent.com)"
                      placeholderTextColor={theme.textMuted}
                      autoCapitalize="none"
                      autoCorrect={false}
                    />
                    {googleConfigMsg ? (
                      <Text style={[styles.guideStep, { color: theme.tealText }]}>
                        {googleConfigMsg}
                      </Text>
                    ) : null}
                    <View style={styles.webClientBtnRow}>
                      <Pressable
                        style={[
                          styles.secondaryBtn,
                          styles.flex,
                          {
                            backgroundColor: theme.accentSoftBg,
                            borderColor: theme.accentSoftBorder,
                            borderWidth: 1,
                          },
                        ]}
                        onPress={() => {
                          try {
                            saveCustomGoogleWebClientId(customGoogleClientId);
                            setGoogleConfigMsg('Đã lưu Web Client ID và tải lại Google Sign-In!');
                          } catch (err) {
                            setGoogleConfigMsg(
                              err instanceof Error ? err.message : 'Client ID không hợp lệ.',
                            );
                          }
                        }}
                      >
                        <Text style={[styles.secondaryBtnText, { color: theme.accentText }]}>
                          Lưu Client ID
                        </Text>
                      </Pressable>
                      <Pressable
                        style={[
                          styles.secondaryBtn,
                          {
                            paddingHorizontal: 14,
                            backgroundColor: theme.wellBg,
                            borderColor: theme.wellBorder,
                            borderWidth: 1,
                          },
                        ]}
                        onPress={() => {
                          saveCustomGoogleWebClientId('');
                          setCustomGoogleClientId('');
                          setGoogleConfigMsg('Đã quay về Client ID mặc định trong .env.');
                        }}
                      >
                        <Text style={[styles.secondaryBtnText, { color: theme.textMuted }]}>
                          Dùng mặc định
                        </Text>
                      </Pressable>
                    </View>
                  </View>
                ) : null}
                <Pressable
                  onPress={() => {
                    setGoogleGuideOpen(false);
                    openExternalUrl(EIU_FORGET_PASS_URL);
                  }}
                >
                  <LinearGradient
                    colors={theme.primaryBtnBg}
                    style={[styles.primaryBtn, { borderColor: theme.primaryBtnBorder }]}
                  >
                    <Text style={styles.primaryBtnText}>Mở trang đặt mật khẩu AAO</Text>
                  </LinearGradient>
                </Pressable>
                <Pressable
                  style={[
                    styles.secondaryBtn,
                    {
                      backgroundColor: theme.isDark
                        ? 'rgba(255, 255, 255, 0.10)'
                        : 'rgba(15, 23, 42, 0.06)',
                    },
                  ]}
                  onPress={() => setGoogleGuideOpen(false)}
                >
                  <Text style={[styles.secondaryBtnText, { color: theme.textPrimary }]}>Đóng</Text>
                </Pressable>
              </GlassSurface>
            </View>
          </Modal>
        </SafeAreaView>
      </View>
    );
  }

  return (
    <View style={styles.flex}>
      <AmbientBackdrop theme={theme} />
      <StatusBar style={theme.isDark ? 'light' : 'dark'} />
      <SafeAreaView style={styles.flex}>
        <View style={styles.mainShell}>
          {/* Compact Liquid Glass Header */}
          <View style={styles.topHeader}>
            <View style={styles.headerInfo}>
              <Text style={[styles.studentName, { color: theme.textPrimary }]} numberOfLines={1}>
                {session.studentName}
              </Text>
              <Text style={[styles.headerMeta, { color: theme.textSecondary }]} numberOfLines={1}>
                {session.studentId} · {cache?.semesterName || 'Đang tải học kỳ...'}
              </Text>
              <Text style={[styles.syncMeta, { color: theme.textMuted }]} numberOfLines={1}>
                Cập nhật {formatSyncedAt(cache?.lastSyncedAt)} · Báo sáng{' '}
                {formatTimeConfig(morningTime)}
              </Text>
            </View>

            <View style={styles.headerActions}>
              <Pressable
                onPress={() => void runSync(true)}
                disabled={syncing}
                accessibilityLabel="Đồng bộ thời khóa biểu"
              >
                <GlassSurface
                  theme={theme}
                  variant="chrome"
                  radius={17}
                  contentStyle={styles.headerIconInner}
                >
                  {syncing ? (
                    <ActivityIndicator size="small" color={theme.textPrimary} />
                  ) : (
                    <RefreshIcon size={15} color={theme.textPrimary} />
                  )}
                </GlassSurface>
              </Pressable>

              <Pressable
                onPress={handleQuickToggleTheme}
                accessibilityLabel={
                  theme.isDark ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'
                }
              >
                <GlassSurface
                  theme={theme}
                  variant="chrome"
                  radius={17}
                  contentStyle={styles.headerIconInner}
                >
                  {theme.isDark ? (
                    <SunIcon size={15} color={theme.textPrimary} />
                  ) : (
                    <MoonIcon size={15} color={theme.textPrimary} />
                  )}
                </GlassSurface>
              </Pressable>

              <Pressable
                onPress={() => {
                  setHistoryInitialFilter(
                    unreadGradeCount > 0 && unreadTimetableCount === 0 ? 'grade' : 'all',
                  );
                  setHistoryOpen(true);
                }}
                accessibilityLabel="Xem lịch sử thay đổi"
              >
                <GlassSurface
                  theme={theme}
                  variant="chrome"
                  radius={17}
                  contentStyle={styles.headerIconInner}
                >
                  <BellIcon size={15} color={theme.textPrimary} />
                  {unreadCount > 0 ? (
                    <View
                      style={[
                        styles.unreadDot,
                        { backgroundColor: theme.accent, borderColor: theme.unreadDotRing },
                      ]}
                    />
                  ) : null}
                </GlassSurface>
              </Pressable>

              <Pressable onPress={() => setSettingsOpen(true)} accessibilityLabel="Mở cài đặt">
                <GlassSurface
                  theme={theme}
                  variant="chrome"
                  radius={17}
                  contentStyle={styles.headerIconInner}
                >
                  <SlidersIcon
                    size={15}
                    color={theme.textPrimary}
                    holeColor={theme.iconBgHole}
                  />
                </GlassSurface>
              </Pressable>
            </View>
          </View>

          {/* Status & Unread Change Banners (emoji-free) */}
          {authExpiredBanner ? (
            <Pressable onPress={() => void handleLogout()}>
              <GlassSurface
                theme={theme}
                variant="chrome"
                radius={16}
                borderColor={theme.dangerSoftBorder}
                gradientColors={[theme.dangerSoftBg, theme.dangerSoftBg]}
                contentStyle={styles.bannerInner}
              >
                <Text style={[styles.bannerText, { color: theme.dangerText }]}>
                  Phiên đăng nhập đã hết hạn. Chạm để đăng nhập lại.
                </Text>
              </GlassSurface>
            </Pressable>
          ) : syncError ? (
            <GlassSurface
              theme={theme}
              variant="chrome"
              radius={16}
              borderColor={theme.makeupSoftBorder}
              gradientColors={[theme.makeupSoftBg, theme.makeupSoftBg]}
              contentStyle={styles.bannerInner}
            >
              <Text style={[styles.bannerText, { color: theme.makeupText }]} numberOfLines={2}>
                Đang xem lịch offline · {syncError}
              </Text>
            </GlassSurface>
          ) : null}

          {unreadCount > 0 ? (
            <Pressable
              onPress={() => {
                setHistoryInitialFilter(
                  unreadGradeCount > 0 && unreadTimetableCount === 0 ? 'grade' : 'all',
                );
                setHistoryOpen(true);
              }}
            >
              <GlassSurface
                theme={theme}
                variant="chrome"
                radius={16}
                borderColor={theme.accentSoftBorder}
                gradientColors={[theme.accentSoftBg, theme.chromeGradient[1]]}
                contentStyle={styles.changeBannerInner}
              >
                <View style={styles.changeBannerLeft}>
                  <View style={[styles.pulseDot, { backgroundColor: theme.accent }]} />
                  <Text style={[styles.changeBannerText, { color: theme.textPrimary }]}>
                    {unreadGradeCount > 0 && unreadTimetableCount > 0
                      ? `${unreadGradeCount} cập nhật điểm · ${unreadTimetableCount} thay đổi lịch`
                      : unreadGradeCount > 0
                        ? `${unreadGradeCount} cập nhật điểm mới`
                        : `${unreadTimetableCount} thay đổi lịch học mới`}
                  </Text>
                </View>
                <Text style={[styles.changeBannerCta, { color: theme.accentText }]}>
                  Xem chi tiết →
                </Text>
              </GlassSurface>
            </Pressable>
          ) : null}

          {activeTab === 'grades' ? (
            <GradesTabView
              key={session.studentId}
              theme={theme}
              studentId={session.studentId}
              studentName={session.studentName}
              gradesCache={gradesCache}
              realtimeContext={realtimeContext}
              courseCatalog={courseCatalog}
              syncing={syncing}
              unreadGradeCourseKeys={unreadGradeCourseKeys}
              focusTarget={focusGradeTarget}
              onEnsureCatalogLoaded={ensureCatalogLoaded}
              onRefresh={() => runSync(true)}
              onMarkCourseRead={handleMarkGradeCourseRead}
              onOpenPrintedPdf={handleOpenPrintedPdf}
            />
          ) : activeTab === 'registration' ? (
            <RegistrationHubView
              key={session.studentId}
              theme={theme}
              studentId={session.studentId}
              studentName={session.studentName}
              currentSessions={sessions}
              currentSemesterCode={cache?.semesterCode ?? null}
              externalGrades={gradesCache?.data ?? null}
              gradesLastSyncedAt={gradesCache?.lastSyncedAt ?? null}
              onSyncGrades={runGradesSync}
              onAuthExpired={() => setAuthExpiredBanner(true)}
              onRefreshMainTimetable={async () => {
                await runSync(false);
              }}
            />
          ) : (
            <>
              {/* Animated Segmented Liquid Glass Control: Ngày | Tuần | Lịch thi */}
              <AnimatedSegmentedBar<ViewMode>
                options={[
                  { id: 'day', label: 'Ngày' },
                  { id: 'week', label: 'Tuần' },
                  { id: 'exam', label: 'Lịch thi' },
                ]}
                value={viewMode}
                onChange={(mode) => {
                  stopActiveAnimation();
                  currentDragXRef.current = 0;
                  translateX.setValue(0);
                  contentOpacity.setValue(1);
                  pullUpY.setValue(0);
                  setPullUpState(false, false);
                  setViewMode(mode);
                  if (mode === 'exam' && !examCache?.bySemester?.[String(cache?.semesterCode ?? '')]) {
                    void runExamSync(cache?.semesterCode, cache?.semesterName);
                  }
                }}
                theme={theme}
                variant="seg"
                radius={22}
                itemHeight={36}
                pad={4}
                textSize={13}
              />

          {viewMode === 'exam' ? (
            <ExamScheduleView
              theme={theme}
              examCache={examCache}
              activeSemesterCode={cache?.semesterCode ?? examCache?.activeSemesterCode ?? null}
              transcript={liveTranscript}
              nowMs={nowMs}
              syncing={syncing}
              onSelectSemester={handleSelectExamSemester}
              onRefresh={(semCode, semName) => runExamSync(semCode, semName)}
            />
          ) : (
          <View
            style={styles.flex}
            onLayout={(e) => {
              const w = e.nativeEvent.layout.width;
              if (w > 0) stageWidthRef.current = w;
            }}
            {...panResponder.panHandlers}
          >
            <ScrollView
              style={styles.flex}
              contentContainerStyle={styles.listContent}
              showsVerticalScrollIndicator={false}
              scrollEventThrottle={16}
              onLayout={(e) => {
                scrollMetricsRef.current.viewportHeight = e.nativeEvent.layout.height;
                scrollMetricsRef.current.hasLayout = true;
              }}
              onContentSizeChange={(_w, h) => {
                scrollMetricsRef.current.contentHeight = h;
                scrollMetricsRef.current.hasContentSize = true;
              }}
              onScroll={(e) => {
                scrollMetricsRef.current.offsetY = e.nativeEvent.contentOffset.y;
              }}
              onScrollEndDrag={(e) => {
                const m = scrollMetricsRef.current;
                if (
                  viewMode === 'day' &&
                  selectedDate !== todayYmd &&
                  m.hasContentSize &&
                  m.hasLayout
                ) {
                  const maxScroll = Math.max(0, m.contentHeight - m.viewportHeight);
                  if (e.nativeEvent.contentOffset.y - maxScroll >= 58) {
                    triggerJumpToToday();
                  }
                }
              }}
              refreshControl={
                <RefreshControl
                  refreshing={syncing}
                  onRefresh={() => void runSync(true)}
                  tintColor={theme.accent}
                  colors={[theme.accentStrong]}
                />
              }
            >
              <Animated.View
                style={[
                  styles.animatedStage,
                  {
                    transform: [{ translateX }, { translateY: pullUpY }],
                    opacity: contentOpacity,
                  },
                ]}
              >
                {viewMode === 'day' ? (
                  <View style={styles.dayModeWrap}>
                    {/* 7-day Liquid Glass Strip */}
                    <GlassSurface
                      theme={theme}
                      variant="card"
                      radius={20}
                      contentStyle={styles.weekStripInner}
                    >
                      {weekDates.map((d) => {
                        const active = d === selectedDate;
                        const isToday = d === todayYmd;
                        const info = dayIndicators.get(d);
                        const dayNum = d.split('-')[2];
                        const dowLabel = formatShortWeekdayLabel(getDayOfWeekFromYmd(d));

                        return (
                          <Pressable
                            key={d}
                            style={styles.weekCellTap}
                            onPress={() => animateToDate(d)}
                          >
                            {active ? (
                              <LinearGradient
                                colors={theme.activeDayBg}
                                start={{ x: 0, y: 0 }}
                                end={{ x: 0, y: 1 }}
                                style={[
                                  styles.weekCellActive,
                                  { borderColor: theme.activeDayBorder },
                                ]}
                              >
                                <Text style={[styles.weekDow, styles.weekDowActive]}>
                                  {dowLabel}
                                </Text>
                                <Text style={[styles.weekDayNum, styles.weekDayNumActive]}>
                                  {dayNum}
                                </Text>
                                <View style={styles.dotSlot}>
                                  {info?.hasClass ? (
                                    <View style={[styles.classDot, styles.classDotActive]} />
                                  ) : null}
                                  {info?.hasMakeup ? (
                                    <View
                                      style={[
                                        styles.classDot,
                                        { backgroundColor: theme.makeup },
                                      ]}
                                    />
                                  ) : null}
                                </View>
                              </LinearGradient>
                            ) : (
                              <View
                                style={[
                                  styles.weekCell,
                                  isToday && {
                                    borderWidth: 1,
                                    borderColor: theme.accentSoftBorder,
                                    backgroundColor: theme.accentSoftBg,
                                  },
                                ]}
                              >
                                <Text style={[styles.weekDow, { color: theme.textMuted }]}>
                                  {dowLabel}
                                </Text>
                                <Text style={[styles.weekDayNum, { color: theme.textPrimary }]}>
                                  {dayNum}
                                </Text>
                                <View style={styles.dotSlot}>
                                  {info?.hasClass ? (
                                    <View
                                      style={[styles.classDot, { backgroundColor: theme.accent }]}
                                    />
                                  ) : null}
                                  {info?.hasMakeup ? (
                                    <View
                                      style={[styles.classDot, { backgroundColor: theme.makeup }]}
                                    />
                                  ) : null}
                                </View>
                              </View>
                            )}
                          </Pressable>
                        );
                      })}
                    </GlassSurface>

                    {/* Day heading + quick prev/next chevrons */}
                    <View style={styles.dayHeadingRow}>
                      <Pressable
                        onPress={() => animateShift(-1)}
                        style={styles.inlineChev}
                        hitSlop={8}
                        accessibilityLabel="Ngày trước"
                      >
                        <ChevronLeftIcon size={16} color={theme.textSecondary} />
                      </Pressable>

                      <View style={styles.dayHeadingCenter}>
                        <Text style={[styles.dayHeadingTitle, { color: theme.textPrimary }]}>
                          {formatVietnameseDayLabel(getDayOfWeekFromYmd(selectedDate))},{' '}
                          {formatShortDm(selectedDate)}
                        </Text>
                        {selectedDate === todayYmd ? (
                          <Text style={[styles.dayHeadingSub, { color: theme.textMuted }]}>
                            Hôm nay · {dayClasses.length} môn học
                          </Text>
                        ) : (
                          <Pressable onPress={() => animateToDate(todayYmd)} hitSlop={6}>
                            <Text style={[styles.backTodayText, { color: theme.accent }]}>
                              Về hôm nay · {dayClasses.length} môn học
                            </Text>
                          </Pressable>
                        )}
                      </View>

                      <Pressable
                        onPress={() => animateShift(1)}
                        style={styles.inlineChev}
                        hitSlop={8}
                        accessibilityLabel="Ngày sau"
                      >
                        <ChevronRightIcon size={16} color={theme.textSecondary} />
                      </Pressable>
                    </View>

                    {dayClasses.length === 0 ? (
                      (() => {
                        const nextSession = sessions.find(
                          (s) => !s.isCancelled && s.date > selectedDate,
                        );
                        return (
                          <GlassSurface
                            theme={theme}
                            variant="card"
                            radius={24}
                            contentStyle={styles.emptyCardInner}
                          >
                            <Text style={[styles.emptyTitle, { color: theme.textPrimary }]}>
                              Không có lịch học trong ngày này
                            </Text>
                            <Text style={[styles.emptySub, { color: theme.textMuted }]}>
                              {cache && sessions.length > 0
                                ? `Đã tải ${sessions.length} buổi học của học kỳ này.`
                                : 'Kéo xuống để kiểm tra cập nhật mới từ cổng trường.'}
                            </Text>
                            {nextSession ? (
                              <Pressable
                                style={({ pressed }) => [
                                  styles.jumpBtn,
                                  {
                                    backgroundColor: theme.accentSoftBg,
                                    borderColor: theme.accentSoftBorder,
                                    opacity: pressed ? 0.78 : 1,
                                  },
                                ]}
                                onPress={() => animateToDate(nextSession.date)}
                              >
                                <Text style={[styles.jumpBtnText, { color: theme.accentText }]}>
                                  Xem buổi tiếp theo (
                                  {formatVietnameseDayLabel(getDayOfWeekFromYmd(nextSession.date))},{' '}
                                  {formatShortDm(nextSession.date)}) →
                                </Text>
                              </Pressable>
                            ) : null}
                          </GlassSurface>
                        );
                      })()
                    ) : (
                      dayClasses.map((item) => (
                        <ClassCard key={item.sessionId} item={item} theme={theme} />
                      ))
                    )}
                  </View>
                ) : (
                  <WeekAgendaView
                    sessions={sessions}
                    weekDates={weekDates}
                    todayYmd={todayYmd}
                    theme={theme}
                    onShiftWeek={animateShift}
                    onGoCurrentWeek={() => animateToDate(todayYmd)}
                    onOpenDay={(dateYmd) => {
                      setSelectedDate(dateYmd);
                      setViewMode('day');
                    }}
                  />
                )}

                <Text style={[styles.swipeHint, { color: theme.textMuted }]}>
                  {viewMode === 'day'
                    ? selectedDate !== todayYmd
                      ? 'Vuốt ngang chuyển ngày · Vuốt lên để về Hôm nay · Kéo xuống đồng bộ'
                      : 'Vuốt ngang để chuyển ngày · Kéo xuống để đồng bộ'
                    : 'Vuốt ngang để chuyển tuần · Kéo xuống để đồng bộ'}
                </Text>
              </Animated.View>
            </ScrollView>
          </View>
          )}
            </>
          )}

          {/* Floating Pull-Up Indicator Pill above Bottom Dock */}
          {pullUpVisible && activeTab === 'timetable' && viewMode === 'day' && selectedDate !== todayYmd ? (
            <View style={styles.pullUpDock} pointerEvents="none">
              <GlassSurface
                theme={theme}
                variant="chrome"
                radius={999}
                borderColor={pullUpArmed ? theme.accent : theme.chromeBorder}
                gradientColors={
                  pullUpArmed ? [theme.accentSoftBg, theme.accentSoftBg] : undefined
                }
                contentStyle={styles.pullUpPill}
              >
                <Text
                  style={[
                    styles.pullUpText,
                    { color: pullUpArmed ? theme.accentText : theme.textSecondary },
                  ]}
                >
                  {pullUpArmed ? '↑ Thả để về Hôm nay' : '↑ Vuốt lên để về Hôm nay'}
                </Text>
              </GlassSurface>
            </View>
          ) : null}

          {/* Floating Liquid Glass Bottom Tab Bar (animated sliding pill) */}
          <View style={styles.bottomTabDock} pointerEvents="box-none">
            <AnimatedSegmentedBar<AppMainTab>
              options={[
                {
                  id: 'timetable',
                  label: 'Lịch học',
                  renderIcon: (_active, tint) => <CalendarTabIcon size={17} color={tint} />,
                },
                {
                  id: 'grades',
                  label: 'Bảng điểm',
                  renderIcon: (_active, tint) => (
                    <View style={styles.tabIconWrap}>
                      <GradesTabIcon size={17} color={tint} />
                      {unreadGradeCount > 0 ? (
                        <View
                          style={[
                            styles.tabUnreadDot,
                            { backgroundColor: theme.accent, borderColor: theme.unreadDotRing },
                          ]}
                        />
                      ) : null}
                    </View>
                  ),
                },
                {
                  id: 'registration',
                  label: 'ĐKMH',
                  renderIcon: (_active, tint) => <CompassRegIcon size={17} color={tint} />,
                },
              ]}
              value={activeTab}
              onChange={setActiveTab}
              theme={theme}
              variant="accentSoft"
              radius={999}
              itemHeight={44}
              pad={5}
              textSize={12}
              style={styles.bottomTabShell}
            />
          </View>
        </View>

        {/* Change History Modal */}
        <ChangeHistoryModal
          visible={historyOpen}
          items={visibleChangeHistory}
          theme={theme}
          initialFilter={historyInitialFilter}
          onClose={() => setHistoryOpen(false)}
          onMarkAllRead={() => void handleMarkAllChangesRead()}
          onClearAll={() => void handleClearChanges()}
          onJumpToDate={(dateYmd) => {
            setActiveTab('timetable');
            setSelectedDate(dateYmd);
            setViewMode('day');
          }}
          onJumpToGradeCourse={(item) => {
            setActiveTab('grades');
            setFocusGradeTarget({
              courseKey: item.courseKey,
              subjectCode: item.subjectCode,
              nonce: Date.now(),
            });
          }}
        />

        {/* Settings Modal (wrapped in ScrollView for small screens) */}
        <Modal
          visible={settingsOpen}
          transparent
          animationType="slide"
          onRequestClose={() => setSettingsOpen(false)}
        >
          <View style={[styles.sheetBackdrop, { backgroundColor: theme.scrim }]}>
            <Pressable style={StyleSheet.absoluteFill} onPress={() => setSettingsOpen(false)} />
            <GlassSurface
              theme={theme}
              variant="modal"
              radius={34}
              style={styles.settingsSheetOuter}
              contentStyle={styles.settingsSheetInner}
            >
              <View style={[styles.sheetHandle, { backgroundColor: theme.handleBg }]} />

              <View style={styles.modalHead}>
                <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>
                  Cài đặt giao diện & Thông báo
                </Text>
                <Pressable onPress={() => setSettingsOpen(false)} hitSlop={8}>
                  <CloseIcon size={16} color={theme.textSecondary} />
                </Pressable>
              </View>

              <ScrollView
                style={styles.settingsScroll}
                contentContainerStyle={styles.settingsScrollContent}
                showsVerticalScrollIndicator={false}
              >
                <Text style={[styles.settingSectionTitle, { color: theme.textPrimary }]}>
                  Giao diện (Theme)
                </Text>
                <View style={styles.themeRow}>
                  {THEME_OPTIONS.map((opt) => {
                    const selected = themePreference === opt.value;
                    return (
                      <Pressable
                        key={opt.value}
                        style={[
                          styles.themeChip,
                          {
                            backgroundColor: selected
                              ? theme.activeDayBg[0]
                              : theme.isDark
                                ? 'rgba(255, 255, 255, 0.08)'
                                : 'rgba(15, 23, 42, 0.05)',
                            borderColor: selected ? theme.activeDayBorder : theme.inputBorder,
                          },
                        ]}
                        onPress={() => void handleSetTheme(opt.value)}
                      >
                        <Text
                          style={[
                            styles.themeChipText,
                            { color: selected ? '#FFFFFF' : theme.textSecondary },
                          ]}
                        >
                          {opt.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <Text style={[styles.settingSectionTitle, { color: theme.textPrimary }]}>
                  Giờ tóm tắt buổi sáng (chỉ ngày có tiết)
                </Text>
                <View style={styles.timeAdjustRow}>
                  <Pressable
                    style={[
                      styles.stepBtn,
                      {
                        backgroundColor: theme.isDark
                          ? 'rgba(255, 255, 255, 0.10)'
                          : 'rgba(15, 23, 42, 0.06)',
                        borderColor: theme.inputBorder,
                      },
                    ]}
                    onPress={() => void handleUpdateMorningTime(shiftMorningTime(morningTime, -15))}
                  >
                    <Text style={[styles.stepBtnText, { color: theme.textPrimary }]}>−15p</Text>
                  </Pressable>
                  <Text style={[styles.timeDisplay, { color: theme.textPrimary }]}>
                    {formatTimeConfig(morningTime)}
                  </Text>
                  <Pressable
                    style={[
                      styles.stepBtn,
                      {
                        backgroundColor: theme.isDark
                          ? 'rgba(255, 255, 255, 0.10)'
                          : 'rgba(15, 23, 42, 0.06)',
                        borderColor: theme.inputBorder,
                      },
                    ]}
                    onPress={() => void handleUpdateMorningTime(shiftMorningTime(morningTime, 15))}
                  >
                    <Text style={[styles.stepBtnText, { color: theme.textPrimary }]}>+15p</Text>
                  </Pressable>
                </View>

                <View style={styles.presetRow}>
                  {MORNING_PRESETS.map((preset) => {
                    const selected =
                      preset.hour === morningTime.hour && preset.minute === morningTime.minute;
                    return (
                      <Pressable
                        key={formatTimeConfig(preset)}
                        style={[
                          styles.presetChip,
                          {
                            backgroundColor: selected
                              ? theme.activeDayBg[0]
                              : theme.isDark
                                ? 'rgba(255, 255, 255, 0.08)'
                                : 'rgba(15, 23, 42, 0.05)',
                            borderColor: selected ? theme.activeDayBorder : theme.inputBorder,
                          },
                        ]}
                        onPress={() => void handleUpdateMorningTime(preset)}
                      >
                        <Text
                          style={[
                            styles.presetText,
                            { color: selected ? '#FFFFFF' : theme.textSecondary },
                          ]}
                        >
                          {formatTimeConfig(preset)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <Text style={[styles.settingSectionTitle, { color: theme.textPrimary }]}>
                  Thông báo cập nhật điểm
                </Text>
                <View style={styles.themeRow}>
                  {GRADE_NOTIF_OPTIONS.map((opt) => {
                    const selected = gradeNotifMode === opt.value;
                    return (
                      <Pressable
                        key={opt.value}
                        style={[
                          styles.themeChip,
                          {
                            backgroundColor: selected
                              ? theme.activeDayBg[0]
                              : theme.isDark
                                ? 'rgba(255, 255, 255, 0.08)'
                                : 'rgba(15, 23, 42, 0.05)',
                            borderColor: selected ? theme.activeDayBorder : theme.inputBorder,
                          },
                        ]}
                        onPress={() => void handleSetGradeNotifMode(opt.value)}
                      >
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.gradeNotifChipText,
                            { color: selected ? '#FFFFFF' : theme.textSecondary },
                          ]}
                        >
                          {opt.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <Text style={[styles.settingNote, { color: theme.textMuted }]}>
                  Tác vụ chạy ngầm do Android/iOS điều phối theo mức pin. Bạn nên tắt tối ưu pin cho
                  app để nhận cảnh báo đổi lịch và điểm mới sớm hơn. Riêng lịch sáng{' '}
                  {formatTimeConfig(morningTime)} đã được hẹn sẵn 28 ngày nên luôn đúng giờ kể cả
                  khi tắt mạng.
                </Text>

                <Pressable onPress={() => void handleTestNotification()}>
                  <LinearGradient
                    colors={theme.primaryBtnBg}
                    style={[styles.primaryBtn, { borderColor: theme.primaryBtnBorder }]}
                  >
                    <Text style={styles.primaryBtnText}>Gửi thông báo thử</Text>
                  </LinearGradient>
                </Pressable>

                <Pressable
                  style={[
                    styles.dangerBtn,
                    { backgroundColor: theme.dangerSoftBg, borderColor: theme.dangerSoftBorder },
                  ]}
                  onPress={() => void handleLogout()}
                >
                  <Text style={[styles.dangerBtnText, { color: theme.dangerText }]}>
                    Đăng xuất & Xóa cache
                  </Text>
                </Pressable>

                <Pressable
                  style={[
                    styles.secondaryBtn,
                    {
                      backgroundColor: theme.isDark
                        ? 'rgba(255, 255, 255, 0.10)'
                        : 'rgba(15, 23, 42, 0.06)',
                    },
                  ]}
                  onPress={() => setSettingsOpen(false)}
                >
                  <Text style={[styles.secondaryBtnText, { color: theme.textPrimary }]}>Đóng</Text>
                </Pressable>
              </ScrollView>
            </GlassSurface>
          </View>
        </Modal>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  centerScreen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  bootText: {
    fontSize: 15,
    fontWeight: '500',
  },

  mainShell: {
    flex: 1,
    paddingTop: Platform.OS === 'android' ? ANDROID_TOP_INSET + 6 : 6,
    paddingHorizontal: 16,
    gap: 11,
  },

  // Login screen
  loginContainer: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 18,
    paddingBottom: 28,
    paddingTop: Platform.OS === 'android' ? ANDROID_TOP_INSET + 14 : 18,
    gap: 16,
  },
  loginTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  brandBanner: { paddingHorizontal: 4, gap: 6 },
  brandCode: { fontSize: 12.5, fontWeight: '700', letterSpacing: 1.4 },
  brandTitle: { fontSize: 32, fontWeight: '800', letterSpacing: -0.6 },
  brandSubtitle: { fontSize: 14, lineHeight: 20 },
  loginCardInner: { padding: 20, gap: 10 },
  inputLabel: { fontSize: 13, fontWeight: '600', marginTop: 2 },
  inputWrap: { width: '100%' },
  input: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 11,
    minHeight: 46,
    fontSize: 15,
  },
  webClientConfigWrap: { gap: 8 },
  webClientBtnRow: { flexDirection: 'row', gap: 8 },
  passwordRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  eyeButton: {
    paddingHorizontal: 13,
    paddingVertical: 11,
    borderRadius: 14,
    borderWidth: 1,
  },
  eyeText: { fontWeight: '600', fontSize: 13 },
  checkboxGroup: { gap: 4, marginTop: 4 },
  checkboxRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  checkboxSubWarn: { fontSize: 11, lineHeight: 15, paddingLeft: 30 },
  checkboxBox: {
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxLabel: { flex: 1, fontSize: 12.5, lineHeight: 17 },
  errorText: { fontSize: 13, fontWeight: '600', marginTop: 2 },
  primaryBtnWrap: { marginTop: 6 },
  primaryBtn: {
    height: 46,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 14.5, fontWeight: '700' },
  secondaryBtn: {
    height: 42,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: { fontSize: 14, fontWeight: '600' },
  dangerBtn: {
    height: 42,
    borderRadius: 15,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dangerBtnText: { fontSize: 14, fontWeight: '700' },
  btnDisabled: { opacity: 0.6 },
  dividerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 4 },
  dividerLine: { flex: 1, height: 1 },
  dividerText: { fontSize: 12.5, fontWeight: '500' },
  googleBtn: {
    height: 44,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  googleBtnText: { fontSize: 14, fontWeight: '600' },
  linkBtn: { paddingVertical: 6, alignItems: 'center' },
  linkBtnText: { fontSize: 12.5, fontWeight: '600', textAlign: 'center' },

  // Compact Header (4 buttons x 34px + 3 gaps x 6px = 154px)
  topHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 2,
  },
  headerInfo: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  studentName: {
    fontSize: 19,
    fontWeight: '700',
    letterSpacing: -0.35,
  },
  headerMeta: {
    fontSize: 12,
    fontWeight: '500',
  },
  syncMeta: {
    fontSize: 11,
    fontVariant: ['tabular-nums'],
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingTop: 2,
  },
  headerIconInner: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadDot: {
    position: 'absolute',
    top: 5,
    right: 5,
    width: 7,
    height: 7,
    borderRadius: 4,
    borderWidth: 1.5,
  },

  // Banners
  bannerInner: {
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  bannerText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  changeBannerInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 10,
  },
  changeBannerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  pulseDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  changeBannerText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  changeBannerCta: {
    fontSize: 12,
    fontWeight: '700',
  },

  // Segmented control
  segmentedInner: {
    flexDirection: 'row',
    padding: 4,
    gap: 4,
  },
  segTap: { flex: 1 },
  segActivePill: {
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segInactivePill: {
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segTextActive: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  segText: {
    fontSize: 13.5,
    fontWeight: '600',
  },

  // Content area
  listContent: {
    paddingTop: 2,
    paddingBottom: 104,
  },
  animatedStage: {
    gap: 12,
  },
  dayModeWrap: {
    gap: 12,
  },

  // 7-day glass strip
  weekStripInner: {
    flexDirection: 'row',
    padding: 5,
    gap: 3,
  },
  weekCellTap: { flex: 1 },
  weekCell: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: 14,
    gap: 2,
  },
  weekCellActive: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: 14,
    borderWidth: 1,
    gap: 2,
  },
  weekDow: {
    fontSize: 10.5,
    fontWeight: '600',
  },
  weekDowActive: {
    color: '#E0F2FE',
  },
  weekDayNum: {
    fontSize: 14,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  weekDayNumActive: {
    color: '#FFFFFF',
  },
  dotSlot: {
    height: 5,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    marginTop: 1,
  },
  classDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
  },
  classDotActive: {
    backgroundColor: '#FFFFFF',
  },

  // Day heading
  dayHeadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  inlineChev: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayHeadingCenter: {
    alignItems: 'center',
    gap: 1,
  },
  dayHeadingTitle: {
    fontSize: 15.5,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  dayHeadingSub: {
    fontSize: 12,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  backTodayText: {
    fontSize: 12,
    fontWeight: '600',
  },

  // Empty day card
  emptyCardInner: {
    paddingHorizontal: 20,
    paddingVertical: 26,
    alignItems: 'center',
    gap: 8,
  },
  emptyTitle: {
    fontSize: 15.5,
    fontWeight: '700',
    textAlign: 'center',
  },
  emptySub: {
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
  },
  jumpBtn: {
    marginTop: 6,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  jumpBtnText: {
    fontSize: 12.5,
    fontWeight: '600',
  },

  swipeHint: {
    textAlign: 'center',
    fontSize: 11,
    marginTop: 6,
  },

  // Modals
  modalBackdrop: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  modalCardInner: {
    padding: 20,
    gap: 12,
  },
  modalHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: -0.25,
    flex: 1,
  },
  modalBody: { fontSize: 13.5, lineHeight: 19 },
  guideBox: { padding: 13, gap: 6 },
  guideStep: { fontSize: 12.5, lineHeight: 18 },

  sheetBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    paddingHorizontal: 8,
    paddingBottom: 8,
    paddingTop: 56,
  },
  settingsSheetOuter: {
    maxHeight: '90%',
  },
  settingsSheetInner: {
    paddingTop: 10,
    paddingHorizontal: 18,
    paddingBottom: 18,
    gap: 12,
  },
  sheetHandle: {
    width: 40,
    height: 4.5,
    borderRadius: 3,
    alignSelf: 'center',
    marginBottom: 2,
  },
  settingsScroll: {
    flexGrow: 0,
  },
  settingsScrollContent: {
    gap: 10,
    paddingBottom: 6,
  },
  settingSectionTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    marginTop: 2,
  },
  themeRow: {
    flexDirection: 'row',
    gap: 8,
  },
  themeChip: {
    flex: 1,
    height: 38,
    borderRadius: 13,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  themeChipText: {
    fontSize: 13,
    fontWeight: '600',
  },
  gradeNotifChipText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  timeAdjustRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  stepBtn: {
    height: 40,
    paddingHorizontal: 18,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  timeDisplay: {
    fontSize: 28,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.5,
  },
  presetRow: {
    flexDirection: 'row',
    gap: 8,
  },
  presetChip: {
    flex: 1,
    height: 36,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  presetText: {
    fontSize: 13,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  settingNote: {
    fontSize: 12,
    lineHeight: 17.5,
    marginVertical: 2,
  },
  pullUpDock: {
    position: 'absolute',
    left: 24,
    right: 24,
    bottom: 80,
    alignItems: 'center',
  },
  pullUpPill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  pullUpText: {
    fontSize: 12,
    fontWeight: '700',
  },
  bottomTabDock: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: Platform.OS === 'ios' ? 14 : 12,
    alignItems: 'center',
  },
  bottomTabShell: {
    width: '100%',
    maxWidth: 420,
  },
  bottomTabInner: {
    flexDirection: 'row',
    padding: 5,
    gap: 6,
  },
  bottomTabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    height: 44,
    borderRadius: 999,
  },
  bottomTabLabel: {
    fontSize: 13,
    fontWeight: '800',
  },
  tabIconWrap: {
    width: 18,
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabUnreadDot: {
    position: 'absolute',
    top: -1,
    right: -2,
    width: 7,
    height: 7,
    borderRadius: 4,
    borderWidth: 1.5,
  },
});
