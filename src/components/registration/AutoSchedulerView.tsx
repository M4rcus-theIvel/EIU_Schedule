import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { normalizeCourseCode } from '../../registration/builtInAuditPresets.ts';
import {
  generateRecommendedSchedules,
  isAuditCourseSuggestible,
} from '../../registration/schedulerEngine.ts';
import type {
  OpenCourseSection,
  ReconciledAudit,
  ReconciledBlockSummary,
  ReconciledCourse,
  RecommendedSchedule,
  SchedulerPreferences,
  ShiftPreference,
} from '../../registration/types.ts';
import type { AppTheme } from '../../theme.ts';
import { CloseIcon, SparklesIcon } from '../Icons.tsx';
import { GlassSurface } from '../LiquidGlass.tsx';
import { WeeklyScheduleGrid } from './WeeklyScheduleGrid.tsx';

interface AutoSchedulerViewProps {
  theme: AppTheme;
  audit: ReconciledAudit | null;
  openSections: OpenCourseSection[];
  preferences: SchedulerPreferences;
  estimateWaitingGradeAsPass: boolean;
  dismissedCourseCodes: string[];
  onToggleShowExcessElectives: () => void;
  onToggleGlobalEstimateWaitingPass: () => void;
  onToggleSingleWaitingCoursePass: (courseCode: string) => void;
  onDismissCourse: (courseCode: string) => void;
  onRestoreDismissedCourse: (courseCode: string) => void;
  onRestoreAllDismissedCourses: () => void;
  onUpdatePreferences: (next: SchedulerPreferences) => void;
  onSaveRecommendationAsDraft: (rec: RecommendedSchedule) => void;
}

const SHIFT_OPTIONS: Array<{ value: ShiftPreference; label: string }> = [
  { value: 'any', label: 'Linh hoạt' },
  { value: 'avoid_early', label: 'Né sáng sớm' },
  { value: 'morning', label: 'Ưu tiên sáng' },
  { value: 'afternoon', label: 'Ưu tiên chiều' },
];

