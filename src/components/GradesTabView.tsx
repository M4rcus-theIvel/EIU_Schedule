import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
import {
  searchCourseCatalog,
  type CatalogCourseOption,
} from '../grades/courseCatalog.ts';
import { buildStyledGradesXlsxBytes } from '../grades/gradeExporter.ts';
import {
  EIU_GRADE_SCALE,
  grade10ToEiuScale,
  letterToEiuScale,
  normalizeTranscript,
  parseGradeNumber,
  sanitizeActiveSimulationInputs,
  simulateWhatIfGpa,
} from '../grades/gradeLogic.ts';
import type {
  CachedGrades,
  EiuLetterGrade,
  GpaSimCustomCourse,
  GpaSimulationState,
  NormalizedTranscriptCourse,
  TranscriptCourseStatus,
  TranscriptRealtimeContext,
} from '../grades/types.ts';
import { getEquivalentCourseCodes } from '../registration/builtInAuditPresets.ts';
import { exportXlsxBytes } from '../registration/fileExport.ts';
import {
  loadGpaSimulationState,
  saveGpaSimulationState,
} from '../storage.ts';
import type { AppTheme } from '../theme.ts';
import { AnimatedSegmentedBar } from './AnimatedSegmentedBar.tsx';
import { CloseIcon, DownloadExcelIcon, GridSearchIcon } from './Icons.tsx';
import { GlassSurface } from './LiquidGlass.tsx';

type GradesSubMode = 'transcript' | 'simulator';
type TranscriptFilter = 'all' | 'studying' | 'waiting' | 'passed' | 'failed' | 'updated';
type SimSectionKey = 'studying' | 'waiting' | 'retake' | 'custom';

export interface GradeFocusTarget {
  courseKey?: string;
  subjectCode?: string;
  nonce: number;
}

interface GradesTabViewProps {
  theme: AppTheme;
  studentId: string;
  studentName: string;
  gradesCache: CachedGrades | null;
  realtimeContext: TranscriptRealtimeContext;
  courseCatalog: CatalogCourseOption[];
  syncing: boolean;
  unreadGradeCourseKeys: ReadonlySet<string>;
  focusTarget: GradeFocusTarget | null;
  onEnsureCatalogLoaded?: () => void;
  onRefresh: () => Promise<void>;
  onMarkCourseRead: (courseKey: string, subjectCode: string) => Promise<void>;
  onOpenPrintedPdf: () => Promise<{ ok: boolean; message?: string }>;
}

const MODE_OPTIONS: ReadonlyArray<{ id: GradesSubMode; label: string }> = [
  { id: 'transcript', label: 'Bảng điểm' },
  { id: 'simulator', label: 'Tính thử GPA' },
];

const CUSTOM_CREDIT_OPTIONS = [1, 2, 3, 4, 5, 6];
const EMPTY_SIM: GpaSimulationState = { overrides: {}, customCourses: [] };

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatSyncedAt(iso: string | undefined): string {
  if (!iso) return 'Chưa đồng bộ';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return 'Chưa đồng bộ';
  return `${pad2(dt.getHours())}:${pad2(dt.getMinutes())} ${pad2(dt.getDate())}/${pad2(dt.getMonth() + 1)}`;
}

function formatNum(val: number | null, decimals = 2): string {
  if (val === null || !Number.isFinite(val)) return '--';
  return val.toFixed(decimals);
}

