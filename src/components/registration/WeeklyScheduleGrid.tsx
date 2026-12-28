import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { getMeetingPeriods } from '../../registration/scheduleParser.ts';
import type { OpenCourseSection, TimeSlotCell } from '../../registration/types.ts';
import type { AppTheme } from '../../theme.ts';
import { eiuPeriodToTimeRange } from '../../timetableLogic.ts';

interface WeeklyScheduleGridProps {
  theme: AppTheme;
  sections?: OpenCourseSection[];
  selectedSlots?: TimeSlotCell[];
  selectionMode?: 'preview' | 'search_filter' | 'busy_paint';
  includeEvening?: boolean;
  onToggleSlot?: (dayOfWeek: number, period: number) => void;
  onPressSection?: (section: OpenCourseSection) => void;
}

const WEEKDAYS = [
  { dow: 2, label: 'T2' },
  { dow: 3, label: 'T3' },
  { dow: 4, label: 'T4' },
  { dow: 5, label: 'T5' },
  { dow: 6, label: 'T6' },
  { dow: 7, label: 'T7' },
];

const BLOCK_PALETTE = [
  { bg: 'rgba(14,165,233,0.22)', border: 'rgba(56,189,248,0.52)', text: '#0284C7', darkText: '#BAE6FD' },
  { bg: 'rgba(20,184,166,0.22)', border: 'rgba(45,212,191,0.52)', text: '#0F766E', darkText: '#99F6E4' },
  { bg: 'rgba(245,158,11,0.22)', border: 'rgba(251,191,36,0.52)', text: '#B45309', darkText: '#FDE68A' },
  { bg: 'rgba(16,185,129,0.22)', border: 'rgba(52,211,153,0.52)', text: '#047857', darkText: '#A7F3D0' },
  { bg: 'rgba(59,130,246,0.20)', border: 'rgba(96,165,250,0.50)', text: '#1D4ED8', darkText: '#BFDBFE' },
  { bg: 'rgba(244,63,94,0.18)', border: 'rgba(251,113,133,0.48)', text: '#BE123C', darkText: '#FECDD3' },
];

/**
 * Interactive weekly Hour x Weekday grid using EIU's authentic 30-minute period scale
 * starting at 07:30 (`tiet 1 = 07:30–08:00`, `tiet 3 = 08:30–09:00`, ...).
 */
