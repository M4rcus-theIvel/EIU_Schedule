import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  findSectionsFittingTimeFilter,
  type TimeSlotMatchMode,
} from '../../registration/schedulerEngine.ts';
import type {
  OpenCourseSection,
  ReconciledAudit,
  TimeSlotCell,
} from '../../registration/types.ts';
import type { AppTheme } from '../../theme.ts';
import {
  eiuPeriodToTimeRange,
  formatShortWeekdayLabel,
  formatVietnameseDayLabel,
} from '../../timetableLogic.ts';
import { BellIcon, PinIcon } from '../Icons.tsx';
import { GlassSurface } from '../LiquidGlass.tsx';
import { WeeklyScheduleGrid } from './WeeklyScheduleGrid.tsx';

interface TimeSlotSearchViewProps {
  theme: AppTheme;
  audit: ReconciledAudit | null;
  openSections: OpenCourseSection[];
  activeDraftSections: OpenCourseSection[];
  watchedIds: Set<string>;
  showExcessElectivesOfCompletedGroups?: boolean;
  dismissedCourseCodes?: string[];
  onAddSectionToDraft: (section: OpenCourseSection) => void;
  onToggleWatchSection: (section: OpenCourseSection) => void;
}

export function TimeSlotSearchView({
  theme,
  audit,
  openSections,
  activeDraftSections,
  watchedIds,
  showExcessElectivesOfCompletedGroups = false,
  dismissedCourseCodes = [],
  onAddSectionToDraft,
  onToggleWatchSection,
}: TimeSlotSearchViewProps) {
  const [selectedSlots, setSelectedSlots] = useState<TimeSlotCell[]>([]);
  const [matchMode, setMatchMode] = useState<TimeSlotMatchMode>('overlap_any');
  const [fitActiveDraft, setFitActiveDraft] = useState(false);
  const [onlyAuditRemaining, setOnlyAuditRemaining] = useState(true);
  const [onlyAvailableSeats, setOnlyAvailableSeats] = useState(false);
  const [includeEvening, setIncludeEvening] = useState(false);
  const [showAllResults, setShowAllResults] = useState(false);
  const [query, setQuery] = useState('');

  const handleToggleSlot = (dayOfWeek: number, period: number) => {
    setShowAllResults(false);
    setSelectedSlots((prev) => {
      const exists = prev.some((s) => s.dayOfWeek === dayOfWeek && s.period === period);
      if (exists) return prev.filter((s) => !(s.dayOfWeek === dayOfWeek && s.period === period));
      return [...prev, { dayOfWeek, period }];
    });
  };

  const slotSummaryPills = useMemo(() => {
    const byDay = new Map<number, number[]>();
    for (const c of selectedSlots) {
      const list = byDay.get(c.dayOfWeek) ?? [];
      list.push(c.period);
      byDay.set(c.dayOfWeek, list);
    }
    const pills: string[] = [];
    for (const dow of [...byDay.keys()].sort((a, b) => a - b)) {
      const ps = [...new Set(byDay.get(dow)!)].sort((a, b) => a - b);
      let start = ps[0];
      let end = ps[0];
      const flush = () => {
        const range = eiuPeriodToTimeRange(start, end - start + 1);
        pills.push(`${formatShortWeekdayLabel(dow)} · ${range.startTime}–${range.endTime}`);
      };
      for (let i = 1; i < ps.length; i++) {
        if (ps[i] === end + 1) {
          end = ps[i];
        } else {
          flush();
          start = ps[i];
          end = ps[i];
        }
      }
      flush();
    }
    return pills;
  }, [selectedSlots]);

  const matching = useMemo(
    () =>
      findSectionsFittingTimeFilter({
        openSections,
        selectedSlots,
        matchMode,
        existingSections: fitActiveDraft ? activeDraftSections : [],
        audit,
        onlyAuditRemaining,
        showExcessElectivesOfCompletedGroups,
        dismissedCourseCodes,
        onlyAvailableSeats,
        lecturerQuery: query,
      }),
    [
      openSections,
      selectedSlots,
      matchMode,
      fitActiveDraft,
      activeDraftSections,
      audit,
      onlyAuditRemaining,
      showExcessElectivesOfCompletedGroups,
      dismissedCourseCodes,
      onlyAvailableSeats,
      query,
    ],
  );

  const visibleMatching = showAllResults ? matching : matching.slice(0, 50);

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
          Chạm bất kỳ khung giờ nào trên lưới 30 phút (chuẩn giờ EIU bắt đầu 07:30) — mặc định hiện tất cả môn có buổi học diễn ra vào giờ đó.
        </Text>

        {slotSummaryPills.length > 0 ? (
          <View style={styles.chipRow}>
            {slotSummaryPills.map((pill) => (
              <View
                key={pill}
                style={[styles.slotSummaryPill, { backgroundColor: theme.tealSoftBg, borderColor: theme.tealSoftBorder }]}
              >
                <Text style={[styles.slotSummaryText, { color: theme.tealText }]}>{pill}</Text>
              </View>
            ))}
          </View>
        ) : null}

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
            onPress={() => setMatchMode('overlap_any')}
            style={[
              styles.chip,
              {
                backgroundColor: matchMode === 'overlap_any' ? theme.accentSoftBg : theme.wellBg,
                borderColor: matchMode === 'overlap_any' ? theme.accent : theme.wellBorder,
              },
            ]}
          >
            <Text style={[styles.chipText, { color: matchMode === 'overlap_any' ? theme.accentText : theme.textSecondary }]}>
              Có buổi vào giờ chọn
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setMatchMode('fit_only')}
            style={[
              styles.chip,
              {
                backgroundColor: matchMode === 'fit_only' ? theme.accentSoftBg : theme.wellBg,
                borderColor: matchMode === 'fit_only' ? theme.accent : theme.wellBorder,
              },
            ]}
          >
            <Text style={[styles.chipText, { color: matchMode === 'fit_only' ? theme.accentText : theme.textSecondary }]}>
              Chỉ nằm gọn trong ô chọn
            </Text>
          </Pressable>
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
        {matching.length > visibleMatching.length
          ? `Hiển thị ${visibleMatching.length} / ${matching.length} nhóm lớp phù hợp`
          : `Tìm thấy ${matching.length} nhóm lớp phù hợp`}
      </Text>

      {visibleMatching.map((sec) => {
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

      {matching.length > visibleMatching.length ? (
        <Pressable
          onPress={() => setShowAllResults(true)}
          style={[
            styles.showMoreBtn,
            { backgroundColor: theme.accentSoftBg, borderColor: theme.accentSoftBorder },
          ]}
        >
          <Text style={[styles.showMoreText, { color: theme.accentText }]}>
            Xem tất cả {matching.length} nhóm lớp
          </Text>
        </Pressable>
      ) : null}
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
  slotSummaryPill: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, borderWidth: 1 },
  slotSummaryText: { fontSize: 10.5, fontWeight: '800', fontVariant: ['tabular-nums'] },
  showMoreBtn: {
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  showMoreText: { fontSize: 12.5, fontWeight: '800' },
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