function formatScoreCompact(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return '—';
  const rounded = Math.round(val * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}

function formatDelta(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return '--';
  if (Math.abs(val) < 0.0001) return '0.00';
  return `${val > 0 ? '+' : ''}${val.toFixed(2)}`;
}

function getStatusBadgeStyle(status: TranscriptCourseStatus, theme: AppTheme) {
  switch (status) {
    case 'passed':
      return {
        bg: theme.successSoftBg,
        border: theme.successSoftBorder,
        text: theme.successText,
        bar: theme.success,
      };
    case 'exempt_pass':
      return {
        bg: theme.tealSoftBg,
        border: theme.tealSoftBorder,
        text: theme.tealText,
        bar: theme.teal,
      };
    case 'failed':
      return {
        bg: theme.dangerSoftBg,
        border: theme.dangerSoftBorder,
        text: theme.dangerText,
        bar: theme.danger,
      };
    case 'studying':
      return {
        bg: theme.accentSoftBg,
        border: theme.accentSoftBorder,
        text: theme.accentText,
        bar: theme.accent,
      };
    case 'withdrawn':
      return {
        bg: theme.wellBg,
        border: theme.wellBorder,
        text: theme.textMuted,
        bar: theme.textMuted,
      };
    case 'waiting':
    default:
      return {
        bg: theme.makeupSoftBg,
        border: theme.makeupSoftBorder,
        text: theme.makeupText,
        bar: theme.makeup,
      };
  }
}

export function GradesTabView({
  theme,
  studentId,
  studentName,
  gradesCache,
  realtimeContext,
  courseCatalog,
  syncing,
  unreadGradeCourseKeys,
  focusTarget,
  onEnsureCatalogLoaded,
  onRefresh,
  onMarkCourseRead,
  onOpenPrintedPdf,
}: GradesTabViewProps) {
  const [subMode, setSubMode] = useState<GradesSubMode>('transcript');
  const [searchText, setSearchText] = useState('');
  const [filter, setFilter] = useState<TranscriptFilter>('all');
  const [expandedSemesters, setExpandedSemesters] = useState<Record<string, boolean>>({});
  const [expandedCourses, setExpandedCourses] = useState<Record<string, boolean>>({});
  const [exporting, setExporting] = useState(false);
  const [openingPdf, setOpeningPdf] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // What-If GPA simulation state (persisted per studentId)
  const [simState, setSimState] = useState<GpaSimulationState>(EMPTY_SIM);
  const [simLoaded, setSimLoaded] = useState(false);
  const [expandedSimSections, setExpandedSimSections] = useState<Record<SimSectionKey, boolean>>({
    studying: false,
    waiting: false,
    retake: false,
    custom: false,
  });
  const [retakeSearch, setRetakeSearch] = useState('');
  const [pendingScoreDrafts, setPendingScoreDrafts] = useState<Record<string, string>>({});
  const [catalogSearchQuery, setCatalogSearchQuery] = useState('');
  const [selectedCatalogCourse, setSelectedCatalogCourse] = useState<CatalogCourseOption | null>(null);
  const [manualCustomMode, setManualCustomMode] = useState(false);
  const [customDraftName, setCustomDraftName] = useState('');
  const [customDraftCredits, setCustomDraftCredits] = useState(4);
  const [customDraftLetter, setCustomDraftLetter] = useState<EiuLetterGrade>('A-');
  const [customDraftScore10, setCustomDraftScore10] = useState('');

  useEffect(() => {
    let active = true;
    setSimLoaded(false);
    (async () => {
      const loaded = await loadGpaSimulationState(studentId);
      if (!active) return;
      setSimState(loaded);
      setSimLoaded(true);
    })();
    return () => {
      active = false;
    };
  }, [studentId]);

  const persistSim = useCallback(
    (updater: (prev: GpaSimulationState) => GpaSimulationState) => {
      setSimState((prev) => {
        const next = updater(prev);
        if (simLoaded) {
          void saveGpaSimulationState(studentId, next);
        }
        return next;
      });
    },
    [simLoaded, studentId],
  );

  const transcript = useMemo(
    () =>
      normalizeTranscript(
        gradesCache?.data ?? null,
        gradesCache?.earlyGrades ?? null,
        realtimeContext,
      ),
    [gradesCache, realtimeContext],
  );

  const latestClassification = useMemo(
    () => transcript.semesters.find((s) => Boolean(s.termClassification))?.termClassification ?? '',
    [transcript.semesters],
  );

  const handleOpenPdfPress = async () => {
    if (openingPdf) return;
    setOpeningPdf(true);
    setFeedback(null);
    try {
      const res = await onOpenPrintedPdf();
      if (res.message) {
        setFeedback({ kind: res.ok ? 'ok' : 'err', text: res.message });
      }
    } finally {
      setOpeningPdf(false);
    }
  };

  // Ensure newest semester opens by default
  useEffect(() => {
    if (transcript.semesters.length === 0) return;
    const newestCode = transcript.semesters[0].semesterCode;
    setExpandedSemesters((prev) => {
      if (Object.keys(prev).length > 0) return prev;
      return { [newestCode]: true };
    });
  }, [transcript.semesters]);

  const simResult = useMemo(
    () => simulateWhatIfGpa(transcript, simState),
    [transcript, simState],
  );

  const allCourses = useMemo(
    () => transcript.semesters.flatMap((sem) => sem.courses),
    [transcript.semesters],
  );

  // Jump cleanly to a specific course when tapped from Bell ChangeHistoryModal
  useEffect(() => {
    if (!focusTarget) return;
    const target =
      (focusTarget.courseKey
        ? allCourses.find((c) => c.courseKey === focusTarget.courseKey)
        : undefined) ??
      (focusTarget.subjectCode
        ? allCourses.find((c) => c.code === focusTarget.subjectCode)
        : undefined);

    setSubMode('transcript');
    setSearchText('');
    setFilter('all');
    if (target) {
      setExpandedSemesters((prev) => ({ ...prev, [target.semesterCode]: true }));
      setExpandedCourses((prev) => ({ ...prev, [target.courseKey]: true }));
      if (unreadGradeCourseKeys.has(target.courseKey)) {
        void onMarkCourseRead(target.courseKey, target.code);
      }
    }
    // Only trigger on a new focusTarget nonce so later unread set updates don't snap filters
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusTarget?.nonce]);

  const unreadCountInView = useMemo(
    () => allCourses.filter((c) => unreadGradeCourseKeys.has(c.courseKey)).length,
    [allCourses, unreadGradeCourseKeys],
  );

  const filteredSemesters = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return transcript.semesters
      .map((sem) => {
        const courses = sem.courses.filter((c) => {
          if (q) {
            const hit =
              c.code.toLowerCase().includes(q) ||
              c.name.toLowerCase().includes(q) ||
              sem.semesterName.toLowerCase().includes(q);
            if (!hit) return false;
          }
          if (filter === 'studying') return c.status === 'studying';
          if (filter === 'waiting') return c.status === 'waiting';
          if (filter === 'passed') return c.status === 'passed' || c.status === 'exempt_pass';
          if (filter === 'failed') return c.status === 'failed';
          if (filter === 'updated') return unreadGradeCourseKeys.has(c.courseKey);
          return true;
        });
        return { ...sem, filteredCourses: courses };
      })
      .filter((sem) => sem.filteredCourses.length > 0);
  }, [filter, searchText, transcript.semesters, unreadGradeCourseKeys]);

  const studyingCoursesForSim = useMemo(
    () =>
      allCourses.filter(
        (c) =>
          c.status === 'studying' &&
          !c.excludeFromGpa &&
          c.credits > 0 &&
          c.letterGrade.toUpperCase() !== 'W' &&
          c.letterGrade.toUpperCase() !== 'P' &&
          c.letterGrade.toUpperCase() !== 'NP',
      ),
    [allCourses],
  );

  const waitingCoursesForSim = useMemo(
    () =>
      allCourses.filter(
        (c) =>
          c.status === 'waiting' &&
          !c.excludeFromGpa &&
          c.credits > 0 &&
          c.letterGrade.toUpperCase() !== 'W' &&
          c.letterGrade.toUpperCase() !== 'P' &&
          c.letterGrade.toUpperCase() !== 'NP',
      ),
    [allCourses],
  );

  const activePendingEquivSet = useMemo(() => {
    const set = new Set<string>();
    for (const c of [...studyingCoursesForSim, ...waitingCoursesForSim]) {
      for (const eq of getEquivalentCourseCodes(c.code)) set.add(eq);
      if (c.altCode) {
        for (const eq of getEquivalentCourseCodes(c.altCode)) set.add(eq);
      }
    }
    return set;
  }, [studyingCoursesForSim, waitingCoursesForSim]);

  // Deduplicate graded courses (excluding active studying/waiting equivalent courses)
  const retakeCandidates = useMemo(() => {
    const q = retakeSearch.trim().toLowerCase();
    const byCode = new Map<string, NormalizedTranscriptCourse>();
    for (const c of allCourses) {
      if (c.excludeFromGpa || c.credits <= 0) continue;
      if (c.status !== 'failed' && c.status !== 'passed') continue;
      const upper = c.letterGrade.trim().toUpperCase();
      if (upper === 'P' || upper === 'NP' || upper === 'W' || upper === 'I' || upper === 'IP') {
        continue;
      }
      if (getEquivalentCourseCodes(c.code).some((eq) => activePendingEquivSet.has(eq))) {
        continue;
      }
      const prev = byCode.get(c.code);
      if (!prev) {
        byCode.set(c.code, c);
      } else if (c.status === 'passed' && prev.status !== 'passed') {
        byCode.set(c.code, c);
      } else if (c.status === 'passed' && prev.status === 'passed') {
        if ((c.grade4 ?? -1) >= (prev.grade4 ?? -1)) byCode.set(c.code, c);
      }
    }

    const list = [...byCode.values()].filter((c) => {
      if (!q) return true;
      return c.code.toLowerCase().includes(q) || c.name.toLowerCase().includes(q);
    });

    list.sort((a, b) => {
      if (a.status === 'failed' && b.status !== 'failed') return -1;
      if (a.status !== 'failed' && b.status === 'failed') return 1;
      const ga = a.grade4 ?? 0;
      const gb = b.grade4 ?? 0;
      if (ga !== gb) return ga - gb;
      return a.code.localeCompare(b.code);
    });

    return list;
  }, [allCourses, activePendingEquivSet, retakeSearch]);

  const sanitizedSim = useMemo(
    () => sanitizeActiveSimulationInputs(transcript, simState),
    [transcript, simState],
  );

  const simBadgeCounts = useMemo(() => {
    const studyingKeys = new Set(studyingCoursesForSim.map((c) => c.courseKey));
    const waitingKeys = new Set(waitingCoursesForSim.map((c) => c.courseKey));
    let studying = 0;
    let waiting = 0;
    let retake = 0;
    for (const ov of sanitizedSim.overrides) {
      if (studyingKeys.has(ov.targetKey)) studying += 1;
      else if (waitingKeys.has(ov.targetKey)) waiting += 1;
      else if (ov.mode === 'retake') retake += 1;
    }
    return {
      studying,
      waiting,
      retake,
      custom: sanitizedSim.customCourses.length,
    };
  }, [studyingCoursesForSim, waitingCoursesForSim, sanitizedSim]);

  const catalogMatches = useMemo(
    () => searchCourseCatalog(courseCatalog, catalogSearchQuery, 12),
    [courseCatalog, catalogSearchQuery],
  );

  const handleExportExcel = async () => {
    if (exporting || transcript.totalCourseCount === 0) return;
    setExporting(true);
    setFeedback(null);
    try {
      const bytes = buildStyledGradesXlsxBytes({
        transcript,
        studentId,
        studentName,
        simulation: simResult.activeSimCount > 0 ? { state: simState, result: simResult } : null,
      });
      const filename = `EIU_BangDiem_${studentId}.xlsx`;
      const result = await exportXlsxBytes(
        bytes,
        filename,
        'Lưu hoặc chia sẻ Bảng điểm Excel',
      );
      setFeedback({
        kind: 'ok',
        text:
          result.method === 'web_download'
            ? `Đã tải xuống ${result.filename}${simResult.activeSimCount > 0 ? ' (kèm sheet Giả lập GPA)' : ''}.`
            : `Đã xuất ${result.filename} sẵn sàng lưu/chia sẻ.`,
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Xuất file Excel bảng điểm thất bại.',
      });
    } finally {
      setExporting(false);
    }
  };

  const handleToggleCourseExpand = (course: NormalizedTranscriptCourse) => {
    setExpandedCourses((prev) => ({
      ...prev,
      [course.courseKey]: !prev[course.courseKey],
    }));
    if (unreadGradeCourseKeys.has(course.courseKey)) {
      void onMarkCourseRead(course.courseKey, course.code);
    }
  };

  const handleSetOverrideLetter = (
    course: NormalizedTranscriptCourse,
    mode: 'pending' | 'retake',
    letter: EiuLetterGrade,
  ) => {
    const existing = simState.overrides[course.courseKey];
    if (existing && existing.letterGrade === letter) {
      persistSim((prev) => {
        const nextOverrides = { ...prev.overrides };
        delete nextOverrides[course.courseKey];
        return { ...prev, overrides: nextOverrides };
      });
      setPendingScoreDrafts((prev) => {
        const copy = { ...prev };
        delete copy[course.courseKey];
        return copy;
      });
      return;
    }
    const mapped = letterToEiuScale(letter);
    persistSim((prev) => ({
      ...prev,
      overrides: {
        ...prev.overrides,
        [course.courseKey]: {
          targetKey: course.courseKey,
          courseCode: course.code,
          courseName: course.name,
          credits: course.credits,
          mode,
          letterGrade: mapped.letter,
          grade10: mapped.grade10,
          grade4: mapped.grade4,
        },
      },
    }));
    setPendingScoreDrafts((prev) => ({ ...prev, [course.courseKey]: '' }));
  };

  const handleApplyNumericOverride = (
    course: NormalizedTranscriptCourse,
    mode: 'pending' | 'retake',
    rawText: string,
  ) => {
    setPendingScoreDrafts((prev) => ({ ...prev, [course.courseKey]: rawText }));
    const trimmed = rawText.trim();
    if (!trimmed) return;
    const parsed = parseGradeNumber(trimmed);
    if (parsed === null || parsed < 0 || parsed > 100) return;
    const mapped = grade10ToEiuScale(parsed);
    persistSim((prev) => ({
      ...prev,
      overrides: {
        ...prev.overrides,
        [course.courseKey]: {
          targetKey: course.courseKey,
          courseCode: course.code,
          courseName: course.name,
          credits: course.credits,
          mode,
          letterGrade: mapped.letter,
          grade10: mapped.grade10,
          grade4: mapped.grade4,
        },
      },
    }));
  };

  const handleAddCustomCourse = () => {
    const scoreParsed = customDraftScore10.trim() ? parseGradeNumber(customDraftScore10) : null;
    const mapped =
      scoreParsed !== null && scoreParsed >= 0 && scoreParsed <= 100
        ? grade10ToEiuScale(scoreParsed)
        : letterToEiuScale(customDraftLetter);

    const isCatalogPick = !manualCustomMode && selectedCatalogCourse !== null;
    const newItem: GpaSimCustomCourse = {
      id: `sim-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      ...(isCatalogPick ? { courseCode: selectedCatalogCourse.code } : {}),
      name: isCatalogPick
        ? `${selectedCatalogCourse.code} · ${selectedCatalogCourse.name}`
        : customDraftName.trim() ||
          catalogSearchQuery.trim() ||
          `Môn dự kiến ${simState.customCourses.length + 1}`,
      credits: isCatalogPick ? selectedCatalogCourse.credits : customDraftCredits,
      letterGrade: mapped.letter,
      grade10: mapped.grade10,
      grade4: mapped.grade4,
    };
    persistSim((prev) => ({
      ...prev,
      customCourses: [
        ...prev.customCourses.filter(
          (x) => !isCatalogPick || x.courseCode !== selectedCatalogCourse.code,
        ),
        newItem,
      ],
    }));
    setSelectedCatalogCourse(null);
    setCatalogSearchQuery('');
    setCustomDraftName('');
    setCustomDraftScore10('');
  };

  const toggleSimSection = (key: SimSectionKey) => {
    setExpandedSimSections((prev) => {
      const nextOpen = !prev[key];
      if (nextOpen && key === 'custom') {
        onEnsureCatalogLoaded?.();
      }
      return { ...prev, [key]: nextOpen };
    });
  };

  const handleResetSimulation = () => {
    persistSim(() => EMPTY_SIM);
    setPendingScoreDrafts({});
    setSelectedCatalogCourse(null);
    setFeedback({ kind: 'ok', text: 'Đã đặt lại toàn bộ dữ liệu tính thử GPA.' });
  };

  const handleJumpToImproveCourse = (course: NormalizedTranscriptCourse) => {
    setSubMode('simulator');
    setRetakeSearch(course.code);
    setExpandedSimSections((prev) => ({ ...prev, retake: true }));
  };

  const ignoredSet = useMemo(
    () => new Set(simResult.ignoredLowerImprovementCodes),
    [simResult.ignoredLowerImprovementCodes],
  );

  const isFilteringActive = searchText.trim().length > 0 || filter !== 'all';

  return (
    <ScrollView
      style={styles.flex}
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        <RefreshControl
          refreshing={syncing}
          onRefresh={() => void onRefresh()}
          tintColor={theme.accent}
          colors={[theme.accentStrong]}
        />
      }
    >
      <AnimatedSegmentedBar<GradesSubMode>
        options={MODE_OPTIONS}
        value={subMode}
        onChange={setSubMode}
        theme={theme}
        variant="seg"
        radius={20}
        itemHeight={36}
        pad={4}
        textSize={13}
      />

      {feedback ? (
        <View
          style={[
            styles.feedbackBox,
            {
              backgroundColor: feedback.kind === 'ok' ? theme.successSoftBg : theme.dangerSoftBg,
              borderColor:
                feedback.kind === 'ok' ? theme.successSoftBorder : theme.dangerSoftBorder,
            },
          ]}
        >
          <Text
            style={[
              styles.feedbackText,
              { color: feedback.kind === 'ok' ? theme.successText : theme.dangerText },
            ]}
          >
            {feedback.text}
          </Text>
          <Pressable onPress={() => setFeedback(null)} hitSlop={8}>
            <CloseIcon
              size={13}
              color={feedback.kind === 'ok' ? theme.successText : theme.dangerText}
            />
          </Pressable>
        </View>
      ) : null}

      {transcript.totalCourseCount === 0 ? (
        <GlassSurface theme={theme} variant="card" radius={24} contentStyle={styles.emptyCard}>
          <Text style={[styles.emptyTitle, { color: theme.textPrimary }]}>
            {syncing
              ? 'Đang tải bảng điểm từ cổng AAO...'
              : gradesCache
                ? 'Chưa có môn học tính tín chỉ trên bảng điểm'
                : 'Chưa có dữ liệu bảng điểm'}
          </Text>
          <Text style={[styles.emptySub, { color: theme.textMuted }]}>
            {gradesCache
              ? `Đã đồng bộ lúc ${formatSyncedAt(gradesCache.lastSyncedAt)} — các học phần sinh hoạt / điều kiện 0 TC được ẩn tự động.`
              : 'Kéo xuống để đồng bộ điểm trực tiếp từ aao.eiu.edu.vn. Khi đã tải xong, bảng điểm sẽ tự động lưu offline trên máy.'}
          </Text>
          {!syncing ? (
            <Pressable
              onPress={() => void onRefresh()}
              style={[
                styles.primaryMiniBtn,
                { backgroundColor: theme.accentSoftBg, borderColor: theme.accentSoftBorder },
              ]}
            >
              <Text style={[styles.primaryMiniBtnText, { color: theme.accentText }]}>
                Tải bảng điểm ngay
              </Text>
            </Pressable>
          ) : (
            <ActivityIndicator size="small" color={theme.accent} />
          )}
        </GlassSurface>
      ) : subMode === 'transcript' ? (
        <>
          {/* Cumulative KPI & Export Excel Card */}
          <GlassSurface theme={theme} variant="card" radius={22} contentStyle={styles.cardPad}>
            <View style={styles.kpiRow}>
              <View style={[styles.kpiBox, { backgroundColor: theme.wellBg, borderColor: theme.wellBorder }]}>
                <Text style={[styles.kpiLabel, { color: theme.textMuted }]}>GPA Hệ 4.0</Text>
                <Text style={[styles.kpiValue, { color: theme.accent }]}>
                  {formatNum(transcript.cumulativeGpa4)}
                </Text>
              </View>
              <View style={[styles.kpiBox, { backgroundColor: theme.wellBg, borderColor: theme.wellBorder }]}>
                <Text style={[styles.kpiLabel, { color: theme.textMuted }]}>
                  {transcript.cumulativeGpa10 !== null
                    ? `GPA Hệ ${transcript.scale10Factor}`
                    : latestClassification
                      ? 'Xếp loại HK'
                      : 'Môn đã đạt'}
                </Text>
                <Text style={[styles.kpiValue, { color: theme.teal }]} numberOfLines={1}>
                  {transcript.cumulativeGpa10 !== null
                    ? formatNum(transcript.cumulativeGpa10)
                    : latestClassification || String(transcript.passedCount)}
                </Text>
              </View>
              <View style={[styles.kpiBox, { backgroundColor: theme.wellBg, borderColor: theme.wellBorder }]}>
                <Text style={[styles.kpiLabel, { color: theme.textMuted }]}>TC đạt</Text>
                <Text style={[styles.kpiValue, { color: theme.textPrimary }]}>
                  {transcript.totalEarnedCredits}
                </Text>
              </View>
            </View>

            <Text style={[styles.summarySub, { color: theme.textMuted }]}>
              {transcript.passedCount} đạt · {transcript.studyingCount} đang học · {transcript.waitingCount} đợi điểm · {transcript.failedCount} học lại · Cập nhật {formatSyncedAt(gradesCache?.lastSyncedAt)}
            </Text>

            <View style={styles.actionBtnRow}>
              <Pressable
                onPress={() => void handleExportExcel()}
                disabled={exporting}
                style={[
                  styles.exportBtn,
                  styles.flex,
                  { backgroundColor: theme.successSoftBg, borderColor: theme.successSoftBorder },
                ]}
              >
                {exporting ? (
                  <ActivityIndicator size="small" color={theme.success} />
                ) : (
                  <DownloadExcelIcon size={14} color={theme.success} />
                )}
                <Text style={[styles.exportBtnText, { color: theme.successText }]} numberOfLines={1}>
                  {exporting
                    ? 'Đang tạo...'
                    : simResult.activeSimCount > 0
                      ? 'Xuất Excel (+giả lập)'
                      : 'Xuất Excel (.xlsx)'}
                </Text>
              </Pressable>

              <Pressable
                onPress={() => void handleOpenPdfPress()}
                disabled={openingPdf}
                style={[
                  styles.pdfBtn,
                  styles.flex,
                  { backgroundColor: theme.accentSoftBg, borderColor: theme.accentSoftBorder },
                ]}
              >
                {openingPdf ? (
                  <ActivityIndicator size="small" color={theme.accent} />
                ) : null}
                <Text style={[styles.pdfBtnText, { color: theme.accentText }]} numberOfLines={1}>
                  {openingPdf ? 'Đang tải PDF...' : 'Xem / Tải PDF bản In'}
                </Text>
              </Pressable>
            </View>
          </GlassSurface>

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
                placeholder="Tìm mã môn, tên môn, học kỳ..."
                placeholderTextColor={theme.textMuted}
                autoCorrect={false}
              />
              {searchText ? (
                <Pressable onPress={() => setSearchText('')} hitSlop={8}>
                  <CloseIcon size={13} color={theme.textMuted} />
                </Pressable>
              ) : null}
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipRow}
            >
              {(
                [
                  { id: 'all', label: 'Tất cả' },
                  ...(transcript.studyingCount > 0
                    ? [{ id: 'studying' as const, label: `Đang học (${transcript.studyingCount})` }]
                    : []),
                  { id: 'waiting', label: `Đợi điểm (${transcript.waitingCount})` },
                  { id: 'passed', label: `Đã đạt (${transcript.passedCount})` },
                  { id: 'failed', label: `Học lại (${transcript.failedCount})` },
                  ...(unreadCountInView > 0
                    ? [{ id: 'updated' as const, label: `Mới cập nhật (${unreadCountInView})` }]
                    : []),
                ] as ReadonlyArray<{ id: TranscriptFilter; label: string }>
              ).map((chip) => {
                const active = filter === chip.id;
                return (
                  <Pressable
                    key={chip.id}
                    onPress={() => setFilter(chip.id)}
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
            </ScrollView>
          </GlassSurface>

          {/* Semester Accordion List */}
          {filteredSemesters.length === 0 ? (
            <GlassSurface theme={theme} variant="well" radius={20} shadow={false} contentStyle={styles.emptyFilter}>
              <Text style={[styles.emptySub, { color: theme.textMuted }]}>
                Không có môn học nào khớp bộ lọc hiện tại.
              </Text>
            </GlassSurface>
          ) : (
            filteredSemesters.map((sem) => {
              const isOpen = isFilteringActive || Boolean(expandedSemesters[sem.semesterCode]);
              const unreadInSem = sem.filteredCourses.filter((c) =>
                unreadGradeCourseKeys.has(c.courseKey),
              ).length;

              return (
                <GlassSurface
                  key={sem.semesterCode}
                  theme={theme}
                  variant="card"
                  radius={22}
                  contentStyle={styles.semCardPad}
                >
                  <Pressable
                    onPress={() =>
                      setExpandedSemesters((prev) => ({
                        ...prev,
                        [sem.semesterCode]: !prev[sem.semesterCode],
                      }))
                    }
                    style={styles.semHeader}
                  >
                    <View style={styles.flex}>
                      <View style={styles.semTitleRow}>
                        <Text style={[styles.semTitle, { color: theme.textPrimary }]} numberOfLines={1}>
                          {sem.semesterName}
                        </Text>
                        {unreadInSem > 0 ? (
                          <View
                            style={[
                              styles.newBadge,
                              { backgroundColor: theme.accentSoftBg, borderColor: theme.accentSoftBorder },
                            ]}
                          >
                            <Text style={[styles.newBadgeText, { color: theme.accentText }]}>
                              {unreadInSem} mới
                            </Text>
                          </View>
                        ) : null}
                      </View>
                      <Text style={[styles.semMeta, { color: theme.textMuted }]}>
                        {sem.termGpa4 !== null ? `GPA HK ${sem.termGpa4.toFixed(2)}` : 'Chưa chốt GPA HK'}
                        {sem.termGpa10 !== null ? ` · Hệ ${transcript.scale10Factor}: ${sem.termGpa10.toFixed(2)}` : ''}
                        {sem.termEarnedCredits !== null ? ` · Đạt ${sem.termEarnedCredits} TC` : ''}
                        {sem.cumGpa4 !== null ? ` · TL ${sem.cumGpa4.toFixed(2)}` : ''}
                        {sem.termClassification ? ` · ${sem.termClassification}` : ''}
                      </Text>
                    </View>
                    <Text style={[styles.semChevron, { color: theme.textSecondary }]}>
                      {isOpen ? '▾' : '▸'}
                    </Text>
                  </Pressable>

                  {isOpen && sem.hiddenGradeHint ? (
                    <Pressable
                      onPress={() => void handleOpenPdfPress()}
                      style={[
                        styles.hiddenHintBox,
                        {
                          backgroundColor: theme.makeupSoftBg,
                          borderColor: theme.makeupSoftBorder,
                        },
                      ]}
                    >
                      <Text style={[styles.hiddenHintText, { color: theme.makeupText }]}>
                        {sem.hiddenGradeHint.message}
                      </Text>
                      <Text style={[styles.hiddenHintCta, { color: theme.accentText }]}>
                        Mở PDF bản In →
                      </Text>
                    </Pressable>
                  ) : null}

                  {isOpen ? (
                    <View style={styles.courseList}>
                      {sem.filteredCourses.map((course) => {
                        const badge = getStatusBadgeStyle(course.status, theme);
                        const isUnread = unreadGradeCourseKeys.has(course.courseKey);
                        const isExpanded = Boolean(expandedCourses[course.courseKey]);
                        const canImprove =
                          !course.excludeFromGpa &&
                          (course.status === 'failed' ||
                            (course.status === 'passed' && (course.grade4 ?? 4) < 3.5));

                        return (
                          <Pressable
                            key={course.courseKey}
                            onPress={() => handleToggleCourseExpand(course)}
                            style={[
                              styles.courseRow,
                              {
                                backgroundColor: theme.wellBg,
                                borderColor: isUnread ? theme.accent : theme.wellBorder,
                              },
                            ]}
                          >
                            <View style={[styles.courseAccentBar, { backgroundColor: badge.bar }]} />
                            <View style={styles.courseContent}>
                              <View style={styles.courseTopLine}>
                                <View style={styles.courseTitleBlock}>
                                  <View style={styles.codeBadgeRow}>
                                    <Text style={[styles.courseCode, { color: theme.accent }]}>
                                      {course.code}
                                    </Text>
                                    {course.group ? (
                                      <Text style={[styles.courseGroup, { color: theme.textMuted }]}>
                                        Nhóm {course.group}
                                      </Text>
                                    ) : null}
                                    <Text style={[styles.courseCredits, { color: theme.textMuted }]}>
                                      {course.credits > 0
                                        ? `· ${formatScoreCompact(course.credits)} TC`
                                        : '· Chưa rõ TC'}
                                    </Text>
                                    {isUnread ? (
                                      <View
                                        style={[
                                          styles.newBadge,
                                          {
                                            backgroundColor: theme.accentStrong,
                                            borderColor: theme.accentStrong,
                                          },
                                        ]}
                                      >
                                        <Text style={styles.newBadgeSolidText}>Mới</Text>
                                      </View>
                                    ) : null}
                                  </View>
                                  <Text
                                    style={[styles.courseName, { color: theme.textPrimary }]}
                                    numberOfLines={isExpanded ? 3 : 2}
                                  >
                                    {course.name}
                                  </Text>
                                </View>

                                <View style={styles.scoreCol}>
                                  {course.grade10 !== null ? (
                                    <>
                                      <Text style={[styles.scorePrimary, { color: theme.textPrimary }]}>
                                        {formatScoreCompact(course.grade10)}
                                      </Text>
                                      <Text style={[styles.scoreSecondary, { color: theme.textSecondary }]}>
                                        {course.letterGrade || '—'}
                                        {course.grade4 !== null ? ` · ${course.grade4.toFixed(1)}` : ''}
                                      </Text>
                                    </>
                                  ) : (
                                    <>
                                      <Text
                                        style={[
                                          styles.scorePrimary,
                                          {
                                            color:
                                              course.gradeSource === 'printed_pdf'
                                                ? theme.accent
                                                : theme.textPrimary,
                                          },
                                        ]}
                                      >
                                        {course.letterGrade ||
                                          (course.grade4 !== null ? course.grade4.toFixed(1) : '—')}
                                      </Text>
                                      <Text style={[styles.scoreSecondary, { color: theme.textSecondary }]}>
                                        {course.grade4 !== null
                                          ? `Hệ 4: ${course.grade4.toFixed(1)}`
                                          : '—'}
                                      </Text>
                                    </>
                                  )}
                                </View>
                              </View>

                              <View style={styles.courseFooterRow}>
                                <View style={styles.footerBadgeWrap}>
                                  <View
                                    style={[
                                      styles.statusPill,
                                      { backgroundColor: badge.bg, borderColor: badge.border },
                                    ]}
                                  >
                                    <Text style={[styles.statusPillText, { color: badge.text }]}>
                                      {course.gradeSource === 'printed_pdf'
                                        ? course.status === 'failed'
                                          ? 'Học lại'
                                          : 'Đạt'
                                        : course.statusLabel}
                                    </Text>
                                  </View>
                                  {course.gradeSource === 'printed_pdf' ? (
                                    <View
                                      style={[
                                        styles.statusPill,
                                        {
                                          backgroundColor: theme.tealSoftBg,
                                          borderColor: theme.tealSoftBorder,
                                        },
                                      ]}
                                    >
                                      <Text style={[styles.statusPillText, { color: theme.tealText }]}>
                                        Điểm sớm · Bản In
                                      </Text>
                                    </View>
                                  ) : null}
                                  {course.examBadgeText ? (
                                    <View
                                      style={[
                                        styles.statusPill,
                                        {
                                          backgroundColor: theme.wellBg,
                                          borderColor: theme.wellBorder,
                                        },
                                      ]}
                                    >
                                      <Text style={[styles.statusPillText, { color: theme.textSecondary }]}>
                                        {course.examBadgeText}
                                      </Text>
                                    </View>
                                  ) : null}
                                </View>
                                <Text style={[styles.expandHint, { color: theme.textMuted }]}>
                                  {isExpanded ? 'Thu gọn ▴' : 'Chi tiết ▾'}
                                </Text>
                              </View>

                              {isExpanded ? (
                                <View
                                  style={[
                                    styles.detailWell,
                                    {
                                      borderTopColor: theme.wellBorder,
                                    },
                                  ]}
                                >
                                  {course.isSynthesizedFromTimetable ? (
                                    <Text style={[styles.noteLine, { color: theme.accentText }]}>
                                      Tự động ghép từ Thời khóa biểu / Lịch thi học kỳ hiện tại (bảng điểm AAO chưa tạo dòng).
                                    </Text>
                                  ) : null}
                                  {course.examBadgeText ? (
                                    <Text style={[styles.noteLine, { color: theme.textSecondary }]}>
                                      Lịch thi: {course.examBadgeText}
                                    </Text>
                                  ) : null}
                                  {course.gradeSource === 'printed_pdf' ? (
                                    <Text style={[styles.noteLine, { color: theme.tealText }]}>
                                      Điểm được trích xuất sớm từ file In bảng điểm AAO trước khi cổng trường mở khóa chi tiết điểm thành phần.
                                    </Text>
                                  ) : null}
                                  {course.components.length > 0 ? (
                                    <View style={styles.compList}>
                                      {course.components.map((comp) => (
                                        <View key={comp.key} style={styles.compRow}>
                                          <Text style={[styles.compLabel, { color: theme.textSecondary }]}>
                                            {comp.label}
                                            {comp.weightPct !== null ? ` (${formatScoreCompact(comp.weightPct)}%)` : ''}
                                          </Text>
                                          <Text style={[styles.compValue, { color: theme.textPrimary }]}>
                                            {comp.rawText}
                                          </Text>
                                        </View>
                                      ))}
                                    </View>
                                  ) : (
                                    <Text style={[styles.compEmpty, { color: theme.textMuted }]}>
                                      Cổng AAO chưa công bố điểm thành phần chi tiết cho môn này.
                                    </Text>
                                  )}

                                  {course.excludeFromGpa ? (
                                    <Text style={[styles.noteLine, { color: theme.tealText }]}>
                                      Môn không tính vào điểm trung bình tích lũy (GPA).
                                    </Text>
                                  ) : null}
                                  {course.notes ? (
                                    <Text style={[styles.noteLine, { color: theme.textMuted }]}>
                                      Ghi chú: {course.notes}
                                    </Text>
                                  ) : null}

                                  {canImprove ? (
                                    <Pressable
                                      onPress={() => handleJumpToImproveCourse(course)}
                                      style={[
                                        styles.inlineSimBtn,
                                        {
                                          backgroundColor: theme.accentSoftBg,
                                          borderColor: theme.accentSoftBorder,
                                        },
                                      ]}
                                    >
                                      <Text style={[styles.inlineSimBtnText, { color: theme.accentText }]}>
                                        Thử học lại / cải thiện GPA →
                                      </Text>
                                    </Pressable>
                                  ) : null}
                                </View>
                              ) : null}
                            </View>
                          </Pressable>
                        );
                      })}
                    </View>
                  ) : null}
                </GlassSurface>
              );
            })
          )}
        </>
      ) : (
        /* ===== What-If GPA Simulator Mode ===== */
        <>
          <GlassSurface theme={theme} variant="card" radius={22} contentStyle={styles.cardPad}>
            <View style={styles.simHeadRow}>
              <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
                Kết quả Tính thử GPA
              </Text>
              {simResult.activeSimCount > 0 ? (
                <Pressable
                  onPress={handleResetSimulation}
                  style={[
                    styles.miniResetBtn,
                    { backgroundColor: theme.dangerSoftBg, borderColor: theme.dangerSoftBorder },
                  ]}
                >
                  <Text style={[styles.miniResetText, { color: theme.dangerText }]}>
                    Đặt lại ({simResult.activeSimCount})
                  </Text>
                </Pressable>
              ) : null}
            </View>

            <View style={styles.kpiRow}>
              <View style={[styles.kpiBox, { backgroundColor: theme.wellBg, borderColor: theme.wellBorder }]}>
                <Text style={[styles.kpiLabel, { color: theme.textMuted }]}>GPA 4.0 Dự kiến</Text>
                <Text style={[styles.kpiValue, { color: theme.accent }]}>
                  {formatNum(simResult.actualGpa4)} → {formatNum(simResult.projectedGpa4)}
                </Text>
                <Text
                  style={[
                    styles.deltaText,
                    {
                      color:
                        simResult.deltaGpa4 === null || simResult.deltaGpa4 === 0
                          ? theme.textMuted
                          : simResult.deltaGpa4 > 0
                            ? theme.successText
                            : theme.dangerText,
                    },
                  ]}
                >
                  Δ {formatDelta(simResult.deltaGpa4)}
                </Text>
              </View>
              <View style={[styles.kpiBox, { backgroundColor: theme.wellBg, borderColor: theme.wellBorder }]}>
                <Text style={[styles.kpiLabel, { color: theme.textMuted }]}>
                  Hệ {transcript.scale10Factor}
                </Text>
                <Text style={[styles.kpiValue, { color: theme.teal }]}>
                  {formatNum(simResult.projectedGpa10)}
                </Text>
                <Text style={[styles.deltaText, { color: theme.textMuted }]}>
                  Δ {formatDelta(simResult.deltaGpa10)}
                </Text>
              </View>
              <View style={[styles.kpiBox, { backgroundColor: theme.wellBg, borderColor: theme.wellBorder }]}>
                <Text style={[styles.kpiLabel, { color: theme.textMuted }]}>TC đạt</Text>
                <Text style={[styles.kpiValue, { color: theme.textPrimary }]}>
                  {simResult.projectedEarnedCredits}
                </Text>
                <Text style={[styles.deltaText, { color: theme.textMuted }]}>
                  {simResult.deltaEarnedCredits > 0 ? `+${simResult.deltaEarnedCredits} TC` : '—'}
                </Text>
              </View>
            </View>

            <Text style={[styles.summarySub, { color: theme.textMuted }]}>
              Áp dụng thang điểm chính thức EIU (A = 4.0, A- = 3.7, ..., D- = 0.7, F = 0). Học cải thiện tự giữ điểm cao hơn.
            </Text>

            <Pressable
              onPress={() => void handleExportExcel()}
              disabled={exporting}
              style={[
                styles.exportBtn,
                { backgroundColor: theme.successSoftBg, borderColor: theme.successSoftBorder },
              ]}
            >
              {exporting ? (
                <ActivityIndicator size="small" color={theme.success} />
              ) : (
                <DownloadExcelIcon size={15} color={theme.success} />
              )}
              <Text style={[styles.exportBtnText, { color: theme.successText }]}>
                {exporting ? 'Đang xuất Excel...' : 'Xuất Excel kèm giả lập (.xlsx)'}
              </Text>
            </Pressable>
          </GlassSurface>

          {/* Block 1: Studying Courses This Term (Collapsible Accordion) */}
          <GlassSurface theme={theme} variant="card" radius={22} contentStyle={styles.cardPad}>
            <Pressable
              onPress={() => toggleSimSection('studying')}
              style={styles.accordionHeader}
            >
              <View style={styles.accordionTitleWrap}>
                <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
                  1. Môn đang học kỳ này ({studyingCoursesForSim.length})
                </Text>
                {simBadgeCounts.studying > 0 ? (
                  <View
                    style={[
                      styles.newBadge,
                      { backgroundColor: theme.accentSoftBg, borderColor: theme.accentSoftBorder },
                    ]}
                  >
                    <Text style={[styles.newBadgeText, { color: theme.accentText }]}>
                      Đang giả lập {simBadgeCounts.studying}
                    </Text>
                  </View>
                ) : null}
              </View>
              <Text style={[styles.semChevron, { color: theme.textSecondary }]}>
                {expandedSimSections.studying ? '▾' : '▸'}
              </Text>
            </Pressable>

            {expandedSimSections.studying ? (
              studyingCoursesForSim.length === 0 ? (
                <Text style={[styles.compEmpty, { color: theme.textMuted }]}>
                  Hiện không có môn nào đang học tính GPA trong học kỳ này.
                </Text>
              ) : (
                studyingCoursesForSim.map((course) => {
                  const ov = simState.overrides[course.courseKey];
                  return (
                    <View
                      key={course.courseKey}
                      style={[styles.simCourseBox, { backgroundColor: theme.wellBg, borderColor: theme.wellBorder }]}
                    >
                      <View style={styles.simCourseTop}>
                        <View style={styles.flex}>
                          <Text style={[styles.courseCode, { color: theme.accent }]}>
                            {course.code} · {formatScoreCompact(course.credits)} TC
                          </Text>
                          <Text style={[styles.courseName, { color: theme.textPrimary }]} numberOfLines={2}>
                            {course.name}
                          </Text>
                          {course.examBadgeText ? (
                            <Text style={[styles.noteLine, { color: theme.textMuted }]}>
                              {course.examBadgeText}
                            </Text>
                          ) : null}
                        </View>
                        <TextInput
                          style={[
                            styles.scoreInput,
                            {
                              color: theme.textPrimary,
                              backgroundColor: theme.inputBg,
                              borderColor: theme.inputBorder,
                            },
                          ]}
                          value={pendingScoreDrafts[course.courseKey] ?? (ov ? formatScoreCompact(ov.grade10) : '')}
                          onChangeText={(txt) => handleApplyNumericOverride(course, 'pending', txt)}
                          placeholder="0-10"
                          placeholderTextColor={theme.textMuted}
                          keyboardType="decimal-pad"
                        />
                      </View>
                      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.letterRow}>
                        {EIU_GRADE_SCALE.map((entry) => {
                          const active = ov?.letterGrade === entry.letter;
                          return (
                            <Pressable
                              key={entry.letter}
                              onPress={() => handleSetOverrideLetter(course, 'pending', entry.letter)}
                              style={[
                                styles.letterChip,
                                {
                                  backgroundColor: active ? theme.accentStrong : theme.inputBg,
                                  borderColor: active ? theme.accentStrong : theme.inputBorder,
                                },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.letterChipText,
                                  { color: active ? '#FFFFFF' : theme.textSecondary },
                                ]}
                              >
                                {entry.letter}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </ScrollView>
                    </View>
                  );
                })
              )
            ) : null}
          </GlassSurface>

          {/* Block 2: Waiting-grade Courses (Collapsible Accordion) */}
          <GlassSurface theme={theme} variant="card" radius={22} contentStyle={styles.cardPad}>
            <Pressable
              onPress={() => toggleSimSection('waiting')}
              style={styles.accordionHeader}
            >
              <View style={styles.accordionTitleWrap}>
                <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
                  2. Môn đang đợi điểm ({waitingCoursesForSim.length})
                </Text>
                {simBadgeCounts.waiting > 0 ? (
                  <View
                    style={[
                      styles.newBadge,
                      { backgroundColor: theme.accentSoftBg, borderColor: theme.accentSoftBorder },
                    ]}
                  >
                    <Text style={[styles.newBadgeText, { color: theme.accentText }]}>
                      Đang giả lập {simBadgeCounts.waiting}
                    </Text>
                  </View>
                ) : null}
              </View>
              <Text style={[styles.semChevron, { color: theme.textSecondary }]}>
                {expandedSimSections.waiting ? '▾' : '▸'}
              </Text>
            </Pressable>

            {expandedSimSections.waiting ? (
              waitingCoursesForSim.length === 0 ? (
                <Text style={[styles.compEmpty, { color: theme.textMuted }]}>
                  Hiện không có môn nào đang đợi điểm tính GPA.
                </Text>
              ) : (
                waitingCoursesForSim.map((course) => {
                  const ov = simState.overrides[course.courseKey];
                  return (
                    <View
                      key={course.courseKey}
                      style={[styles.simCourseBox, { backgroundColor: theme.wellBg, borderColor: theme.wellBorder }]}
                    >
                      <View style={styles.simCourseTop}>
                        <View style={styles.flex}>
                          <Text style={[styles.courseCode, { color: theme.accent }]}>
                            {course.code} · {formatScoreCompact(course.credits)} TC
                          </Text>
                          <Text style={[styles.courseName, { color: theme.textPrimary }]} numberOfLines={2}>
                            {course.name}
                          </Text>
                        </View>
                        <TextInput
                          style={[
                            styles.scoreInput,
                            {
                              color: theme.textPrimary,
                              backgroundColor: theme.inputBg,
                              borderColor: theme.inputBorder,
                            },
                          ]}
                          value={pendingScoreDrafts[course.courseKey] ?? (ov ? formatScoreCompact(ov.grade10) : '')}
                          onChangeText={(txt) => handleApplyNumericOverride(course, 'pending', txt)}
                          placeholder="0-10"
                          placeholderTextColor={theme.textMuted}
                          keyboardType="decimal-pad"
                        />
                      </View>
                      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.letterRow}>
                        {EIU_GRADE_SCALE.map((entry) => {
                          const active = ov?.letterGrade === entry.letter;
                          return (
                            <Pressable
                              key={entry.letter}
                              onPress={() => handleSetOverrideLetter(course, 'pending', entry.letter)}
                              style={[
                                styles.letterChip,
                                {
                                  backgroundColor: active ? theme.accentStrong : theme.inputBg,
                                  borderColor: active ? theme.accentStrong : theme.inputBorder,
                                },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.letterChipText,
                                  { color: active ? '#FFFFFF' : theme.textSecondary },
                                ]}
                              >
                                {entry.letter}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </ScrollView>
                    </View>
                  );
                })
              )
            ) : null}
          </GlassSurface>

          {/* Block 3: Retake / Improvement (Collapsible Accordion) */}
          <GlassSurface theme={theme} variant="card" radius={22} contentStyle={styles.cardPad}>
            <Pressable
              onPress={() => toggleSimSection('retake')}
              style={styles.accordionHeader}
            >
              <View style={styles.accordionTitleWrap}>
                <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
                  3. Học lại / Cải thiện môn cũ ({retakeCandidates.length})
                </Text>
                {simBadgeCounts.retake > 0 ? (
                  <View
                    style={[
                      styles.newBadge,
                      { backgroundColor: theme.accentSoftBg, borderColor: theme.accentSoftBorder },
                    ]}
                  >
                    <Text style={[styles.newBadgeText, { color: theme.accentText }]}>
                      Đang giả lập {simBadgeCounts.retake}
                    </Text>
                  </View>
                ) : null}
              </View>
              <Text style={[styles.semChevron, { color: theme.textSecondary }]}>
                {expandedSimSections.retake ? '▾' : '▸'}
              </Text>
            </Pressable>

            {expandedSimSections.retake ? (
              <>
                <View
                  style={[
                    styles.searchRow,
                    { backgroundColor: theme.inputBg, borderColor: theme.inputBorder },
                  ]}
                >
                  <GridSearchIcon size={15} color={theme.textMuted} />
                  <TextInput
                    style={[styles.searchInput, { color: theme.textPrimary }]}
                    value={retakeSearch}
                    onChangeText={setRetakeSearch}
                    placeholder="Tìm môn muốn học lại/cải thiện..."
                    placeholderTextColor={theme.textMuted}
                    autoCorrect={false}
                  />
                  {retakeSearch ? (
                    <Pressable onPress={() => setRetakeSearch('')} hitSlop={8}>
                      <CloseIcon size={13} color={theme.textMuted} />
                    </Pressable>
                  ) : null}
                </View>

                {retakeCandidates.slice(0, retakeSearch.trim() ? 16 : 8).map((course) => {
                  const ov = simState.overrides[course.courseKey];
                  const isIgnored = ignoredSet.has(course.code);
                  return (
                    <View
                      key={course.courseKey}
                      style={[styles.simCourseBox, { backgroundColor: theme.wellBg, borderColor: theme.wellBorder }]}
                    >
                      <View style={styles.simCourseTop}>
                        <View style={styles.flex}>
                          <Text style={[styles.courseCode, { color: course.status === 'failed' ? theme.dangerText : theme.accent }]}>
                            {course.code} · {formatScoreCompact(course.credits)} TC · Hiện tại: {course.letterGrade || formatScoreCompact(course.grade10)}
                          </Text>
                          <Text style={[styles.courseName, { color: theme.textPrimary }]} numberOfLines={2}>
                            {course.name}
                          </Text>
                        </View>
                      </View>
                      {isIgnored ? (
                        <Text style={[styles.noteLine, { color: theme.makeupText }]}>
                          Điểm giả lập không cao hơn điểm cũ — giữ nguyên điểm cao hơn hiện có.
                        </Text>
                      ) : null}
                      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.letterRow}>
                        {EIU_GRADE_SCALE.filter((e) => e.letter !== 'F').map((entry) => {
                          const active = ov?.letterGrade === entry.letter;
                          return (
                            <Pressable
                              key={entry.letter}
                              onPress={() => handleSetOverrideLetter(course, 'retake', entry.letter)}
                              style={[
                                styles.letterChip,
                                {
                                  backgroundColor: active ? theme.accentStrong : theme.inputBg,
                                  borderColor: active ? theme.accentStrong : theme.inputBorder,
                                },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.letterChipText,
                                  { color: active ? '#FFFFFF' : theme.textSecondary },
                                ]}
                              >
                                {entry.letter}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </ScrollView>
                    </View>
                  );
                })}
              </>
            ) : null}
          </GlassSurface>

          {/* Block 4: Searchable Hypothetical Courses (Collapsible Accordion) */}
          <GlassSurface theme={theme} variant="card" radius={22} contentStyle={styles.cardPad}>
            <Pressable
              onPress={() => toggleSimSection('custom')}
              style={styles.accordionHeader}
            >
              <View style={styles.accordionTitleWrap}>
                <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
                  4. Thêm môn dự kiến kỳ tới
                </Text>
                {simBadgeCounts.custom > 0 ? (
                  <View
                    style={[
                      styles.newBadge,
                      { backgroundColor: theme.accentSoftBg, borderColor: theme.accentSoftBorder },
                    ]}
                  >
                    <Text style={[styles.newBadgeText, { color: theme.accentText }]}>
                      {simBadgeCounts.custom} môn
                    </Text>
                  </View>
                ) : null}
              </View>
              <Text style={[styles.semChevron, { color: theme.textSecondary }]}>
                {expandedSimSections.custom ? '▾' : '▸'}
              </Text>
            </Pressable>

            {expandedSimSections.custom ? (
              <>
                {!manualCustomMode ? (
                  <>
                    <View
                      style={[
                        styles.searchRow,
                        { backgroundColor: theme.inputBg, borderColor: theme.inputBorder },
                      ]}
                    >
                      <GridSearchIcon size={15} color={theme.textMuted} />
                      <TextInput
                        style={[styles.searchInput, { color: theme.textPrimary }]}
                        value={catalogSearchQuery}
                        onChangeText={(txt) => {
                          setCatalogSearchQuery(txt);
                          if (
                            selectedCatalogCourse &&
                            txt.trim().toLowerCase() !==
                              `${selectedCatalogCourse.code} · ${selectedCatalogCourse.name}`.toLowerCase()
                          ) {
                            setSelectedCatalogCourse(null);
                          }
                        }}
                        placeholder="Tìm mã hoặc tên môn trong CTĐT EIU..."
                        placeholderTextColor={theme.textMuted}
                        autoCorrect={false}
                      />
                      {catalogSearchQuery ? (
                        <Pressable
                          onPress={() => {
                            setCatalogSearchQuery('');
                            setSelectedCatalogCourse(null);
                          }}
                          hitSlop={8}
                        >
                          <CloseIcon size={13} color={theme.textMuted} />
                        </Pressable>
                      ) : null}
                    </View>

                    {selectedCatalogCourse ? (
                      <View
                        style={[
                          styles.selectedCatalogBox,
                          { backgroundColor: theme.accentSoftBg, borderColor: theme.accentSoftBorder },
                        ]}
                      >
                        <View style={styles.flex}>
                          <Text style={[styles.courseCode, { color: theme.accentText }]}>
                            Đã chọn: {selectedCatalogCourse.code} · {selectedCatalogCourse.credits} TC
                          </Text>
                          <Text style={[styles.courseName, { color: theme.textPrimary }]} numberOfLines={2}>
                            {selectedCatalogCourse.name}
                          </Text>
                        </View>
                        <Pressable
                          onPress={() => {
                            setSelectedCatalogCourse(null);
                            setCatalogSearchQuery('');
                          }}
                          hitSlop={8}
                        >
                          <CloseIcon size={13} color={theme.accentText} />
                        </Pressable>
                      </View>
                    ) : (
                      <View style={styles.catalogList}>
                        {catalogMatches.length === 0 ? (
                          <Text style={[styles.compEmpty, { color: theme.textMuted }]}>
                            Không tìm thấy môn phù hợp trong danh mục.
                          </Text>
                        ) : (
                          catalogMatches.map((opt) => {
                            const statusLabel =
                              opt.studentStatus === 'passed'
                                ? 'Đã học'
                                : opt.studentStatus === 'studying'
                                  ? 'Đang học'
                                  : opt.studentStatus === 'waiting'
                                    ? 'Đợi điểm'
                                    : opt.studentStatus === 'failed'
                                      ? 'Học lại'
                                      : 'Chưa học';
                            return (
                              <Pressable
                                key={opt.code}
                                onPress={() => {
                                  setSelectedCatalogCourse(opt);
                                  setCustomDraftCredits(opt.credits);
                                  setCatalogSearchQuery(`${opt.code} · ${opt.name}`);
                                }}
                                style={[
                                  styles.catalogRow,
                                  { backgroundColor: theme.wellBg, borderColor: theme.wellBorder },
                                ]}
                              >
                                <View style={styles.flex}>
                                  <Text style={[styles.courseCode, { color: theme.accent }]}>
                                    {opt.code} · {opt.credits} TC
                                  </Text>
                                  <Text style={[styles.courseName, { color: theme.textPrimary }]} numberOfLines={1}>
                                    {opt.name}
                                  </Text>
                                </View>
                                <Text style={[styles.statusPillText, { color: theme.textMuted }]}>
                                  {statusLabel}
                                </Text>
                              </Pressable>
                            );
                          })
                        )}
                      </View>
                    )}

                    <View style={styles.customFormRow}>
                      <Text style={[styles.compLabel, { color: theme.textSecondary }]}>
                        Điểm số dự kiến (tùy chọn):
                      </Text>
                      <TextInput
                        style={[
                          styles.scoreInput,
                          { color: theme.textPrimary, backgroundColor: theme.inputBg, borderColor: theme.inputBorder },
                        ]}
                        value={customDraftScore10}
                        onChangeText={setCustomDraftScore10}
                        placeholder="0-10"
                        placeholderTextColor={theme.textMuted}
                        keyboardType="decimal-pad"
                      />
                    </View>

                    <Pressable
                      onPress={() => setManualCustomMode(true)}
                      style={styles.inlineLinkBtn}
                    >
                      <Text style={[styles.noteLine, { color: theme.accent }]}>
                        Môn ngoài danh mục? Tự nhập tên & tín chỉ →
                      </Text>
                    </Pressable>
                  </>
                ) : (
                  <>
                    <View style={styles.customFormRow}>
                      <TextInput
                        style={[
                          styles.searchInputBox,
                          styles.flex,
                          { color: theme.textPrimary, backgroundColor: theme.inputBg, borderColor: theme.inputBorder },
                        ]}
                        value={customDraftName}
                        onChangeText={setCustomDraftName}
                        placeholder="Tên môn (vd: Môn chuyên đề mới)"
                        placeholderTextColor={theme.textMuted}
                      />
                      <TextInput
                        style={[
                          styles.scoreInput,
                          { color: theme.textPrimary, backgroundColor: theme.inputBg, borderColor: theme.inputBorder },
                        ]}
                        value={customDraftScore10}
                        onChangeText={setCustomDraftScore10}
                        placeholder="0-10"
                        placeholderTextColor={theme.textMuted}
                        keyboardType="decimal-pad"
                      />
                    </View>

                    <View style={styles.creditRow}>
                      <Text style={[styles.compLabel, { color: theme.textSecondary }]}>Tín chỉ:</Text>
                      <View style={styles.creditChips}>
                        {CUSTOM_CREDIT_OPTIONS.map((cr) => {
                          const active = customDraftCredits === cr;
                          return (
                            <Pressable
                              key={cr}
                              onPress={() => setCustomDraftCredits(cr)}
                              style={[
                                styles.creditChip,
                                {
                                  backgroundColor: active ? theme.accentSoftBg : theme.wellBg,
                                  borderColor: active ? theme.accent : theme.wellBorder,
                                },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.letterChipText,
                                  { color: active ? theme.accentText : theme.textSecondary },
                                ]}
                              >
                                {cr}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>

                    <Pressable
                      onPress={() => setManualCustomMode(false)}
                      style={styles.inlineLinkBtn}
                    >
                      <Text style={[styles.noteLine, { color: theme.accent }]}>
                        ← Quay lại tìm trong danh mục môn EIU
                      </Text>
                    </Pressable>
                  </>
                )}

                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.letterRow}>
                  {EIU_GRADE_SCALE.map((entry) => {
                    const active = !customDraftScore10.trim() && customDraftLetter === entry.letter;
                    return (
                      <Pressable
                        key={entry.letter}
                        onPress={() => {
                          setCustomDraftLetter(entry.letter);
                          setCustomDraftScore10('');
                        }}
                        style={[
                          styles.letterChip,
                          {
                            backgroundColor: active ? theme.accentStrong : theme.inputBg,
                            borderColor: active ? theme.accentStrong : theme.inputBorder,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.letterChipText,
                            { color: active ? '#FFFFFF' : theme.textSecondary },
                          ]}
                        >
                          {entry.letter}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>

                <Pressable
                  onPress={handleAddCustomCourse}
                  disabled={!manualCustomMode && !selectedCatalogCourse}
                  style={[
                    styles.primaryMiniBtn,
                    {
                      backgroundColor: theme.accentSoftBg,
                      borderColor: theme.accentSoftBorder,
                      opacity: !manualCustomMode && !selectedCatalogCourse ? 0.55 : 1,
                    },
                  ]}
                >
                  <Text style={[styles.primaryMiniBtnText, { color: theme.accentText }]}>
                    + Thêm môn dự kiến
                  </Text>
                </Pressable>

                {simState.customCourses.length > 0 ? (
                  <View style={styles.customList}>
                    {simState.customCourses.map((custom) => (
                      <View
                        key={custom.id}
                        style={[styles.customItem, { backgroundColor: theme.wellBg, borderColor: theme.wellBorder }]}
                      >
                        <View style={styles.flex}>
                          <Text style={[styles.courseName, { color: theme.textPrimary }]} numberOfLines={1}>
                            {custom.name}
                          </Text>
                          <Text style={[styles.semMeta, { color: theme.textMuted }]}>
                            {custom.credits} TC · Dự kiến {custom.letterGrade} ({custom.grade4.toFixed(1)} · {formatScoreCompact(custom.grade10)})
                          </Text>
                        </View>
                        <Pressable
                          onPress={() =>
                            persistSim((prev) => ({
                              ...prev,
                              customCourses: prev.customCourses.filter((x) => x.id !== custom.id),
                            }))
                          }
                          hitSlop={8}
                          accessibilityLabel="Xóa môn dự kiến"
                        >
                          <CloseIcon size={14} color={theme.textMuted} />
                        </Pressable>
                      </View>
                    ))}
                  </View>
                ) : null}
              </>
            ) : null}
          </GlassSurface>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scrollContent: {
    paddingTop: 2,
    paddingBottom: 108,
    gap: 12,
  },
  cardPad: {
    padding: 15,
    gap: 10,
  },
  filterCard: {
    padding: 12,
    gap: 9,
  },
  semCardPad: {
    padding: 14,
    gap: 10,
  },
  emptyCard: {
    padding: 24,
    alignItems: 'center',
    gap: 10,
  },
  emptyFilter: {
    padding: 18,
    alignItems: 'center',
  },
  emptyTitle: {
    fontSize: 15.5,
    fontWeight: '700',
    textAlign: 'center',
  },
  emptySub: {
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
  },
  kpiRow: {
    flexDirection: 'row',
    gap: 8,
  },
  kpiBox: {
    flex: 1,
    borderRadius: 15,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 10,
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
    letterSpacing: -0.3,
    textAlign: 'center',
  },
  deltaText: {
    fontSize: 11,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  summarySub: {
    fontSize: 11.5,
    lineHeight: 16,
    fontVariant: ['tabular-nums'],
  },
  actionBtnRow: {
    flexDirection: 'row',
    gap: 8,
  },
  exportBtn: {
    height: 40,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 10,
  },
  exportBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  pdfBtn: {
    height: 40,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 10,
  },
  pdfBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  hiddenHintBox: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 9,
    gap: 4,
  },
  hiddenHintText: {
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 17,
  },
  hiddenHintCta: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  footerBadgeWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 5,
    flex: 1,
  },
  feedbackBox: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  feedbackText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '600',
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
  searchInputBox: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 11,
    minHeight: 40,
    fontSize: 13.5,
  },
  chipRow: {
    flexDirection: 'row',
    gap: 7,
  },
  filterChip: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: '600',
  },
  semHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  semTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  semTitle: {
    fontSize: 15,
    fontWeight: '700',
    flexShrink: 1,
  },
  semMeta: {
    fontSize: 11.5,
    fontVariant: ['tabular-nums'],
    marginTop: 2,
  },
  semChevron: {
    fontSize: 16,
    fontWeight: '700',
    paddingHorizontal: 4,
  },
  courseList: {
    gap: 8,
  },
  courseRow: {
    borderRadius: 15,
    borderWidth: 1,
    overflow: 'hidden',
    flexDirection: 'row',
  },
  courseAccentBar: {
    width: 3.5,
  },
  courseContent: {
    flex: 1,
    paddingHorizontal: 11,
    paddingVertical: 10,
    gap: 6,
  },
  courseTopLine: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  courseTitleBlock: {
    flex: 1,
    gap: 2,
  },
  codeBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 5,
  },
  courseCode: {
    fontSize: 12,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  courseGroup: {
    fontSize: 11,
    fontWeight: '600',
  },
  courseCredits: {
    fontSize: 11,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  courseName: {
    fontSize: 13.5,
    fontWeight: '600',
    lineHeight: 18,
  },
  scoreCol: {
    alignItems: 'flex-end',
    minWidth: 58,
  },
  scorePrimary: {
    fontSize: 17,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  scoreSecondary: {
    fontSize: 11.5,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  courseFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  statusPill: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 2.5,
  },
  statusPillText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  expandHint: {
    fontSize: 11,
    fontWeight: '600',
  },
  newBadge: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 6.5,
    paddingVertical: 1.5,
  },
  newBadgeText: {
    fontSize: 10,
    fontWeight: '800',
  },
  newBadgeSolidText: {
    fontSize: 9.5,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  detailWell: {
    marginTop: 4,
    paddingTop: 8,
    borderTopWidth: 1,
    gap: 5,
  },
  compList: {
    gap: 4,
  },
  compRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  compLabel: {
    fontSize: 12,
    fontWeight: '500',
  },
  compValue: {
    fontSize: 12.5,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  compEmpty: {
    fontSize: 12,
    fontStyle: 'italic',
  },
  noteLine: {
    fontSize: 11.5,
    lineHeight: 16,
  },
  inlineSimBtn: {
    alignSelf: 'flex-start',
    marginTop: 3,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  inlineSimBtnText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  sectionTitle: {
    fontSize: 14.5,
    fontWeight: '700',
  },
  simHeadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  miniResetBtn: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  miniResetText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  simCourseBox: {
    borderRadius: 15,
    borderWidth: 1,
    padding: 11,
    gap: 8,
  },
  simCourseTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  scoreInput: {
    width: 64,
    height: 38,
    borderWidth: 1,
    borderRadius: 11,
    textAlign: 'center',
    fontSize: 13.5,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  letterRow: {
    flexDirection: 'row',
    gap: 5,
  },
  letterChip: {
    minWidth: 34,
    height: 30,
    paddingHorizontal: 8,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  letterChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  customFormRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  creditRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  creditChips: {
    flexDirection: 'row',
    gap: 5,
  },
  creditChip: {
    width: 32,
    height: 30,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryMiniBtn: {
    height: 38,
    borderRadius: 13,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  primaryMiniBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  customList: {
    gap: 7,
    marginTop: 2,
  },
  customItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  accordionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  accordionTitleWrap: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  selectedCatalogBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    borderRadius: 13,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 9,
  },
  catalogList: {
    gap: 6,
  },
  catalogRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  inlineLinkBtn: {
    alignSelf: 'flex-start',
    paddingVertical: 2,
  },
});