export function AutoSchedulerView({
  theme,
  audit,
  openSections,
  preferences,
  estimateWaitingGradeAsPass,
  dismissedCourseCodes,
  onToggleShowExcessElectives,
  onToggleGlobalEstimateWaitingPass,
  onToggleSingleWaitingCoursePass,
  onDismissCourse,
  onRestoreDismissedCourse,
  onRestoreAllDismissedCourses,
  onUpdatePreferences,
  onSaveRecommendationAsDraft,
}: AutoSchedulerViewProps) {
  const [results, setResults] = useState<RecommendedSchedule[] | null>(null);
  const [prefLectInput, setPrefLectInput] = useState(preferences.preferredLecturers.join(', '));
  const [avoidLectInput, setAvoidLectInput] = useState(preferences.avoidedLecturers.join(', '));
  const [showBusyGrid, setShowBusyGrid] = useState(false);
  const [showDismissedList, setShowDismissedList] = useState(false);

  const showExcess = preferences.showExcessElectivesOfCompletedGroups === true;

  const pinnedSet = useMemo(
    () => new Set(preferences.pinnedCourseCodes.map((c) => normalizeCourseCode(c))),
    [preferences.pinnedCourseCodes],
  );
  const dismissedSet = useMemo(
    () => new Set(dismissedCourseCodes.map((c) => normalizeCourseCode(c))),
    [dismissedCourseCodes],
  );

  const waitingGradeCourses = useMemo(() => {
    if (!audit) return [];
    const seen = new Set<string>();
    return audit.allCourses.filter((c) => {
      if (c.status !== 'waiting_grade') return false;
      const code = normalizeCourseCode(c.row.code);
      if (seen.has(code)) return false;
      seen.add(code);
      return true;
    });
  }, [audit]);

  const blockById = useMemo(() => {
    const map = new Map<string, ReconciledBlockSummary>();
    for (const b of audit?.blocks ?? []) map.set(b.block.id, b);
    return map;
  }, [audit]);

  const candidateAuditCourses = useMemo(() => {
    if (!audit) return [];
    const seen = new Set<string>();
    return audit.allCourses.filter((c) => {
      if (c.openSectionCount <= 0) return false;
      const code = normalizeCourseCode(c.row.code);
      if (seen.has(code)) return false;
      if (
        !isAuditCourseSuggestible(c, {
          showExcessElectivesOfCompletedGroups: showExcess,
          dismissedSet,
          pinnedSet,
        })
      ) {
        return false;
      }
      seen.add(code);
      return true;
    });
  }, [audit, dismissedSet, pinnedSet, showExcess]);

  const groupedCandidates = useMemo(() => {
    const mandatory: ReconciledCourse[] = [];
    const majorElectives: ReconciledCourse[] = [];
    const geElectiveGroups = new Map<
      string,
      { block: ReconciledBlockSummary | undefined; title: string; courses: ReconciledCourse[] }
    >();

    for (const c of candidateAuditCourses) {
      if (c.blockKind === 'mandatory') {
        mandatory.push(c);
      } else if (/ADVANCED|CAPSTONE/i.test(c.sectionTitle ?? '')) {
        majorElectives.push(c);
      } else {
        const existing = geElectiveGroups.get(c.blockId);
        if (existing) {
          existing.courses.push(c);
        } else {
          geElectiveGroups.set(c.blockId, {
            block: blockById.get(c.blockId),
            title: c.blockTitle,
            courses: [c],
          });
        }
      }
    }

    return {
      mandatory,
      majorElectives,
      geElectiveGroups: [...geElectiveGroups.values()],
    };
  }, [blockById, candidateAuditCourses]);

  // Recompute live recommendations when Audit (waiting-grade toggles), dismissals, or excess toggle changes
  useEffect(() => {
    if (results === null) return;
    const nextPrefs: SchedulerPreferences = {
      ...preferences,
      preferredLecturers: prefLectInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      avoidedLecturers: avoidLectInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    };
    const recs = generateRecommendedSchedules({
      audit,
      openSections,
      preferences: nextPrefs,
      dismissedCourseCodes,
      maxResults: 5,
    });
    setResults(recs);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audit, dismissedCourseCodes, preferences.showExcessElectivesOfCompletedGroups]);

  const toggleBusySlot = (dayOfWeek: number, period: number) => {
    const exists = preferences.busySlots.some(
      (s) => s.dayOfWeek === dayOfWeek && s.period === period,
    );
    const nextSlots = exists
      ? preferences.busySlots.filter((s) => !(s.dayOfWeek === dayOfWeek && s.period === period))
      : [...preferences.busySlots, { dayOfWeek, period }];
    onUpdatePreferences({ ...preferences, busySlots: nextSlots });
  };

  const handleRunSolver = () => {
    const nextPrefs: SchedulerPreferences = {
      ...preferences,
      preferredLecturers: prefLectInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      avoidedLecturers: avoidLectInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    };
    onUpdatePreferences(nextPrefs);
    const recs = generateRecommendedSchedules({
      audit,
      openSections,
      preferences: nextPrefs,
      dismissedCourseCodes,
      maxResults: 5,
    });
    setResults(recs);
  };

  const handleDismissAndResolve = (courseCode: string) => {
    const norm = normalizeCourseCode(courseCode);
    if (!norm) return;
    onDismissCourse(norm);
    if (results !== null) {
      const nextDismissed = dismissedCourseCodes.includes(norm)
        ? dismissedCourseCodes
        : [...dismissedCourseCodes, norm];
      const nextPrefs: SchedulerPreferences = {
        ...preferences,
        pinnedCourseCodes: preferences.pinnedCourseCodes.filter((c) => c !== norm),
        preferredLecturers: prefLectInput
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        avoidedLecturers: avoidLectInput
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      };
      const recs = generateRecommendedSchedules({
        audit,
        openSections,
        preferences: nextPrefs,
        dismissedCourseCodes: nextDismissed,
        maxResults: 5,
      });
      setResults(recs);
    }
  };

  const shiftCredits = (field: 'minCredits' | 'maxCredits', delta: number) => {
    const raw = preferences[field] + delta;
    if (field === 'minCredits') {
      const min = Math.max(0, Math.min(28, raw));
      onUpdatePreferences({
        ...preferences,
        minCredits: min,
        maxCredits: Math.max(min, preferences.maxCredits),
      });
    } else {
      const max = Math.max(preferences.minCredits, Math.min(32, raw));
      onUpdatePreferences({ ...preferences, maxCredits: max });
    }
  };

  const pinnedLabels = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of audit?.allCourses ?? []) map.set(c.row.code, c.row.name);
    for (const s of openSections) map.set(s.normalizedCode, s.subjectName);
    return preferences.pinnedCourseCodes.map((code) => ({
      code,
      name: map.get(code) ?? '',
    }));
  }, [audit, openSections, preferences.pinnedCourseCodes]);

  return (
    <View style={styles.container}>
      <GlassSurface theme={theme} variant="card" radius={22} contentStyle={styles.cardPad}>
        <Text style={[styles.title, { color: theme.textPrimary }]}>
          Gợi ý xếp môn ưng ý (2 tầng)
        </Text>
        <Text style={[styles.sub, { color: theme.textMuted }]}>
          Ghim các môn bắt buộc muốn học ở tab Audit, đặt khoảng tín chỉ rồi để máy tự phối thêm môn mở đường tiên quyết không trùng lịch.
        </Text>

        {/* Pinned courses */}
        <View style={styles.group}>
          <Text style={[styles.label, { color: theme.textSecondary }]}>
            Môn đã ghim ({pinnedLabels.length}):
          </Text>
          {pinnedLabels.length === 0 ? (
            <Text style={[styles.hint, { color: theme.textMuted }]}>
              Chưa ghim môn nào — máy sẽ tự chọn toàn bộ từ các môn chưa học đang mở trong Audit.
            </Text>
          ) : (
            <View style={styles.wrapRow}>
              {pinnedLabels.map((item) => (
                <Pressable
                  key={item.code}
                  onPress={() =>
                    onUpdatePreferences({
                      ...preferences,
                      pinnedCourseCodes: preferences.pinnedCourseCodes.filter((c) => c !== item.code),
                    })
                  }
                  style={[styles.pinChip, { backgroundColor: theme.accentSoftBg, borderColor: theme.accent }]}
                >
                  <Text style={[styles.pinChipText, { color: theme.accentText }]}>{item.code}</Text>
                  <CloseIcon size={11} color={theme.accentText} />
                </Pressable>
              ))}
            </View>
          )}
        </View>

        {/* Synced waiting-grade Pass estimation bar */}
        {waitingGradeCourses.length > 0 ? (
          <View style={[styles.estBox, { backgroundColor: theme.wellBg, borderColor: theme.wellBorder }]}>
            <View style={styles.rowBetweenWrap}>
              <Text style={[styles.label, { color: theme.textSecondary }]}>
                Ước lượng Pass môn đợi điểm ({waitingGradeCourses.length}):
              </Text>
              <Pressable
                onPress={onToggleGlobalEstimateWaitingPass}
                style={[
                  styles.chip,
                  {
                    backgroundColor: estimateWaitingGradeAsPass ? theme.tealSoftBg : theme.wellBg,
                    borderColor: estimateWaitingGradeAsPass ? theme.teal : theme.wellBorder,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.chipText,
                    { color: estimateWaitingGradeAsPass ? theme.tealText : theme.textSecondary },
                  ]}
                >
                  {estimateWaitingGradeAsPass ? '✓ Mặc định: Pass' : '○ Mặc định: Chưa Pass'}
                </Text>
              </Pressable>
            </View>
            <View style={styles.wrapRow}>
              {waitingGradeCourses.map((c) => {
                const estPass = c.isEstimatedPass !== false;
                return (
                  <Pressable
                    key={c.row.code}
                    onPress={() => onToggleSingleWaitingCoursePass(c.row.code)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: estPass ? theme.successSoftBg : theme.dangerSoftBg,
                        borderColor: estPass ? theme.successSoftBorder : theme.dangerSoftBorder,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        { color: estPass ? theme.successText : theme.dangerText },
                      ]}
                    >
                      {estPass ? '✓' : '○'} {c.row.code} ({c.row.credits} TC)
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}

        {/* Synced Audit suggestion controls & grouped candidates (no truncation) */}
        <View style={styles.group}>
          <View style={styles.rowBetweenWrap}>
            <Text style={[styles.label, { color: theme.textSecondary }]}>
              Môn Audit gợi ý kỳ này ({candidateAuditCourses.length}):
            </Text>
            <Pressable
              onPress={onToggleShowExcessElectives}
              style={[
                styles.chip,
                {
                  backgroundColor: showExcess ? theme.makeupSoftBg : theme.tealSoftBg,
                  borderColor: showExcess ? theme.makeupSoftBorder : theme.teal,
                },
              ]}
            >
              <Text
                style={[
                  styles.chipText,
                  { color: showExcess ? theme.makeupText : theme.tealText },
                ]}
              >
                {showExcess
                  ? '⚠ Đang hiện môn tự chọn dư (Bấm để ẩn)'
                  : 'Đang ẩn nhóm đủ TC'}
              </Text>
            </Pressable>
          </View>

          {(() => {
            const renderCandidateChip = (c: ReconciledCourse) => {
              const code = normalizeCourseCode(c.row.code);
              const pinned = pinnedSet.has(code);
              return (
                <View
                  key={code}
                  style={[
                    styles.candChip,
                    {
                      backgroundColor: pinned ? theme.accentSoftBg : theme.wellBg,
                      borderColor: pinned ? theme.accent : theme.wellBorder,
                    },
                  ]}
                >
                  <Pressable
                    onPress={() =>
                      onUpdatePreferences({
                        ...preferences,
                        pinnedCourseCodes: pinned
                          ? preferences.pinnedCourseCodes.filter((p) => p !== code)
                          : [...preferences.pinnedCourseCodes, code],
                      })
                    }
                  >
                    <Text
                      style={[
                        styles.candChipText,
                        { color: pinned ? theme.accentText : theme.textPrimary },
                      ]}
                    >
                      {code} ({c.row.credits} TC)
                      {c.row.subGroup ? ` · ${c.row.subGroup}` : ''}
                    </Text>
                  </Pressable>
                  <Pressable
                    hitSlop={6}
                    onPress={() => handleDismissAndResolve(code)}
                    accessibilityLabel={`Không gợi ý ${code} trong kỳ này`}
                  >
                    <CloseIcon size={11} color={theme.danger} />
                  </Pressable>
                </View>
              );
            };

            return (
              <View style={styles.groupedSectionList}>
                {groupedCandidates.mandatory.length > 0 ? (
                  <View style={styles.group}>
                    <Text style={[styles.subGroupLabel, { color: theme.accentText }]}>
                      1. Môn Bắt buộc ({groupedCandidates.mandatory.length})
                    </Text>
                    <View style={styles.wrapRow}>
                      {groupedCandidates.mandatory.map(renderCandidateChip)}
                    </View>
                  </View>
                ) : null}

                {groupedCandidates.majorElectives.length > 0 ? (
                  <View style={styles.group}>
                    <Text style={[styles.subGroupLabel, { color: theme.tealText }]}>
                      2. Tự chọn Chuyên ngành ({groupedCandidates.majorElectives.length})
                    </Text>
                    <View style={styles.wrapRow}>
                      {groupedCandidates.majorElectives.map(renderCandidateChip)}
                    </View>
                  </View>
                ) : null}

                {groupedCandidates.geElectiveGroups.length > 0 ? (
                  <View style={styles.group}>
                    <Text style={[styles.subGroupLabel, { color: theme.textSecondary }]}>
                      3. Tự chọn Đại cương còn thiếu TC
                    </Text>
                    {groupedCandidates.geElectiveGroups.map((g) => (
                      <View key={g.title} style={styles.group}>
                        <Text style={[styles.hint, { color: theme.textMuted }]}>
                          {g.title}{' '}
                          {g.block
                            ? g.block.isEffectivelyCompleted
                              ? '(nhóm đã đủ TC — tự chọn dư)'
                              : `(còn thiếu ${g.block.remainingCreditsNeeded} TC — xếp tối đa ${g.block.remainingCreditsNeeded} TC)`
                            : ''}
                        </Text>
                        <View style={styles.wrapRow}>
                          {g.courses.map(renderCandidateChip)}
                        </View>
                      </View>
                    ))}
                  </View>
                ) : null}
              </View>
            );
          })()}

          {dismissedCourseCodes.length > 0 ? (
            <View style={styles.group}>
              <Pressable
                onPress={() => setShowDismissedList((p) => !p)}
                style={[
                  styles.chip,
                  styles.alignStart,
                  { backgroundColor: theme.makeupSoftBg, borderColor: theme.makeupSoftBorder },
                ]}
              >
                <Text style={[styles.chipText, { color: theme.makeupText }]}>
                  Đã ẩn {dismissedCourseCodes.length} môn kỳ này · Khôi phục {showDismissedList ? '▲' : '▼'}
                </Text>
              </Pressable>
              {showDismissedList ? (
                <View style={styles.wrapRow}>
                  {dismissedCourseCodes.map((code) => (
                    <Pressable
                      key={code}
                      onPress={() => onRestoreDismissedCourse(code)}
                      style={[
                        styles.chip,
                        { backgroundColor: theme.accentSoftBg, borderColor: theme.accentSoftBorder },
                      ]}
                    >
                      <Text style={[styles.chipText, { color: theme.accentText }]}>
                        {code} · Khôi phục
                      </Text>
                    </Pressable>
                  ))}
                  <Pressable
                    onPress={() => {
                      onRestoreAllDismissedCourses();
                      setShowDismissedList(false);
                    }}
                    style={[
                      styles.chip,
                      { backgroundColor: theme.successSoftBg, borderColor: theme.successSoftBorder },
                    ]}
                  >
                    <Text style={[styles.chipText, { color: theme.successText }]}>
                      Khôi phục tất cả
                    </Text>
                  </Pressable>
                </View>
              ) : null}
            </View>
          ) : null}
        </View>

        {/* Credit window */}
        <View style={styles.creditRow}>
          <View style={[styles.creditBox, { backgroundColor: theme.wellBg, borderColor: theme.wellBorder }]}>
            <Text style={[styles.creditLabel, { color: theme.textMuted }]}>Tối thiểu (TC)</Text>
            <View style={styles.stepper}>
              <Pressable onPress={() => shiftCredits('minCredits', -2)} style={styles.stepBtn}>
                <Text style={[styles.stepText, { color: theme.textPrimary }]}>−</Text>
              </Pressable>
              <Text style={[styles.creditVal, { color: theme.textPrimary }]}>
                {preferences.minCredits}
              </Text>
              <Pressable onPress={() => shiftCredits('minCredits', 2)} style={styles.stepBtn}>
                <Text style={[styles.stepText, { color: theme.textPrimary }]}>+</Text>
              </Pressable>
            </View>
          </View>
          <View style={[styles.creditBox, { backgroundColor: theme.wellBg, borderColor: theme.wellBorder }]}>
            <Text style={[styles.creditLabel, { color: theme.textMuted }]}>Tối đa (TC)</Text>
            <View style={styles.stepper}>
              <Pressable onPress={() => shiftCredits('maxCredits', -2)} style={styles.stepBtn}>
                <Text style={[styles.stepText, { color: theme.textPrimary }]}>−</Text>
              </Pressable>
              <Text style={[styles.creditVal, { color: theme.textPrimary }]}>
                {preferences.maxCredits}
              </Text>
              <Pressable onPress={() => shiftCredits('maxCredits', 2)} style={styles.stepBtn}>
                <Text style={[styles.stepText, { color: theme.textPrimary }]}>+</Text>
              </Pressable>
            </View>
          </View>
        </View>

        {/* Optimization toggles */}
        <View style={styles.wrapRow}>
          {(
            [
              ['preferFreeDays', 'Gom ngày nghỉ trọn vẹn'],
              ['minimizeGaps', 'Giảm giờ trống chờ'],
              ['prioritizeUnlocks', 'Ưu tiên môn mở đường'],
              ['onlyAvailableSeats', 'Chỉ lớp còn chỗ'],
            ] as const
          ).map(([key, label]) => {
            const active = preferences[key];
            return (
              <Pressable
                key={key}
                onPress={() =>
                  onUpdatePreferences({ ...preferences, [key]: !active })
                }
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? theme.tealSoftBg : theme.wellBg,
                    borderColor: active ? theme.teal : theme.wellBorder,
                  },
                ]}
              >
                <Text style={[styles.chipText, { color: active ? theme.tealText : theme.textSecondary }]}>
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Shift preference */}
        <View style={styles.group}>
          <Text style={[styles.label, { color: theme.textSecondary }]}>Khung ca ưu tiên:</Text>
          <View style={styles.wrapRow}>
            {SHIFT_OPTIONS.map((opt) => {
              const active = preferences.shiftPreference === opt.value;
              return (
                <Pressable
                  key={opt.value}
                  onPress={() =>
                    onUpdatePreferences({ ...preferences, shiftPreference: opt.value })
                  }
                  style={[
                    styles.chip,
                    {
                      backgroundColor: active ? theme.accentSoftBg : theme.wellBg,
                      borderColor: active ? theme.accent : theme.wellBorder,
                    },
                  ]}
                >
                  <Text style={[styles.chipText, { color: active ? theme.accentText : theme.textSecondary }]}>
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Lecturer preferences */}
        <View style={styles.lecturerRow}>
          <TextInput
            value={prefLectInput}
            onChangeText={setPrefLectInput}
            placeholder="Ưu tiên GV (cách nhau dấu phẩy)"
            placeholderTextColor={theme.textMuted}
            style={[
              styles.input,
              styles.flex,
              { backgroundColor: theme.inputBg, borderColor: theme.inputBorder, color: theme.textPrimary },
            ]}
          />
          <TextInput
            value={avoidLectInput}
            onChangeText={setAvoidLectInput}
            placeholder="Né GV (tùy chọn)"
            placeholderTextColor={theme.textMuted}
            style={[
              styles.input,
              styles.flex,
              { backgroundColor: theme.inputBg, borderColor: theme.inputBorder, color: theme.textPrimary },
            ]}
          />
        </View>

        {/* Busy slot painter */}
        <Pressable
          onPress={() => setShowBusyGrid((p) => !p)}
          style={[
            styles.chip,
            styles.alignStart,
            {
              backgroundColor: preferences.busySlots.length > 0 ? theme.dangerSoftBg : theme.wellBg,
              borderColor: preferences.busySlots.length > 0 ? theme.danger : theme.wellBorder,
            },
          ]}
        >
          <Text
            style={[
              styles.chipText,
              { color: preferences.busySlots.length > 0 ? theme.dangerText : theme.textSecondary },
            ]}
          >
            {showBusyGrid ? 'Ẩn lưới khóa giờ bận' : `Khóa khung giờ bận cá nhân (${preferences.busySlots.length} ô)`}
          </Text>
        </Pressable>

        {showBusyGrid ? (
          <View style={styles.busyWrap}>
            <WeeklyScheduleGrid
              theme={theme}
              selectedSlots={preferences.busySlots}
              selectionMode="busy_paint"
              onToggleSlot={toggleBusySlot}
            />
            {preferences.busySlots.length > 0 ? (
              <Pressable onPress={() => onUpdatePreferences({ ...preferences, busySlots: [] })}>
                <Text style={[styles.clearText, { color: theme.danger }]}>Xóa toàn bộ ô giờ bận</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        <Pressable
          onPress={handleRunSolver}
          style={[styles.solveBtn, { backgroundColor: theme.accentStrong }]}
        >
          <SparklesIcon size={16} color="#FFFFFF" />
          <Text style={styles.solveBtnText}>Tạo gợi ý Top 5 phương án TKB</Text>
        </Pressable>
      </GlassSurface>

      {/* Solver Results */}
      {results !== null ? (
        results.length === 0 ? (
          <GlassSurface theme={theme} variant="card" radius={20} contentStyle={styles.emptyPad}>
            <Text style={[styles.title, { color: theme.textPrimary }]}>
              Không tìm được phương án phù hợp
            </Text>
            <Text style={[styles.hint, { color: theme.textMuted }]}>
              Thử nới lỏng khoảng tín chỉ, tắt "Chỉ lớp còn chỗ", hoặc giảm bớt ô giờ bận cá nhân.
            </Text>
          </GlassSurface>
        ) : (
          results.map((rec, idx) => (
            <GlassSurface key={rec.id} theme={theme} variant="card" radius={22} contentStyle={styles.cardPad}>
              <View style={styles.rowBetween}>
                <Text style={[styles.title, { color: theme.textPrimary }]}>
                  Phương án #{idx + 1} · {rec.totalCredits} TC
                </Text>
                <Text style={[styles.scoreBadge, { color: theme.accent }]}>
                  Điểm {rec.score}
                </Text>
              </View>

              <View style={styles.wrapRow}>
                {rec.tags.map((t) => (
                  <View key={t} style={[styles.tagPill, { backgroundColor: theme.tealSoftBg, borderColor: theme.tealSoftBorder }]}>
                    <Text style={[styles.tagText, { color: theme.tealText }]}>{t}</Text>
                  </View>
                ))}
              </View>

              <WeeklyScheduleGrid theme={theme} sections={rec.sections} selectionMode="preview" />

              <View style={styles.secList}>
                {rec.sections.map((s) => {
                  const bkCount = rec.backupSectionsByCourse[s.normalizedCode]?.length ?? 0;
                  return (
                    <View key={s.idToHoc} style={styles.recCourseRow}>
                      <Text style={[styles.secLine, styles.flex, { color: theme.textSecondary }]}>
                        • {s.subjectCode} (Nhóm {s.group || '-'}) — {s.subjectName}
                        {bkCount > 0 ? ` · ${bkCount} nhóm dự phòng` : ''}
                      </Text>
                      <Pressable
                        onPress={() => handleDismissAndResolve(s.normalizedCode)}
                        style={[
                          styles.recDismissBtn,
                          { backgroundColor: theme.dangerSoftBg, borderColor: theme.dangerSoftBorder },
                        ]}
                        hitSlop={6}
                        accessibilityLabel={`Ẩn môn ${s.subjectCode} kỳ này`}
                      >
                        <CloseIcon size={10} color={theme.danger} />
                      </Pressable>
                    </View>
                  );
                })}
              </View>

              <Pressable
                onPress={() => onSaveRecommendationAsDraft(rec)}
                style={[styles.saveBtn, { backgroundColor: theme.successSoftBg, borderColor: theme.successSoftBorder }]}
              >
                <Text style={[styles.saveBtnText, { color: theme.successText }]}>
                  Lưu vào Phương án nháp để đăng ký
                </Text>
              </Pressable>
            </GlassSurface>
          ))
        )
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  container: { gap: 12 },
  cardPad: { padding: 14, gap: 10 },
  emptyPad: { padding: 18, alignItems: 'center', gap: 6 },
  title: { fontSize: 14.5, fontWeight: '800' },
  sub: { fontSize: 11.5, fontWeight: '500', lineHeight: 16 },
  label: { fontSize: 12, fontWeight: '700' },
  hint: { fontSize: 11.5, fontWeight: '500', textAlign: 'left' },
  group: { gap: 6 },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  alignStart: { alignSelf: 'flex-start' },
  pinChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  pinChipText: { fontSize: 11, fontWeight: '800' },
  candChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  candChipText: { fontSize: 10.5, fontWeight: '700' },
  creditRow: { flexDirection: 'row', gap: 10 },
  creditBox: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1,
    padding: 9,
    alignItems: 'center',
    gap: 4,
  },
  creditLabel: { fontSize: 10.5, fontWeight: '600' },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  stepBtn: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  stepText: { fontSize: 18, fontWeight: '700' },
  creditVal: { fontSize: 16, fontWeight: '800', fontVariant: ['tabular-nums'] },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, borderWidth: 1 },
  chipText: { fontSize: 11, fontWeight: '700' },
  lecturerRow: { flexDirection: 'row', gap: 8 },
  input: { borderRadius: 12, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 8, fontSize: 12 },
  busyWrap: { gap: 6 },
  clearText: { fontSize: 11.5, fontWeight: '700', textAlign: 'right' },
  solveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 12,
    borderRadius: 14,
  },
  solveBtnText: { color: '#FFFFFF', fontSize: 13.5, fontWeight: '800' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rowBetweenWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
  },
  estBox: { borderRadius: 14, borderWidth: 1, padding: 10, gap: 7 },
  groupedSectionList: { gap: 10 },
  subGroupLabel: { fontSize: 11.5, fontWeight: '800' },
  scoreBadge: { fontSize: 12.5, fontWeight: '800', fontVariant: ['tabular-nums'] },
  tagPill: { borderRadius: 999, borderWidth: 1, paddingHorizontal: 8, paddingVertical: 3 },
  tagText: { fontSize: 10.5, fontWeight: '700' },
  secList: { gap: 5 },
  recCourseRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  recDismissBtn: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secLine: { fontSize: 11.5, fontWeight: '500' },
  saveBtn: {
    paddingVertical: 11,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtnText: { fontSize: 12.5, fontWeight: '800' },
});
