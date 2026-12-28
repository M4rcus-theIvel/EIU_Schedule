import React from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { AppTheme } from '../theme.ts';
import {
  formatDateInHoChiMinh,
  formatShortDm,
  formatVietnameseDayLabel,
  getDayOfWeekFromYmd,
} from '../timetableLogic.ts';
import type { StoredTimetableChange, TimetableChangeType } from '../types.ts';
import { CloseIcon } from './Icons.tsx';
import { GlassSurface } from './LiquidGlass.tsx';

interface ChangeHistoryModalProps {
  visible: boolean;
  items: StoredTimetableChange[];
  theme: AppTheme;
  onClose: () => void;
  onMarkAllRead: () => void;
  onClearAll: () => void;
  onJumpToDate: (dateYmd: string) => void;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatDetectedTime(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  const today = formatDateInHoChiMinh(new Date());
  const ymd = formatDateInHoChiMinh(dt);
  if (ymd === today) {
    return `${pad2(dt.getHours())}:${pad2(dt.getMinutes())}`;
  }
  return `${pad2(dt.getHours())}:${pad2(dt.getMinutes())} ${formatShortDm(ymd)}`;
}

function getChangeMeta(
  type: TimetableChangeType,
  theme: AppTheme,
): { label: string; color: string; bg: string; border: string; text: string } {
  switch (type) {
    case 'cancelled':
      return {
        label: 'Báo nghỉ học',
        color: theme.danger,
        bg: theme.dangerSoftBg,
        border: theme.dangerSoftBorder,
        text: theme.dangerText,
      };
    case 'uncancelled':
      return {
        label: 'Học lại bình thường',
        color: theme.success,
        bg: theme.successSoftBg,
        border: theme.successSoftBorder,
        text: theme.successText,
      };
    case 'makeup_added':
      return {
        label: 'Lịch dạy bù',
        color: theme.makeup,
        bg: theme.makeupSoftBg,
        border: theme.makeupSoftBorder,
        text: theme.makeupText,
      };
    case 'session_added':
      return {
        label: 'Buổi học mới',
        color: theme.accent,
        bg: theme.accentSoftBg,
        border: theme.accentSoftBorder,
        text: theme.accentText,
      };
    case 'session_removed':
      return {
        label: 'Đã gỡ buổi học',
        color: theme.danger,
        bg: theme.dangerSoftBg,
        border: theme.dangerSoftBorder,
        text: theme.dangerText,
      };
    case 'rescheduled':
      return {
        label: 'Dời ngày học',
        color: theme.makeup,
        bg: theme.makeupSoftBg,
        border: theme.makeupSoftBorder,
        text: theme.makeupText,
      };
    case 'room_or_time_changed':
      return {
        label: 'Đổi phòng / giờ',
        color: theme.makeup,
        bg: theme.makeupSoftBg,
        border: theme.makeupSoftBorder,
        text: theme.makeupText,
      };
    case 'details_changed':
    default:
      return {
        label: 'Cập nhật chi tiết',
        color: theme.teal,
        bg: theme.tealSoftBg,
        border: theme.tealSoftBorder,
        text: theme.tealText,
      };
  }
}

export function ChangeHistoryModal({
  visible,
  items,
  theme,
  onClose,
  onMarkAllRead,
  onClearAll,
  onJumpToDate,
}: ChangeHistoryModalProps) {
  const unreadCount = items.reduce((sum, item) => sum + (item.read ? 0 : 1), 0);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={[styles.backdrop, { backgroundColor: theme.scrim }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <GlassSurface
          theme={theme}
          variant="modal"
          radius={34}
          style={styles.sheetOuter}
          contentStyle={styles.sheetInner}
        >
          <View style={[styles.handle, { backgroundColor: theme.handleBg }]} />

          <View style={styles.headRow}>
            <View style={styles.titleWrap}>
              <Text style={[styles.title, { color: theme.textPrimary }]}>Thay đổi gần đây</Text>
              {unreadCount > 0 ? (
                <View
                  style={[
                    styles.countPill,
                    { backgroundColor: theme.accentSoftBg, borderColor: theme.accentSoftBorder },
                  ]}
                >
                  <Text style={[styles.countPillText, { color: theme.accentText }]}>
                    {unreadCount} mới
                  </Text>
                </View>
              ) : null}
            </View>
            <Pressable
              style={({ pressed }) => [
                styles.closeBtn,
                {
                  backgroundColor: theme.isDark
                    ? 'rgba(255, 255, 255, 0.12)'
                    : 'rgba(255, 255, 255, 0.90)',
                  borderColor: theme.isDark
                    ? 'rgba(255, 255, 255, 0.22)'
                    : 'rgba(15, 23, 42, 0.08)',
                  opacity: pressed ? 0.72 : 1,
                },
              ]}
              onPress={onClose}
              accessibilityLabel="Đóng lịch sử thay đổi"
            >
              <CloseIcon size={15} color={theme.textPrimary} />
            </Pressable>
          </View>

          <Text style={[styles.subtitle, { color: theme.textMuted }]}>
            So sánh trực tiếp với phiên đồng bộ trước · lưu tối đa 50 cập nhật
          </Text>

          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
          >
            {items.length === 0 ? (
              <GlassSurface
                theme={theme}
                variant="well"
                radius={20}
                shadow={false}
                contentStyle={styles.emptyBox}
              >
                <Text style={[styles.emptyTitle, { color: theme.textPrimary }]}>
                  Chưa ghi nhận thay đổi nào
                </Text>
                <Text style={[styles.emptySub, { color: theme.textMuted }]}>
                  Khi cổng trường đổi phòng, đổi giờ, báo nghỉ, thêm buổi dạy bù hoặc cập nhật giảng viên, chi tiết Trước → Sau sẽ lưu tại đây.
                </Text>
              </GlassSurface>
            ) : (
              items.map((item) => {
                const meta = getChangeMeta(item.type, theme);
                const dayTitle = `${formatVietnameseDayLabel(getDayOfWeekFromYmd(item.date))} ${formatShortDm(item.date)}`;
                const subjectLabel = item.subjectCode
                  ? `${item.subjectCode} · ${dayTitle}`
                  : `${item.subjectName} · ${dayTitle}`;

                return (
                  <Pressable
                    key={item.id}
                    onPress={() => {
                      onJumpToDate(item.date);
                      onClose();
                    }}
                  >
                    <GlassSurface
                      theme={theme}
                      variant="card"
                      radius={20}
                      shadow={false}
                      contentStyle={styles.diffCardInner}
                    >
                      <View style={[styles.diffAccent, { backgroundColor: meta.color }]} />

                      <View style={styles.diffTop}>
                        <View style={styles.diffTopLeft}>
                          <View
                            style={[
                              styles.diffPill,
                              { backgroundColor: meta.bg, borderColor: meta.border },
                            ]}
                          >
                            <Text style={[styles.diffPillText, { color: meta.text }]}>
                              {meta.label}
                            </Text>
                          </View>
                          {!item.read ? (
                            <View style={[styles.newDot, { backgroundColor: theme.accent }]} />
                          ) : null}
                        </View>
                        <Text style={[styles.detectedAt, { color: theme.textMuted }]}>
                          {formatDetectedTime(item.detectedAt)}
                        </Text>
                      </View>

                      <Text style={[styles.diffSubject, { color: theme.textPrimary }]}>
                        {subjectLabel}
                      </Text>

                      {item.diffs.length > 0 ? (
                        <View style={styles.baList}>
                          {item.diffs.map((d, idx) => {
                            const isDangerAfter =
                              item.type === 'cancelled' && d.field === 'status';
                            const isBlueAfter = d.field === 'onlineLink';
                            return (
                              <View
                                key={`${item.id}-${d.field}-${idx}`}
                                style={[
                                  styles.baRow,
                                  {
                                    backgroundColor: theme.isDark
                                      ? 'rgba(3, 13, 24, 0.44)'
                                      : 'rgba(241, 247, 252, 0.85)',
                                    borderColor: theme.isDark
                                      ? 'rgba(255, 255, 255, 0.08)'
                                      : 'rgba(15, 23, 42, 0.06)',
                                  },
                                ]}
                              >
                                <Text style={[styles.baLabel, { color: theme.textMuted }]}>
                                  {d.label}
                                </Text>
                                <View style={styles.baValues}>
                                  {d.before && d.before !== '—' ? (
                                    <>
                                      <Text style={[styles.beforeVal, { color: theme.textMuted }]}>
                                        {d.before}
                                      </Text>
                                      <Text style={[styles.arrow, { color: theme.textMuted }]}>
                                        →
                                      </Text>
                                    </>
                                  ) : null}
                                  <Text
                                    style={[
                                      styles.afterVal,
                                      {
                                        color: isDangerAfter
                                          ? theme.dangerText
                                          : isBlueAfter
                                            ? theme.accentText
                                            : theme.textPrimary,
                                      },
                                    ]}
                                  >
                                    {d.after}
                                  </Text>
                                </View>
                              </View>
                            );
                          })}
                        </View>
                      ) : (
                        <Text style={[styles.fallbackBody, { color: theme.textSecondary }]}>
                          {item.body}
                        </Text>
                      )}
                    </GlassSurface>
                  </Pressable>
                );
              })
            )}
          </ScrollView>

          <View style={styles.actions}>
            {unreadCount > 0 ? (
              <Pressable
                style={({ pressed }) => [
                  styles.primaryBtn,
                  {
                    backgroundColor: theme.primaryBtnBg[0],
                    borderColor: theme.primaryBtnBorder,
                    opacity: pressed ? 0.84 : 1,
                  },
                ]}
                onPress={onMarkAllRead}
              >
                <Text style={styles.primaryBtnText}>Đánh dấu đã xem tất cả</Text>
              </Pressable>
            ) : null}
            {items.length > 0 ? (
              <Pressable
                style={({ pressed }) => [
                  styles.quietBtn,
                  {
                    backgroundColor: theme.isDark
                      ? 'rgba(255, 255, 255, 0.08)'
                      : 'rgba(15, 23, 42, 0.05)',
                    opacity: pressed ? 0.72 : 1,
                  },
                ]}
                onPress={onClearAll}
              >
                <Text style={[styles.quietBtnText, { color: theme.textSecondary }]}>
                  Xóa lịch sử
                </Text>
              </Pressable>
            ) : null}
          </View>
        </GlassSurface>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    paddingHorizontal: 8,
    paddingBottom: 8,
    paddingTop: 64,
  },
  sheetOuter: {
    maxHeight: '90%',
  },
  sheetInner: {
    paddingTop: 10,
    paddingHorizontal: 16,
    paddingBottom: 18,
    gap: 10,
  },
  handle: {
    width: 40,
    height: 4.5,
    borderRadius: 3,
    alignSelf: 'center',
    marginBottom: 2,
  },
  headRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  titleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  title: {
    fontSize: 19,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  countPill: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2.5,
  },
  countPillText: {
    fontSize: 11,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  subtitle: {
    fontSize: 12,
    marginTop: -4,
  },
  scroll: {
    flexGrow: 0,
    maxHeight: 480,
  },
  scrollContent: {
    gap: 10,
    paddingBottom: 4,
  },
  emptyBox: {
    padding: 20,
    alignItems: 'center',
    gap: 6,
  },
  emptyTitle: {
    fontSize: 14.5,
    fontWeight: '700',
  },
  emptySub: {
    fontSize: 12.5,
    lineHeight: 18,
    textAlign: 'center',
  },
  diffCardInner: {
    paddingVertical: 12,
    paddingLeft: 16,
    paddingRight: 13,
    gap: 7,
  },
  diffAccent: {
    position: 'absolute',
    left: 0,
    top: 12,
    bottom: 12,
    width: 3,
    borderTopRightRadius: 3,
    borderBottomRightRadius: 3,
  },
  diffTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  diffTopLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  diffPill: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2.5,
  },
  diffPillText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  newDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  detectedAt: {
    fontSize: 11,
    fontVariant: ['tabular-nums'],
  },
  diffSubject: {
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: -0.15,
  },
  baList: {
    gap: 5,
  },
  baRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 11,
    borderWidth: 1,
  },
  baLabel: {
    width: 68,
    fontSize: 11.5,
    fontWeight: '600',
    lineHeight: 16,
  },
  baValues: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 5,
  },
  beforeVal: {
    fontSize: 12,
    textDecorationLine: 'line-through',
    fontVariant: ['tabular-nums'],
    lineHeight: 16,
  },
  arrow: {
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 16,
  },
  afterVal: {
    fontSize: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    lineHeight: 16,
  },
  fallbackBody: {
    fontSize: 12,
    lineHeight: 17,
  },
  actions: {
    gap: 8,
    paddingTop: 2,
  },
  primaryBtn: {
    height: 44,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  quietBtn: {
    height: 38,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quietBtnText: {
    fontSize: 13,
    fontWeight: '600',
  },
});
