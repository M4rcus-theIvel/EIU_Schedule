import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  getEquivalentCourseCodes,
  normalizeCourseCode,
} from '../../registration/builtInAuditPresets.ts';
import {
  findAuditCourseForOpenCode,
  findMatchingPinnedCode,
  getSectionLockKey,
  groupOpenSectionsByExactCode,
  isAuditCourseSuggestible,
  matchesLockedSection,
  positiveCredits,
  resolveOpenSectionsForCourse,
  solveRecommendedSchedules,
} from '../../registration/schedulerEngine.ts';
import type {
  MandatoryDiagnostic,
  OpenCourseSection,
  ReconciledAudit,
  ReconciledBlockSummary,
  ReconciledCourse,
  RecommendedSchedule,
  SchedulerPreferences,
  ShiftPreference,
} from '../../registration/types.ts';
import type { AppTheme } from '../../theme.ts';
import { formatVietnameseDayLabel } from '../../timetableLogic.ts';
import { CheckIcon, CloseIcon, GridSearchIcon, SparklesIcon } from '../Icons.tsx';
import { GlassSurface } from '../LiquidGlass.tsx';
import { getStatusBadge } from './AuditView.tsx';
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
  onAddMandatoryCourse: (courseCode: string, lockToken?: string | null) => void;
  onRemoveMandatoryCourse: (courseCode: string) => void;
  onClearAllMandatoryCourses: () => void;
  onSetMandatorySectionLock: (courseCode: string, lockToken: string | null) => void;
  onSaveRecommendationAsDraft: (rec: RecommendedSchedule) => void;
}

const SHIFT_OPTIONS: Array<{ value: ShiftPreference; label: string }> = [
  { value: 'any', label: 'Linh hoạt' },
  { value: 'avoid_early', label: 'Né sáng sớm' },
  { value: 'morning', label: 'Ưu tiên sáng' },
  { value: 'afternoon', label: 'Ưu tiên chiều' },
];

function foldSearchText(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .trim();
}

