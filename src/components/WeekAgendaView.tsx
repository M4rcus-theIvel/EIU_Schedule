import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { AppTheme } from '../theme.ts';
import { formatShortDm, groupSessionsByWeekDates } from '../timetableLogic.ts';
import type { ClassSession } from '../types.ts';
import { ClassCard } from './ClassCard.tsx';
import { ChevronLeftIcon, ChevronRightIcon } from './Icons.tsx';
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

export function WeekAgendaView({
  sessions,
  weekDates,
  todayYmd,
  theme,
  onShiftWeek,
  onGoCurrentWeek,
  onOpenDay,
}: WeekAgendaViewProps) {
  const groups = useMemo(
    () => groupSessionsByWeekDates(sessions, weekDates),
    [sessions, weekDates],
  );
  const weekContainsToday = weekDates.includes(todayYmd);
  const startDm = formatShortDm(weekDates[0]);
  const endDm = formatShortDm(weekDates[6]);
  const totalActive = useMemo(
    () =>
      groups.reduce(
        (sum, g) => sum + g.sessions.filter((s) => !s.isCancelled).length,
        0,
      ),
    [groups],
  );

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
              Tuần này · {totalActive} buổi học
            </Text>
          ) : (
            <Pressable onPress={onGoCurrentWeek} hitSlop={6}>
              <Text style={[styles.backToWeek, { color: theme.accent }]}>
                Về tuần hiện tại · {totalActive} buổi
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

      <View style={styles.daysList}>
        {groups.map((group) => {
          const isToday = group.date === todayYmd;
          if (group.sessions.length === 0) {
            return (
              <Pressable key={group.date} onPress={() => onOpenDay(group.date)}>
                <GlassSurface
                  theme={theme}
                  variant="pill"
                  radius={18}
                  shadow={false}
                  contentStyle={styles.emptyDayInner}
                >
                  <View style={styles.emptyLeft}>
                    <Text
                      style={[
                        styles.emptyDayTitle,
                        { color: isToday ? theme.accentText : theme.textSecondary },
                      ]}
                    >
                      {group.dayLabel} · {group.shortDm}
                    </Text>
                    {isToday ? (
                      <View style={[styles.todayChip, { backgroundColor: theme.todayChipBg }]}>
                        <Text style={[styles.todayChipText, { color: theme.todayChipText }]}>
                          Hôm nay
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={[styles.emptyDayTag, { color: theme.textMuted }]}>Trống lịch</Text>
                </GlassSurface>
              </Pressable>
            );
          }

          return (
            <View key={group.date} style={styles.dayGroup}>
              <Pressable
                style={styles.dayHeader}
                onPress={() => onOpenDay(group.date)}
              >
                <View style={styles.dayHeaderLeft}>
                  <Text style={[styles.dayHeaderTitle, { color: theme.textPrimary }]}>
                    {group.dayLabel} · {group.shortDm}
                  </Text>
                  {isToday ? (
                    <View style={[styles.todayChip, { backgroundColor: theme.todayChipBg }]}>
                      <Text style={[styles.todayChipText, { color: theme.todayChipText }]}>
                        Hôm nay
                      </Text>
                    </View>
                  ) : null}
                </View>
                <Text style={[styles.dayHeaderCount, { color: theme.textMuted }]}>
                  {group.sessions.length} môn
                </Text>
              </Pressable>

              <View style={styles.dayCards}>
                {group.sessions.map((session) => (
                  <ClassCard key={session.sessionId} item={session} theme={theme} compact />
                ))}
              </View>
            </View>
          );
        })}
      </View>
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
    gap: 1,
  },
  weekTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.15,
  },
  weekSub: {
    fontSize: 11,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  backToWeek: {
    fontSize: 11,
    fontWeight: '600',
  },
  daysList: {
    gap: 10,
  },
  dayGroup: {
    gap: 8,
    marginTop: 2,
  },
  dayHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  dayHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dayHeaderTitle: {
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: -0.15,
  },
  dayHeaderCount: {
    fontSize: 11.5,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  todayChip: {
    borderRadius: 999,
    paddingHorizontal: 7.5,
    paddingVertical: 2,
  },
  todayChipText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  dayCards: {
    gap: 9,
  },
  emptyDayInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 15,
    paddingVertical: 11,
  },
  emptyLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  emptyDayTitle: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  emptyDayTag: {
    fontSize: 11.5,
    fontWeight: '500',
  },
});
