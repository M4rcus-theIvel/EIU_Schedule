import React, { useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import type { AppTheme } from '../theme.ts';
import {
  computeWeekGridLayout,
  formatDateInHoChiMinh,
  formatShortDm,
  parseClassLocation,
} from '../timetableLogic.ts';
import type { ClassSession, WeekGridEvent } from '../types.ts';
import { ClassCard } from './ClassCard.tsx';
import { ChevronLeftIcon, ChevronRightIcon, CloseIcon } from './Icons.tsx';
import { GlassSurface } from './LiquidGlass.tsx';

interface WeekAgendaViewProps {
  sessions: ClassSession[];
  weekDates: string[];
  todayYmd: string;
  theme: AppTheme;
  onShiftWeek: (deltaWeeks: number) => void;
  onGoCurrentWeek: () => void;
  onOpenDay: (dateYmd: string) => void;
}

const AXIS_WIDTH = 42;
const HOUR_HEIGHT_MOBILE = 48;
const HOUR_HEIGHT_WIDE = 58;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatHourMark(minutes: number): string {
  return `${pad2(Math.floor(minutes / 60))}:${pad2(minutes % 60)}`;
}

function shortRoomTag(session: ClassSession): string {
  if (session.onlineLink) return 'ONL';
  const loc = parseClassLocation(session.room, session.campus);
  if (loc.isOnline) return 'ONL';
  const raw = (session.room || '').trim();
  if (!raw) return '';
  return raw.split(/\s+/)[0].replace(/[^\w.-]/g, '').slice(0, 8);
}

function getCurrentMinutesHcmc(): number {
  const now = new Date();
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Ho_Chi_Minh',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(now);
    const h = Number(parts.find((p) => p.type === 'hour')?.value ?? now.getHours());
    const m = Number(parts.find((p) => p.type === 'minute')?.value ?? now.getMinutes());
    return (h % 24) * 60 + m;
  } catch {
    return now.getHours() * 60 + now.getMinutes();
  }
}

