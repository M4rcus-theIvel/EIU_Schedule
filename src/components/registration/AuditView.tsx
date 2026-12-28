import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { buildStyledAuditXlsxBytes } from '../../registration/auditExporter.ts';
import { listAuditWorkbookSheets, parseAuditWorkbook } from '../../registration/auditParser.ts';
import { BUILT_IN_AUDIT_PRESETS, normalizeCourseCode } from '../../registration/builtInAuditPresets.ts';
import { exportXlsxBytes } from '../../registration/fileExport.ts';
import {
  findAuditCourseForOpenCode,
  findMatchingPinnedCode,
  groupOpenSectionsByExactCode,
  isAuditCourseSuggestible,
  matchesLockedSection,
  positiveCredits,
  resolveOpenSectionsForCourse,
} from '../../registration/schedulerEngine.ts';
import {
  fetchGoogleSheetAuditNative,
  pickAuditSpreadsheetFile,
  type PickedAuditFile,
} from '../../registration/fileImport.ts';
import type {
  AuditProgram,
  AuditWorkbookSheetInfo,
  CourseManualOverrideMap,
  OpenCourseSection,
  ReconciledAudit,
  ReconciledCourse,
  SavedCustomAuditTemplate,
} from '../../registration/types.ts';
import type { AppTheme } from '../../theme.ts';
import {
  CheckIcon,
  CloseIcon,
  DownloadExcelIcon,
  PinIcon,
  UploadIcon,
} from '../Icons.tsx';
import { GlassSurface } from '../LiquidGlass.tsx';

type AuditFilter = 'all' | 'open' | 'remaining' | 'blocked' | 'done';

const IELTS_OPTIONS = [0, 5.0, 5.5, 6.0, 6.5, 7.0];

interface AuditViewProps {
  theme: AppTheme;
  studentId: string;
  studentName: string;
  audit: ReconciledAudit | null;
  selectedPresetId: string;
  customTemplates: SavedCustomAuditTemplate[];
  ieltsScore: number;
  pinnedCodes: string[];
  pinnedSectionIdsByCourse?: Record<string, string>;
  openSections?: OpenCourseSection[];
  overrides: CourseManualOverrideMap;
  showExcessElectivesOfCompletedGroups: boolean;
  estimateWaitingGradeAsPass: boolean;
  dismissedCourseCodes: string[];
  onToggleShowExcessElectives: () => void;
  onToggleGlobalEstimateWaitingPass: () => void;
  onToggleSingleWaitingCoursePass: (courseCode: string) => void;
  onDismissCourse: (courseCode: string) => void;
  onRestoreDismissedCourse: (courseCode: string) => void;
  onRestoreAllDismissedCourses: () => void;
  onSelectPreset: (presetId: string) => void;
  onSaveImportedTemplate: (program: AuditProgram, label: string) => Promise<void>;
  onDeleteCustomTemplate: (templateId: string) => Promise<void>;
  onChangeIelts: (score: number) => void;
  onTogglePin: (courseCode: string) => void;
  onToggleWaive: (courseCode: string) => void;
  onOpenScheduler: () => void;
  onResetPlanningData: () => Promise<void>;
}

export function getStatusBadge(course: ReconciledCourse, theme: AppTheme) {
  switch (course.status) {
    case 'passed':
      return { label: 'Đã học', bg: theme.successSoftBg, border: theme.successSoftBorder, text: theme.successText };
    case 'waived':
      return { label: 'Đã miễn', bg: theme.tealSoftBg, border: theme.tealSoftBorder, text: theme.tealText };
    case 'in_progress':
      return { label: 'Đang học', bg: theme.accentSoftBg, border: theme.accentSoftBorder, text: theme.accentText };
    case 'waiting_grade':
      return course.isEstimatedPass === false
        ? { label: 'Đợi điểm (giả định rớt)', bg: theme.dangerSoftBg, border: theme.dangerSoftBorder, text: theme.dangerText }
        : { label: 'Đang đợi điểm', bg: theme.makeupSoftBg, border: theme.makeupSoftBorder, text: theme.makeupText };
    case 'failed_retake':
      return { label: 'Học lại', bg: theme.makeupSoftBg, border: theme.makeupSoftBorder, text: theme.makeupText };
    case 'eligible_open':
      return { label: 'Mở kỳ này', bg: theme.accentSoftBg, border: theme.accentSoftBorder, text: theme.accentText };
    case 'eligible_closed':
      return { label: 'Chưa mở', bg: theme.wellBg, border: theme.wellBorder, text: theme.textMuted };
    case 'blocked_prereq':
      return { label: 'Thiếu TQ', bg: theme.dangerSoftBg, border: theme.dangerSoftBorder, text: theme.dangerText };
    case 'elective_completed_excess':
      return { label: 'Đủ TC nhóm', bg: theme.wellBg, border: theme.wellBorder, text: theme.textMuted };
  }
}

