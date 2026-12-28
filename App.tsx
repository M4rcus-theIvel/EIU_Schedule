import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  AppState,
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
import { ChangeHistoryModal } from './src/components/ChangeHistoryModal.tsx';
import { ClassCard } from './src/components/ClassCard.tsx';
import {
  BellIcon,
  CalendarTabIcon,
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CloseIcon,
  CompassRegIcon,
  MoonIcon,
  RefreshIcon,
  SlidersIcon,
  SunIcon,
} from './src/components/Icons.tsx';
import { AmbientBackdrop, GlassSurface } from './src/components/LiquidGlass.tsx';
import { RegistrationHubView } from './src/components/registration/RegistrationHubView.tsx';
import { WeekAgendaView } from './src/components/WeekAgendaView.tsx';
import {
  EIU_FORGET_PASS_URL,
  GoogleAudienceRejectedError,
  GoogleCancelledError,
  GoogleNotConfiguredError,
  ensureGoogleSigninConfigured,
  getCustomGoogleWebClientId,
  getEffectiveGoogleWebClientId,
  isGoogleSignInConfigured,
  loginWithGoogleInteractive,
  loginWithPassword,
  saveCustomGoogleWebClientId,
} from './src/eiuApi.ts';
import {
  bumpSessionEpoch,
  ensureNotificationSetup,
  logoutAndCleanup,
  registerBackgroundSyncTask,
  rescheduleMorningNotifications,
  sendTestNotification,
  syncTimetable,
} from './src/notificationsAndSync.ts';
import {
  DEFAULT_MORNING_TIME,
  clearChangeHistory,
  loadAuthSession,
  loadCachedTimetable,
  loadChangeHistory,
  loadMorningTime,
  loadThemePreference,
  markAllChangesRead,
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
  MorningTimeConfig,
  ResolvedTheme,
  StoredTimetableChange,
  ThemePreference,
} from './src/types.ts';
import { openExternalUrl } from './src/utils/links.ts';

