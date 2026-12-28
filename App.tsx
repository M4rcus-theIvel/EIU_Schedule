import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  StatusBar as RNStatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  EIU_FORGET_PASS_URL,
  GoogleAudienceRejectedError,
  GoogleCancelledError,
  GoogleNotConfiguredError,
  isGoogleSignInConfigured,
  loginWithGoogleInteractive,
  loginWithPassword,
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
  loadAuthSession,
  loadCachedTimetable,
  loadMorningTime,
  saveMorningTime,
} from './src/storage.ts';
import {
  addDaysYmd,
  formatDateInHoChiMinh,
  formatShortDm,
  formatShortWeekdayLabel,
  formatVietnameseDayLabel,
  getClassesForDate,
  getDayOfWeekFromYmd,
  getWeekDatesFromYmd,
  parseClassLocation,
} from './src/timetableLogic.ts';
import type { AuthSession, CachedTimetable, ClassSession, MorningTimeConfig } from './src/types.ts';

const ANDROID_TOP_INSET =
  Platform.OS === 'android' ? Math.max(RNStatusBar.currentHeight ?? 0, 36) : 0;

function openExternalUrl(url: string): void {
  Linking.openURL(url).catch(() => {
    Alert.alert('Không mở được liên kết', 'Thiết bị không thể mở đường dẫn này.');
  });
}

const MORNING_PRESETS: MorningTimeConfig[] = [
  { hour: 6, minute: 0 },
  { hour: 6, minute: 30 },
  { hour: 7, minute: 0 },
  { hour: 7, minute: 30 },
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
  const total = ((cfg.hour * 60 + cfg.minute + deltaMinutes) % 1440 + 1440) % 1440;
  return { hour: Math.floor(total / 60), minute: total % 60 };
}