function parseLecturerList(raw: string): string[] {
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function arraysEqual(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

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
  onAddMandatoryCourse,
  onRemoveMandatoryCourse,
  onClearAllMandatoryCourses,
  onSetMandatorySectionLock,
  onSaveRecommendationAsDraft,
}: AutoSchedulerViewProps) {
  const [hasSolvedOnce, setHasSolvedOnce] = useState(false);
  const [prefLectInput, setPrefLectInput] = useState(preferences.preferredLecturers.join(', '));
  const [avoidLectInput, setAvoidLectInput] = useState(preferences.avoidedLecturers.join(', '));
  const [mandatoryQuery, setMandatoryQuery] = useState('');
  const [expandedLockCourseCode, setExpandedLockCourseCode] = useState<string | null>(null);
  const [showBusyGrid, setShowBusyGrid] = useState(false);
  const [showDismissedList, setShowDismissedList] = useState(false);

  // Sync lecturer inputs if preferences are reset externally
  useEffect(() => {
    setPrefLectInput(preferences.preferredLecturers.join(', '));
  }, [preferences.preferredLecturers]);
  useEffect(() => {
    setAvoidLectInput(preferences.avoidedLecturers.join(', '));
  }, [preferences.avoidedLecturers]);

  const showExcess = preferences.showExcessElectivesOfCompletedGroups === true;
  const pinnedSectionIdsByCourse = preferences.pinnedSectionIdsByCourse ?? {};

  const pinnedSet = useMemo(
    () => new Set(preferences.pinnedCourseCodes.map((c) => normalizeCourseCode(c)).filter(Boolean)),
    [preferences.pinnedCourseCodes],
  );
  const dismissedSet = useMemo(
    () => new Set(dismissedCourseCodes.map((c) => normalizeCourseCode(c)).filter(Boolean)),
    [dismissedCourseCodes],
  );

  const openByExactCode = useMemo(
    () => groupOpenSectionsByExactCode(openSections),
    [openSections],
  );

  const auditByExactCode = useMemo(() => {
    const map = new Map<string, ReconciledCourse>();
    for (const c of audit?.allCourses ?? []) {
      map.set(normalizeCourseCode(c.row.code), c);
    }
    return map;
  }, [audit]);

  // Clear inline section picker if its course is removed or cleared
  useEffect(() => {
    if (
      expandedLockCourseCode &&
      !findMatchingPinnedCode(expandedLockCourseCode, preferences.pinnedCourseCodes)
    ) {
      setExpandedLockCourseCode(null);
    }
  }, [expandedLockCourseCode, preferences.pinnedCourseCodes]);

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

  // All unique courses with open sections this semester for inline search
  const searchableOpenCourses = useMemo(() => {
    const list: Array<{
      code: string;
      name: string;
      credits: number;
      openCount: number;
      availableCount: number;
      auditCourse: ReconciledCourse | undefined;
      searchHaystack: string;
      compactCodes: string[];
    }> = [];

    for (const [code, sections] of openByExactCode.entries()) {
      const auditCourse = findAuditCourseForOpenCode(code, auditByExactCode);
      const name = sections[0]?.subjectName || auditCourse?.row.name || code;
      const credits = positiveCredits(sections[0]?.credits, auditCourse?.row.credits);
      const availableCount = sections.filter(
        (s) => s.remainingSeats === null || s.remainingSeats > 0,
      ).length;
      const lecturers = [...new Set(sections.flatMap((s) => s.lecturers))];
      const eqCodes = getEquivalentCourseCodes(code);
      const compactCodes = eqCodes.map((c) => foldSearchText(c).replace(/\s+/g, ''));
      const searchHaystack = foldSearchText(
        [code, ...eqCodes, name, auditCourse?.row.name ?? '', ...lecturers].join(' '),
      );
      list.push({
        code,
        name,
        credits,
        openCount: sections.length,
        availableCount,
        auditCourse,
        searchHaystack,
        compactCodes,
      });
    }
    return list.sort((a, b) => a.code.localeCompare(b.code));
  }, [auditByExactCode, openByExactCode]);

  const searchMatches = useMemo(() => {
    const folded = foldSearchText(mandatoryQuery);
    if (!folded) return [];
    const compact = folded.replace(/\s+/g, '');
    return searchableOpenCourses
      .filter(
        (item) =>
          item.searchHaystack.includes(folded) ||
          (compact.length >= 2 && item.compactCodes.some((cc) => cc.includes(compact))),
      )
      .slice(0, 8);
  }, [mandatoryQuery, searchableOpenCourses]);

  const mandatoryItems = useMemo(() => {
    const items: Array<{
      code: string;
      name: string;
      credits: number;
      sections: OpenCourseSection[];
      lockToken: string | null;
      lockedSection: OpenCourseSection | undefined;
    }> = [];
    const seen = new Set<string>();
    for (const raw of preferences.pinnedCourseCodes) {
      const code = normalizeCourseCode(raw);
      if (!code || seen.has(code)) continue;
      seen.add(code);
      const sections = resolveOpenSectionsForCourse(code, openByExactCode);
      const auditRec = findAuditCourseForOpenCode(code, auditByExactCode);
      const lockToken = pinnedSectionIdsByCourse[code] ?? null;
      const lockedSection = lockToken
        ? sections.find((s) => matchesLockedSection(s, lockToken))
        : undefined;
      items.push({
        code,
        name: auditRec?.row.name || sections[0]?.subjectName || code,
        credits: positiveCredits(lockedSection?.credits, sections[0]?.credits, auditRec?.row.credits),
        sections,
        lockToken,
        lockedSection,
      });
    }
    return items;
  }, [auditByExactCode, openByExactCode, preferences.pinnedCourseCodes, pinnedSectionIdsByCourse]);

  const mandatoryTotalCredits = useMemo(
    () => mandatoryItems.reduce((sum, item) => sum + item.credits, 0),
    [mandatoryItems],
  );

  const solveReport = useMemo(() => {
    if (!hasSolvedOnce) return null;
    return solveRecommendedSchedules({
      audit,
      openSections,
      preferences,
      dismissedCourseCodes,
      maxResults: 5,
    });
  }, [hasSolvedOnce, audit, openSections, preferences, dismissedCourseCodes]);

  const commitLecturerInputs = () => {
    const nextPref = parseLecturerList(prefLectInput);
    const nextAvoid = parseLecturerList(avoidLectInput);
    if (
      arraysEqual(nextPref, preferences.preferredLecturers) &&
      arraysEqual(nextAvoid, preferences.avoidedLecturers)
    ) {
      return;
    }
    onUpdatePreferences({
      ...preferences,
      preferredLecturers: nextPref,
      avoidedLecturers: nextAvoid,
    });
  };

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
    commitLecturerInputs();
    setHasSolvedOnce(true);
  };

  const handleDismissAndResolve = (courseCode: string) => {
    const norm = normalizeCourseCode(courseCode);
    if (!norm) return;
    if (
      expandedLockCourseCode &&
      getEquivalentCourseCodes(expandedLockCourseCode).includes(norm)
    ) {
      setExpandedLockCourseCode(null);
    }
    onDismissCourse(norm);
  };

  const shiftCredits = (field: 'minCredits' | 'maxCredits', delta: number) => {
    const raw = preferences[field] + delta;
    const maxCap = Math.max(32, mandatoryTotalCredits, preferences.maxCredits);
    if (field === 'minCredits') {
      const min = Math.max(0, Math.min(Math.max(28, maxCap), raw));
      onUpdatePreferences({
        ...preferences,
        minCredits: min,
        maxCredits: Math.max(min, preferences.maxCredits),
      });
    } else {
      const max = Math.max(preferences.minCredits, Math.min(maxCap, raw));
      onUpdatePreferences({ ...preferences, maxCredits: max });
    }
  };

  const renderDiagnosticActions = (d: MandatoryDiagnostic) => {
    const buttons: React.ReactNode[] = [];
    if (d.lockedSectionCourseCode) {
      const code = d.lockedSectionCourseCode;
      buttons.push(
        <Pressable
          key={`unlock-${code}`}
          onPress={() => onSetMandatorySectionLock(code, null)}
          style={[
            styles.diagActionBtn,
            { backgroundColor: theme.tealSoftBg, borderColor: theme.tealSoftBorder },
          ]}
        >
          <Text style={[styles.diagActionText, { color: theme.tealText }]}>
            Đổi {code} về Nhóm: Tự động
          </Text>
        </Pressable>,
      );
    }
    if (d.kind === 'all_full_seats' && preferences.onlyAvailableSeats) {
      buttons.push(
        <Pressable
          key="disable-only-seats"
          onPress={() => onUpdatePreferences({ ...preferences, onlyAvailableSeats: false })}
          style={[
            styles.diagActionBtn,
            { backgroundColor: theme.accentSoftBg, borderColor: theme.accentSoftBorder },
          ]}
        >
          <Text style={[styles.diagActionText, { color: theme.accentText }]}>
            Tắt "Chỉ lớp còn chỗ"
          </Text>
        </Pressable>,
      );
    }
    if (d.kind === 'below_min_credits' && solveReport) {
      buttons.push(
        <Pressable
          key="lower-min-credits"
          onPress={() =>
            onUpdatePreferences({ ...preferences, minCredits: solveReport.mandatoryCredits })
          }
          style={[
            styles.diagActionBtn,
            { backgroundColor: theme.accentSoftBg, borderColor: theme.accentSoftBorder },
          ]}
        >
          <Text style={[styles.diagActionText, { color: theme.accentText }]}>
            Hạ Tối thiểu xuống {solveReport.mandatoryCredits} TC
          </Text>
        </Pressable>,
      );
    }
    if (buttons.length === 0) return null;
    return <View style={styles.wrapRow}>{buttons}</View>;
  };

  return (
    <View style={styles.container}>
      <GlassSurface theme={theme} variant="card" radius={22} contentStyle={styles.cardPad}>
        <Text style={[styles.title, { color: theme.textPrimary }]}>
          Gợi ý xếp môn ưng ý (2 tầng)
        </Text>
        <Text style={[styles.sub, { color: theme.textMuted }]}>
          Thêm môn bắt buộc ngay tại đây hoặc bấm "+ Bắt buộc kỳ này" ở tab Audit; mọi phương án sẽ giữ đủ 100% các môn này và tự phối thêm môn Audit còn thiếu.
        </Text>

        {/* Mandatory courses search + locked section controls */}
        <View style={[styles.mandatoryBox, { backgroundColor: theme.wellBg, borderColor: theme.wellBorder }]}>
          <View style={styles.rowBetweenWrap}>
            <Text style={[styles.label, { color: theme.textPrimary }]}>
              Môn bắt buộc học kỳ này ({mandatoryItems.length} môn · {mandatoryTotalCredits} TC)
            </Text>
            {mandatoryItems.length >= 2 ? (
              <Pressable
                onPress={() => {
                  setExpandedLockCourseCode(null);
                  onClearAllMandatoryCourses();
                }}
              >
                <Text style={[styles.clearText, { color: theme.danger }]}>Xóa hết</Text>
              </Pressable>
            ) : null}
          </View>

          <View
            style={[
              styles.searchRow,
              { backgroundColor: theme.inputBg, borderColor: theme.inputBorder },
            ]}
          >
            <GridSearchIcon size={14} color={theme.textMuted} />
            <TextInput
              value={mandatoryQuery}
              onChangeText={setMandatoryQuery}
              placeholder="Tìm mã môn, tên môn hoặc GV đang mở kỳ này..."
              placeholderTextColor={theme.textMuted}
              style={[styles.searchInputInline, { color: theme.textPrimary }]}
            />
            {mandatoryQuery ? (
              <Pressable hitSlop={8} onPress={() => setMandatoryQuery('')}>
                <CloseIcon size={13} color={theme.textMuted} />
              </Pressable>
            ) : null}
          </View>

          {mandatoryQuery.trim().length > 0 ? (
            searchMatches.length === 0 ? (
              <Text style={[styles.hint, { color: theme.textMuted }]}>
                Không tìm thấy môn đang mở lớp khớp "{mandatoryQuery.trim()}".
              </Text>
            ) : (
              <View style={styles.searchResultsList}>
                {searchMatches.map((item) => {
                  const matchedPin = findMatchingPinnedCode(
                    item.code,
                    preferences.pinnedCourseCodes,
                  );
                  const isAdded = matchedPin !== null;
                  const statusBadge = item.auditCourse
                    ? getStatusBadge(item.auditCourse, theme)
                    : {
                        label: 'Ngoài khung Audit',
                        bg: theme.wellBg,
                        border: theme.wellBorder,
                        text: theme.textMuted,
                      };
                  return (
                    <View
                      key={item.code}
                      style={[
                        styles.searchResultRow,
                        { backgroundColor: theme.inputBg, borderColor: theme.wellBorder },
                      ]}
                    >
                      <View style={styles.flex}>
                        <View style={styles.rowGapWrap}>
                          <Text style={[styles.searchResCode, { color: theme.textPrimary }]}>
                            {item.code}
                          </Text>
                          <Text style={[styles.searchResMeta, { color: theme.textMuted }]}>
                            {item.credits} TC
                          </Text>
                          <View
                            style={[
                              styles.miniBadge,
                              { backgroundColor: statusBadge.bg, borderColor: statusBadge.border },
                            ]}
                          >
                            <Text style={[styles.miniBadgeText, { color: statusBadge.text }]}>
                              {statusBadge.label}
                            </Text>
                          </View>
                        </View>
                        <Text
                          numberOfLines={1}
                          style={[styles.searchResName, { color: theme.textSecondary }]}
                        >
                          {item.name}
                        </Text>
                        <Text style={[styles.searchResMeta, { color: theme.accent }]}>
                          Mở {item.openCount} nhóm ({item.availableCount} còn chỗ)
                        </Text>
                      </View>
                      <Pressable
                        onPress={() =>
                          isAdded
                            ? onRemoveMandatoryCourse(item.code)
                            : onAddMandatoryCourse(item.code)
                        }
                        style={[
                          styles.addMandatoryBtn,
                          {
                            backgroundColor: isAdded ? theme.successSoftBg : theme.accentSoftBg,
                            borderColor: isAdded ? theme.successSoftBorder : theme.accent,
                          },
                        ]}
                      >
                        {isAdded ? <CheckIcon size={11} color={theme.successText} /> : null}
                        <Text
                          style={[
                            styles.addMandatoryBtnText,
                            { color: isAdded ? theme.successText : theme.accentText },
                          ]}
                        >
                          {isAdded ? 'Đã chọn' : '+ Bắt buộc'}
                        </Text>
                      </Pressable>
                    </View>
                  );
                })}
              </View>
            )
          ) : null}

          {mandatoryItems.length === 0 ? (
            <Text style={[styles.hint, { color: theme.textMuted }]}>
              Chưa chọn môn bắt buộc nào — máy sẽ tự phối từ các môn chưa học đang mở trong Audit.
            </Text>
          ) : (
            <View style={styles.mandatoryList}>
              {mandatoryItems.map((item) => {
                const isExpanded = expandedLockCourseCode === item.code;
                const isLocked = Boolean(item.lockToken);
                const missingLockedGroup = Boolean(item.lockToken && !item.lockedSection);
                return (
                  <View
                    key={item.code}
                    style={[
                      styles.mandatoryCard,
                      {
                        backgroundColor: theme.inputBg,
                        borderColor:
                          item.sections.length === 0 || missingLockedGroup
                            ? theme.dangerSoftBorder
                            : isLocked
                              ? theme.teal
                              : theme.accentSoftBorder,
                      },
                    ]}
                  >
                    <View style={styles.mandatoryCardTop}>
                      <View style={styles.flex}>
                        <View style={styles.rowGapWrap}>
                          <Text style={[styles.searchResCode, { color: theme.textPrimary }]}>
                            {item.code}
                          </Text>
                          <Text style={[styles.searchResMeta, { color: theme.textMuted }]}>
                            {item.credits} TC
                          </Text>
                          {item.sections.length === 0 ? (
                            <View
                              style={[
                                styles.miniBadge,
                                { backgroundColor: theme.dangerSoftBg, borderColor: theme.dangerSoftBorder },
                              ]}
                            >
                              <Text style={[styles.miniBadgeText, { color: theme.dangerText }]}>
                                0 nhóm mở
                              </Text>
                            </View>
                          ) : missingLockedGroup ? (
                            <View
                              style={[
                                styles.miniBadge,
                                { backgroundColor: theme.dangerSoftBg, borderColor: theme.dangerSoftBorder },
                              ]}
                            >
                              <Text style={[styles.miniBadgeText, { color: theme.dangerText }]}>
                                Nhóm khóa không còn mở
                              </Text>
                            </View>
                          ) : null}
                        </View>
                        <Text
                          numberOfLines={1}
                          style={[styles.searchResName, { color: theme.textSecondary }]}
                        >
                          {item.name}
                        </Text>
                      </View>
                      <Pressable
                        hitSlop={8}
                        onPress={() => {
                          if (expandedLockCourseCode === item.code) {
                            setExpandedLockCourseCode(null);
                          }
                          onRemoveMandatoryCourse(item.code);
                        }}
                        style={[
                          styles.recDismissBtn,
                          { backgroundColor: theme.dangerSoftBg, borderColor: theme.dangerSoftBorder },
                        ]}
                        accessibilityLabel={`Xóa môn bắt buộc ${item.code}`}
                      >
                        <CloseIcon size={10} color={theme.danger} />
                      </Pressable>
                    </View>

                    {item.sections.length > 0 ? (
                      <Pressable
                        onPress={() =>
                          setExpandedLockCourseCode(isExpanded ? null : item.code)
                        }
                        style={[
                          styles.groupLockBtn,
                          {
                            backgroundColor: isLocked ? theme.tealSoftBg : theme.wellBg,
                            borderColor: isLocked ? theme.teal : theme.wellBorder,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.groupLockBtnText,
                            { color: isLocked ? theme.tealText : theme.textSecondary },
                          ]}
                        >
                          {item.lockedSection
                            ? `Nhóm: ${item.lockedSection.group || '-'} (Đã khóa) ${isExpanded ? '▲' : '▾'}`
                            : missingLockedGroup
                              ? `Nhóm khóa cũ không tồn tại · Chọn lại ${isExpanded ? '▲' : '▾'}`
                              : `Nhóm: Tự động (${item.sections.length} nhóm) ${isExpanded ? '▲' : '▾'}`}
                        </Text>
                      </Pressable>
                    ) : null}

                    {isExpanded && item.sections.length > 0 ? (
                      <View style={styles.sectionPickerList}>
                        <Pressable
                          onPress={() => {
                            onSetMandatorySectionLock(item.code, null);
                            setExpandedLockCourseCode(null);
                          }}
                          style={[
                            styles.sectionPickRow,
                            {
                              backgroundColor: !isLocked ? theme.accentSoftBg : theme.wellBg,
                              borderColor: !isLocked ? theme.accent : theme.wellBorder,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.sectionPickTitle,
                              { color: !isLocked ? theme.accentText : theme.textPrimary },
                            ]}
                          >
                            {!isLocked ? '✓ ' : ''}Tự động (máy chọn nhóm tối ưu)
                          </Text>
                        </Pressable>

                        {item.sections.map((sec) => {
                          const token = getSectionLockKey(sec);
                          const selected = item.lockToken
                            ? matchesLockedSection(sec, item.lockToken)
                            : false;
                          const seatLabel =
                            sec.remainingSeats === null
                              ? 'Chưa mở sĩ số'
                              : sec.remainingSeats > 0
                                ? `Còn ${sec.remainingSeats} chỗ`
                                : 'Hết chỗ';
                          const seatColor =
                            sec.remainingSeats === null
                              ? theme.textMuted
                              : sec.remainingSeats > 0
                                ? theme.successText
                                : theme.dangerText;
                          return (
                            <Pressable
                              key={token}
                              onPress={() => {
                                onSetMandatorySectionLock(item.code, token);
                                setExpandedLockCourseCode(null);
                              }}
                              style={[
                                styles.sectionPickRow,
                                {
                                  backgroundColor: selected ? theme.tealSoftBg : theme.wellBg,
                                  borderColor: selected ? theme.teal : theme.wellBorder,
                                },
                              ]}
                            >
                              <View style={styles.rowBetweenWrap}>
                                <Text
                                  style={[
                                    styles.sectionPickTitle,
                                    { color: selected ? theme.tealText : theme.textPrimary },
                                  ]}
                                >
                                  {selected ? '✓ ' : ''}Nhóm {sec.group || '-'}
                                  {sec.practiceGroup ? ` · Tổ ${sec.practiceGroup}` : ''}
                                </Text>
                                <Text style={[styles.searchResMeta, { color: seatColor }]}>
                                  {seatLabel}
                                </Text>
                              </View>
                              {sec.meetings.map((m, mi) => (
                                <Text key={mi} style={[styles.searchResMeta, { color: theme.textMuted }]}>
                                  {formatVietnameseDayLabel(m.dayOfWeek)} · {m.startTime}–{m.endTime}
                                  {m.room ? ` · ${m.room}` : ''}
                                  {m.lecturer ? ` · GV: ${m.lecturer}` : ''}
                                </Text>
                              ))}
                            </Pressable>
                          );
                        })}
                      </View>
                    ) : null}
                  </View>
                );
              })}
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
              const matchedPin = findMatchingPinnedCode(code, preferences.pinnedCourseCodes);
              const pinned = matchedPin !== null;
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
                      pinned ? onRemoveMandatoryCourse(code) : onAddMandatoryCourse(code)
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
        {mandatoryTotalCredits > preferences.maxCredits ||
        (solveReport?.autoRaisedMaxCreditsFrom !== null &&
          solveReport?.autoRaisedMaxCreditsFrom !== undefined) ? (
          <View
            style={[
              styles.autoRaiseNotice,
              { backgroundColor: theme.tealSoftBg, borderColor: theme.tealSoftBorder },
            ]}
          >
            <Text style={[styles.autoRaiseText, { color: theme.tealText }]}>
              {solveReport && solveReport.autoRaisedMaxCreditsFrom !== null
                ? `Đã tự động nâng trần Tối đa từ ${solveReport.autoRaisedMaxCreditsFrom} TC lên ${solveReport.effectiveMaxCredits} TC để chứa đủ môn bắt buộc (${solveReport.mandatoryCredits} TC).`
                : `Tổng tín chỉ bắt buộc (${mandatoryTotalCredits} TC) đang vượt trần ${preferences.maxCredits} TC — máy sẽ tự nâng trần khi xếp lịch.`}
            </Text>
          </View>
        ) : null}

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
            onBlur={commitLecturerInputs}
            onSubmitEditing={commitLecturerInputs}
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
            onBlur={commitLecturerInputs}
            onSubmitEditing={commitLecturerInputs}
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

      {/* Solver Results & Specific Mandatory Diagnostics */}
      {solveReport !== null ? (
        solveReport.recommendations.length === 0 ? (
          <GlassSurface theme={theme} variant="card" radius={20} contentStyle={styles.cardPad}>
            <Text style={[styles.title, { color: theme.dangerText }]}>
              Không tìm được phương án phù hợp
            </Text>
            {solveReport.diagnostics.length > 0 ? (
              <View style={styles.diagList}>
                {solveReport.diagnostics.map((d, di) => (
                  <View
                    key={`${d.kind}-${d.courseCodes.join('-')}-${di}`}
                    style={[
                      styles.diagCard,
                      { backgroundColor: theme.dangerSoftBg, borderColor: theme.dangerSoftBorder },
                    ]}
                  >
                    <Text style={[styles.diagText, { color: theme.dangerText }]}>
                      • {d.message}
                    </Text>
                    {renderDiagnosticActions(d)}
                  </View>
                ))}
              </View>
            ) : (
              <Text style={[styles.hint, { color: theme.textMuted }]}>
                Thử nới lỏng khoảng tín chỉ, tắt "Chỉ lớp còn chỗ", hoặc giảm bớt ô giờ bận cá nhân.
              </Text>
            )}
          </GlassSurface>
        ) : (
          solveReport.recommendations.map((rec, idx) => (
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
                  const matchedPin = findMatchingPinnedCode(
                    s.normalizedCode,
                    preferences.pinnedCourseCodes,
                  );
                  const isMandatory = matchedPin !== null;
                  const isGroupLocked = Boolean(
                    matchedPin && pinnedSectionIdsByCourse[matchedPin],
                  );
                  return (
                    <View key={getSectionLockKey(s)} style={styles.recCourseRow}>
                      <Text style={[styles.secLine, styles.flex, { color: theme.textSecondary }]}>
                        • {s.subjectCode} (Nhóm {s.group || '-'}) — {s.subjectName}
                        {isMandatory
                          ? isGroupLocked
                            ? ` · ★ Khóa nhóm ${s.group || '-'}`
                            : ' · ★ Bắt buộc'
                          : ''}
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
  mandatoryBox: { borderRadius: 16, borderWidth: 1, padding: 11, gap: 9 },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  searchInputInline: { flex: 1, fontSize: 12.5, paddingVertical: 0 },
  searchResultsList: { gap: 6 },
  searchResultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 12,
    borderWidth: 1,
    padding: 9,
  },
  rowGapWrap: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 5 },
  searchResCode: { fontSize: 12, fontWeight: '800' },
  searchResName: { fontSize: 11.5, fontWeight: '500' },
  searchResMeta: { fontSize: 10.5, fontWeight: '600' },
  miniBadge: { borderRadius: 999, borderWidth: 1, paddingHorizontal: 6, paddingVertical: 1.5 },
  miniBadgeText: { fontSize: 9.5, fontWeight: '700' },
  addMandatoryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  addMandatoryBtnText: { fontSize: 11, fontWeight: '800' },
  mandatoryList: { gap: 7 },
  mandatoryCard: { borderRadius: 13, borderWidth: 1, padding: 9, gap: 7 },
  mandatoryCardTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  groupLockBtn: {
    alignSelf: 'flex-start',
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  groupLockBtnText: { fontSize: 10.5, fontWeight: '700' },
  sectionPickerList: { gap: 5, paddingTop: 2 },
  sectionPickRow: { borderRadius: 10, borderWidth: 1, paddingHorizontal: 9, paddingVertical: 7, gap: 2 },
  sectionPickTitle: { fontSize: 11.5, fontWeight: '800' },
  autoRaiseNotice: { borderRadius: 12, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 7 },
  autoRaiseText: { fontSize: 11, fontWeight: '700', lineHeight: 15 },
  diagList: { gap: 8 },
  diagCard: { borderRadius: 12, borderWidth: 1, padding: 10, gap: 7 },
  diagText: { fontSize: 11.5, fontWeight: '600', lineHeight: 16 },
  diagActionBtn: { borderRadius: 999, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 5 },
  diagActionText: { fontSize: 11, fontWeight: '800' },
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
