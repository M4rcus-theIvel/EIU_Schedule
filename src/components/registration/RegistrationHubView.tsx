import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { AuthExpiredError } from '../../eiuApi.ts';
import {
  ensureNotificationSetup,
  sendSeatAlertNotification,
  type GradesSyncOutcome,
} from '../../notificationsAndSync.ts';
import {
  fetchOpenOfferings,
  fetchRegisteredSections,
  fetchStudentCtdt,
  fetchStudentGrades,
} from '../../registration/aaoRegistrationApi.ts';
import {
  buildAuditFromAaoCtdt,
  isWaitingCourseEstimatedPass,
  reconcileAudit,
} from '../../registration/auditParser.ts';
import {
  getBuiltInAuditProgram,
  getEquivalentCourseCodes,
  normalizeCourseCode,
} from '../../registration/builtInAuditPresets.ts';
import {
  deriveCanonicalSemesterKey,
  findAuditCourseForOpenCode,
  findMatchingPinnedCode,
  groupOpenSectionsByExactCode,
  matchesLockedSection,
  positiveCredits,
  resolveOpenSectionsForCourse,
} from '../../registration/schedulerEngine.ts';
import { formatDateInHoChiMinh } from '../../timetableLogic.ts';
import {
  createDefaultRegistrationState,
  deleteCustomAuditTemplate,
  loadCustomAuditTemplates,
  loadRegistrationUserState,
  loadVolatileRegistrationCache,
  resetStudentRegistrationPlanningData,
  saveCustomAuditTemplate,
  saveRegistrationUserState,
  saveVolatileRegistrationCache,
} from '../../registration/storage.ts';
import type {
  AuditProgram,
  DraftSchedulePlan,
  EiuCtdtData,
  EiuGradesData,
  OpenCourseSection,
  OpenOfferingsSnapshot,
  ReconciledCourse,
  RecommendedSchedule,
  RegistrationUserState,
  SavedCustomAuditTemplate,
  SchedulerPreferences,
} from '../../registration/types.ts';
import type { AppTheme } from '../../theme.ts';
import type { ClassSession } from '../../types.ts';
import { AnimatedSegmentedBar } from '../AnimatedSegmentedBar.tsx';
import { RefreshIcon } from '../Icons.tsx';
import { GlassSurface } from '../LiquidGlass.tsx';
import { AuditView } from './AuditView.tsx';
import { AutoSchedulerView } from './AutoSchedulerView.tsx';
import { DraftPlansAndLiveRegView } from './DraftPlansAndLiveRegView.tsx';
import { TimeSlotSearchView } from './TimeSlotSearchView.tsx';

type SubTab = 'audit' | 'search' | 'scheduler' | 'plans';

interface RegistrationHubViewProps {
  theme: AppTheme;
  studentId: string;
  studentName: string;
  currentSessions: ClassSession[];
  currentSemesterCode?: number | null;
  externalGrades?: EiuGradesData | null;
  gradesLastSyncedAt?: string | null;
  onSyncGrades?: () => Promise<GradesSyncOutcome>;
  onAuthExpired?: () => void;
  onRefreshMainTimetable: () => Promise<void>;
}

const SUB_TABS: Array<{ id: SubTab; label: string }> = [
  { id: 'audit', label: 'Audit' },
  { id: 'search', label: 'Tìm giờ' },
  { id: 'scheduler', label: 'Gợi ý TKB' },
  { id: 'plans', label: 'Nháp & ĐK' },
];

