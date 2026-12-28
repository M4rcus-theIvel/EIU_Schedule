import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { AppTheme } from '../theme.ts';
import { parseClassLocation } from '../timetableLogic.ts';
import type { ClassSession } from '../types.ts';
import { openExternalUrl } from '../utils/links.ts';
import { ArrowUpRightIcon } from './Icons.tsx';
import { GlassSurface } from './LiquidGlass.tsx';

interface ClassCardProps {
  item: ClassSession;
  theme: AppTheme;
  compact?: boolean;
}

export function ClassCard({ item, theme, compact = false }: ClassCardProps) {
  const loc = parseClassLocation(item.room, item.campus);
  const accentColor = item.isCancelled
    ? theme.danger
    : item.isMakeup
      ? theme.makeup
      : theme.accent;

  const endPeriod = item.startPeriod + item.periodCount - 1;
  const periodLabel =
    item.periodCount <= 1 ? `Tiết ${item.startPeriod}` : `Tiết ${item.startPeriod}–${endPeriod}`;

  const footerParts: string[] = [];
  if (item.group) footerParts.push(`Nhóm ${item.group}`);
  if (item.lecturer) footerParts.push(`GV: ${item.lecturer}`);

  return (
    <GlassSurface
      theme={theme}
      variant="card"
      radius={24}
      gradientColors={item.isCancelled ? theme.cardCancelledGradient : theme.cardGradient}
      borderColor={item.isCancelled ? theme.cardCancelledBorder : theme.cardBorder}
      contentStyle={[styles.cardInner, compact && styles.cardInnerCompact]}
    >
      <View style={[styles.accentStripe, { backgroundColor: accentColor }]} />

      <View style={styles.topRow}>
        <View style={styles.timeGroup}>
          <Text
            style={[
              compact ? styles.timeRangeCompact : styles.timeRange,
              { color: item.isCancelled ? theme.dangerText : theme.textPrimary },
            ]}
          >
            {item.startTime} – {item.endTime}
          </Text>
          {compact ? (
            <Text style={[styles.periodInline, { color: theme.textMuted }]}>{periodLabel}</Text>
          ) : null}
        </View>

        <View style={styles.rightPills}>
          {item.isCancelled ? (
            <View
              style={[
                styles.statusPill,
                { backgroundColor: theme.dangerSoftBg, borderColor: theme.dangerSoftBorder },
              ]}
            >
              <Text style={[styles.statusPillText, { color: theme.dangerText }]}>Nghỉ học</Text>
            </View>
          ) : null}
          {item.isMakeup ? (
            <View
              style={[
                styles.statusPill,
                { backgroundColor: theme.makeupSoftBg, borderColor: theme.makeupSoftBorder },
              ]}
            >
              <Text style={[styles.statusPillText, { color: theme.makeupText }]}>Dạy bù</Text>
            </View>
          ) : null}
          {!item.isCancelled && loc.isOnline ? (
            <View
              style={[
                styles.statusPill,
                { backgroundColor: theme.accentSoftBg, borderColor: theme.accentSoftBorder },
              ]}
            >
              <Text style={[styles.statusPillText, { color: theme.accentText }]}>Trực tuyến</Text>
            </View>
          ) : null}
          {!compact ? (
            <View
              style={[
                styles.periodBadge,
                {
                  backgroundColor: theme.isDark
                    ? 'rgba(255, 255, 255, 0.08)'
                    : 'rgba(15, 23, 42, 0.05)',
                  borderColor: theme.isDark
                    ? 'rgba(255, 255, 255, 0.14)'
                    : 'rgba(15, 23, 42, 0.08)',
                },
              ]}
            >
              <Text style={[styles.periodBadgeText, { color: theme.textSecondary }]}>
                {periodLabel}
              </Text>
            </View>
          ) : null}
        </View>
      </View>

      <Text
        style={[
          compact ? styles.subjectCompact : styles.subject,
          { color: item.isCancelled ? theme.textMuted : theme.textPrimary },
          item.isCancelled && styles.strike,
        ]}
      >
        {item.subjectName}
        {item.subjectCode ? (
          <Text style={[styles.subjectCode, { color: theme.textMuted }]}> ({item.subjectCode})</Text>
        ) : null}
      </Text>

      {compact ? (
        <View style={styles.compactLocationRow}>
          <Text
            style={[
              styles.compactLocationText,
              {
                color: item.isCancelled
                  ? theme.dangerText
                  : loc.isOnline
                    ? theme.accentText
                    : theme.textSecondary,
              },
            ]}
          >
            {loc.headline}
          </Text>
          {loc.building ? (
            <View
              style={[
                styles.roomChip,
                {
                  backgroundColor: theme.isDark
                    ? 'rgba(255, 255, 255, 0.12)'
                    : 'rgba(255, 255, 255, 0.82)',
                  borderColor: theme.isDark
                    ? 'rgba(255, 255, 255, 0.22)'
                    : 'rgba(15, 23, 42, 0.10)',
                },
              ]}
            >
              <Text style={[styles.roomChipText, { color: theme.textPrimary }]}>{item.room}</Text>
            </View>
          ) : null}
        </View>
      ) : (
        <View
          style={[
            styles.locationWell,
            {
              backgroundColor: item.isCancelled
                ? theme.wellCancelledBg
                : loc.isOnline
                  ? theme.wellOnlineBg
                  : theme.wellBg,
              borderColor: item.isCancelled
                ? theme.wellCancelledBorder
                : loc.isOnline
                  ? theme.wellOnlineBorder
                  : theme.wellBorder,
            },
          ]}
        >
          <View style={styles.locationMain}>
            <Text
              style={[
                styles.locationHeadline,
                {
                  color: item.isCancelled
                    ? theme.dangerText
                    : loc.isOnline
                      ? theme.accentText
                      : theme.textPrimary,
                },
              ]}
            >
              {loc.headline}
            </Text>
            {loc.building ? (
              <View
                style={[
                  styles.roomChip,
                  {
                    backgroundColor: theme.isDark
                      ? 'rgba(255, 255, 255, 0.12)'
                      : 'rgba(255, 255, 255, 0.86)',
                    borderColor: theme.isDark
                      ? 'rgba(255, 255, 255, 0.22)'
                      : 'rgba(15, 23, 42, 0.10)',
                  },
                ]}
              >
                <Text style={[styles.roomChipText, { color: theme.textPrimary }]}>{item.room}</Text>
              </View>
            ) : null}
          </View>
          {loc.subline ? (
            <Text
              style={[
                styles.locationSubline,
                { color: item.isCancelled ? theme.dangerText : theme.textMuted },
              ]}
            >
              {loc.subline}
            </Text>
          ) : null}
        </View>
      )}

      {footerParts.length > 0 ? (
        <Text style={[styles.footerText, { color: theme.textMuted }]}>{footerParts.join(' · ')}</Text>
      ) : null}
      {item.note ? (
        <Text style={[styles.noteText, { color: theme.textSecondary }]}>Ghi chú: {item.note}</Text>
      ) : null}
      {item.isCancelled && item.cancelReason ? (
        <Text style={[styles.cancelReasonText, { color: theme.dangerText }]}>
          Lý do nghỉ: {item.cancelReason}
        </Text>
      ) : null}

      {item.onlineLink ? (
        <Pressable
          style={({ pressed }) => [
            styles.onlineBtn,
            {
              backgroundColor: theme.accentSoftBg,
              borderColor: theme.accentSoftBorder,
              opacity: pressed ? 0.78 : 1,
            },
          ]}
          onPress={() => openExternalUrl(item.onlineLink)}
        >
          <Text style={[styles.onlineBtnText, { color: theme.accentText }]}>
            Vào lớp trực tuyến
          </Text>
          <ArrowUpRightIcon size={14} color={theme.accentText} />
        </Pressable>
      ) : null}
    </GlassSurface>
  );
}