export function AuditView({
  theme,
  studentId,
  studentName,
  audit,
  selectedPresetId,
  customTemplates,
  ieltsScore,
  pinnedCodes,
  pinnedSectionIdsByCourse,
  openSections = [],
  showExcessElectivesOfCompletedGroups,
  estimateWaitingGradeAsPass,
  dismissedCourseCodes,
  onToggleShowExcessElectives,
  onToggleGlobalEstimateWaitingPass,
  onToggleSingleWaitingCoursePass,
  onDismissCourse,
  onRestoreDismissedCourse,
  onRestoreAllDismissedCourses,
  onSelectPreset,
  onSaveImportedTemplate,
  onDeleteCustomTemplate,
  onChangeIelts,
  onTogglePin,
  onToggleWaive,
  onOpenScheduler,
  onResetPlanningData,
}: AuditViewProps) {
  const [filter, setFilter] = useState<AuditFilter>('open');
  const [searchText, setSearchText] = useState('');
  const [exporting, setExporting] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Import modal state
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [pickedFile, setPickedFile] = useState<PickedAuditFile | null>(null);
  const [availableSheets, setAvailableSheets] = useState<AuditWorkbookSheetInfo[]>([]);
  const [selectedSheetName, setSelectedSheetName] = useState('');
  const [templateLabel, setTemplateLabel] = useState('');
  const [googleUrl, setGoogleUrl] = useState('');
  const [importing, setImporting] = useState(false);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [showDismissedList, setShowDismissedList] = useState(false);
  const [expandedExcessBlockIds, setExpandedExcessBlockIds] = useState<Record<string, boolean>>({});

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

  const pinnedSet = useMemo(
    () => new Set(pinnedCodes.map((c) => normalizeCourseCode(c))),
    [pinnedCodes],
  );

  const dismissedSet = useMemo(
    () => new Set(dismissedCourseCodes.map((c) => normalizeCourseCode(c))),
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

  const mandatorySummary = useMemo(() => {
    const normalized: string[] = [];
    let totalCredits = 0;
    for (const raw of pinnedCodes) {
      const code = normalizeCourseCode(raw);
      if (!code || findMatchingPinnedCode(code, normalized)) continue;
      normalized.push(code);
      const secs = resolveOpenSectionsForCourse(code, openByExactCode);
      const lockToken = pinnedSectionIdsByCourse?.[code];
      const lockedSec = lockToken ? secs.find((s) => matchesLockedSection(s, lockToken)) : undefined;
      const rec = findAuditCourseForOpenCode(code, auditByExactCode);
      totalCredits += positiveCredits(lockedSec?.credits, secs[0]?.credits, rec?.row.credits);
    }
    const preview =
      normalized.length <= 4
        ? normalized.join(', ')
        : `${normalized.slice(0, 4).join(', ')} +${normalized.length - 4}`;
    return { count: normalized.length, totalCredits, preview };
  }, [auditByExactCode, openByExactCode, pinnedCodes, pinnedSectionIdsByCourse]);

  const handlePickFile = async () => {
    setFeedback(null);
    setImporting(true);
    try {
      const picked = await pickAuditSpreadsheetFile();
      if (!picked) return;
      const sheets = listAuditWorkbookSheets(picked.bytes);
      const visible = sheets.filter((s) => !s.isHidden);
      const defaultSheet = visible[0]?.name ?? sheets[0]?.name ?? '';
      setPickedFile(picked);
      setAvailableSheets(visible.length > 0 ? visible : sheets);
      setSelectedSheetName(defaultSheet);
      setTemplateLabel(picked.name.replace(/\.(xlsx|xls|csv)$/i, '').slice(0, 40));
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Không đọc được file Excel/CSV.',
      });
    } finally {
      setImporting(false);
    }
  };

  const handleImportGoogleSheet = async () => {
    setFeedback(null);
    setImporting(true);
    try {
      const picked = await fetchGoogleSheetAuditNative(googleUrl);
      const sheets = listAuditWorkbookSheets(picked.bytes);
      const visible = sheets.filter((s) => !s.isHidden);
      setPickedFile(picked);
      setAvailableSheets(visible.length > 0 ? visible : sheets);
      setSelectedSheetName(visible[0]?.name ?? sheets[0]?.name ?? '');
      setTemplateLabel('Google Sheet Audit');
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Không tải được Google Sheets.',
      });
    } finally {
      setImporting(false);
    }
  };

  const handleConfirmImport = async () => {
    if (!pickedFile) return;
    setImporting(true);
    try {
      const { program } = parseAuditWorkbook(pickedFile.bytes, selectedSheetName, {
        isCsv: pickedFile.isCsv,
        titleOverride: templateLabel.trim() || undefined,
      });
      await onSaveImportedTemplate(program, templateLabel.trim() || program.title);
      setImportModalOpen(false);
      setPickedFile(null);
      setFeedback({
        kind: 'ok',
        text: `Đã lưu mẫu "${templateLabel.trim() || program.title}" và đối chiếu xong!`,
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Không thể phân tích file Audit.',
      });
    } finally {
      setImporting(false);
    }
  };

  const handleExportExcel = async () => {
    if (!audit || exporting) return;
    setExporting(true);
    setFeedback(null);
    try {
      const bytes = buildStyledAuditXlsxBytes({
        audit,
        studentId,
        studentName,
        ieltsScore,
      });
      const majorSlug = audit.program.majorCode || 'EIU';
      const filename = `EIU_Audit_${studentId}_${majorSlug}.xlsx`;
      const result = await exportXlsxBytes(bytes, filename);
      setFeedback({
        kind: 'ok',
        text:
          result.method === 'web_download'
            ? `Đã tải xuống ${result.filename} (2 sheet có GPA & màu trạng thái).`
            : `Đã xuất ${result.filename} sẵn sàng lưu/gửi Cố vấn học tập.`,
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Xuất file Excel thất bại.',
      });
    } finally {
      setExporting(false);
    }
  };

  const filteredBlocks = useMemo(() => {
    if (!audit) return [];
    const q = searchText.trim().toLowerCase();
    return audit.blocks
      .map((bl) => {
        const items = bl.courses.filter((c) => {
          if (q) {
            const hit =
              c.row.code.toLowerCase().includes(q) ||
              c.row.name.toLowerCase().includes(q);
            if (!hit) return false;
          }
          if (filter === 'open') {
            return (
              c.openSectionCount > 0 &&
              isAuditCourseSuggestible(c, {
                showExcessElectivesOfCompletedGroups,
                dismissedSet,
                pinnedSet,
              })
            );
          }
          if (filter === 'remaining') {
            return isAuditCourseSuggestible(c, {
              showExcessElectivesOfCompletedGroups,
              dismissedSet,
              pinnedSet,
            });
          }
          if (filter === 'blocked') {
            return (
              c.status === 'blocked_prereq' &&
              (showExcessElectivesOfCompletedGroups || !c.isEffectivelyBlockCompleted)
            );
          }
          if (filter === 'done') {
            return (
              c.status === 'passed' ||
              c.status === 'waived' ||
              c.status === 'in_progress' ||
              c.status === 'waiting_grade'
            );
          }
          return true;
        });

        let visibleCourses = items;
        let hiddenExcessCount = 0;
        const canCollapseExcess =
          filter === 'all' &&
          !q &&
          !showExcessElectivesOfCompletedGroups &&
          bl.block.kind === 'elective_bucket' &&
          bl.isEffectivelyCompleted;
        const isExpanded = Boolean(expandedExcessBlockIds[bl.block.id]);

        if (canCollapseExcess) {
          const takenOrActive = items.filter(
            (c) =>
              c.status === 'passed' ||
              c.status === 'waived' ||
              c.status === 'in_progress' ||
              c.status === 'waiting_grade' ||
              c.status === 'failed_retake',
          );
          hiddenExcessCount = Math.max(0, items.length - takenOrActive.length);
          if (!isExpanded && hiddenExcessCount > 0) {
            visibleCourses = takenOrActive;
          }
        }

        return {
          ...bl,
          filteredCourses: visibleCourses,
          hiddenExcessCount,
          canCollapseExcess,
          isExcessExpanded: isExpanded,
        };
      })
      .filter((bl) => bl.filteredCourses.length > 0 || bl.hiddenExcessCount > 0);
  }, [
    audit,
    dismissedSet,
    expandedExcessBlockIds,
    filter,
    pinnedSet,
    searchText,
    showExcessElectivesOfCompletedGroups,
  ]);

  const progressPct = audit && audit.totalRequiredCredits > 0
    ? Math.min(100, Math.round((audit.totalEarnedCredits / audit.totalRequiredCredits) * 100))
    : 0;

  return (
    <View style={styles.container}>
      {/* Preset Major / Cohort Selector */}
      <GlassSurface theme={theme} variant="card" radius={22} contentStyle={styles.cardPad}>
        <View style={styles.rowBetween}>
          <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
            Chọn Ngành & Khóa (Audit)
          </Text>
          <Pressable
            onPress={() => setImportModalOpen(true)}
            style={[
              styles.miniBtn,
              { backgroundColor: theme.accentSoftBg, borderColor: theme.accentSoftBorder },
            ]}
          >
            <UploadIcon size={13} color={theme.accent} />
            <Text style={[styles.miniBtnText, { color: theme.accentText }]}>
              Khóa khác / Import
            </Text>
          </Pressable>
        </View>

        <View style={styles.presetGrid}>
          {BUILT_IN_AUDIT_PRESETS.map((preset) => {
            const active = selectedPresetId === preset.id;
            return (
              <Pressable
                key={preset.id}
                onPress={() => onSelectPreset(preset.id)}
                style={[
                  styles.presetChip,
                  {
                    backgroundColor: active ? theme.accentSoftBg : theme.wellBg,
                    borderColor: active ? theme.accent : theme.wellBorder,
                  },
                ]}
              >
                <Text
                  numberOfLines={1}
                  style={[
                    styles.presetTitle,
                    { color: active ? theme.accentText : theme.textPrimary },
                  ]}
                >
                  {preset.title}
                </Text>
                <Text numberOfLines={1} style={[styles.presetSub, { color: theme.textMuted }]}>
                  {preset.subtitle}
                </Text>
              </Pressable>
            );
          })}

          {customTemplates.map((tpl) => {
            const active = selectedPresetId === tpl.id;
            return (
              <View
                key={tpl.id}
                style={[
                  styles.presetChip,
                  styles.customChipRow,
                  {
                    backgroundColor: active ? theme.tealSoftBg : theme.wellBg,
                    borderColor: active ? theme.teal : theme.wellBorder,
                  },
                ]}
              >
                <Pressable style={styles.flex} onPress={() => onSelectPreset(tpl.id)}>
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.presetTitle,
                      { color: active ? theme.tealText : theme.textPrimary },
                    ]}
                  >
                    ★ {tpl.label}
                  </Text>
                  <Text numberOfLines={1} style={[styles.presetSub, { color: theme.textMuted }]}>
                    Mẫu đã lưu · {tpl.program.totalRequiredCredits} TC
                  </Text>
                </Pressable>
                <Pressable
                  hitSlop={8}
                  onPress={() => void onDeleteCustomTemplate(tpl.id)}
                  accessibilityLabel={`Xóa mẫu ${tpl.label}`}
                >
                  <CloseIcon size={14} color={theme.textMuted} />
                </Pressable>
              </View>
            );
          })}
        </View>

        {/* IELTS selector */}
        <View style={styles.ieltsRow}>
          <Text style={[styles.metaLabel, { color: theme.textSecondary }]}>IELTS hiện tại:</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.ieltsChips}>
            {IELTS_OPTIONS.map((score) => {
              const active = ieltsScore === score;
              return (
                <Pressable
                  key={score}
                  onPress={() => onChangeIelts(score)}
                  style={[
                    styles.ieltsChip,
                    {
                      backgroundColor: active ? theme.accentSoftBg : theme.wellBg,
                      borderColor: active ? theme.accent : theme.wellBorder,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.ieltsText,
                      { color: active ? theme.accentText : theme.textSecondary },
                    ]}
                  >
                    {score === 0 ? 'Bỏ qua' : score.toFixed(1)}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      </GlassSurface>

      {/* GPA & Progress Summary + Export Excel */}
      {audit ? (
        <GlassSurface theme={theme} variant="card" radius={22} contentStyle={styles.cardPad}>
          <View style={styles.kpiRow}>
            <View style={[styles.kpiBox, { backgroundColor: theme.wellBg, borderColor: theme.wellBorder }]}>
              <Text style={[styles.kpiLabel, { color: theme.textMuted }]}>GPA Hệ 4.0</Text>
              <Text style={[styles.kpiValue, { color: theme.accent }]}>
                {audit.transcript.cumulativeGpa4 !== null
                  ? audit.transcript.cumulativeGpa4.toFixed(2)
                  : '--'}
              </Text>
            </View>
            <View style={[styles.kpiBox, { backgroundColor: theme.wellBg, borderColor: theme.wellBorder }]}>
              <Text style={[styles.kpiLabel, { color: theme.textMuted }]}>GPA Hệ 10</Text>
              <Text style={[styles.kpiValue, { color: theme.teal }]}>
                {audit.transcript.cumulativeGpa10 !== null
                  ? audit.transcript.cumulativeGpa10.toFixed(2)
                  : '--'}
              </Text>
            </View>
            <View style={[styles.kpiBox, { backgroundColor: theme.wellBg, borderColor: theme.wellBorder }]}>
              <Text style={[styles.kpiLabel, { color: theme.textMuted }]}>Tín chỉ đạt</Text>
              <Text style={[styles.kpiValue, { color: theme.textPrimary }]}>
                {audit.totalEarnedCredits}/{audit.totalRequiredCredits || '?'}
              </Text>
            </View>
          </View>

          <View style={[styles.progressTrack, { backgroundColor: theme.wellBg }]}>
            <View
              style={[
                styles.progressFill,
                { width: `${progressPct}%`, backgroundColor: theme.accentStrong },
              ]}
            />
          </View>

          <Text style={[styles.summarySub, { color: theme.textMuted }]}>
            Tiến độ {progressPct}% · Đang học kỳ này {audit.totalInProgressCredits} TC
            {audit.totalWaitingGradeCredits > 0
              ? ` · Đợi điểm ${audit.totalWaitingGradeCredits} TC`
              : ''}{' '}
            · Miễn {audit.totalWaivedCredits} TC
            {audit.program.isReferenceOnly ? ' · Khung tham khảo CIT' : ''}
          </Text>

          <View style={styles.actionRow}>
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
                {exporting ? 'Đang tạo Excel...' : 'Xuất Excel Audit (.xlsx)'}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => setResetConfirmOpen(true)}
              style={[
                styles.resetBtn,
                { backgroundColor: theme.wellBg, borderColor: theme.wellBorder },
              ]}
            >
              <Text style={[styles.resetBtnText, { color: theme.textMuted }]}>Đặt lại</Text>
            </Pressable>
          </View>
        </GlassSurface>
      ) : null}

      {feedback ? (
        <View
          style={[
            styles.feedbackBox,
            {
              backgroundColor: feedback.kind === 'ok' ? theme.successSoftBg : theme.dangerSoftBg,
              borderColor: feedback.kind === 'ok' ? theme.successSoftBorder : theme.dangerSoftBorder,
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
        </View>
      ) : null}

      {/* Waiting-grade Pass estimation bar */}
      {waitingGradeCourses.length > 0 ? (
        <GlassSurface theme={theme} variant="card" radius={20} contentStyle={styles.cardPad}>
          <View style={styles.rowBetween}>
            <Text style={[styles.metaLabel, { color: theme.textPrimary }]}>
              Ước lượng Pass môn đang đợi điểm ({waitingGradeCourses.length}):
            </Text>
            <Pressable
              onPress={onToggleGlobalEstimateWaitingPass}
              style={[
                styles.filterChip,
                {
                  backgroundColor: estimateWaitingGradeAsPass ? theme.tealSoftBg : theme.wellBg,
                  borderColor: estimateWaitingGradeAsPass ? theme.teal : theme.wellBorder,
                },
              ]}
            >
              <Text
                style={[
                  styles.filterText,
                  { color: estimateWaitingGradeAsPass ? theme.tealText : theme.textSecondary },
                ]}
              >
                {estimateWaitingGradeAsPass ? '✓ Mặc định: Pass' : '○ Mặc định: Chưa Pass'}
              </Text>
            </Pressable>
          </View>
          <Text style={[styles.presetSub, { color: theme.textMuted }]}>
            Bật để tạm cộng tín chỉ vào nhóm (ẩn nhóm đã đủ dự kiến) và tạm mở môn tiên quyết. Không thay đổi TC đạt chính thức ({audit?.totalEarnedCredits ?? 0}/{audit?.totalRequiredCredits ?? 0} TC).
          </Text>
          <View style={styles.dismissedChipWrap}>
            {waitingGradeCourses.map((c) => {
              const estPass = c.isEstimatedPass !== false;
              return (
                <Pressable
                  key={c.row.code}
                  onPress={() => onToggleSingleWaitingCoursePass(c.row.code)}
                  style={[
                    styles.restoreChip,
                    {
                      backgroundColor: estPass ? theme.successSoftBg : theme.dangerSoftBg,
                      borderColor: estPass ? theme.successSoftBorder : theme.dangerSoftBorder,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.restoreChipText,
                      { color: estPass ? theme.successText : theme.dangerText },
                    ]}
                  >
                    {estPass ? '✓' : '○'} {c.row.code} ({c.row.credits} TC)
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </GlassSurface>
      ) : null}

      {/* Search & Filter */}
      <View style={styles.filterWrap}>
        <TextInput
          value={searchText}
          onChangeText={setSearchText}
          placeholder="Tìm mã môn hoặc tên môn (VD: CSE 301, AI...)"
          placeholderTextColor={theme.textMuted}
          style={[
            styles.searchInput,
            { backgroundColor: theme.inputBg, borderColor: theme.inputBorder, color: theme.textPrimary },
          ]}
        />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterChips}>
          {(
            [
              ['open', 'Mở kỳ này'],
              ['remaining', 'Chưa học'],
              ['blocked', 'Thiếu tiên quyết'],
              ['done', 'Đã học / Đang học'],
              ['all', 'Tất cả'],
            ] as Array<[AuditFilter, string]>
          ).map(([key, label]) => {
            const active = filter === key;
            return (
              <Pressable
                key={key}
                onPress={() => setFilter(key)}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: active ? theme.accentSoftBg : theme.wellBg,
                    borderColor: active ? theme.accent : theme.wellBorder,
                  },
                ]}
              >
                <Text style={[styles.filterText, { color: active ? theme.accentText : theme.textSecondary }]}>
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {filter === 'open' || filter === 'remaining' || filter === 'blocked' ? (
          <View style={styles.suggestionControls}>
            <View style={styles.suggestionToggleRow}>
              <Pressable
                onPress={onToggleShowExcessElectives}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: showExcessElectivesOfCompletedGroups
                      ? theme.makeupSoftBg
                      : theme.tealSoftBg,
                    borderColor: showExcessElectivesOfCompletedGroups
                      ? theme.makeupSoftBorder
                      : theme.teal,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.filterText,
                    {
                      color: showExcessElectivesOfCompletedGroups
                        ? theme.makeupText
                        : theme.tealText,
                    },
                  ]}
                >
                  {showExcessElectivesOfCompletedGroups
                    ? '⚠ Đang hiện môn tự chọn dư (Bấm để ẩn)'
                    : 'Đang ẩn nhóm đủ TC'}
                </Text>
              </Pressable>

              {dismissedCourseCodes.length > 0 ? (
                <Pressable
                  onPress={() => setShowDismissedList((p) => !p)}
                  style={[
                    styles.filterChip,
                    { backgroundColor: theme.makeupSoftBg, borderColor: theme.makeupSoftBorder },
                  ]}
                >
                  <Text style={[styles.filterText, { color: theme.makeupText }]}>
                    Đã ẩn {dismissedCourseCodes.length} môn kỳ này {showDismissedList ? '▲' : '▼'}
                  </Text>
                </Pressable>
              ) : null}
            </View>

            {showDismissedList && dismissedCourseCodes.length > 0 ? (
              <View style={[styles.dismissedBox, { backgroundColor: theme.wellBg, borderColor: theme.wellBorder }]}>
                <View style={styles.dismissedChipWrap}>
                  {dismissedCourseCodes.map((code) => (
                    <Pressable
                      key={code}
                      onPress={() => onRestoreDismissedCourse(code)}
                      style={[
                        styles.restoreChip,
                        { backgroundColor: theme.accentSoftBg, borderColor: theme.accentSoftBorder },
                      ]}
                    >
                      <Text style={[styles.restoreChipText, { color: theme.accentText }]}>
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
                      styles.restoreChip,
                      { backgroundColor: theme.successSoftBg, borderColor: theme.successSoftBorder },
                    ]}
                  >
                    <Text style={[styles.restoreChipText, { color: theme.successText }]}>
                      Khôi phục tất cả
                    </Text>
                  </Pressable>
                </View>
              </View>
            ) : null}
          </View>
        ) : null}
      </View>

      {/* Mandatory courses jump bar */}
      {mandatorySummary.count > 0 ? (
        <GlassSurface
          theme={theme}
          variant="card"
          radius={18}
          contentStyle={[
            styles.mandatorySummaryBar,
            { backgroundColor: theme.accentSoftBg, borderColor: theme.accentSoftBorder },
          ]}
        >
          <View style={styles.mandatorySummaryInfo}>
            <Text style={[styles.mandatorySummaryTitle, { color: theme.accentText }]}>
              Đã chọn {mandatorySummary.count} môn bắt buộc kỳ này ({mandatorySummary.totalCredits} TC)
            </Text>
            <Text numberOfLines={1} style={[styles.mandatorySummaryCodes, { color: theme.textSecondary }]}>
              {mandatorySummary.preview}
            </Text>
          </View>
          <Pressable
            onPress={onOpenScheduler}
            style={[styles.mandatoryJumpBtn, { backgroundColor: theme.accentStrong }]}
          >
            <Text style={styles.mandatoryJumpBtnText}>Qua Gợi ý TKB →</Text>
          </Pressable>
        </GlassSurface>
      ) : null}

      {/* Course Blocks */}
      {filteredBlocks.length === 0 ? (
        <GlassSurface theme={theme} variant="card" radius={20} contentStyle={styles.emptyPad}>
          <Text style={[styles.emptyTitle, { color: theme.textPrimary }]}>
            Không có môn phù hợp bộ lọc hiện tại
          </Text>
          <Text style={[styles.presetSub, { color: theme.textMuted }]}>
            Thử chuyển sang mục "Tất cả" hoặc đồng bộ dữ liệu AAO.
          </Text>
        </GlassSurface>
      ) : (
        filteredBlocks.map((bl) => {
          const projectedDelta = Math.max(0, bl.projectedCredits - bl.earnedCredits);
          const progressText =
            !bl.isCompleted && bl.isEffectivelyCompleted
              ? `${bl.earnedCredits}/${bl.targetCredits} TC (+${projectedDelta} TC dự kiến → Đủ)`
              : `${bl.earnedCredits}/${bl.targetCredits} TC`;
          const progressColor = bl.isCompleted
            ? theme.success
            : bl.isEffectivelyCompleted
              ? theme.teal
              : theme.accent;

          return (
          <GlassSurface key={bl.block.id} theme={theme} variant="card" radius={20} contentStyle={styles.blockPad}>
            <View style={styles.blockHeader}>
              <Text style={[styles.blockTitle, { color: theme.textPrimary }]}>
                {bl.block.title}
              </Text>
              <Text style={[styles.blockProgress, { color: progressColor }]}>
                {progressText}
              </Text>
            </View>
            {bl.missingSubGroups.length > 0 && !bl.isEffectivelyCompleted ? (
              <Text style={[styles.subGroupWarn, { color: theme.makeupText }]}>
                Cần thêm tối thiểu 1 môn ở: {bl.missingSubGroups.join(', ')}
              </Text>
            ) : null}

            <View style={styles.courseList}>
              {bl.filteredCourses.map((c) => {
                const badge = getStatusBadge(c, theme);
                const normCode = normalizeCourseCode(c.row.code);
                const matchedPin = findMatchingPinnedCode(c.row.code, pinnedCodes);
                const pinned = matchedPin !== null;
                const lockToken = matchedPin ? pinnedSectionIdsByCourse?.[matchedPin] : undefined;
                const lockedSec =
                  matchedPin && lockToken
                    ? resolveOpenSectionsForCourse(matchedPin, openByExactCode).find((s) =>
                        matchesLockedSection(s, lockToken),
                      )
                    : undefined;
                const canToggleMandatory = c.openSectionCount > 0 || pinned;
                const canDismiss =
                  isAuditCourseSuggestible(c, { showExcessElectivesOfCompletedGroups: true }) &&
                  !dismissedSet.has(normCode);
                return (
                  <View
                    key={`${bl.block.id}-${c.row.code}`}
                    style={[
                      styles.courseRow,
                      { backgroundColor: theme.wellBg, borderColor: theme.wellBorder },
                    ]}
                  >
                    <View style={styles.courseMain}>
                      <View style={styles.courseTop}>
                        <Text style={[styles.courseCode, { color: theme.textPrimary }]}>
                          {c.row.code}
                        </Text>
                        <Text style={[styles.courseCr, { color: theme.textMuted }]}>
                          {c.row.credits} TC
                        </Text>
                        {c.row.subGroup ? (
                          <Text style={[styles.subGroupTag, { color: theme.textMuted }]}>
                            {c.row.subGroup}
                          </Text>
                        ) : null}
                        <View
                          style={[
                            styles.badge,
                            { backgroundColor: badge.bg, borderColor: badge.border },
                          ]}
                        >
                          <Text style={[styles.badgeText, { color: badge.text }]}>
                            {badge.label}
                          </Text>
                        </View>
                      </View>

                      <Text style={[styles.courseName, { color: theme.textSecondary }]}>
                        {c.row.name}
                      </Text>

                      <View style={styles.courseMetaRow}>
                        {c.grade10 !== null || c.letterGrade ? (
                          <Text style={[styles.metaItem, { color: theme.successText }]}>
                            Điểm: {c.grade10 ?? '-'} ({c.letterGrade || '-'})
                          </Text>
                        ) : null}
                        {c.openSectionCount > 0 ? (
                          <Text style={[styles.metaItem, { color: theme.accent }]}>
                            Mở {c.openSectionCount} nhóm ({c.availableSeatSectionCount} còn chỗ)
                          </Text>
                        ) : null}
                        {c.row.transitiveUnlockCount > 0 ? (
                          <Text style={[styles.metaItem, { color: theme.tealText }]}>
                            Mở khóa {c.row.transitiveUnlockCount} môn sau
                          </Text>
                        ) : null}
                      </View>

                      {c.blockedReasons.length > 0 ? (
                        <Text style={[styles.warnLine, { color: theme.dangerText }]}>
                          {c.blockedReasons.join(' · ')}
                        </Text>
                      ) : null}
                      {c.advisoryWarnings.length > 0 ? (
                        <Text style={[styles.warnLine, { color: theme.makeupText }]}>
                          {c.advisoryWarnings
                            .map((w) => (w.startsWith('Đợi điểm') ? w : `Gợi ý tham khảo: ${w}`))
                            .join(' · ')}
                        </Text>
                      ) : null}

                      {canToggleMandatory ? (
                        <Pressable
                          onPress={() => onTogglePin(c.row.code)}
                          style={[
                            styles.mandatoryToggleBtn,
                            {
                              backgroundColor: pinned ? theme.accentSoftBg : 'transparent',
                              borderColor: pinned ? theme.accent : theme.accentSoftBorder,
                            },
                          ]}
                          accessibilityLabel={
                            pinned
                              ? `Bỏ chọn bắt buộc ${c.row.code}`
                              : `Thêm ${c.row.code} vào môn bắt buộc kỳ này`
                          }
                        >
                          {pinned ? (
                            <CheckIcon size={12} color={theme.accentText} />
                          ) : (
                            <PinIcon size={12} color={theme.accent} />
                          )}
                          <Text
                            style={[
                              styles.mandatoryToggleBtnText,
                              { color: pinned ? theme.accentText : theme.accent },
                            ]}
                          >
                            {pinned
                              ? lockedSec
                                ? `Đã chọn bắt buộc (Nhóm ${lockedSec.group || '-'})`
                                : 'Đã chọn bắt buộc'
                              : '+ Bắt buộc kỳ này'}
                          </Text>
                        </Pressable>
                      ) : null}
                    </View>

                    <View style={styles.courseActions}>
                      <Pressable
                        onPress={() => onToggleWaive(c.row.code)}
                        style={[
                          styles.iconActionBtn,
                          {
                            backgroundColor: c.manualOverride ? theme.tealSoftBg : 'transparent',
                            borderColor: c.manualOverride ? theme.teal : theme.wellBorder,
                          },
                        ]}
                        accessibilityLabel={`Đánh dấu miễn/tương đương ${c.row.code}`}
                      >
                        <CheckIcon size={12} color={c.manualOverride ? theme.teal : theme.textMuted} />
                      </Pressable>
                      {canDismiss ? (
                        <Pressable
                          onPress={() => onDismissCourse(c.row.code)}
                          style={[
                            styles.iconActionBtn,
                            {
                              backgroundColor: theme.dangerSoftBg,
                              borderColor: theme.dangerSoftBorder,
                            },
                          ]}
                          accessibilityLabel={`Không gợi ý ${c.row.code} trong kỳ này`}
                        >
                          <CloseIcon size={12} color={theme.danger} />
                        </Pressable>
                      ) : null}
                    </View>
                  </View>
                );
              })}
            </View>

            {bl.canCollapseExcess && bl.hiddenExcessCount > 0 ? (
              <Pressable
                onPress={() =>
                  setExpandedExcessBlockIds((prev) => ({
                    ...prev,
                    [bl.block.id]: !prev[bl.block.id],
                  }))
                }
                style={[
                  styles.excessToggleBtn,
                  { backgroundColor: theme.wellBg, borderColor: theme.wellBorder },
                ]}
              >
                <Text style={[styles.excessToggleText, { color: theme.textMuted }]}>
                  {bl.isExcessExpanded
                    ? 'Thu gọn môn tự chọn dư'
                    : `Đã ẩn ${bl.hiddenExcessCount} môn tự chọn dư (nhóm đã đủ TC) · Bấm để xem`}
                </Text>
              </Pressable>
            ) : null}
          </GlassSurface>
          );
        })
      )}

      {/* Import Custom Audit Modal */}
      <Modal
        visible={importModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setImportModalOpen(false)}
      >
        <View style={[styles.modalScrim, { backgroundColor: theme.scrim }]}>
          <GlassSurface theme={theme} variant="modal" radius={26} style={styles.modalBox} contentStyle={styles.modalInner}>
            <View style={styles.rowBetween}>
              <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
                Import Audit & Lưu làm mẫu
              </Text>
              <Pressable onPress={() => setImportModalOpen(false)} hitSlop={8}>
                <CloseIcon size={16} color={theme.textPrimary} />
              </Pressable>
            </View>

            <Pressable
              onPress={() => void handlePickFile()}
              disabled={importing}
              style={[
                styles.pickBtn,
                { backgroundColor: theme.accentSoftBg, borderColor: theme.accentSoftBorder },
              ]}
            >
              <UploadIcon size={16} color={theme.accent} />
              <Text style={[styles.pickBtnText, { color: theme.accentText }]}>
                {pickedFile ? `Đã chọn: ${pickedFile.name}` : 'Chọn file Excel (.xlsx / .csv)'}
              </Text>
            </Pressable>

            {Platform.OS === 'web' ? (
              <Text style={[styles.presetSub, { color: theme.textMuted }]}>
                Mẹo Google Sheets trên Web: mở Tệp → Tải xuống → Microsoft Excel (.xlsx) rồi chọn file ở trên.
              </Text>
            ) : (
              <View style={styles.gsRow}>
                <TextInput
                  value={googleUrl}
                  onChangeText={setGoogleUrl}
                  placeholder="Hoặc dán link Google Sheets..."
                  placeholderTextColor={theme.textMuted}
                  style={[
                    styles.searchInput,
                    styles.flex,
                    { backgroundColor: theme.inputBg, borderColor: theme.inputBorder, color: theme.textPrimary },
                  ]}
                />
                <Pressable
                  onPress={() => void handleImportGoogleSheet()}
                  disabled={importing || !googleUrl.trim()}
                  style={[styles.miniBtn, { backgroundColor: theme.tealSoftBg, borderColor: theme.tealSoftBorder }]}
                >
                  <Text style={[styles.miniBtnText, { color: theme.tealText }]}>Tải</Text>
                </Pressable>
              </View>
            )}

            {pickedFile ? (
              <View style={styles.sheetPicker}>
                <Text style={[styles.metaLabel, { color: theme.textSecondary }]}>Chọn Sheet ngành:</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterChips}>
                  {availableSheets.map((s) => {
                    const active = selectedSheetName === s.name;
                    return (
                      <Pressable
                        key={s.name}
                        onPress={() => setSelectedSheetName(s.name)}
                        style={[
                          styles.filterChip,
                          {
                            backgroundColor: active ? theme.accentSoftBg : theme.wellBg,
                            borderColor: active ? theme.accent : theme.wellBorder,
                          },
                        ]}
                      >
                        <Text style={[styles.filterText, { color: active ? theme.accentText : theme.textSecondary }]}>
                          {s.name}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>

                <Text style={[styles.metaLabel, { color: theme.textSecondary }]}>Đặt tên mẫu lưu trong máy:</Text>
                <TextInput
                  value={templateLabel}
                  onChangeText={setTemplateLabel}
                  placeholder="VD: KTPM K2022"
                  placeholderTextColor={theme.textMuted}
                  style={[
                    styles.searchInput,
                    { backgroundColor: theme.inputBg, borderColor: theme.inputBorder, color: theme.textPrimary },
                  ]}
                />

                <Pressable
                  onPress={() => void handleConfirmImport()}
                  disabled={importing}
                  style={[styles.confirmBtn, { backgroundColor: theme.accentStrong }]}
                >
                  <Text style={styles.confirmBtnText}>
                    {importing ? 'Đang phân tích...' : 'Áp dụng & Lưu mẫu'}
                  </Text>
                </Pressable>
              </View>
            ) : null}
          </GlassSurface>
        </View>
      </Modal>

      {/* Reset confirmation modal */}
      <Modal
        visible={resetConfirmOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setResetConfirmOpen(false)}
      >
        <View style={[styles.modalScrim, { backgroundColor: theme.scrim }]}>
          <GlassSurface theme={theme} variant="modal" radius={24} style={styles.modalBox} contentStyle={styles.modalInner}>
            <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>
              Xóa dữ liệu Audit & Phương án nháp?
            </Text>
            <Text style={[styles.courseName, { color: theme.textSecondary }]}>
              Thao tác này chỉ đặt lại ghi chú miễn môn, danh sách ghim, lịch nháp và danh sách canh sĩ số trên máy. Dữ liệu trên cổng AAO không bị ảnh hưởng.
            </Text>
            <View style={styles.actionRow}>
              <Pressable
                onPress={() => setResetConfirmOpen(false)}
                style={[styles.resetBtn, styles.flex, { backgroundColor: theme.wellBg, borderColor: theme.wellBorder }]}
              >
                <Text style={[styles.resetBtnText, { color: theme.textPrimary }]}>Hủy</Text>
              </Pressable>
              <Pressable
                onPress={async () => {
                  setResetConfirmOpen(false);
                  await onResetPlanningData();
                }}
                style={[styles.confirmBtn, styles.flex, { backgroundColor: theme.danger }]}
              >
                <Text style={styles.confirmBtnText}>Xác nhận xóa</Text>
              </Pressable>
            </View>
          </GlassSurface>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  container: { gap: 12 },
  cardPad: { padding: 14, gap: 10 },
  blockPad: { padding: 13, gap: 8 },
  emptyPad: { padding: 20, alignItems: 'center', gap: 4 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  sectionTitle: { fontSize: 14.5, fontWeight: '800' },
  miniBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  miniBtnText: { fontSize: 11.5, fontWeight: '700' },
  presetGrid: { gap: 7 },
  presetChip: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
    gap: 2,
  },
  customChipRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  presetTitle: { fontSize: 12.5, fontWeight: '700' },
  presetSub: { fontSize: 10.5, fontWeight: '500' },
  ieltsRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 2 },
  metaLabel: { fontSize: 12, fontWeight: '700' },
  ieltsChips: { gap: 6 },
  ieltsChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  ieltsText: { fontSize: 11.5, fontWeight: '700' },
  kpiRow: { flexDirection: 'row', gap: 8 },
  kpiBox: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: 9,
    paddingHorizontal: 8,
    alignItems: 'center',
    gap: 2,
  },
  kpiLabel: { fontSize: 10, fontWeight: '600' },
  kpiValue: { fontSize: 16, fontWeight: '800', fontVariant: ['tabular-nums'] },
  progressTrack: { height: 7, borderRadius: 4, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 4 },
  summarySub: { fontSize: 11, fontWeight: '500' },
  actionRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  exportBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1,
  },
  exportBtnText: { fontSize: 12.5, fontWeight: '800' },
  resetBtn: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resetBtnText: { fontSize: 12, fontWeight: '700' },
  feedbackBox: { borderRadius: 14, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 9 },
  feedbackText: { fontSize: 12, fontWeight: '600' },
  filterWrap: { gap: 8 },
  searchInput: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
  },
  filterChips: { gap: 6 },
  filterChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  filterText: { fontSize: 11.5, fontWeight: '700' },
  suggestionControls: { gap: 6 },
  suggestionToggleRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  dismissedBox: { borderRadius: 12, borderWidth: 1, padding: 8 },
  dismissedChipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  restoreChip: { borderRadius: 999, borderWidth: 1, paddingHorizontal: 9, paddingVertical: 5 },
  restoreChipText: { fontSize: 10.5, fontWeight: '700' },
  emptyTitle: { fontSize: 14, fontWeight: '700' },
  blockHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  blockTitle: { fontSize: 13.5, fontWeight: '800', flex: 1 },
  blockProgress: { fontSize: 12, fontWeight: '800', fontVariant: ['tabular-nums'] },
  subGroupWarn: { fontSize: 11, fontWeight: '600' },
  courseList: { gap: 7 },
  courseRow: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 10,
    flexDirection: 'row',
    gap: 8,
    alignItems: 'flex-start',
  },
  courseMain: { flex: 1, gap: 3 },
  courseTop: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  courseCode: { fontSize: 12.5, fontWeight: '800' },
  courseCr: { fontSize: 11, fontWeight: '600' },
  subGroupTag: { fontSize: 10.5, fontWeight: '600' },
  badge: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999, borderWidth: 1 },
  badgeText: { fontSize: 10, fontWeight: '700' },
  courseName: { fontSize: 12, fontWeight: '500', lineHeight: 16 },
  courseMetaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  metaItem: { fontSize: 10.5, fontWeight: '700' },
  warnLine: { fontSize: 10.5, fontWeight: '600' },
  courseActions: { gap: 6 },
  iconActionBtn: {
    width: 30,
    height: 30,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  excessToggleBtn: {
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: 'dashed',
    paddingVertical: 8,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  excessToggleText: { fontSize: 11, fontWeight: '700' },
  mandatorySummaryBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 13,
    paddingVertical: 11,
    borderRadius: 18,
    borderWidth: 1,
  },
  mandatorySummaryInfo: { flex: 1, gap: 2 },
  mandatorySummaryTitle: { fontSize: 12.5, fontWeight: '800' },
  mandatorySummaryCodes: { fontSize: 11, fontWeight: '600' },
  mandatoryJumpBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
  },
  mandatoryJumpBtnText: { color: '#FFFFFF', fontSize: 11.5, fontWeight: '800' },
  mandatoryToggleBtn: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 5,
    marginTop: 4,
  },
  mandatoryToggleBtnText: { fontSize: 11, fontWeight: '800' },
  modalScrim: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 18 },
  modalBox: { width: '100%', maxWidth: 460 },
  modalInner: { padding: 18, gap: 12 },
  pickBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  pickBtnText: { fontSize: 13, fontWeight: '700' },
  gsRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sheetPicker: { gap: 8 },
  confirmBtn: {
    paddingVertical: 12,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
});