export function RegistrationHubView({
  theme,
  studentId,
  studentName,
  currentSessions,
  currentSemesterCode = null,
  externalGrades = null,
  gradesLastSyncedAt = null,
  onSyncGrades,
  onAuthExpired,
  onRefreshMainTimetable,
}: RegistrationHubViewProps) {
  const { width } = useWindowDimensions();
  const isWide = width >= 960;

  const [subTab, setSubTab] = useState<SubTab>('audit');
  const subTabSlideX = useRef(new Animated.Value(0)).current;
  const subTabOpacity = useRef(new Animated.Value(1)).current;

  const handleSelectSubTab = useCallback(
    (next: SubTab) => {
      if (next === subTab) return;
      const oldIdx = SUB_TABS.findIndex((t) => t.id === subTab);
      const newIdx = SUB_TABS.findIndex((t) => t.id === next);
      const enterX = newIdx > oldIdx ? 18 : -18;
      setSubTab(next);
      subTabSlideX.setValue(enterX);
      subTabOpacity.setValue(0.72);
      Animated.parallel([
        Animated.spring(subTabSlideX, {
          toValue: 0,
          damping: 26,
          stiffness: 340,
          mass: 0.72,
          useNativeDriver: true,
        }),
        Animated.timing(subTabOpacity, {
          toValue: 1,
          duration: 160,
          useNativeDriver: true,
        }),
      ]).start();
    },
    [subTab, subTabOpacity, subTabSlideX],
  );
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState('');

  const [userState, setUserState] = useState<RegistrationUserState>(() =>
    createDefaultRegistrationState(studentId),
  );
  const [customTemplates, setCustomTemplates] = useState<SavedCustomAuditTemplate[]>([]);
  const [grades, setGrades] = useState<EiuGradesData | null>(null);
  const [ctdt, setCtdt] = useState<EiuCtdtData | null>(null);
  const [offerings, setOfferings] = useState<OpenOfferingsSnapshot | null>(null);
  const [registeredSections, setRegisteredSections] = useState<OpenCourseSection[]>([]);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const persistState = useCallback(
    (updater: (prev: RegistrationUserState) => RegistrationUserState) => {
      setUserState((prev) => {
        const next = updater(prev);
        void saveRegistrationUserState(studentId, next);
        return next;
      });
    },
    [studentId],
  );

  const effectiveGrades = externalGrades ?? grades;

  const syncAcademicData = useCallback(async (isInitialMount = false) => {
    setSyncing(true);
    setSyncError('');
    try {
      const recentExternalSync =
        isInitialMount &&
        Boolean(externalGrades) &&
        Boolean(gradesLastSyncedAt) &&
        Date.now() - new Date(gradesLastSyncedAt ?? '').getTime() < 60_000;

      const gradesPromise: Promise<EiuGradesData | null> | null = onSyncGrades
        ? recentExternalSync
          ? null
          : onSyncGrades().then((outcome) => {
              if (outcome.authExpired) {
                throw new AuthExpiredError(outcome.error);
              }
              if (outcome.ok && outcome.cache) {
                return outcome.cache.data;
              }
              if (outcome.error) {
                throw new Error(outcome.error);
              }
              return null;
            })
        : fetchStudentGrades();

      const [gradesRes, ctdtRes, offerRes, regRes] = await Promise.allSettled([
        gradesPromise ?? Promise.resolve(externalGrades),
        fetchStudentCtdt(),
        fetchOpenOfferings(),
        fetchRegisteredSections(),
      ]);

      if (!mountedRef.current) return;

      const fulfilledGrades =
        gradesRes.status === 'fulfilled' && gradesRes.value !== null ? gradesRes.value : null;
      const nextGrades = fulfilledGrades ?? effectiveGrades;
      const nextCtdt = ctdtRes.status === 'fulfilled' ? ctdtRes.value : ctdt;
      const nextOfferings = offerRes.status === 'fulfilled' ? offerRes.value : offerings;
      const nextRegistered = regRes.status === 'fulfilled' ? regRes.value.sections : registeredSections;

      if (fulfilledGrades) setGrades(fulfilledGrades);
      if (ctdtRes.status === 'fulfilled') setCtdt(ctdtRes.value);
      if (offerRes.status === 'fulfilled') setOfferings(offerRes.value);
      if (regRes.status === 'fulfilled') setRegisteredSections(regRes.value.sections);

      const failures = [gradesRes, ctdtRes, offerRes, regRes].filter(
        (r): r is PromiseRejectedResult => r.status === 'rejected',
      );
      if (failures.some((r) => r.reason instanceof AuthExpiredError)) {
        onAuthExpired?.();
      }
      if (failures.length === 4) {
        const firstReason = failures[0];
        setSyncError(
          firstReason.reason instanceof Error
            ? firstReason.reason.message
            : 'Không thể tải dữ liệu học vụ từ cổng AAO.',
        );
      } else {
        await saveVolatileRegistrationCache({
          studentId,
          grades: nextGrades,
          ctdt: nextCtdt,
          offerings: nextOfferings,
          registeredCodes: nextRegistered.map((s) => s.normalizedCode),
          updatedAt: new Date().toISOString(),
        });
      }
    } finally {
      if (mountedRef.current) setSyncing(false);
    }
  }, [studentId, effectiveGrades, externalGrades, gradesLastSyncedAt, onSyncGrades, onAuthExpired, ctdt, offerings, registeredSections]);

  // Initial load from local storage + background refresh
  useEffect(() => {
    let active = true;
    (async () => {
      const [storedState, storedTemplates, cached] = await Promise.all([
        loadRegistrationUserState(studentId),
        loadCustomAuditTemplates(),
        loadVolatileRegistrationCache(studentId),
      ]);
      if (!active) return;
      setUserState(storedState);
      setCustomTemplates(storedTemplates);
      if (cached) {
        if (!externalGrades) {
          setGrades(cached.grades);
        }
        setCtdt(cached.ctdt);
        setOfferings(cached.offerings);
      }
      setLoading(false);
      void syncAcademicData(true);
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studentId]);

  const checkWatchlistSeats = useCallback(async () => {
    if (userState.watchlist.length === 0) return;
    const latest = await fetchOpenOfferings();
    if (!mountedRef.current) return;
    setOfferings(latest);
    if (!latest.isLiveRegistrationOpen) return;

    const byId = new Map(latest.sections.map((s) => [s.idToHoc, s]));
    const nowIso = new Date().toISOString();
    const alerts: Array<{ code: string; name: string; group: string; rem: number }> = [];

    persistState((prev) => ({
      ...prev,
      watchlist: prev.watchlist.map((item) => {
        const live = byId.get(item.idToHoc);
        if (!live || live.remainingSeats === null) return item;
        const prevRem = item.lastKnownRemaining ?? 0;
        if (live.remainingSeats > 0 && prevRem <= 0) {
          alerts.push({
            code: item.subjectCode,
            name: item.subjectName,
            group: item.group,
            rem: live.remainingSeats,
          });
          return { ...item, lastKnownRemaining: live.remainingSeats, lastCheckedAt: nowIso, lastNotifiedAt: nowIso };
        }
        return { ...item, lastKnownRemaining: live.remainingSeats, lastCheckedAt: nowIso };
      }),
    }));

    for (const a of alerts) {
      await sendSeatAlertNotification(
        `Có chỗ trống: ${a.code} (${a.group})`,
        `${a.name} còn ${a.rem} slot trống — mở tab Nháp & ĐK để xác nhận.`,
      );
    }
  }, [userState.watchlist.length, persistState]);

  // Polite foreground polling for Web/open tab when watchlist has items (90s interval, paused when hidden)
  useEffect(() => {
    if (userState.watchlist.length === 0 || !offerings?.isLiveRegistrationOpen) return;
    const id = setInterval(() => {
      if (Platform.OS === 'web' && typeof document !== 'undefined' && document.visibilityState !== 'visible') {
        return;
      }
      void checkWatchlistSeats();
    }, 90_000);
    return () => clearInterval(id);
  }, [userState.watchlist.length, offerings?.isLiveRegistrationOpen, checkWatchlistSeats]);

  const activeProgram = useMemo<AuditProgram | null>(() => {
    const customHit = customTemplates.find((t) => t.id === userState.selectedPresetId);
    if (customHit) return customHit.program;

    if (userState.selectedPresetId === 'aao-auto-ctdt') {
      if (ctdt) return buildAuditFromAaoCtdt(ctdt, studentId);
      return getBuiltInAuditProgram('cit-pm-k2023');
    }

    return getBuiltInAuditProgram(userState.selectedPresetId) ?? getBuiltInAuditProgram('cit-pm-k2023');
  }, [userState.selectedPresetId, customTemplates, ctdt, studentId]);

  const todayYmd = formatDateInHoChiMinh(new Date());

  const activeRegisteredCourseCodes = useMemo(() => {
    const timetableHasActiveSessions = currentSessions.some(
      (s) => !s.isCancelled && (!s.date || s.date >= todayYmd),
    );
    if (!offerings?.isLiveRegistrationOpen && currentSessions.length > 0 && !timetableHasActiveSessions) {
      return [];
    }
    return registeredSections
      .filter((sec) => {
        if (sec.meetings.length === 0) return true;
        return !sec.meetings.every((m) => Boolean(m.endDateYmd) && m.endDateYmd < todayYmd);
      })
      .map((s) => s.normalizedCode);
  }, [currentSessions, offerings?.isLiveRegistrationOpen, registeredSections, todayYmd]);

  const showExcessElectivesOfCompletedGroups =
    userState.preferences.showExcessElectivesOfCompletedGroups === true;
  const estimateWaitingGradeAsPass = userState.preferences.estimateWaitingGradeAsPass !== false;
  const waitingGradePassOverrides = userState.waitingGradePassOverrides ?? {};

  const reconciledAudit = useMemo(() => {
    if (!activeProgram) return null;
    return reconcileAudit({
      program: activeProgram,
      grades: effectiveGrades,
      currentSessions,
      registeredCourseCodes: activeRegisteredCourseCodes,
      openSections: offerings?.sections ?? [],
      overrides: userState.manualOverrides,
      ieltsScore: userState.ieltsScore,
      estimateWaitingGradeAsPass,
      waitingGradePassOverrides,
      todayYmd,
    });
  }, [
    activeProgram,
    effectiveGrades,
    currentSessions,
    activeRegisteredCourseCodes,
    offerings,
    userState.manualOverrides,
    userState.ieltsScore,
    estimateWaitingGradeAsPass,
    waitingGradePassOverrides,
    todayYmd,
  ]);

  const semesterDismissKey = useMemo(
    () =>
      deriveCanonicalSemesterKey(
        offerings?.semesterCode,
        offerings?.semesterName,
        currentSemesterCode,
      ),
    [offerings?.semesterCode, offerings?.semesterName, currentSemesterCode],
  );

  const dismissedCourseCodes = useMemo(
    () => userState.dismissedCoursesBySemester?.[semesterDismissKey] ?? [],
    [userState.dismissedCoursesBySemester, semesterDismissKey],
  );

  const openByExactCode = useMemo(
    () => groupOpenSectionsByExactCode(offerings?.sections ?? []),
    [offerings?.sections],
  );

  const auditCourseByExactCode = useMemo(() => {
    const map = new Map<string, ReconciledCourse>();
    for (const c of reconciledAudit?.allCourses ?? []) {
      map.set(normalizeCourseCode(c.row.code), c);
    }
    return map;
  }, [reconciledAudit]);

  const computeMandatoryCredits = useCallback(
    (
      pinnedCodes: readonly string[],
      sectionLocks: Record<string, string> | undefined,
    ): number => {
      let total = 0;
      const seen = new Set<string>();
      for (const raw of pinnedCodes) {
        const norm = normalizeCourseCode(raw);
        if (!norm || seen.has(norm)) continue;
        seen.add(norm);
        const sections = resolveOpenSectionsForCourse(norm, openByExactCode);
        const lockToken = sectionLocks?.[norm];
        const lockedSec = lockToken
          ? sections.find((s) => matchesLockedSection(s, lockToken))
          : undefined;
        const auditRec = findAuditCourseForOpenCode(norm, auditCourseByExactCode);
        total += positiveCredits(lockedSec?.credits, sections[0]?.credits, auditRec?.row.credits);
      }
      return total;
    },
    [openByExactCode, auditCourseByExactCode],
  );

  const handleToggleShowExcessElectives = () => {
    persistState((prev) => ({
      ...prev,
      preferences: {
        ...prev.preferences,
        showExcessElectivesOfCompletedGroups: !(
          prev.preferences.showExcessElectivesOfCompletedGroups === true
        ),
      },
    }));
  };

  const handleToggleGlobalEstimateWaitingPass = () => {
    persistState((prev) => ({
      ...prev,
      preferences: {
        ...prev.preferences,
        estimateWaitingGradeAsPass: !(prev.preferences.estimateWaitingGradeAsPass !== false),
      },
      waitingGradePassOverrides: {},
    }));
  };

  const handleToggleSingleWaitingCoursePass = (courseCode: string) => {
    const norm = normalizeCourseCode(courseCode);
    if (!norm) return;
    persistState((prev) => {
      const globalDefault = prev.preferences.estimateWaitingGradeAsPass !== false;
      const current = isWaitingCourseEstimatedPass(
        norm,
        globalDefault,
        prev.waitingGradePassOverrides,
      );
      const nextOverrides = { ...(prev.waitingGradePassOverrides ?? {}) };
      for (const eq of getEquivalentCourseCodes(norm)) {
        delete nextOverrides[eq];
      }
      nextOverrides[norm] = !current;
      return {
        ...prev,
        waitingGradePassOverrides: nextOverrides,
      };
    });
  };

  const handleDismissCourseThisSemester = (courseCode: string) => {
    const norm = normalizeCourseCode(courseCode);
    if (!norm) return;
    persistState((prev) => {
      const map = { ...(prev.dismissedCoursesBySemester ?? {}) };
      const curr = map[semesterDismissKey] ?? [];
      if (!curr.includes(norm)) {
        map[semesterDismissKey] = [...curr, norm];
      }
      const matchedPin = findMatchingPinnedCode(norm, prev.preferences.pinnedCourseCodes);
      const nextLocks = { ...(prev.preferences.pinnedSectionIdsByCourse ?? {}) };
      if (matchedPin) {
        delete nextLocks[matchedPin];
      }
      delete nextLocks[norm];
      return {
        ...prev,
        dismissedCoursesBySemester: map,
        preferences: {
          ...prev.preferences,
          pinnedCourseCodes: matchedPin
            ? prev.preferences.pinnedCourseCodes.filter(
                (c) => normalizeCourseCode(c) !== matchedPin,
              )
            : prev.preferences.pinnedCourseCodes,
          pinnedSectionIdsByCourse: nextLocks,
        },
      };
    });
  };

  const handleRestoreDismissedCourse = (courseCode: string) => {
    const norm = normalizeCourseCode(courseCode);
    persistState((prev) => {
      const map = { ...(prev.dismissedCoursesBySemester ?? {}) };
      const nextList = (map[semesterDismissKey] ?? []).filter((c) => c !== norm);
      if (nextList.length > 0) map[semesterDismissKey] = nextList;
      else delete map[semesterDismissKey];
      return { ...prev, dismissedCoursesBySemester: map };
    });
  };

  const handleRestoreAllDismissedCourses = () => {
    persistState((prev) => {
      const map = { ...(prev.dismissedCoursesBySemester ?? {}) };
      delete map[semesterDismissKey];
      return { ...prev, dismissedCoursesBySemester: map };
    });
  };

  const activeDraft =
    userState.draftPlans.find((d) => d.id === userState.activeDraftId) ??
    userState.draftPlans[0] ??
    null;

  const activeDraftSections = useMemo(() => {
    const byId = new Map((offerings?.sections ?? []).map((s) => [s.idToHoc, s]));
    return (activeDraft?.sectionIds ?? [])
      .map((id) => byId.get(id))
      .filter((x): x is OpenCourseSection => Boolean(x));
  }, [activeDraft, offerings]);

  const watchedIds = useMemo(
    () => new Set(userState.watchlist.map((w) => w.idToHoc)),
    [userState.watchlist],
  );

  const handleAddMandatoryCourse = useCallback(
    (courseCode: string, lockToken?: string | null) => {
      const norm = normalizeCourseCode(courseCode);
      if (!norm) return;
      persistState((prev) => {
        const existing = findMatchingPinnedCode(norm, prev.preferences.pinnedCourseCodes);
        const canonical = existing ?? norm;
        const nextPinned = existing
          ? prev.preferences.pinnedCourseCodes
          : [...prev.preferences.pinnedCourseCodes, norm];

        const nextLocks = { ...(prev.preferences.pinnedSectionIdsByCourse ?? {}) };
        if (typeof lockToken === 'string' && lockToken.trim()) {
          nextLocks[canonical] = lockToken.trim();
        } else if (lockToken === null) {
          delete nextLocks[canonical];
        }

        const codesToUnexclude = new Set<string>([canonical, norm]);
        for (const eq of getEquivalentCourseCodes(canonical)) {
          if (eq === canonical || eq === norm || !auditCourseByExactCode.has(eq)) {
            codesToUnexclude.add(eq);
          }
        }

        const nextDismissedMap = { ...(prev.dismissedCoursesBySemester ?? {}) };
        if (nextDismissedMap[semesterDismissKey]) {
          const filtered = nextDismissedMap[semesterDismissKey].filter(
            (c) => !codesToUnexclude.has(normalizeCourseCode(c)),
          );
          if (filtered.length > 0) nextDismissedMap[semesterDismissKey] = filtered;
          else delete nextDismissedMap[semesterDismissKey];
        }

        const nextExcluded = prev.preferences.excludedCourseCodes.filter(
          (c) => !codesToUnexclude.has(normalizeCourseCode(c)),
        );
        const nextMandatoryCredits = computeMandatoryCredits(nextPinned, nextLocks);

        return {
          ...prev,
          dismissedCoursesBySemester: nextDismissedMap,
          preferences: {
            ...prev.preferences,
            pinnedCourseCodes: nextPinned,
            pinnedSectionIdsByCourse: nextLocks,
            excludedCourseCodes: nextExcluded,
            maxCredits: Math.max(prev.preferences.maxCredits, nextMandatoryCredits),
          },
        };
      });
    },
    [auditCourseByExactCode, computeMandatoryCredits, persistState, semesterDismissKey],
  );

  const handleRemoveMandatoryCourse = useCallback(
    (courseCode: string) => {
      const norm = normalizeCourseCode(courseCode);
      if (!norm) return;
      persistState((prev) => {
        const target = findMatchingPinnedCode(norm, prev.preferences.pinnedCourseCodes) ?? norm;
        const nextLocks = { ...(prev.preferences.pinnedSectionIdsByCourse ?? {}) };
        delete nextLocks[target];
        delete nextLocks[norm];
        return {
          ...prev,
          preferences: {
            ...prev.preferences,
            pinnedCourseCodes: prev.preferences.pinnedCourseCodes.filter(
              (c) => normalizeCourseCode(c) !== target,
            ),
            pinnedSectionIdsByCourse: nextLocks,
          },
        };
      });
    },
    [persistState],
  );

  const handleClearAllMandatoryCourses = useCallback(() => {
    persistState((prev) => ({
      ...prev,
      preferences: {
        ...prev.preferences,
        pinnedCourseCodes: [],
        pinnedSectionIdsByCourse: {},
      },
    }));
  }, [persistState]);

  const handleSetMandatorySectionLock = useCallback(
    (courseCode: string, lockToken: string | null) => {
      const norm = normalizeCourseCode(courseCode);
      if (!norm) return;
      persistState((prev) => {
        const existing = findMatchingPinnedCode(norm, prev.preferences.pinnedCourseCodes);
        const canonical = existing ?? norm;
        const nextPinned = existing
          ? prev.preferences.pinnedCourseCodes
          : [...prev.preferences.pinnedCourseCodes, norm];
        const nextLocks = { ...(prev.preferences.pinnedSectionIdsByCourse ?? {}) };
        if (lockToken && lockToken.trim()) {
          nextLocks[canonical] = lockToken.trim();
        } else {
          delete nextLocks[canonical];
        }
        const nextMandatoryCredits = computeMandatoryCredits(nextPinned, nextLocks);
        return {
          ...prev,
          preferences: {
            ...prev.preferences,
            pinnedCourseCodes: nextPinned,
            pinnedSectionIdsByCourse: nextLocks,
            maxCredits: Math.max(prev.preferences.maxCredits, nextMandatoryCredits),
          },
        };
      });
    },
    [computeMandatoryCredits, persistState],
  );

  const handleTogglePin = (courseCode: string) => {
    const norm = normalizeCourseCode(courseCode);
    if (!norm) return;
    if (findMatchingPinnedCode(norm, userState.preferences.pinnedCourseCodes)) {
      handleRemoveMandatoryCourse(norm);
    } else {
      handleAddMandatoryCourse(norm);
    }
  };

  const handleToggleWaive = (courseCode: string) => {
    const norm = normalizeCourseCode(courseCode);
    persistState((prev) => {
      const nextOverrides = { ...prev.manualOverrides };
      if (nextOverrides[norm]) {
        delete nextOverrides[norm];
      } else {
        nextOverrides[norm] = { status: 'waived', updatedAt: new Date().toISOString() };
      }
      return { ...prev, manualOverrides: nextOverrides };
    });
  };

  const handleSaveImportedTemplate = async (program: AuditProgram, label: string) => {
    const tpl: SavedCustomAuditTemplate = {
      id: `tpl-${Date.now().toString(36)}`,
      label,
      majorCode: program.majorCode,
      cohortLabel: program.cohortLabel,
      savedAt: new Date().toISOString(),
      program: { ...program, source: 'custom_template' },
    };
    const updated = await saveCustomAuditTemplate(tpl);
    setCustomTemplates(updated);
    persistState((prev) => ({ ...prev, selectedPresetId: tpl.id }));
  };

  const handleDeleteCustomTemplate = async (templateId: string) => {
    const updated = await deleteCustomAuditTemplate(templateId);
    setCustomTemplates(updated);
    if (userState.selectedPresetId === templateId) {
      persistState((prev) => ({ ...prev, selectedPresetId: 'cit-pm-k2023' }));
    }
  };

  const handleAddSectionToDraft = (sec: OpenCourseSection) => {
    persistState((prev) => {
      let drafts = [...prev.draftPlans];
      let targetId = prev.activeDraftId ?? drafts[0]?.id ?? null;
      if (!targetId) {
        const newDraft: DraftSchedulePlan = {
          id: `draft-${Date.now().toString(36)}`,
          name: 'Phương án A',
          semesterName: offerings?.semesterName ?? '',
          sectionIds: [],
          backupSectionIdsByCourse: {},
          updatedAt: new Date().toISOString(),
        };
        drafts = [newDraft];
        targetId = newDraft.id;
      }
      drafts = drafts.map((d) => {
        if (d.id !== targetId) return d;
        if (d.sectionIds.includes(sec.idToHoc)) return d;
        return { ...d, sectionIds: [...d.sectionIds, sec.idToHoc], updatedAt: new Date().toISOString() };
      });
      return { ...prev, draftPlans: drafts, activeDraftId: targetId };
    });
  };

  const handleSaveRecommendationAsDraft = (rec: RecommendedSchedule) => {
    const labelLetter = String.fromCharCode(65 + (userState.draftPlans.length % 26));
    const backupIds: Record<string, string[]> = {};
    for (const [k, list] of Object.entries(rec.backupSectionsByCourse)) {
      backupIds[k] = list.map((s) => s.idToHoc);
    }
    const newPlan: DraftSchedulePlan = {
      id: `draft-${Date.now().toString(36)}`,
      name: `Phương án ${labelLetter}`,
      semesterName: offerings?.semesterName ?? '',
      sectionIds: rec.sections.map((s) => s.idToHoc),
      backupSectionIdsByCourse: backupIds,
      updatedAt: new Date().toISOString(),
    };
    persistState((prev) => ({
      ...prev,
      draftPlans: [newPlan, ...prev.draftPlans].slice(0, 8),
      activeDraftId: newPlan.id,
    }));
    setSubTab('plans');
  };

  const handleToggleWatch = async (sec: OpenCourseSection) => {
    if (watchedIds.has(sec.idToHoc)) {
      persistState((prev) => ({
        ...prev,
        watchlist: prev.watchlist.filter((w) => w.idToHoc !== sec.idToHoc),
      }));
      return;
    }
    // Request notification permission only from an explicit user gesture
    void ensureNotificationSetup(true);
    persistState((prev) => ({
      ...prev,
      watchlist: [
        {
          idToHoc: sec.idToHoc,
          subjectCode: sec.subjectCode,
          subjectName: sec.subjectName,
          group: sec.group,
          addedAt: new Date().toISOString(),
          lastKnownRemaining: sec.remainingSeats,
        },
        ...prev.watchlist,
      ],
    }));
  };

  const handleAfterMutations = async () => {
    await Promise.allSettled([
      fetchRegisteredSections().then((r) => setRegisteredSections(r.sections)),
      fetchOpenOfferings().then((o) => setOfferings(o)),
      onRefreshMainTimetable(),
    ]);
  };

  const handleResetPlanningData = async () => {
    await resetStudentRegistrationPlanningData(studentId);
    setUserState(createDefaultRegistrationState(studentId));
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={theme.accent} size="large" />
        <Text style={[styles.statusText, { color: theme.textMuted }]}>
          Đang tải dữ liệu Audit & Đăng ký...
        </Text>
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.flex}
      contentContainerStyle={[styles.scrollContent, isWide && styles.scrollContentWide]}
      showsVerticalScrollIndicator={false}
    >
      {/* Top Status & Sync Card */}
      <GlassSurface theme={theme} variant="chrome" radius={20} contentStyle={styles.syncBar}>
        <View style={styles.flex}>
          <Text style={[styles.syncTitle, { color: theme.textPrimary }]}>
            {offerings?.semesterName || 'Chưa đồng bộ học kỳ'}
          </Text>
          <Text style={[styles.syncSub, { color: theme.textMuted }]}>
            {offerings
              ? `${offerings.sourceLabel} · ${offerings.sections.length} nhóm lớp`
              : 'Bấm làm mới để tải bảng điểm & môn mở từ AAO'}
          </Text>
        </View>
        <Pressable
          onPress={() => void syncAcademicData(false)}
          disabled={syncing}
          style={[styles.refreshBtn, { backgroundColor: theme.accentSoftBg, borderColor: theme.accentSoftBorder }]}
        >
          {syncing ? (
            <ActivityIndicator size="small" color={theme.accent} />
          ) : (
            <RefreshIcon size={14} color={theme.accent} />
          )}
          <Text style={[styles.refreshText, { color: theme.accentText }]}>
            {syncing ? 'Đang tải' : 'Đồng bộ'}
          </Text>
        </Pressable>
      </GlassSurface>

      {syncError ? (
        <View style={[styles.errBanner, { backgroundColor: theme.dangerSoftBg, borderColor: theme.dangerSoftBorder }]}>
          <Text style={[styles.errText, { color: theme.dangerText }]}>{syncError}</Text>
        </View>
      ) : null}

      {/* Sub-tab Animated Sliding Pill Bar */}
      <AnimatedSegmentedBar<SubTab>
        options={SUB_TABS}
        value={subTab}
        onChange={handleSelectSubTab}
        theme={theme}
        variant="accentSoft"
        radius={999}
        itemHeight={34}
        pad={4}
        textSize={11.5}
      />

      {/* Active Sub-view with directional slide/fade */}
      <Animated.View
        style={{
          transform: [{ translateX: subTabSlideX }],
          opacity: subTabOpacity,
        }}
      >
        {subTab === 'audit' ? (
          <AuditView
            theme={theme}
            studentId={studentId}
            studentName={studentName}
            audit={reconciledAudit}
            selectedPresetId={userState.selectedPresetId}
            customTemplates={customTemplates}
            ieltsScore={userState.ieltsScore}
            pinnedCodes={userState.preferences.pinnedCourseCodes}
            pinnedSectionIdsByCourse={userState.preferences.pinnedSectionIdsByCourse ?? {}}
            openSections={offerings?.sections ?? []}
            overrides={userState.manualOverrides}
            showExcessElectivesOfCompletedGroups={showExcessElectivesOfCompletedGroups}
            estimateWaitingGradeAsPass={estimateWaitingGradeAsPass}
            dismissedCourseCodes={dismissedCourseCodes}
            onToggleShowExcessElectives={handleToggleShowExcessElectives}
            onToggleGlobalEstimateWaitingPass={handleToggleGlobalEstimateWaitingPass}
            onToggleSingleWaitingCoursePass={handleToggleSingleWaitingCoursePass}
            onDismissCourse={handleDismissCourseThisSemester}
            onRestoreDismissedCourse={handleRestoreDismissedCourse}
            onRestoreAllDismissedCourses={handleRestoreAllDismissedCourses}
            onSelectPreset={(presetId) => persistState((p) => ({ ...p, selectedPresetId: presetId }))}
            onSaveImportedTemplate={handleSaveImportedTemplate}
            onDeleteCustomTemplate={handleDeleteCustomTemplate}
            onChangeIelts={(score) => persistState((p) => ({ ...p, ieltsScore: score }))}
            onTogglePin={handleTogglePin}
            onToggleWaive={handleToggleWaive}
            onOpenScheduler={() => handleSelectSubTab('scheduler')}
            onResetPlanningData={handleResetPlanningData}
          />
        ) : null}

        {subTab === 'search' ? (
          <TimeSlotSearchView
            theme={theme}
            audit={reconciledAudit}
            openSections={offerings?.sections ?? []}
            activeDraftSections={activeDraftSections}
            watchedIds={watchedIds}
            showExcessElectivesOfCompletedGroups={showExcessElectivesOfCompletedGroups}
            dismissedCourseCodes={dismissedCourseCodes}
            onAddSectionToDraft={handleAddSectionToDraft}
            onToggleWatchSection={(sec) => void handleToggleWatch(sec)}
          />
        ) : null}

        {subTab === 'scheduler' ? (
          <AutoSchedulerView
            theme={theme}
            audit={reconciledAudit}
            openSections={offerings?.sections ?? []}
            preferences={userState.preferences}
            estimateWaitingGradeAsPass={estimateWaitingGradeAsPass}
            dismissedCourseCodes={dismissedCourseCodes}
            onToggleShowExcessElectives={handleToggleShowExcessElectives}
            onToggleGlobalEstimateWaitingPass={handleToggleGlobalEstimateWaitingPass}
            onToggleSingleWaitingCoursePass={handleToggleSingleWaitingCoursePass}
            onDismissCourse={handleDismissCourseThisSemester}
            onRestoreDismissedCourse={handleRestoreDismissedCourse}
            onRestoreAllDismissedCourses={handleRestoreAllDismissedCourses}
            onUpdatePreferences={(next: SchedulerPreferences) =>
              persistState((p) => ({ ...p, preferences: next }))
            }
            onAddMandatoryCourse={handleAddMandatoryCourse}
            onRemoveMandatoryCourse={handleRemoveMandatoryCourse}
            onClearAllMandatoryCourses={handleClearAllMandatoryCourses}
            onSetMandatorySectionLock={handleSetMandatorySectionLock}
            onSaveRecommendationAsDraft={handleSaveRecommendationAsDraft}
          />
        ) : null}

        {subTab === 'plans' ? (
          <DraftPlansAndLiveRegView
            theme={theme}
            offerings={offerings}
            registeredSections={registeredSections}
            draftPlans={userState.draftPlans}
            activeDraftId={userState.activeDraftId}
            watchlist={userState.watchlist}
            onSelectDraft={(draftId) => persistState((p) => ({ ...p, activeDraftId: draftId }))}
            onCreateEmptyDraft={() => {
              const letter = String.fromCharCode(65 + (userState.draftPlans.length % 26));
              const newDraft: DraftSchedulePlan = {
                id: `draft-${Date.now().toString(36)}`,
                name: `Phương án ${letter}`,
                semesterName: offerings?.semesterName ?? '',
                sectionIds: [],
                backupSectionIdsByCourse: {},
                updatedAt: new Date().toISOString(),
              };
              persistState((p) => ({ ...p, draftPlans: [newDraft, ...p.draftPlans], activeDraftId: newDraft.id }));
            }}
            onDeleteDraft={(draftId) =>
              persistState((p) => {
                const next = p.draftPlans.filter((d) => d.id !== draftId);
                return { ...p, draftPlans: next, activeDraftId: next[0]?.id ?? null };
              })
            }
            onRemoveSectionFromDraft={(sectionId) =>
              persistState((p) => ({
                ...p,
                draftPlans: p.draftPlans.map((d) =>
                  d.id === (activeDraft?.id ?? '')
                    ? { ...d, sectionIds: d.sectionIds.filter((id) => id !== sectionId) }
                    : d,
                ),
              }))
            }
            onSwapWithBackup={(oldId, backupId) =>
              persistState((p) => ({
                ...p,
                draftPlans: p.draftPlans.map((d) => {
                  if (d.id !== (activeDraft?.id ?? '')) return d;
                  return {
                    ...d,
                    sectionIds: d.sectionIds.map((id) => (id === oldId ? backupId : id)),
                  };
                }),
              }))
            }
            onRemoveWatch={(idToHoc) =>
              persistState((p) => ({
                ...p,
                watchlist: p.watchlist.filter((w) => w.idToHoc !== idToHoc),
              }))
            }
            onCheckWatchlistNow={checkWatchlistSeats}
            onAfterMutations={handleAfterMutations}
          />
        ) : null}
      </Animated.View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 10 },
  statusText: { fontSize: 13, fontWeight: '600' },
  scrollContent: { gap: 12, paddingTop: 2, paddingBottom: 110 },
  scrollContentWide: { paddingHorizontal: 12 },
  syncBar: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 11 },
  syncTitle: { fontSize: 13.5, fontWeight: '800' },
  syncSub: { fontSize: 11, fontWeight: '500' },
  refreshBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  refreshText: { fontSize: 11.5, fontWeight: '700' },
  errBanner: { borderRadius: 14, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 8 },
  errText: { fontSize: 11.5, fontWeight: '600' },
  subTabBar: { flexDirection: 'row', padding: 4, gap: 4 },
  subTabBtn: {
    flex: 1,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  subTabText: { fontSize: 11.5, fontWeight: '800' },
});