type ViewMode = 'day' | 'week';
type AppMainTab = 'timetable' | 'registration';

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
  const [morningTime, setMorningTime] = useState<MorningTimeConfig>(DEFAULT_MORNING_TIME);
  const [changeHistory, setChangeHistory] = useState<StoredTimetableChange[]>([]);

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberPassword, setRememberPassword] = useState(true);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');

  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState('');
  const [authExpiredBanner, setAuthExpiredBanner] = useState(false);

  const todayYmd = formatDateInHoChiMinh(new Date());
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

  const translateX = useRef(new Animated.Value(0)).current;
  const contentOpacity = useRef(new Animated.Value(1)).current;
  const activeAnimRef = useRef<Animated.CompositeAnimation | null>(null);

  const stopActiveAnimation = useCallback(() => {
    if (activeAnimRef.current) {
      activeAnimRef.current.stop();
      activeAnimRef.current = null;
    }
  }, []);

  const refreshLocalState = useCallback(async (studentId: string) => {
    const [storedCache, storedHistory] = await Promise.all([
      loadCachedTimetable(),
      loadChangeHistory(studentId),
    ]);
    if (storedCache && storedCache.studentId === studentId) {
      setCache(storedCache);
    }
    setChangeHistory(storedHistory);
  }, []);

  const runSync = useCallback(
    async (_isRefresh = false) => {
      setSyncing(true);
      setSyncError('');
      const outcome = await syncTimetable({ isBackground: false });
      setSyncing(false);
      if (outcome.ok && outcome.cache) {
        setCache(outcome.cache);
        setAuthExpiredBanner(false);
        const latestHistory = await loadChangeHistory(outcome.cache.studentId);
        setChangeHistory(latestHistory);
        return;
      }
      if (outcome.authExpired) {
        setAuthExpiredBanner(true);
        setSyncError(outcome.error || 'Phiên đăng nhập đã hết hạn.');
      } else if (outcome.error) {
        setSyncError(outcome.error);
      }
    },
    [],
  );

  useEffect(() => {
    let mounted = true;
    // Preload Google Sign-In SDK (GIS script on Web) before user clicks login button
    ensureGoogleSigninConfigured();
    if (Platform.OS === 'web') {
      setCustomGoogleClientId(getCustomGoogleWebClientId());
    }
    (async () => {
      const [storedSession, storedCache, storedMorning, storedTheme] = await Promise.all([
        loadAuthSession(),
        loadCachedTimetable(),
        loadMorningTime(),
        loadThemePreference(),
      ]);
      if (!mounted) return;
      setThemePreference(storedTheme);
      setMorningTime(storedMorning);
      if (storedSession) {
        setSession(storedSession);
        if (storedCache && storedCache.studentId === storedSession.studentId) {
          setCache(storedCache);
        }
        const storedHistory = await loadChangeHistory(storedSession.studentId);
        if (!mounted) return;
        setChangeHistory(storedHistory);
        setBooting(false);
        void ensureNotificationSetup(true);
        void registerBackgroundSyncTask();
        void runSync(false);
      } else {
        setBooting(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [runSync]);

  // Reload cached timetable and background-detected changes when returning to foreground
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active' && sessionRef.current) {
        void refreshLocalState(sessionRef.current.studentId);
      }
    });
    return () => {
      sub.remove();
    };
  }, [refreshLocalState]);

  const animateShift = useCallback(
    (deltaUnits: number) => {
      const deltaDays = viewMode === 'day' ? deltaUnits : deltaUnits * 7;
      const exitX = deltaUnits > 0 ? -52 : 52;
      const enterX = deltaUnits > 0 ? 52 : -52;

      stopActiveAnimation();
      const exitAnim = Animated.parallel([
        Animated.timing(translateX, {
          toValue: exitX,
          duration: 110,
          useNativeDriver: true,
        }),
        Animated.timing(contentOpacity, {
          toValue: 0.28,
          duration: 110,
          useNativeDriver: true,
        }),
      ]);
      activeAnimRef.current = exitAnim;
      exitAnim.start(({ finished }) => {
        if (!finished) return;
        setSelectedDate((prev) => addDaysYmd(prev, deltaDays));
        translateX.setValue(enterX);
        const enterAnim = Animated.parallel([
          Animated.spring(translateX, {
            toValue: 0,
            damping: 22,
            stiffness: 260,
            mass: 0.8,
            useNativeDriver: true,
          }),
          Animated.timing(contentOpacity, {
            toValue: 1,
            duration: 160,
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
    [contentOpacity, stopActiveAnimation, translateX, viewMode],
  );

  const springReset = useCallback(() => {
    stopActiveAnimation();
    const anim = Animated.parallel([
      Animated.spring(translateX, {
        toValue: 0,
        damping: 20,
        stiffness: 260,
        mass: 0.8,
        useNativeDriver: true,
      }),
      Animated.timing(contentOpacity, {
        toValue: 1,
        duration: 120,
        useNativeDriver: true,
      }),
    ]);
    activeAnimRef.current = anim;
    anim.start(() => {
      if (activeAnimRef.current === anim) {
        activeAnimRef.current = null;
      }
    });
  }, [contentOpacity, stopActiveAnimation, translateX]);

  const swipeHandlerRef = useRef({
    animateShift,
    springReset,
    stopActiveAnimation,
  });
  swipeHandlerRef.current = { animateShift, springReset, stopActiveAnimation };

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_evt, gs) =>
        Math.abs(gs.dx) > 24 && Math.abs(gs.dx) > 1.6 * Math.abs(gs.dy),
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        swipeHandlerRef.current.stopActiveAnimation();
      },
      onPanResponderMove: (_evt, gs) => {
        translateX.setValue(Math.max(-96, Math.min(96, gs.dx * 0.48)));
      },
      onPanResponderRelease: (_evt, gs) => {
        if (gs.dx <= -60 || gs.vx <= -0.45) {
          swipeHandlerRef.current.animateShift(1);
        } else if (gs.dx >= 60 || gs.vx >= 0.45) {
          swipeHandlerRef.current.animateShift(-1);
        } else {
          swipeHandlerRef.current.springReset();
        }
      },
      onPanResponderTerminate: () => {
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

  const handlePasswordLogin = async () => {
    setAuthError('');
    setAuthBusy(true);
    try {
      bumpSessionEpoch();
      const newSession = await loginWithPassword(username, password, rememberPassword);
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
    setChangeHistory([]);
    setAuthExpiredBanner(false);
    setSyncError('');
    setAuthError('');
  };

  const sessions = cache?.sessions ?? [];
  const dayClasses = useMemo(
    () => getClassesForDate(sessions, selectedDate),
    [sessions, selectedDate],
  );
  const weekDates = useMemo(() => getWeekDatesFromYmd(selectedDate), [selectedDate]);
  const unreadCount = useMemo(
    () => changeHistory.reduce((sum, item) => sum + (item.read ? 0 : 1), 0),
    [changeHistory],
  );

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

                {Platform.OS !== 'web' ? (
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
                      Ghi nhớ mật khẩu bảo mật để tự gia hạn khi chạy ngầm
                    </Text>
                  </Pressable>
                ) : null}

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
                onPress={() => setHistoryOpen(true)}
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
            <Pressable onPress={() => setHistoryOpen(true)}>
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
                    {unreadCount} thay đổi lịch học mới
                  </Text>
                </View>
                <Text style={[styles.changeBannerCta, { color: theme.accentText }]}>
                  Xem chi tiết →
                </Text>
              </GlassSurface>
            </Pressable>
          ) : null}

          {activeTab === 'registration' ? (
            <RegistrationHubView
              key={session.studentId}
              theme={theme}
              studentId={session.studentId}
              studentName={session.studentName}
              currentSessions={sessions}
              onRefreshMainTimetable={async () => {
                await runSync(false);
              }}
            />
          ) : (
            <>
              {/* Segmented Liquid Glass Control: Ngày | Tuần */}
              <GlassSurface
                theme={theme}
                variant="chrome"
                radius={22}
                contentStyle={styles.segmentedInner}
              >
                {(['day', 'week'] as const).map((mode) => {
                  const active = viewMode === mode;
                  return (
                    <Pressable
                      key={mode}
                      style={styles.segTap}
                      onPress={() => {
                        stopActiveAnimation();
                        translateX.setValue(0);
                        contentOpacity.setValue(1);
                        setViewMode(mode);
                      }}
                    >
                      {active ? (
                    <LinearGradient
                      colors={theme.activeSegBg}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 0, y: 1 }}
                      style={[styles.segActivePill, { borderColor: theme.activeSegBorder }]}
                    >
                      <Text style={[styles.segTextActive, { color: theme.textPrimary }]}>
                        {mode === 'day' ? 'Ngày' : 'Tuần'}
                      </Text>
                    </LinearGradient>
                  ) : (
                    <View style={styles.segInactivePill}>
                      <Text style={[styles.segText, { color: theme.textSecondary }]}>
                        {mode === 'day' ? 'Ngày' : 'Tuần'}
                      </Text>
                    </View>
                  )}
                </Pressable>
              );
            })}
          </GlassSurface>

          {/* Horizontal Swipe Area wrapping Ngày / Tuần views */}
          <View style={styles.flex} {...panResponder.panHandlers}>
            <ScrollView
              style={styles.flex}
              contentContainerStyle={styles.listContent}
              showsVerticalScrollIndicator={false}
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
                    transform: [{ translateX }],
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
                            onPress={() => setSelectedDate(d)}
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
                          <Pressable onPress={() => setSelectedDate(todayYmd)} hitSlop={6}>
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
                                onPress={() => setSelectedDate(nextSession.date)}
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
                    onGoCurrentWeek={() => setSelectedDate(todayYmd)}
                    onOpenDay={(dateYmd) => {
                      setSelectedDate(dateYmd);
                      setViewMode('day');
                    }}
                  />
                )}

                <Text style={[styles.swipeHint, { color: theme.textMuted }]}>
                  {viewMode === 'day'
                    ? 'Vuốt ngang để chuyển ngày · Kéo xuống để đồng bộ'
                    : 'Vuốt ngang để chuyển tuần · Kéo xuống để đồng bộ'}
                </Text>
              </Animated.View>
            </ScrollView>
          </View>
            </>
          )}

          {/* Floating Liquid Glass Bottom Tab Bar */}
          <View style={styles.bottomTabDock} pointerEvents="box-none">
            <GlassSurface
              theme={theme}
              variant="chrome"
              radius={999}
              style={styles.bottomTabShell}
              contentStyle={styles.bottomTabInner}
            >
              {(
                [
                  { id: 'timetable' as const, label: 'Lịch học' },
                  { id: 'registration' as const, label: 'Đăng ký & Audit' },
                ] as const
              ).map((tab) => {
                const active = activeTab === tab.id;
                const tint = active ? theme.accent : theme.textMuted;
                return (
                  <Pressable
                    key={tab.id}
                    onPress={() => setActiveTab(tab.id)}
                    style={[
                      styles.bottomTabBtn,
                      active && {
                        backgroundColor: theme.accentSoftBg,
                        borderColor: theme.accentSoftBorder,
                        borderWidth: 1,
                      },
                    ]}
                    accessibilityLabel={tab.label}
                  >
                    {tab.id === 'timetable' ? (
                      <CalendarTabIcon size={17} color={tint} />
                    ) : (
                      <CompassRegIcon size={17} color={tint} />
                    )}
                    <Text
                      style={[
                        styles.bottomTabLabel,
                        { color: active ? theme.accentText : theme.textSecondary },
                      ]}
                    >
                      {tab.label}
                    </Text>
                  </Pressable>
                );
              })}
            </GlassSurface>
          </View>
        </View>

        {/* Change History Modal */}
        <ChangeHistoryModal
          visible={historyOpen}
          items={changeHistory}
          theme={theme}
          onClose={() => setHistoryOpen(false)}
          onMarkAllRead={() => void handleMarkAllChangesRead()}
          onClearAll={() => void handleClearChanges()}
          onJumpToDate={(dateYmd) => {
            setSelectedDate(dateYmd);
            setViewMode('day');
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

                <Text style={[styles.settingNote, { color: theme.textMuted }]}>
                  Tác vụ chạy ngầm do Android/iOS điều phối theo mức pin. Bạn nên tắt tối ưu pin cho
                  app để nhận cảnh báo đổi lịch sớm hơn. Riêng lịch sáng{' '}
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
  checkboxRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 },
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
});