const styles = StyleSheet.create({
  cardInner: {
    paddingVertical: 15,
    paddingLeft: 18,
    paddingRight: 16,
    gap: 9,
  },
  cardInnerCompact: {
    paddingVertical: 13,
    paddingLeft: 17,
    paddingRight: 15,
    gap: 6,
  },
  accentStripe: {
    position: 'absolute',
    left: 0,
    top: 15,
    bottom: 15,
    width: 3,
    borderTopRightRadius: 3,
    borderBottomRightRadius: 3,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  timeGroup: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 7,
  },
  timeRange: {
    fontSize: 16,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.2,
  },
  timeRangeCompact: {
    fontSize: 14.5,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.2,
  },
  periodInline: {
    fontSize: 11.5,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  rightPills: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  statusPill: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2.5,
  },
  statusPillText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  periodBadge: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 8.5,
    paddingVertical: 2.5,
  },
  periodBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  subject: {
    fontSize: 16,
    fontWeight: '700',
    lineHeight: 22,
    letterSpacing: -0.2,
  },
  subjectCompact: {
    fontSize: 14.5,
    fontWeight: '700',
    lineHeight: 20,
    letterSpacing: -0.15,
  },
  subjectCode: {
    fontWeight: '500',
  },
  strike: {
    textDecorationLine: 'line-through',
  },
  locationWell: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 3,
  },
  locationMain: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  locationHeadline: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '600',
  },
  locationSubline: {
    fontSize: 12,
    lineHeight: 16,
  },
  compactLocationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  compactLocationText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '500',
  },
  roomChip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 7.5,
    paddingVertical: 2,
  },
  roomChipText: {
    fontSize: 10.5,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  footerText: {
    fontSize: 12,
    fontWeight: '500',
    lineHeight: 17,
  },
  noteText: {
    fontSize: 12,
    lineHeight: 17,
  },
  cancelReasonText: {
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 17,
  },
  onlineBtn: {
    marginTop: 2,
    height: 38,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  onlineBtnText: {
    fontSize: 13,
    fontWeight: '600',
  },
});