export function WeeklyScheduleGrid({
  theme,
  sections = [],
  selectedSlots = [],
  selectionMode = 'preview',
  includeEvening = false,
  onToggleSlot,
  onPressSection,
}: WeeklyScheduleGridProps) {
  const maxPeriod = useMemo(() => {
    let highest = includeEvening ? 27 : 20; // 20 => ends 17:30, 27 => ends 21:00
    for (const sec of sections) {
      for (const m of sec.meetings) {
        const ps = getMeetingPeriods(m);
        for (const p of ps) {
          if (p > highest) highest = Math.min(28, p);
        }
      }
    }
    return highest;
  }, [sections, includeEvening]);

  // Group periods into compact 2-period (1-hour) rows starting at period 1 (07:30)
  // while keeping exact 30-min period selection precision when tapped
  const periods = useMemo(
    () => Array.from({ length: maxPeriod }, (_, i) => i + 1),
    [maxPeriod],
  );

  const selectedSet = useMemo(
    () => new Set(selectedSlots.map((c) => `${c.dayOfWeek}:${c.period}`)),
    [selectedSlots],
  );

  const occupancyMap = useMemo(() => {
    const map = new Map<string, { section: OpenCourseSection; isStart: boolean; colorIdx: number }>();
    const colorByCourse = new Map<string, number>();
    let nextColor = 0;

    for (const sec of sections) {
      if (!colorByCourse.has(sec.normalizedCode)) {
        colorByCourse.set(sec.normalizedCode, nextColor % BLOCK_PALETTE.length);
        nextColor += 1;
      }
      const colorIdx = colorByCourse.get(sec.normalizedCode) ?? 0;
      for (const m of sec.meetings) {
        const ps = getMeetingPeriods(m);
        ps.forEach((p, idx) => {
          map.set(`${m.dayOfWeek}:${p}`, {
            section: sec,
            isStart: idx === 0,
            colorIdx,
          });
        });
      }
    }
    return map;
  }, [sections]);

  const rowHeight = selectionMode === 'preview' ? 16 : 22;

  return (
    <View style={styles.wrap}>
      {/* Header */}
      <View
        style={[
          styles.headerRow,
          {
            borderBottomColor: theme.isDark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.10)',
          },
        ]}
      >
        <View style={styles.rulerCol}>
          <Text style={[styles.headerText, { color: theme.textMuted }]}>Giờ</Text>
        </View>
        {WEEKDAYS.map((d) => (
          <View key={d.dow} style={styles.dayCol}>
            <Text style={[styles.headerText, { color: theme.textSecondary }]}>{d.label}</Text>
          </View>
        ))}
      </View>

      {/* Rows */}
      <View>
        {periods.map((period) => {
          const isHourMark = period % 2 === 1;
          const timeInfo = eiuPeriodToTimeRange(period, 1);

          return (
            <View
              key={period}
              style={[
                styles.gridRow,
                { height: rowHeight },
                isHourMark && {
                  borderTopWidth: StyleSheet.hairlineWidth,
                  borderTopColor: theme.isDark ? 'rgba(255,255,255,0.10)' : 'rgba(15,23,42,0.08)',
                },
              ]}
            >
              <View style={styles.rulerCol}>
                {isHourMark ? (
                  <Text style={[styles.timeText, { color: theme.textMuted }]}>
                    {timeInfo.startTime}
                  </Text>
                ) : null}
              </View>
              {WEEKDAYS.map((d) => {
                const key = `${d.dow}:${period}`;
                const occupied = occupancyMap.get(key);
                const selected = selectedSet.has(key);
                const palette = occupied ? BLOCK_PALETTE[occupied.colorIdx] : null;

                const isInteractive = selectionMode !== 'preview' && Boolean(onToggleSlot);
                const selectedBg =
                  selectionMode === 'busy_paint'
                    ? theme.dangerSoftBg
                    : theme.tealSoftBg;
                const selectedBorder =
                  selectionMode === 'busy_paint'
                    ? theme.dangerSoftBorder
                    : theme.tealSoftBorder;

                return (
                  <Pressable
                    key={key}
                    disabled={!isInteractive && !(occupied && onPressSection)}
                    onPress={() => {
                      if (isInteractive && onToggleSlot) {
                        onToggleSlot(d.dow, period);
                      } else if (occupied && onPressSection) {
                        onPressSection(occupied.section);
                      }
                    }}
                    accessibilityLabel={`${d.label} ${timeInfo.startTime}${occupied ? ` ${occupied.section.subjectCode}` : ''}${selected ? (selectionMode === 'busy_paint' ? ' giờ bận' : ' đã chọn tìm') : ''}`}
                    style={[
                      styles.cell,
                      {
                        borderLeftColor: theme.isDark
                          ? 'rgba(255,255,255,0.06)'
                          : 'rgba(15,23,42,0.06)',
                      },
                      occupied && palette
                        ? {
                            backgroundColor: palette.bg,
                            borderLeftColor: palette.border,
                          }
                        : selected
                          ? {
                              backgroundColor: selectedBg,
                              borderColor: selectedBorder,
                            }
                          : undefined,
                    ]}
                  >
                    {occupied && occupied.isStart && palette ? (
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.occText,
                          { color: theme.isDark ? palette.darkText : palette.text },
                        ]}
                      >
                        {occupied.section.subjectCode.replace(/\s+/g, '')}
                      </Text>
                    ) : selected && !occupied ? (
                      <View
                        style={[
                          styles.selDot,
                          {
                            backgroundColor:
                              selectionMode === 'busy_paint' ? theme.danger : theme.teal,
                          },
                        ]}
                      />
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    width: '100%',
    borderRadius: 14,
    overflow: 'hidden',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rulerCol: {
    width: 40,
    alignItems: 'flex-end',
    paddingRight: 5,
    justifyContent: 'center',
  },
  dayCol: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  gridRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  timeText: {
    fontSize: 8.5,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  cell: {
    flex: 1,
    borderLeftWidth: StyleSheet.hairlineWidth,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 1,
  },
  occText: {
    fontSize: 7.5,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  selDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
});
