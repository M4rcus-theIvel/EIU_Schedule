import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { getExamTemporalStatus } from '../exams/examLogic.ts';
import type { CachedExamSchedule, NormalizedExamItem } from '../exams/types.ts';
import type { NormalizedTranscript } from '../grades/types.ts';
import { getEquivalentCourseCodes, normalizeCourseCode } from '../registration/builtInAuditPresets.ts';
import type { AppTheme } from '../theme.ts';
import {
  formatVietnameseDayLabel,
  getDayOfWeekFromYmd,
  parseClassLocation,
} from '../timetableLogic.ts';
import { CloseIcon, GridSearchIcon } from './Icons.tsx';
import { GlassSurface } from './LiquidGlass.tsx';

type StatusFilter = 'all' | 'upcoming' | 'completed';
type KindFilter = 'all' | 'final' | 'midterm';

interface ExamScheduleViewProps {
  theme: AppTheme;
  examCache: CachedExamSchedule | null;
  activeSemesterCode: number | null;
  transcript: NormalizedTranscript;
  nowMs: number;
  syncing: boolean;
  onSelectSemester: (semesterCode: number, semesterName: string) => void;
  onRefresh: (semesterCode?: number, semesterName?: string) => Promise<void>;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatSyncedAt(iso: string | undefined): string {
  if (!iso) return 'Chưa đồng bộ';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return 'Chưa đồng bộ';
  return `${pad2(dt.getHours())}:${pad2(dt.getMinutes())} ${pad2(dt.getDate())}/${pad2(dt.getMonth() + 1)}`;
}

function formatDaysUntil(item: NormalizedExamItem, nowMs: number): string {
  if (item.startEpochMs !== null) {
    const diffMs = item.startEpochMs - nowMs;
    if (diffMs <= 0) return 'Sắp bắt đầu';
    const hours = Math.floor(diffMs / 3_600_000);
    if (hours < 24) return hours <= 0 ? 'Dưới 1 giờ nữa' : `Còn ${hours} giờ`;
    const days = Math.ceil(diffMs / 86_400_000);
    return `Còn ${days} ngày`;
  }
  if (item.endEpochMs !== null) {
    const diffMs = item.endEpochMs - nowMs;
    if (diffMs > 0) {
      const days = Math.floor(diffMs / 86_400_000);
      return days <= 0 ? 'Hôm nay' : `Còn ${days} ngày`;
    }
  }
  return 'Chưa xếp ngày';
}

export function ExamScheduleView({
  theme,
  examCache,
  activeSemesterCode,
  transcript,
  nowMs,
  syncing,
  onSelectSemester,
  onRefresh,
}: ExamScheduleViewProps) {
  const [selectedSemCode, setSelectedSemCode] = useState<number | null>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [kindFilter, setKindFilter] = useState<KindFilter>('all');
  const [searchText, setSearchText] = useState('');

  const semesters = useMemo(() => {
    const list = examCache?.semesters ?? [];
    return [...list].sort((a, b) => b.hoc_ky - a.hoc_ky);
  }, [examCache?.semesters]);

  const effectiveSemCode = useMemo(() => {
    if (selectedSemCode !== null) return selectedSemCode;
    if (activeSemesterCode !== null) return activeSemesterCode;
    if (examCache?.activeSemesterCode !== null && examCache?.activeSemesterCode !== undefined) {
      return examCache.activeSemesterCode;
    }
    return semesters[0]?.hoc_ky ?? null;
  }, [selectedSemCode, activeSemesterCode, examCache?.activeSemesterCode, semesters]);

  const effectiveSemName = useMemo(() => {
    if (effectiveSemCode === null) return '';
    return (
      examCache?.bySemester?.[String(effectiveSemCode)]?.semesterName ||
      semesters.find((s) => s.hoc_ky === effectiveSemCode)?.ten_hoc_ky ||
      `HK ${effectiveSemCode}`
    );
  }, [effectiveSemCode, examCache?.bySemester, semesters]);

  const record =
    effectiveSemCode !== null ? examCache?.bySemester?.[String(effectiveSemCode)] ?? null : null;

  const gradeBadgeByCode = useMemo(() => {
    const map = new Map<string, string>();
    if (effectiveSemCode === null) return map;
    const semObj = transcript.semesters.find((s) => s.semesterCode === String(effectiveSemCode));
    if (!semObj) return map;
    for (const c of semObj.courses) {
      if (!c.hasFinalGrade) continue;
      const label = c.letterGrade || (c.grade10 !== null ? String(c.grade10) : '');
      if (!label) continue;
      for (const eq of getEquivalentCourseCodes(c.code)) {
        map.set(eq, label);
      }
    }
    return map;
  }, [effectiveSemCode, transcript.semesters]);

  const enrichedItems = useMemo(() => {
    const items = record?.items ?? [];
    return items.map((item) => {
      const temporal = getExamTemporalStatus(item, nowMs);
      let finalGradeLabel = '';
      if (item.kind === 'final') {
        const hit = getEquivalentCourseCodes(normalizeCourseCode(item.code)).find((eq) =>
          gradeBadgeByCode.has(eq),
        );
        if (hit) finalGradeLabel = gradeBadgeByCode.get(hit) ?? '';
      }
      return { item, temporal, finalGradeLabel };
    });
  }, [record?.items, nowMs, gradeBadgeByCode]);

  const counts = useMemo(() => {
    let upcoming = 0;
    let completed = 0;
    for (const row of enrichedItems) {
      if (row.temporal === 'completed') completed += 1;
      else upcoming += 1;
    }
    return { total: enrichedItems.length, upcoming, completed };
  }, [enrichedItems]);

  const filteredItems = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return enrichedItems.filter(({ item, temporal }) => {
      if (statusFilter === 'upcoming' && temporal === 'completed') return false;
      if (statusFilter === 'completed' && temporal !== 'completed') return false;
      if (kindFilter !== 'all' && item.kind !== kindFilter) return false;
      if (q) {
        const hit =
          item.code.toLowerCase().includes(q) ||
          item.name.toLowerCase().includes(q) ||
          item.room.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [enrichedItems, statusFilter, kindFilter, searchText]);

  const handleRefresh = () =>
    onRefresh(effectiveSemCode ?? undefined, effectiveSemName || undefined);

  return (
    <ScrollView
      style={styles.flex}
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        <RefreshControl
          refreshing={syncing}
          onRefresh={() => void handleRefresh()}
          tintColor={theme.accent}
          colors={[theme.accentStrong]}
        />
      }
    >
      {/* Semester Switcher */}
      {semesters.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.semStrip}
        >
          {semesters.map((sem) => {
            const active = sem.hoc_ky === effectiveSemCode;
            return (
              <Pressable
                key={sem.hoc_ky}
                onPress={() => {
                  setSelectedSemCode(sem.hoc_ky);
                  onSelectSemester(sem.hoc_ky, sem.ten_hoc_ky);
                }}
                style={[
                  styles.semChip,
                  {
                    backgroundColor: active ? theme.accentSoftBg : theme.wellBg,
                    borderColor: active ? theme.accent : theme.wellBorder,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.semChipText,
                    { color: active ? theme.accentText : theme.textSecondary },
                  ]}
                  numberOfLines={1}
                >
                  {sem.ten_hoc_ky}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}

      {/* KPI Card */}
      <GlassSurface theme={theme} variant="card" radius={22} contentStyle={styles.cardPad}>
        <View style={styles.kpiRow}>
          <View style={[styles.kpiBox, { backgroundColor: theme.wellBg, borderColor: theme.wellBorder }]}>
            <Text style={[styles.kpiLabel, { color: theme.textMuted }]}>Tổng ca thi</Text>
            <Text style={[styles.kpiValue, { color: theme.textPrimary }]}>{counts.total}</Text>
          </View>
          <View style={[styles.kpiBox, { backgroundColor: theme.wellBg, borderColor: theme.wellBorder }]}>
            <Text style={[styles.kpiLabel, { color: theme.textMuted }]}>Sắp thi</Text>
            <Text style={[styles.kpiValue, { color: theme.accent }]}>{counts.upcoming}</Text>
          </View>
          <View style={[styles.kpiBox, { backgroundColor: theme.wellBg, borderColor: theme.wellBorder }]}>
            <Text style={[styles.kpiLabel, { color: theme.textMuted }]}>Đã thi xong</Text>
            <Text style={[styles.kpiValue, { color: theme.teal }]}>{counts.completed}</Text>
          </View>
        </View>
        <Text style={[styles.metaSub, { color: theme.textMuted }]}>
          {effectiveSemName ? `${effectiveSemName} · ` : ''}
          Cập nhật {formatSyncedAt(record?.fetchedAt || examCache?.lastSyncedAt)}
        </Text>
      </GlassSurface>

      {/* Portal Notices */}
      {record?.tuitionNotice ? (
        <View
          style={[
            styles.noticeBox,
            { backgroundColor: theme.dangerSoftBg, borderColor: theme.dangerSoftBorder },
          ]}
        >
          <Text style={[styles.noticeText, { color: theme.dangerText }]}>{record.tuitionNotice}</Text>
        </View>
      ) : null}
      {record?.generalNotice ? (
        <View
          style={[
            styles.noticeBox,
            { backgroundColor: theme.makeupSoftBg, borderColor: theme.makeupSoftBorder },
          ]}
        >
          <Text style={[styles.noticeText, { color: theme.makeupText }]}>{record.generalNotice}</Text>
        </View>
      ) : null}

      {/* Search & Filter Chips */}
      <GlassSurface theme={theme} variant="card" radius={20} contentStyle={styles.filterCard}>
        <View
          style={[
            styles.searchRow,
            { backgroundColor: theme.inputBg, borderColor: theme.inputBorder },
          ]}
        >
          <GridSearchIcon size={15} color={theme.textMuted} />
          <TextInput
            style={[styles.searchInput, { color: theme.textPrimary }]}
            value={searchText}
            onChangeText={setSearchText}
            placeholder="Tìm mã môn, tên môn, phòng thi..."
            placeholderTextColor={theme.textMuted}
            autoCorrect={false}
          />
          {searchText ? (
            <Pressable onPress={() => setSearchText('')} hitSlop={8}>
              <CloseIcon size={13} color={theme.textMuted} />
            </Pressable>
          ) : null}
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
          {(
            [
              { id: 'all', label: `Tất cả (${counts.total})` },
              { id: 'upcoming', label: `Sắp thi (${counts.upcoming})` },
              { id: 'completed', label: `Đã thi (${counts.completed})` },
            ] as ReadonlyArray<{ id: StatusFilter; label: string }>
          ).map((chip) => {
            const active = statusFilter === chip.id;
            return (
              <Pressable
                key={chip.id}
                onPress={() => setStatusFilter(chip.id)}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: active ? theme.accentSoftBg : theme.wellBg,
                    borderColor: active ? theme.accent : theme.wellBorder,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    { color: active ? theme.accentText : theme.textSecondary },
                  ]}
                >
                  {chip.label}
                </Text>
              </Pressable>
            );
          })}

          {(
            [
              { id: 'all', label: 'Mọi kỳ' },
              { id: 'final', label: 'Cuối kỳ' },
              { id: 'midterm', label: 'Giữa kỳ' },
            ] as ReadonlyArray<{ id: KindFilter; label: string }>
          ).map((chip) => {
            const active = kindFilter === chip.id;
            return (
              <Pressable
                key={`k-${chip.id}`}
                onPress={() => setKindFilter(chip.id)}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: active ? theme.tealSoftBg : theme.wellBg,
                    borderColor: active ? theme.teal : theme.wellBorder,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    { color: active ? theme.tealText : theme.textSecondary },
                  ]}
                >
                  {chip.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </GlassSurface>

      {/* Exam Cards */}
      {!record && syncing ? (
        <GlassSurface theme={theme} variant="card" radius={22} contentStyle={styles.emptyCard}>
          <ActivityIndicator size="small" color={theme.accent} />
          <Text style={[styles.emptyTitle, { color: theme.textPrimary }]}>
            Đang tải lịch thi từ cổng AAO...
          </Text>
        </GlassSurface>
      ) : filteredItems.length === 0 ? (
        <GlassSurface theme={theme} variant="card" radius={22} contentStyle={styles.emptyCard}>
          <Text style={[styles.emptyTitle, { color: theme.textPrimary }]}>
            {counts.total === 0 ? 'Chưa có lịch thi công bố cho học kỳ này' : 'Không có ca thi khớp bộ lọc'}
          </Text>
          <Text style={[styles.emptySub, { color: theme.textMuted }]}>
            {counts.total === 0
              ? 'Kéo xuống để kiểm tra lại từ cổng AAO. Khi trường công bố lịch giữa kỳ hoặc cuối kỳ, app sẽ tự lưu offline.'
              : 'Thử xóa từ khóa hoặc chuyển bộ lọc trạng thái / loại kỳ thi.'}
          </Text>
        </GlassSurface>
      ) : (
        filteredItems.map(({ item, temporal, finalGradeLabel }) => {
          const loc = parseClassLocation(item.room, item.campus);
          const statusStyle = item.isPostponed
            ? {
                bg: theme.makeupSoftBg,
                border: theme.makeupSoftBorder,
                text: theme.makeupText,
                bar: theme.makeup,
                label: 'Hoãn thi',
              }
            : temporal === 'in_progress'
              ? {
                  bg: theme.dangerSoftBg,
                  border: theme.dangerSoftBorder,
                  text: theme.dangerText,
                  bar: theme.danger,
                  label: 'Đang thi',
                }
              : temporal === 'today'
                ? {
                    bg: theme.makeupSoftBg,
                    border: theme.makeupSoftBorder,
                    text: theme.makeupText,
                    bar: theme.makeup,
                    label: `Hôm nay · ${formatDaysUntil(item, nowMs)}`,
                  }
                : temporal === 'completed'
                  ? item.kind === 'final'
                    ? finalGradeLabel
                      ? {
                          bg: theme.successSoftBg,
                          border: theme.successSoftBorder,
                          text: theme.successText,
                          bar: theme.success,
                          label: `Đã có điểm: ${finalGradeLabel}`,
                        }
                      : {
                          bg: theme.makeupSoftBg,
                          border: theme.makeupSoftBorder,
                          text: theme.makeupText,
                          bar: theme.makeup,
                          label: 'Đã thi xong · Đợi điểm',
                        }
                    : {
                        bg: theme.tealSoftBg,
                        border: theme.tealSoftBorder,
                        text: theme.tealText,
                        bar: theme.teal,
                        label: 'Đã thi giữa kỳ',
                      }
                  : {
                      bg: theme.accentSoftBg,
                      border: theme.accentSoftBorder,
                      text: theme.accentText,
                      bar: theme.accent,
                      label: formatDaysUntil(item, nowMs),
                    };

          const dayPrefix = item.dateYmd
            ? `${formatVietnameseDayLabel(getDayOfWeekFromYmd(item.dateYmd))}, `
            : '';
          const timeText = item.startTime
            ? item.endTime
              ? `${item.startTime} – ${item.endTime}`
              : item.startTime
            : 'Chưa xếp giờ';

          return (
            <GlassSurface key={item.examId} theme={theme} variant="card" radius={20} contentStyle={styles.examCardPad}>
              <View style={styles.examCardRow}>
                <View style={[styles.accentBar, { backgroundColor: statusStyle.bar }]} />
                <View style={styles.examBody}>
                  <View style={styles.badgeTopRow}>
                    <Text style={[styles.examCode, { color: theme.accent }]}>{item.code}</Text>
                    <View
                      style={[
                        styles.kindPill,
                        {
                          backgroundColor: item.kind === 'final' ? theme.accentSoftBg : theme.tealSoftBg,
                          borderColor: item.kind === 'final' ? theme.accentSoftBorder : theme.tealSoftBorder,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.kindPillText,
                          { color: item.kind === 'final' ? theme.accentText : theme.tealText },
                        ]}
                      >
                        {item.kind === 'final' ? 'Cuối kỳ' : 'Giữa kỳ'}
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.kindPill,
                        { backgroundColor: statusStyle.bg, borderColor: statusStyle.border },
                      ]}
                    >
                      <Text style={[styles.kindPillText, { color: statusStyle.text }]}>
                        {statusStyle.label}
                      </Text>
                    </View>
                  </View>

                  <Text style={[styles.examName, { color: theme.textPrimary }]} numberOfLines={2}>
                    {item.name}
                  </Text>

                  <View style={[styles.infoWell, { backgroundColor: theme.wellBg, borderColor: theme.wellBorder }]}>
                    <Text style={[styles.infoMain, { color: theme.textPrimary }]}>
                      {dayPrefix}
                      {item.displayDate} · {timeText}
                      {item.durationMinutes ? ` (${item.durationMinutes}p)` : ''}
                    </Text>
                    <Text style={[styles.infoSub, { color: theme.textSecondary }]}>
                      {loc.headline}
                      {loc.subline ? ` · ${loc.subline}` : ''}
                    </Text>
                    <Text style={[styles.infoSub, { color: theme.textMuted }]}>
                      {[
                        item.format ? `Hình thức: ${item.format}` : '',
                        item.examGroup ? `Nhóm thi: ${item.examGroup}` : '',
                        item.teamCode ? `Tổ: ${item.teamCode}` : '',
                        item.candidateNumber ? `SBD: ${item.candidateNumber}` : '',
                      ]
                        .filter(Boolean)
                        .join(' · ') || 'Xem thêm thông tin phòng thi trên cổng AAO'}
                    </Text>
                  </View>

                  {item.banNotice ? (
                    <Text style={[styles.warnLine, { color: theme.dangerText }]}>
                      Lưu ý cấm thi: {item.banNotice}
                    </Text>
                  ) : null}
                  {item.notes ? (
                    <Text style={[styles.noteLine, { color: theme.textMuted }]}>
                      Ghi chú: {item.notes}
                    </Text>
                  ) : null}
                </View>
              </View>
            </GlassSurface>
          );
        })
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scrollContent: {
    paddingTop: 2,
    paddingBottom: 108,
    gap: 11,
  },
  semStrip: {
    flexDirection: 'row',
    gap: 7,
    paddingHorizontal: 1,
  },
  semChip: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  semChipText: {
    fontSize: 12,
    fontWeight: '600',
  },
  cardPad: {
    padding: 14,
    gap: 8,
  },
  filterCard: {
    padding: 12,
    gap: 9,
  },
  kpiRow: {
    flexDirection: 'row',
    gap: 8,
  },
  kpiBox: {
    flex: 1,
    borderRadius: 15,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 9,
    alignItems: 'center',
    gap: 2,
  },
  kpiLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
  kpiValue: {
    fontSize: 18,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  metaSub: {
    fontSize: 11.5,
    fontVariant: ['tabular-nums'],
  },
  noticeBox: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  noticeText: {
    fontSize: 12.5,
    fontWeight: '600',
    lineHeight: 17,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 13,
    paddingHorizontal: 11,
    minHeight: 40,
  },
  searchInput: {
    flex: 1,
    fontSize: 13.5,
    paddingVertical: 7,
  },
  chipRow: {
    flexDirection: 'row',
    gap: 7,
  },
  filterChip: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: '600',
  },
  emptyCard: {
    padding: 24,
    alignItems: 'center',
    gap: 8,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
    textAlign: 'center',
  },
  emptySub: {
    fontSize: 12.5,
    lineHeight: 18,
    textAlign: 'center',
  },
  examCardPad: {
    padding: 13,
  },
  examCardRow: {
    flexDirection: 'row',
    gap: 10,
  },
  accentBar: {
    width: 3.5,
    borderRadius: 3,
  },
  examBody: {
    flex: 1,
    gap: 7,
  },
  badgeTopRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  examCode: {
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  kindPill: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  kindPillText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  examName: {
    fontSize: 14.5,
    fontWeight: '700',
    lineHeight: 19,
  },
  infoWell: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 3,
  },
  infoMain: {
    fontSize: 12.5,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  infoSub: {
    fontSize: 12,
    lineHeight: 16.5,
  },
  warnLine: {
    fontSize: 12,
    fontWeight: '700',
  },
  noteLine: {
    fontSize: 11.5,
    lineHeight: 16,
  },
});