export default function App() {
  const [booting, setBooting] = useState(true);
  const [session, setSession] = useState<AuthSession | null>(null);
  const [cache, setCache] = useState<CachedTimetable | null>(null);
  const [morningTime, setMorningTime] = useState<MorningTimeConfig>(DEFAULT_MORNING_TIME);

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

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [googleGuideOpen, setGoogleGuideOpen] = useState(false);
  const [googleGuideMessage, setGoogleGuideMessage] = useState('');

  const runSync = useCallback(async (isRefresh = false) => {
    setSyncing(true);
    setSyncError('');
    const outcome = await syncTimetable({ isBackground: false });
    setSyncing(false);
    if (outcome.ok && outcome.cache) {
      setCache(outcome.cache);
      setAuthExpiredBanner(false);
      if (isRefresh && outcome.changeCount > 0) {
        Alert.alert('Có thay đổi lịch học', `Đã phát hiện ${outcome.changeCount} cập nhật mới.`);
      }
      return;
    }
    if (outcome.authExpired) {
      setAuthExpiredBanner(true);
      setSyncError(outcome.error || 'Phiên đăng nhập đã hết hạn.');
    } else if (outcome.error) {
      setSyncError(outcome.error);
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      const [storedSession, storedCache, storedMorning] = await Promise.all([
        loadAuthSession(),
        loadCachedTimetable(),
        loadMorningTime(),
      ]);
      if (!mounted) return;
      setMorningTime(storedMorning);
      if (storedSession) {
        setSession(storedSession);
        if (storedCache && storedCache.studentId === storedSession.studentId) {
          setCache(storedCache);
        }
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

  const handlePasswordLogin = async () => {
    setAuthError('');
    setAuthBusy(true);
    try {
      bumpSessionEpoch();
      const newSession = await loginWithPassword(username, password, rememberPassword);
      setSession(newSession);
      setPassword('');
      setAuthExpiredBanner(false);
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
      setSelectedDate(formatDateInHoChiMinh(new Date()));
      await ensureNotificationSetup(true);
      await registerBackgroundSyncTask();
      await runSync(false);
    } catch (err: unknown) {
      if (err instanceof GoogleCancelledError) {
        return;
      }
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

  const handleLogout = async () => {
    setSettingsOpen(false);
    await logoutAndCleanup();
    setSession(null);
    setCache(null);
    setAuthExpiredBanner(false);
    setSyncError('');
    setAuthError('');
  };

  const sessions = cache?.sessions ?? [];
  const dayClasses = useMemo(() => getClassesForDate(sessions, selectedDate), [sessions, selectedDate]);
  const weekDates = useMemo(() => getWeekDatesFromYmd(selectedDate), [selectedDate]);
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
      <SafeAreaView style={styles.centerScreen}>
        <StatusBar style="dark" />
        <ActivityIndicator size="large" color="#005A9C" />
        <Text style={styles.bootText}>Đang tải EIU Thời Khóa Biểu...</Text>
      </SafeAreaView>
    );
  }

  if (!session) {
    return (
      <SafeAreaView style={styles.loginRoot}>
        <StatusBar style="light" />
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView contentContainerStyle={styles.loginContainer} keyboardShouldPersistTaps="handled">
            <View style={styles.brandBanner}>
              <Text style={styles.brandCode}>EIU • AAO</Text>
              <Text style={styles.brandTitle}>Thời Khóa Biểu Ngày</Text>
              <Text style={styles.brandSubtitle}>
                Tự đồng bộ lịch học từ aao.eiu.edu.vn, báo dạy bù / nghỉ học và nhắc lịch mỗi sáng.
              </Text>
            </View>

            <View style={styles.loginCard}>
              <Text style={styles.inputLabel}>Tài khoản / MSSV</Text>
              <TextInput
                style={styles.input}
                value={username}
                onChangeText={setUsername}
                placeholder="Ví dụ: 2431200164"
                autoCapitalize="none"
                autoCorrect={false}
                editable={!authBusy}
              />

              <Text style={styles.inputLabel}>Mật khẩu cổng AAO</Text>
              <View style={styles.passwordRow}>
                <TextInput
                  style={[styles.input, styles.passwordInput]}
                  value={password}
                  onChangeText={setPassword}
                  placeholder="Nhập mật khẩu"
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  editable={!authBusy}
                />
                <Pressable
                  style={styles.eyeButton}
                  onPress={() => setShowPassword((prev) => !prev)}
                  hitSlop={8}
                >
                  <Text style={styles.eyeText}>{showPassword ? 'Ẩn' : 'Hiện'}</Text>
                </Pressable>
              </View>

              <Pressable
                style={styles.checkboxRow}
                onPress={() => setRememberPassword((prev) => !prev)}
              >
                <View style={[styles.checkboxBox, rememberPassword && styles.checkboxChecked]}>
                  {rememberPassword ? <Text style={styles.checkboxTick}>✓</Text> : null}
                </View>
                <Text style={styles.checkboxLabel}>
                  Ghi nhớ mật khẩu bảo mật để tự gia hạn khi chạy ngầm
                </Text>
              </Pressable>

              {authError ? <Text style={styles.errorText}>{authError}</Text> : null}

              <Pressable
                style={[styles.primaryBtn, authBusy && styles.btnDisabled]}
                onPress={handlePasswordLogin}
                disabled={authBusy}
              >
                {authBusy ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.primaryBtnText}>Đăng nhập AAO</Text>
                )}
              </Pressable>

              <View style={styles.dividerRow}>
                <View style={styles.dividerLine} />
                <Text style={styles.dividerText}>hoặc</Text>
                <View style={styles.dividerLine} />
              </View>

              <Pressable
                style={[styles.googleBtn, authBusy && styles.btnDisabled]}
                onPress={handleGoogleLogin}
                disabled={authBusy}
              >
                <Text style={styles.googleBtnText}>Đăng nhập bằng tài khoản Google</Text>
              </Pressable>

              <Pressable
                style={styles.linkBtn}
                onPress={() => openExternalUrl(EIU_FORGET_PASS_URL)}
              >
                <Text style={styles.linkBtnText}>Quên / Chưa có mật khẩu AAO? Đặt qua email trường</Text>
              </Pressable>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>

        <Modal visible={googleGuideOpen} transparent animationType="fade">
          <View style={styles.modalBackdrop}>
            <View style={styles.modalCard}>
              <Text style={styles.modalTitle}>Cấu hình Google Sign-In</Text>
              <Text style={styles.modalBody}>{googleGuideMessage}</Text>
              <View style={styles.guideBox}>
                <Text style={styles.guideStep}>1. Tạo OAuth Project tại console.cloud.google.com</Text>
                <Text style={styles.guideStep}>
                  2. Tạo 3 Client IDs: Web, Android (vn.edu.eiu.tkb + SHA-1 EAS), và iOS (vn.edu.eiu.tkb)
                </Text>
                <Text style={styles.guideStep}>
                  3. Điền EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID & EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID khi build EAS (xem README.md)
                </Text>
              </View>
              <Pressable
                style={styles.primaryBtn}
                onPress={() => {
                  setGoogleGuideOpen(false);
                  openExternalUrl(EIU_FORGET_PASS_URL);
                }}
              >
                <Text style={styles.primaryBtnText}>Mở trang đặt mật khẩu AAO</Text>
              </Pressable>
              <Pressable style={styles.secondaryBtn} onPress={() => setGoogleGuideOpen(false)}>
                <Text style={styles.secondaryBtnText}>Đóng</Text>
              </Pressable>
            </View>
          </View>
        </Modal>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.appRoot}>
      <StatusBar style="light" />
      <View style={styles.topHeader}>
        <View style={styles.flex}>
          <Text style={styles.studentName} numberOfLines={1}>
            {session.studentName}
          </Text>
          <Text style={styles.headerMeta} numberOfLines={1}>
            {session.studentId} • {cache?.semesterName || 'Đang tải học kỳ...'}
          </Text>
          <Text style={styles.syncMeta}>
            Cập nhật: {formatSyncedAt(cache?.lastSyncedAt)}
            {cache ? ` • ${sessions.length} buổi học` : ''} • Báo sáng {formatTimeConfig(morningTime)}
          </Text>
        </View>
        <View style={styles.headerActions}>
          <Pressable style={styles.iconBtn} onPress={() => void runSync(true)} disabled={syncing}>
            {syncing ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Text style={styles.iconBtnText}>↻</Text>
            )}
          </Pressable>
          <Pressable style={styles.iconBtn} onPress={() => setSettingsOpen(true)}>
            <Text style={styles.iconBtnText}>⚙</Text>
          </Pressable>
        </View>
      </View>

      {authExpiredBanner ? (
        <Pressable style={styles.warnBanner} onPress={handleLogout}>
          <Text style={styles.warnBannerText}>
            ⚠️ Phiên đăng nhập đã hết hạn. Chạm vào đây để đăng nhập lại.
          </Text>
        </Pressable>
      ) : syncError ? (
        <View style={styles.offlineBanner}>
          <Text style={styles.offlineBannerText}>Đang xem lịch offline • {syncError}</Text>
        </View>
      ) : null}

      <View style={styles.navBar}>
        <Pressable
          style={styles.navArrowBtn}
          onPress={() => setSelectedDate((d) => addDaysYmd(d, -1))}
        >
          <Text style={styles.navArrowText}>←</Text>
        </Pressable>
        <View style={styles.navCenter}>
          <Text style={styles.navDateTitle}>
            {formatVietnameseDayLabel(getDayOfWeekFromYmd(selectedDate))}, {formatShortDm(selectedDate)}
          </Text>
          {selectedDate !== todayYmd ? (
            <Pressable style={styles.todayPill} onPress={() => setSelectedDate(todayYmd)}>
              <Text style={styles.todayPillText}>Về hôm nay</Text>
            </Pressable>
          ) : (
            <Text style={styles.todayLabel}>Hôm nay</Text>
          )}
        </View>
        <Pressable
          style={styles.navArrowBtn}
          onPress={() => setSelectedDate((d) => addDaysYmd(d, 1))}
        >
          <Text style={styles.navArrowText}>→</Text>
        </Pressable>
      </View>

      <View style={styles.weekStrip}>
        {weekDates.map((d) => {
          const active = d === selectedDate;
          const isToday = d === todayYmd;
          const info = dayIndicators.get(d);
          const dayNum = d.split('-')[2];
          const dowLabel = formatShortWeekdayLabel(getDayOfWeekFromYmd(d));
          return (
            <Pressable
              key={d}
              style={[styles.weekCell, active && styles.weekCellActive, !active && isToday && styles.weekCellToday]}
              onPress={() => setSelectedDate(d)}
            >
              <Text style={[styles.weekDow, active && styles.weekTextActive]}>{dowLabel}</Text>
              <Text style={[styles.weekDayNum, active && styles.weekTextActive]}>{dayNum}</Text>
              <View style={styles.dotSlot}>
                {info?.hasClass ? (
                  <View
                    style={[
                      styles.classDot,
                      info.hasMakeup && styles.makeupDot,
                      active && styles.classDotActive,
                    ]}
                  />
                ) : null}
              </View>
            </Pressable>
          );
        })}
      </View>

      <ScrollView
        style={styles.flex}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl refreshing={syncing} onRefresh={() => void runSync(true)} tintColor="#005A9C" />
        }
      >
        {dayClasses.length === 0 ? (() => {
          const nextSession = sessions.find((s) => !s.isCancelled && s.date > selectedDate);
          return (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyIcon}>🎉</Text>
              <Text style={styles.emptyTitle}>Không có lịch học trong ngày này</Text>
              <Text style={styles.emptySub}>
                {cache && sessions.length > 0
                  ? `Đã tải ${sessions.length} buổi học của học kỳ này.`
                  : 'Kéo xuống để kiểm tra cập nhật mới từ cổng trường.'}
              </Text>
              {nextSession ? (
                <Pressable
                  style={styles.jumpBtn}
                  onPress={() => setSelectedDate(nextSession.date)}
                >
                  <Text style={styles.jumpBtnText}>
                    Xem buổi học tiếp theo ({formatVietnameseDayLabel(getDayOfWeekFromYmd(nextSession.date))}, {formatShortDm(nextSession.date)}) →
                  </Text>
                </Pressable>
              ) : null}
            </View>
          );
        })() : (
          dayClasses.map((item) => <ClassCard key={item.sessionId} item={item} />)
        )}
      </ScrollView>

      <Modal visible={settingsOpen} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Cài đặt thông báo & Tài khoản</Text>

            <Text style={styles.settingSectionTitle}>Giờ tóm tắt buổi sáng (chỉ ngày có tiết)</Text>
            <View style={styles.timeAdjustRow}>
              <Pressable
                style={styles.stepBtn}
                onPress={() => void handleUpdateMorningTime(shiftMorningTime(morningTime, -15))}
              >
                <Text style={styles.stepBtnText}>−15p</Text>
              </Pressable>
              <Text style={styles.timeDisplay}>{formatTimeConfig(morningTime)}</Text>
              <Pressable
                style={styles.stepBtn}
                onPress={() => void handleUpdateMorningTime(shiftMorningTime(morningTime, 15))}
              >
                <Text style={styles.stepBtnText}>+15p</Text>
              </Pressable>
            </View>

            <View style={styles.presetRow}>
              {MORNING_PRESETS.map((preset) => {
                const selected =
                  preset.hour === morningTime.hour && preset.minute === morningTime.minute;
                return (
                  <Pressable
                    key={formatTimeConfig(preset)}
                    style={[styles.presetChip, selected && styles.presetChipActive]}
                    onPress={() => void handleUpdateMorningTime(preset)}
                  >
                    <Text style={[styles.presetText, selected && styles.presetTextActive]}>
                      {formatTimeConfig(preset)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.settingNote}>
              Tác vụ chạy ngầm do Android/iOS điều phối theo mức pin. Bạn nên tắt tối ưu pin cho app nếu
              muốn cảnh báo dạy bù/báo nghỉ đến sớm hơn. Riêng lịch sáng {formatTimeConfig(morningTime)} đã
              được hẹn sẵn 28 ngày nên luôn đúng giờ kể cả khi tắt mạng.
            </Text>

            <Pressable style={styles.primaryBtn} onPress={() => void handleTestNotification()}>
              <Text style={styles.primaryBtnText}>Gửi thông báo thử</Text>
            </Pressable>
            <Pressable style={styles.dangerBtn} onPress={() => void handleLogout()}>
              <Text style={styles.dangerBtnText}>Đăng xuất & Xóa cache</Text>
            </Pressable>
            <Pressable style={styles.secondaryBtn} onPress={() => setSettingsOpen(false)}>
              <Text style={styles.secondaryBtnText}>Đóng</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function ClassCard({ item }: { item: ClassSession }) {
  const accentColor = item.isCancelled ? '#DC2626' : item.isMakeup ? '#7C3AED' : '#005A9C';
  const loc = parseClassLocation(item.room, item.campus);
  return (
    <View
      style={[
        styles.card,
        { borderLeftColor: accentColor },
        item.isCancelled && styles.cardCancelled,
        item.isMakeup && !item.isCancelled && styles.cardMakeup,
      ]}
    >
      <View style={styles.cardHeader}>
        <Text style={[styles.timeRange, { color: accentColor }]}>
          {item.startTime} – {item.endTime}
        </Text>
        <Text style={styles.periodTag}>
          Tiết {item.startPeriod}–{item.startPeriod + item.periodCount - 1}
        </Text>
      </View>

      <View style={styles.badgeRow}>
        {item.isMakeup ? (
          <View style={styles.makeupBadge}>
            <Text style={styles.makeupBadgeText}>🟣 Dạy bù</Text>
          </View>
        ) : null}
        {item.isCancelled ? (
          <View style={styles.cancelBadge}>
            <Text style={styles.cancelBadgeText}>🔴 Nghỉ học</Text>
          </View>
        ) : null}
      </View>

      <Text style={[styles.subjectTitle, item.isCancelled && styles.strikeText]}>
        {item.subjectName}
        {item.subjectCode ? ` (${item.subjectCode})` : ''}
      </Text>

      <View
        style={[
          styles.locationBox,
          item.isCancelled
            ? styles.locationBoxCancelled
            : loc.isOnline
              ? styles.locationBoxOnline
              : styles.locationBoxCampus,
        ]}
      >
        <Text
          style={[
            styles.locationHeadline,
            item.isCancelled
              ? styles.locationTextCancelled
              : loc.isOnline
                ? styles.locationTextOnline
                : styles.locationTextCampus,
          ]}
        >
          {loc.isOnline ? '🌐' : '📍'} {loc.headline}
        </Text>
        {loc.subline || loc.building ? (
          <View style={styles.locationMetaRow}>
            {loc.subline ? (
              <Text
                style={[
                  styles.locationSubline,
                  item.isCancelled && styles.locationTextCancelled,
                ]}
              >
                {loc.subline}
              </Text>
            ) : null}
            {loc.building ? (
              <Text style={styles.locationCodeTag}>{item.room}</Text>
            ) : null}
          </View>
        ) : null}
      </View>

      <View style={styles.detailRows}>
        {item.group ? <Text style={styles.detailText}>👥 Nhóm: {item.group}</Text> : null}
        {item.lecturer ? <Text style={styles.detailText}>👨‍🏫 GV: {item.lecturer}</Text> : null}
        {item.note ? <Text style={styles.detailText}>📝 Ghi chú: {item.note}</Text> : null}
        {item.isCancelled && item.cancelReason ? (
          <Text style={styles.cancelReasonText}>Lý do nghỉ: {item.cancelReason}</Text>
        ) : null}
      </View>

      {item.onlineLink ? (
        <Pressable
          style={styles.onlineBtn}
          onPress={() => openExternalUrl(item.onlineLink)}
        >
          <Text style={styles.onlineBtnText}>Vào lớp học online ↗</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  centerScreen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F3F6FA',
    gap: 12,
  },
  bootText: { fontSize: 15, color: '#334155', fontWeight: '500' },

  loginRoot: { flex: 1, backgroundColor: '#005A9C' },
  loginContainer: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 20,
    paddingBottom: 28,
    paddingTop: Platform.OS === 'android' ? ANDROID_TOP_INSET + 16 : 20,
    gap: 20,
  },
  brandBanner: { paddingHorizontal: 4, gap: 6 },
  brandCode: { color: '#BAE6FD', fontSize: 13, fontWeight: '700', letterSpacing: 1.5 },
  brandTitle: { color: '#FFFFFF', fontSize: 30, fontWeight: '800' },
  brandSubtitle: { color: '#E0F2FE', fontSize: 14, lineHeight: 20 },

  loginCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 20,
    gap: 10,
    elevation: 4,
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
  inputLabel: { fontSize: 13, fontWeight: '600', color: '#334155', marginTop: 4 },
  input: {
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 15,
    color: '#0F172A',
    backgroundColor: '#F8FAFC',
  },
  passwordRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  passwordInput: { flex: 1 },
  eyeButton: {
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: 10,
    backgroundColor: '#E2E8F0',
  },
  eyeText: { color: '#1E293B', fontWeight: '600', fontSize: 13 },

  checkboxRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 },
  checkboxBox: {
    width: 20,
    height: 20,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: '#64748B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxChecked: { backgroundColor: '#005A9C', borderColor: '#005A9C' },
  checkboxTick: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  checkboxLabel: { flex: 1, fontSize: 12.5, color: '#475569', lineHeight: 17 },

  errorText: { color: '#B91C1C', fontSize: 13, fontWeight: '500', marginTop: 2 },
  primaryBtn: {
    backgroundColor: '#005A9C',
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 6,
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  secondaryBtn: {
    backgroundColor: '#E2E8F0',
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 6,
  },
  secondaryBtnText: { color: '#1E293B', fontSize: 14, fontWeight: '600' },
  dangerBtn: {
    backgroundColor: '#FEE2E2',
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 6,
  },
  dangerBtnText: { color: '#B91C1C', fontSize: 14, fontWeight: '700' },
  btnDisabled: { opacity: 0.6 },

  dividerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 4 },
  dividerLine: { flex: 1, height: 1, backgroundColor: '#E2E8F0' },
  dividerText: { fontSize: 12, color: '#64748B' },

  googleBtn: {
    backgroundColor: '#DC2626',
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
  },
  googleBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  linkBtn: { paddingVertical: 8, alignItems: 'center' },
  linkBtnText: { color: '#005A9C', fontSize: 13, fontWeight: '600', textAlign: 'center' },

  appRoot: { flex: 1, backgroundColor: '#F1F5F9' },
  topHeader: {
    backgroundColor: '#005A9C',
    paddingHorizontal: 16,
    paddingTop: Platform.OS === 'android' ? ANDROID_TOP_INSET + 10 : 10,
    paddingBottom: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  studentName: { color: '#FFFFFF', fontSize: 18, fontWeight: '800' },
  headerMeta: { color: '#E0F2FE', fontSize: 12.5, marginTop: 2 },
  syncMeta: { color: '#BAE6FD', fontSize: 11.5, marginTop: 2 },
  headerActions: { flexDirection: 'row', gap: 8 },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBtnText: { color: '#FFFFFF', fontSize: 19, fontWeight: '700' },

  warnBanner: { backgroundColor: '#FEF3C7', paddingHorizontal: 16, paddingVertical: 10 },
  warnBannerText: { color: '#92400E', fontSize: 13, fontWeight: '600' },
  offlineBanner: { backgroundColor: '#E2E8F0', paddingHorizontal: 16, paddingVertical: 8 },
  offlineBannerText: { color: '#334155', fontSize: 12 },

  navBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  navArrowBtn: {
    width: 40,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  navArrowText: { fontSize: 18, color: '#0F172A', fontWeight: '700' },
  navCenter: { alignItems: 'center', gap: 2 },
  navDateTitle: { fontSize: 16, fontWeight: '700', color: '#0F172A' },
  todayLabel: { fontSize: 11.5, color: '#005A9C', fontWeight: '600' },
  todayPill: {
    paddingHorizontal: 10,
    paddingVertical: 2,
    borderRadius: 99,
    backgroundColor: '#E0F2FE',
  },
  todayPillText: { fontSize: 11.5, color: '#0369A1', fontWeight: '600' },

  weekStrip: {
    flexDirection: 'row',
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: '#FFFFFF',
    gap: 4,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  weekCell: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 6,
    borderRadius: 10,
    gap: 2,
  },
  weekCellActive: { backgroundColor: '#005A9C' },
  weekCellToday: { backgroundColor: '#E0F2FE' },
  weekDow: { fontSize: 11, color: '#64748B', fontWeight: '600' },
  weekDayNum: { fontSize: 14, color: '#0F172A', fontWeight: '700' },
  weekTextActive: { color: '#FFFFFF' },
  dotSlot: { height: 6, justifyContent: 'center' },
  classDot: { width: 5, height: 5, borderRadius: 99, backgroundColor: '#005A9C' },
  makeupDot: { backgroundColor: '#7C3AED' },
  classDotActive: { backgroundColor: '#FDE68A' },

  listContent: { padding: 14, gap: 12, paddingBottom: Platform.OS === 'android' ? 48 : 32 },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 32,
    alignItems: 'center',
    gap: 6,
    marginTop: 20,
  },
  emptyIcon: { fontSize: 34 },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: '#1E293B', textAlign: 'center' },
  emptySub: { fontSize: 13, color: '#64748B', textAlign: 'center' },
  jumpBtn: {
    marginTop: 10,
    backgroundColor: '#E0F2FE',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 10,
  },
  jumpBtnText: { color: '#0369A1', fontSize: 13, fontWeight: '700', textAlign: 'center' },

  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 15,
    borderLeftWidth: 5,
    gap: 6,
    elevation: 2,
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
  },
  cardMakeup: { backgroundColor: '#FAF5FF' },
  cardCancelled: { backgroundColor: '#FEF2F2', opacity: 0.9 },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  timeRange: { fontSize: 15, fontWeight: '800' },
  periodTag: {
    fontSize: 11.5,
    color: '#475569',
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    fontWeight: '600',
  },
  badgeRow: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  makeupBadge: {
    backgroundColor: '#EDE9FE',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  makeupBadgeText: { color: '#6D28D9', fontSize: 12, fontWeight: '700' },
  cancelBadge: {
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  cancelBadgeText: { color: '#B91C1C', fontSize: 12, fontWeight: '700' },
  subjectTitle: { fontSize: 16, fontWeight: '700', color: '#0F172A', lineHeight: 22 },
  strikeText: { textDecorationLine: 'line-through', color: '#7F1D1D' },
  locationBox: {
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 8,
    gap: 4,
    marginTop: 2,
    borderWidth: 1,
  },
  locationBoxCampus: { backgroundColor: '#EFF6FF', borderColor: '#BFDBFE' },
  locationBoxOnline: { backgroundColor: '#ECFDF5', borderColor: '#A7F3D0' },
  locationBoxCancelled: { backgroundColor: '#FEE2E2', borderColor: '#FECACA' },
  locationHeadline: { fontSize: 14, fontWeight: '700', lineHeight: 19 },
  locationTextCampus: { color: '#1E3A8A' },
  locationTextOnline: { color: '#065F46' },
  locationTextCancelled: { color: '#991B1B' },
  locationMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  locationSubline: { fontSize: 12.5, color: '#334155', fontWeight: '500' },
  locationCodeTag: {
    fontSize: 11.5,
    color: '#1E40AF',
    backgroundColor: 'rgba(255,255,255,0.85)',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 5,
    fontWeight: '600',
  },
  detailRows: { gap: 3, marginTop: 2 },
  detailText: { fontSize: 13.5, color: '#334155' },
  detailStrong: { fontWeight: '700', color: '#0F172A' },
  cancelReasonText: { fontSize: 13, color: '#B91C1C', fontWeight: '600', marginTop: 2 },
  onlineBtn: {
    marginTop: 6,
    alignSelf: 'flex-start',
    backgroundColor: '#E0F2FE',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
  },
  onlineBtnText: { color: '#0369A1', fontSize: 13, fontWeight: '700' },

  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: { backgroundColor: '#FFFFFF', borderRadius: 18, padding: 20, gap: 10 },
  modalTitle: { fontSize: 18, fontWeight: '800', color: '#0F172A' },
  modalBody: { fontSize: 13.5, color: '#334155', lineHeight: 19 },
  guideBox: { backgroundColor: '#F8FAFC', borderRadius: 10, padding: 12, gap: 6 },
  guideStep: { fontSize: 12.5, color: '#1E293B', lineHeight: 18 },

  settingSectionTitle: { fontSize: 13.5, fontWeight: '700', color: '#334155', marginTop: 4 },
  timeAdjustRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 18 },
  stepBtn: {
    backgroundColor: '#E2E8F0',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
  },
  stepBtnText: { fontSize: 14, fontWeight: '700', color: '#0F172A' },
  timeDisplay: { fontSize: 28, fontWeight: '800', color: '#005A9C', minWidth: 88, textAlign: 'center' },
  presetRow: { flexDirection: 'row', gap: 8, justifyContent: 'center' },
  presetChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 99,
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  presetChipActive: { backgroundColor: '#005A9C', borderColor: '#005A9C' },
  presetText: { fontSize: 13, color: '#334155', fontWeight: '600' },
  presetTextActive: { color: '#FFFFFF' },
  settingNote: { fontSize: 12, color: '#64748B', lineHeight: 17, marginTop: 2 },
});