export function WeekAgendaView({
  sessions,
  weekDates,
  todayYmd,
  theme,
  onShiftWeek,
  onGoCurrentWeek,
  onOpenDay,
}: WeekAgendaViewProps) {
  const { width: screenWidth } = useWindowDimensions();
  const isWide = screenWidth >= 760;
  const hourHeight = isWide ? HOUR_HEIGHT_WIDE : HOUR_HEIGHT_MOBILE;
  const pxPerMinute = hourHeight / 60;

  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);

  const layout = useMemo(
    () => computeWeekGridLayout(sessions, weekDates, todayYmd),
    [sessions, weekDates, todayYmd],
  );

  const activeSession = useMemo(
    () =>
      selectedSessionId
        ? sessions.find((s) => s.sessionId === selectedSessionId) ?? null
        : null,
    [sessions, selectedSessionId],
  );

  const weekContainsToday = weekDates.includes(todayYmd);
  const startDm = formatShortDm(weekDates[0]);
  const endDm = formatShortDm(weekDates[6]);
  const gridHeight = Math.max(240, (layout.endMinutes - layout.startMinutes) * pxPerMinute);
  const nowMinutes = getCurrentMinutesHcmc();
  const showNowLine =
    todayYmd === formatDateInHoChiMinh(new Date()) &&
    nowMinutes >= layout.startMinutes &&
    nowMinutes <= layout.endMinutes;
  const nowTop = (nowMinutes - layout.startMinutes) * pxPerMinute;

  const getEventColors = (ev: WeekGridEvent) => {
    const s = ev.session;
    const isOnline = Boolean(s.onlineLink);
    if (s.isCancelled) {
      return {
        bg: theme.dangerSoftBg,
        border: theme.dangerSoftBorder,
        bar: theme.danger,
        title: theme.dangerText,
        sub: theme.dangerText,
      };
    }
    if (s.isMakeup) {
      return {
        bg: theme.makeupSoftBg,
        border: theme.makeupSoftBorder,
        bar: theme.makeup,
        title: theme.makeupText,
        sub: theme.textSecondary,
      };
    }
    if (isOnline) {
      return {
        bg: theme.tealSoftBg,
        border: theme.tealSoftBorder,
        bar: theme.teal,
        title: theme.tealText,
        sub: theme.textSecondary,
      };
    }
    return {
      bg: theme.accentSoftBg,
      border: theme.accentSoftBorder,
      bar: theme.accent,
      title: theme.accentText,
      sub: theme.textSecondary,
    };
  };

  return (
    <View style={styles.container}>
      <GlassSurface
        theme={theme}
        variant="chrome"
        radius={999}
        contentStyle={styles.weekBar}
      >
        <Pressable
          style={({ pressed }) => [
            styles.chevBtn,
            {
              backgroundColor: theme.isDark
                ? 'rgba(255, 255, 255, 0.10)'
                : 'rgba(15, 23, 42, 0.06)',
              borderColor: theme.isDark
                ? 'rgba(255, 255, 255, 0.18)'
                : 'rgba(15, 23, 42, 0.08)',
              opacity: pressed ? 0.7 : 1,
            },
          ]}
          onPress={() => onShiftWeek(-1)}
          accessibilityLabel="Tuần trước"
        >
          <ChevronLeftIcon size={15} color={theme.textPrimary} />
        </Pressable>

        <View style={styles.weekCenter}>
          <Text style={[styles.weekTitle, { color: theme.textPrimary }]}>
            Tuần {startDm} – {endDm}
          </Text>
          {weekContainsToday ? (
            <Text style={[styles.weekSub, { color: theme.textMuted }]}>
              Tuần này · {layout.totalActiveSessions} buổi học · Chạm môn để xem chi tiết
            </Text>
          ) : (
            <Pressable onPress={onGoCurrentWeek} hitSlop={6}>
              <Text style={[styles.backToWeek, { color: theme.accent }]}>
                Về tuần hiện tại · {layout.totalActiveSessions} buổi
              </Text>
            </Pressable>
          )}
        </View>

        <Pressable
          style={({ pressed }) => [
            styles.chevBtn,
            {
              backgroundColor: theme.isDark
                ? 'rgba(255, 255, 255, 0.10)'
                : 'rgba(15, 23, 42, 0.06)',
              borderColor: theme.isDark
                ? 'rgba(255, 255, 255, 0.18)'
                : 'rgba(15, 23, 42, 0.08)',
              opacity: pressed ? 0.7 : 1,
            },
          ]}
          onPress={() => onShiftWeek(1)}
          accessibilityLabel="Tuần sau"
        >
          <ChevronRightIcon size={15} color={theme.textPrimary} />
        </Pressable>
      </GlassSurface>

      {/* 2D Hour x Weekday Liquid Glass Grid (no nested horizontal ScrollView) */}
      <GlassSurface
        theme={theme}
        variant="card"
        radius={22}
        contentStyle={styles.gridCard}
      >
        {/* Header Row */}
        <View
          style={[
            styles.headerRow,
            {
              borderBottomColor: theme.isDark
                ? 'rgba(255,255,255,0.12)'
                : 'rgba(15,23,42,0.08)',
            },
          ]}
        >
          <View style={styles.axisHeaderCell}>
            <Text style={[styles.axisHeaderText, { color: theme.textMuted }]}>Giờ</Text>
          </View>
          {layout.columns.map((col) => (
            <Pressable
              key={col.date}
              style={[
                styles.dayHeaderCell,
                col.isToday && {
                  backgroundColor: theme.accentSoftBg,
                  borderRadius: 10,
                },
              ]}
              onPress={() => onOpenDay(col.date)}
              accessibilityLabel={`Mở lịch ${col.dayLabel} ngày ${col.shortDm}`}
            >
              <Text
                style={[
                  styles.dayHeaderDow,
                  { color: col.isToday ? theme.accent : theme.textSecondary },
                ]}
              >
                {col.shortLabel}
              </Text>
              <Text
                style={[
                  styles.dayHeaderDate,
                  { color: col.isToday ? theme.accentText : theme.textMuted },
                ]}
              >
                {col.shortDm}
              </Text>
            </Pressable>
          ))}
        </View>

        {/* Timed Body */}
        <View style={[styles.gridBody, { height: gridHeight }]}>
          {/* Horizontal hour lines & labels */}
          {layout.hourMarks.map((mark) => {
            const top = (mark - layout.startMinutes) * pxPerMinute;
            return (
              <View
                key={mark}
                pointerEvents="none"
                style={[styles.hourLineRow, { top }]}
              >
                <View style={styles.axisLabelCell}>
                  <Text style={[styles.axisHourText, { color: theme.textMuted }]}>
                    {formatHourMark(mark)}
                  </Text>
                </View>
                <View
                  style={[
                    styles.hourGridLine,
                    {
                      backgroundColor: theme.isDark
                        ? 'rgba(255,255,255,0.10)'
                        : 'rgba(15,23,42,0.07)',
                    },
                  ]}
                />
              </View>
            );
          })}

          {/* Weekday columns */}
          <View style={styles.columnsWrap}>
            {layout.columns.map((col) => (
              <View
                key={col.date}
                style={[
                  styles.dayColumn,
                  {
                    borderLeftColor: theme.isDark
                      ? 'rgba(255,255,255,0.07)'
                      : 'rgba(15,23,42,0.06)',
                  },
                  col.isToday && {
                    backgroundColor: theme.isDark
                      ? 'rgba(56,189,248,0.06)'
                      : 'rgba(0,90,156,0.04)',
                  },
                ]}
              >
                {col.isToday && showNowLine ? (
                  <View
                    pointerEvents="none"
                    style={[
                      styles.nowLine,
                      { top: nowTop, backgroundColor: theme.danger },
                    ]}
                  />
                ) : null}

                {col.events.map((ev) => {
                  const top = (ev.startMinutes - layout.startMinutes) * pxPerMinute + 1;
                  const height = Math.max(
                    22,
                    (ev.endMinutes - ev.startMinutes) * pxPerMinute - 2,
                  );
                  const widthPct = 100 / ev.laneCount;
                  const leftPct = ev.laneIndex * widthPct;
                  const colors = getEventColors(ev);
                  const roomTag = shortRoomTag(ev.session);
                  const isNarrowLane = !isWide && ev.laneCount >= 2;
                  const compactCode = ev.session.subjectCode.replace(/\s+/g, '');

                  return (
                    <Pressable
                      key={ev.session.sessionId}
                      onPress={() => setSelectedSessionId(ev.session.sessionId)}
                      accessibilityLabel={`${ev.session.subjectCode} ${ev.session.subjectName}, ${ev.displayStartTime} đến ${ev.displayEndTime}, phòng ${ev.session.room || 'chưa rõ'}${ev.session.isCancelled ? ', đã nghỉ' : ''}${ev.session.isMakeup ? ', dạy bù' : ''}`}
                      style={({ pressed }) => [
                        styles.eventBlock,
                        {
                          top,
                          height,
                          left: `${leftPct}%`,
                          width: `${widthPct}%`,
                          backgroundColor: colors.bg,
                          borderColor: colors.border,
                          opacity: pressed ? 0.78 : ev.session.isCancelled ? 0.8 : 1,
                        },
                      ]}
                    >
                      <View
                        style={[styles.eventAccentBar, { backgroundColor: colors.bar }]}
                      />
                      <View style={styles.eventContent}>
                        <Text
                          numberOfLines={1}
                          style={[
                            isWide
                              ? styles.eventCodeWide
                              : isNarrowLane
                                ? styles.eventCodeMicro
                                : styles.eventCode,
                            { color: colors.title },
                            ev.session.isCancelled && styles.strikeText,
                          ]}
                        >
                          {isWide ? ev.session.subjectCode : compactCode}
                        </Text>
                        {isWide && height >= 46 ? (
                          <Text
                            numberOfLines={2}
                            style={[styles.eventNameWide, { color: theme.textPrimary }]}
                          >
                            {ev.session.subjectName}
                          </Text>
                        ) : null}
                        {!isNarrowLane && height >= 36 && roomTag ? (
                          <Text
                            numberOfLines={1}
                            style={[
                              isWide ? styles.eventMetaWide : styles.eventMeta,
                              { color: colors.sub },
                            ]}
                          >
                            {roomTag}
                          </Text>
                        ) : null}
                        {!isNarrowLane && height >= (isWide ? 64 : 52) ? (
                          <Text
                            numberOfLines={1}
                            style={[
                              isWide ? styles.eventMetaWide : styles.eventMeta,
                              { color: theme.textMuted },
                            ]}
                          >
                            {isWide
                              ? `${ev.displayStartTime}–${ev.displayEndTime}`
                              : ev.displayStartTime}
                          </Text>
                        ) : null}
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </View>
        </View>

        {/* Legend Strip */}
        <View
          style={[
            styles.legendRow,
            {
              borderTopColor: theme.isDark
                ? 'rgba(255,255,255,0.10)'
                : 'rgba(15,23,42,0.06)',
            },
          ]}
        >
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: theme.accent }]} />
            <Text style={[styles.legendText, { color: theme.textMuted }]}>Lớp học</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: theme.teal }]} />
            <Text style={[styles.legendText, { color: theme.textMuted }]}>Online</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: theme.makeup }]} />
            <Text style={[styles.legendText, { color: theme.textMuted }]}>Dạy bù</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: theme.danger }]} />
            <Text style={[styles.legendText, { color: theme.textMuted }]}>Nghỉ học</Text>
          </View>
        </View>
      </GlassSurface>

      {/* Class Detail Modal */}
      <Modal
        visible={Boolean(activeSession)}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedSessionId(null)}
      >
        <View style={[styles.modalScrim, { backgroundColor: theme.scrim }]}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setSelectedSessionId(null)}
          />
          <GlassSurface
            theme={theme}
            variant="modal"
            radius={28}
            style={styles.modalShell}
            contentStyle={styles.modalInner}
          >
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>
                Chi tiết buổi học
              </Text>
              <Pressable
                onPress={() => setSelectedSessionId(null)}
                hitSlop={8}
                style={[
                  styles.modalCloseBtn,
                  {
                    backgroundColor: theme.isDark
                      ? 'rgba(255,255,255,0.12)'
                      : 'rgba(15,23,42,0.07)',
                  },
                ]}
                accessibilityLabel="Đóng chi tiết buổi học"
              >
                <CloseIcon size={16} color={theme.textPrimary} />
              </Pressable>
            </View>
            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.modalScroll}
            >
              {activeSession ? (
                <ClassCard item={activeSession} theme={theme} />
              ) : null}
            </ScrollView>
          </GlassSurface>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 12,
  },
  weekBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 9,
    paddingVertical: 8,
  },
  chevBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekCenter: {
    alignItems: 'center',
    flex: 1,
    paddingHorizontal: 6,
    gap: 1,
  },
  weekTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.15,
  },
  weekSub: {
    fontSize: 10.5,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  backToWeek: {
    fontSize: 11,
    fontWeight: '600',
  },
  gridCard: {
    paddingTop: 6,
    paddingBottom: 0,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 4,
    paddingBottom: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  axisHeaderCell: {
    width: AXIS_WIDTH,
    alignItems: 'center',
    justifyContent: 'center',
  },
  axisHeaderText: {
    fontSize: 10,
    fontWeight: '600',
  },
  dayHeaderCell: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 4,
    gap: 1,
  },
  dayHeaderDow: {
    fontSize: 11,
    fontWeight: '700',
  },
  dayHeaderDate: {
    fontSize: 9.5,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  gridBody: {
    position: 'relative',
    marginTop: 4,
    marginBottom: 4,
  },
  hourLineRow: {
    position: 'absolute',
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    transform: [{ translateY: -6 }],
  },
  axisLabelCell: {
    width: AXIS_WIDTH,
    alignItems: 'flex-end',
    paddingRight: 5,
  },
  axisHourText: {
    fontSize: 9,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  hourGridLine: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
  },
  columnsWrap: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: AXIS_WIDTH,
    right: 0,
    flexDirection: 'row',
  },
  dayColumn: {
    flex: 1,
    position: 'relative',
    borderLeftWidth: StyleSheet.hairlineWidth,
  },
  nowLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 2,
    borderRadius: 1,
    zIndex: 5,
  },
  eventBlock: {
    position: 'absolute',
    borderRadius: 8,
    borderWidth: 1,
    overflow: 'hidden',
    flexDirection: 'row',
    zIndex: 3,
  },
  eventAccentBar: {
    width: 2.5,
  },
  eventContent: {
    flex: 1,
    paddingHorizontal: 3,
    paddingVertical: 2.5,
    gap: 1,
    justifyContent: 'flex-start',
  },
  eventCode: {
    fontSize: 8.5,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  eventCodeMicro: {
    fontSize: 7.5,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  eventCodeWide: {
    fontSize: 11,
    fontWeight: '800',
  },
  eventNameWide: {
    fontSize: 10.5,
    fontWeight: '600',
    lineHeight: 13,
  },
  eventMeta: {
    fontSize: 8,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  eventMetaWide: {
    fontSize: 10,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  strikeText: {
    textDecorationLine: 'line-through',
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  legendDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  legendText: {
    fontSize: 10.5,
    fontWeight: '600',
  },
  modalScrim: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 18,
  },
  modalShell: {
    width: '100%',
    maxWidth: 480,
    maxHeight: '85%',
  },
  modalInner: {
    padding: 16,
    gap: 12,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  modalCloseBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalScroll: {
    paddingBottom: 4,
  },
});
