import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { findSectionsFittingTimeFilter } from '../../registration/schedulerEngine.ts';
import type {
  OpenCourseSection,
  ReconciledAudit,
  TimeSlotCell,
} from '../../registration/types.ts';
import type { AppTheme } from '../../theme.ts';
import { formatVietnameseDayLabel } from '../../timetableLogic.ts';
import { BellIcon, PinIcon } from '../Icons.tsx';
import { GlassSurface } from '../LiquidGlass.tsx';
import { WeeklyScheduleGrid } from './WeeklyScheduleGrid.tsx';

interface TimeSlotSearchViewProps {
  theme: AppTheme;
  audit: ReconciledAudit | null;
  openSections: OpenCourseSection[];
  activeDraftSections: OpenCourseSection[];
  watchedIds: Set<string>;
  onAddSectionToDraft: (section: OpenCourseSection) => void;
  onToggleWatchSection: (section: OpenCourseSection) => void;
}

export function TimeSlotSearchView({
  theme,
  audit,
  openSections,
  activeDraftSections,
  watchedIds,
  onAddSectionToDraft,
  onToggleWatchSection,
}: TimeSlotSearchViewProps) {
  const [selectedSlots, setSelectedSlots] = useState<TimeSlotCell[]>([]);
  const [fitActiveDraft, setFitActiveDraft] = useState(false);
  const [onlyAuditRemaining, setOnlyAuditRemaining] = useState(true);
  const [onlyAvailableSeats, setOnlyAvailableSeats] = useState(false);
  const [includeEvening, setIncludeEvening] = useState(false);
  const [query, setQuery] = useState('');

  const handleToggleSlot = (dayOfWeek: number, period: number) => {
    setSelectedSlots((prev) => {
      const exists = prev.some((s) => s.dayOfWeek === dayOfWeek && s.period === period);
      if (exists) return prev.filter((s) => !(s.dayOfWeek === dayOfWeek && s.period === period));
      return [...prev, { dayOfWeek, period }];
    });
  };

  const matching = useMemo(
    () =>
      findSectionsFittingTimeFilter({
        openSections,
        selectedSlots,
        existingSections: fitActiveDraft ? activeDraftSections : [],
        audit,
        onlyAuditRemaining,
        onlyAvailableSeats,
        lecturerQuery: query,
      }),
    [
      openSections,
      selectedSlots,
      fitActiveDraft,
      activeDraftSections,
      audit,
      onlyAuditRemaining,
      onlyAvailableSeats,
      query,
    ],
  );

  return (
    <View style={styles.container}>
      <GlassSurface theme={theme} variant="card" radius={22} contentStyle={styles.cardPad}>
        <View style={styles.rowBetween}>
          <Text style={[styles.title, { color: theme.textPrimary }]}>
            Chạm ô giờ trống để tìm môn mở
          </Text>
          {selectedSlots.length > 0 ? (
            <Pressable onPress={() => setSelectedSlots([])}>
              <Text style={[styles.clearText, { color: theme.danger }]}>Xóa ({selectedSlots.length})</Text>
            </Pressable>
          ) : null}
        </View>
        <Text style={[styles.sub, { color: theme.textMuted }]}>
          Chạm các ô thời gian bạn rảnh trên lưới 30 phút (chuẩn giờ EIU bắt đầu 07:30).
        </Text>

        <WeeklyScheduleGrid
          theme={theme}
          sections={fitActiveDraft ? activeDraftSections : []}
          selectedSlots={selectedSlots}
          selectionMode="search_filter"
          includeEvening={includeEvening}
          onToggleSlot={handleToggleSlot}
        />

        <View style={styles.chipRow}>
          <Pressable
            onPress={() => setFitActiveDraft((p) => !p)}
            style={[
              styles.chip,
              {
                backgroundColor: fitActiveDraft ? theme.accentSoftBg : theme.wellBg,
                borderColor: fitActiveDraft ? theme.accent : theme.wellBorder,
              },
            ]}
          >
            <Text style={[styles.chipText, { color: fitActiveDraft ? theme.accentText : theme.textSecondary }]}>
              Lắp vừa phương án nháp
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setOnlyAuditRemaining((p) => !p)}
            style={[
              styles.chip,
              {
                backgroundColor: onlyAuditRemaining ? theme.tealSoftBg : theme.wellBg,
                borderColor: onlyAuditRemaining ? theme.teal : theme.wellBorder,
              },
            ]}
          >
            <Text style={[styles.chipText, { color: onlyAuditRemaining ? theme.tealText : theme.textSecondary }]}>
              Chỉ môn chưa học (Audit)
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setOnlyAvailableSeats((p) => !p)}
            style={[
              styles.chip,
              {
                backgroundColor: onlyAvailableSeats ? theme.successSoftBg : theme.wellBg,
                borderColor: onlyAvailableSeats ? theme.success : theme.wellBorder,
              },
            ]}
          >
            <Text style={[styles.chipText, { color: onlyAvailableSeats ? theme.successText : theme.textSecondary }]}>
              Chỉ lớp còn chỗ
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setIncludeEvening((p) => !p)}
            style={[
              styles.chip,
              {
                backgroundColor: includeEvening ? theme.makeupSoftBg : theme.wellBg,
                borderColor: includeEvening ? theme.makeup : theme.wellBorder,
              },
            ]}
          >
            <Text style={[styles.chipText, { color: includeEvening ? theme.makeupText : theme.textSecondary }]}>
              Hiện ca tối
            </Text>
          </Pressable>
        </View>

        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Lọc theo tên giảng viên hoặc mã/tên môn..."
          placeholderTextColor={theme.textMuted}
          style={[
            styles.input,
            { backgroundColor: theme.inputBg, borderColor: theme.inputBorder, color: theme.textPrimary },
          ]}
        />
      </GlassSurface>

      <Text style={[styles.countLabel, { color: theme.textSecondary }]}>
        Tìm thấy {matching.length} nhóm lớp phù hợp
      </Text>

      {matching.slice(0, 40).map((sec) => {
        const watched = watchedIds.has(sec.idToHoc);
        const canWatch = sec.remainingSeats !== null;
        return (
          <GlassSurface key={`${sec.idToHoc}-${sec.group}`} theme={theme} variant="card" radius={18} contentStyle={styles.secCard}>
            <View style={styles.secMain}>
              <View style={styles.rowGap}>
                <Text style={[styles.secCode, { color: theme.textPrimary }]}>
                  {sec.subjectCode} · Nhóm {sec.group || '-'}
                </Text>
                <Text style={[styles.secCr, { color: theme.textMuted }]}>{sec.credits} TC</Text>
                <View
                  style={[
                    styles.seatBadge,
                    {
                      backgroundColor:
                        sec.remainingSeats === null
                          ? theme.wellBg
                          : sec.remainingSeats > 0
                            ? theme.successSoftBg
                            : theme.dangerSoftBg,
                      borderColor:
                        sec.remainingSeats === null
                          ? theme.wellBorder
                          : sec.remainingSeats > 0
                            ? theme.successSoftBorder
                            : theme.dangerSoftBorder,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.seatText,
                      {
                        color:
                          sec.remainingSeats === null
                            ? theme.textMuted
                            : sec.remainingSeats > 0
                              ? theme.successText
                              : theme.dangerText,
                      },
                    ]}
                  >
                    {sec.remainingSeats === null ? 'Chưa mở sĩ số' : `Còn ${sec.remainingSeats} chỗ`}
                  </Text>
                </View>
              </View>
              <Text style={[styles.secName, { color: theme.textSecondary }]}>{sec.subjectName}</Text>
              {sec.meetings.map((m, idx) => (
                <Text key={idx} style={[styles.secMeta, { color: theme.textMuted }]}>
                  {formatVietnameseDayLabel(m.dayOfWeek)} · {m.startTime}–{m.endTime}
                  {m.room ? ` · ${m.room}` : ''}
                  {m.lecturer ? ` · GV: ${m.lecturer}` : ''}
                </Text>
              ))}
            </View>

            <View style={styles.secActions}>
              <Pressable
                onPress={() => onAddSectionToDraft(sec)}
                style={[styles.actBtn, { backgroundColor: theme.accentSoftBg, borderColor: theme.accentSoftBorder }]}
                accessibilityLabel={`Thêm ${sec.subjectCode} nhóm ${sec.group} vào phương án nháp`}
              >
                <PinIcon size={13} color={theme.accent} />
                <Text style={[styles.actText, { color: theme.accentText }]}>Thêm</Text>
              </Pressable>
              {canWatch ? (
                <Pressable
                  onPress={() => onToggleWatchSection(sec)}
                  style={[
                    styles.actBtn,
                    {
                      backgroundColor: watched ? theme.makeupSoftBg : theme.wellBg,
                      borderColor: watched ? theme.makeup : theme.wellBorder,
                    },
                  ]}
                >
                  <BellIcon size={12} color={watched ? theme.makeup : theme.textMuted} />
                  <Text style={[styles.actText, { color: watched ? theme.makeupText : theme.textMuted }]}>
                    {watched ? 'Đang canh' : 'Canh'}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          </GlassSurface>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 11 },
  cardPad: { padding: 14, gap: 10 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rowGap: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  title: { fontSize: 14.5, fontWeight: '800' },
  sub: { fontSize: 11.5, fontWeight: '500' },
  clearText: { fontSize: 12, fontWeight: '700' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, borderWidth: 1 },
  chipText: { fontSize: 11, fontWeight: '700' },
  input: { borderRadius: 14, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 9, fontSize: 13 },
  countLabel: { fontSize: 12, fontWeight: '700', paddingHorizontal: 4 },
  secCard: { padding: 12, flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  secMain: { flex: 1, gap: 3 },
  secCode: { fontSize: 12.5, fontWeight: '800' },
  secCr: { fontSize: 11, fontWeight: '600' },
  seatBadge: { borderRadius: 999, borderWidth: 1, paddingHorizontal: 7, paddingVertical: 2 },
  seatText: { fontSize: 10, fontWeight: '700' },
  secName: { fontSize: 12, fontWeight: '600' },
  secMeta: { fontSize: 11, fontWeight: '500', fontVariant: ['tabular-nums'] },
  secActions: { gap: 6 },
  actBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
  },
  actText: { fontSize: 11, fontWeight: '700' },
});
