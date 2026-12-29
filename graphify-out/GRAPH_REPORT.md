# Graph Report - MOODLE  (2026-12-30)

## Corpus Check
- 68 files · ~96,813 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 3 file(s) not represented in the graph (top: (none) 2, .example 1)

## Summary
- 929 nodes · 2721 edges · 47 communities (38 shown, 9 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 15 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `3f623513`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- dependencies
- pdfTranscriptParser.ts
- notificationsAndSync.ts
- RegistrationHubView.tsx
- tsconfig.json
- withEiuTlsTrust.js
- timetableLogic.ts
- Bước 2 — Cài `.ipa` từ Windows lên iPhone bằng Apple ID miễn phí (\$0)
- app.config.js
- with
- withIosFreeSideload.js
- registration/types.ts
- RegistrationHubView
- webProxyServer.mjs
- GradesTabView.tsx
- gradeLogic.ts
- expo-notifications
- buildStyledAuditXlsxBytes
- WeekAgendaView.tsx
- App.tsx
- googleAuth.native.ts
- timetableLogic.test.ts
- expo-sharing
- eiuApi.ts
- TimeSlotSearchView.tsx
- expo-status-bar
- src/storage.ts
- package.json
- logoutAndCleanup
- scripts
- schedulerEngine.ts
- AuditView.tsx
- StoredTimetableChange
- earlyGrades.test.ts
- @react-native-google-signin/google-signin
- earlyGradeResolver.ts
- grades/types.ts
- auditParser.ts
- ChangeHistoryModal.tsx
- DraftPlansAndLiveRegView.tsx
- builtInAuditPresets.ts
- diffTimetableChanges
- handleGoogleLogin
- expo-document-picker
- expo-file-system
- expo-secure-store
- react-dom@19.1.0

## God Nodes (most connected - your core abstractions)
1. `App()` - 68 edges
2. `normalizeCourseCode()` - 62 edges
3. `RegistrationHubView()` - 50 edges
4. `AutoSchedulerView()` - 29 edges
5. `solveRecommendedSchedules()` - 29 edges
6. `AppTheme` - 28 edges
7. `GradesTabView()` - 25 edges
8. `GlassSurface()` - 25 edges
9. `syncStudentGrades()` - 25 edges
10. `react-native` - 23 edges

## Surprising Connections (you probably didn't know these)
- `App()` --calls--> `AnimatedSegmentedBar()`  [EXTRACTED]
  App.tsx → src/components/AnimatedSegmentedBar.tsx
- `App()` --calls--> `ChangeHistoryModal()`  [EXTRACTED]
  App.tsx → src/components/ChangeHistoryModal.tsx
- `App()` --calls--> `ClassCard()`  [EXTRACTED]
  App.tsx → src/components/ClassCard.tsx
- `App()` --calls--> `GradesTabView()`  [EXTRACTED]
  App.tsx → src/components/GradesTabView.tsx
- `App()` --calls--> `BellIcon()`  [EXTRACTED]
  App.tsx → src/components/Icons.tsx

## Import Cycles
- None detected.

## Communities (47 total, 9 thin omitted)

### Community 0 - "dependencies"
Cohesion: 0.12
Nodes (17): dependencies, expo-background-task@~1.0.10, expo-linear-gradient@~15.0.8, @expo/metro-runtime@~6.1.2, expo-task-manager@~14.0.9, fflate@^0.8.4, react@19.1.0, react-native@0.81.5 (+9 more)

### Community 1 - "pdfTranscriptParser.ts"
Cohesion: 0.09
Nodes (39): ALL_VALID_LETTERS, boundedInflate(), bytesToLatin1(), concatChunks(), decodeBytesWithCMap(), decodeHexToken(), decodePdfLiteralBytes(), decodeUtf16BeHex() (+31 more)

### Community 2 - "notificationsAndSync.ts"
Cohesion: 0.17
Nodes (29): handleTestNotification(), fetchCurrentTimetable(), pruneCarryForwardEarlyGrades(), summarizeGradeAlerts(), deriveLoaiNganh(), EIU_TIMETABLE_BACKGROUND_SYNC, ensureNotificationSetup(), openOrFetchPrintedTranscriptPdf() (+21 more)

### Community 3 - "RegistrationHubView.tsx"
Cohesion: 0.16
Nodes (17): react, GridSearchIcon(), IconProps, RefreshIcon(), SparklesIcon(), arraysEqual(), commitLecturerInputs(), handleRunSolver() (+9 more)

### Community 4 - "tsconfig.json"
Cohesion: 0.12
Nodes (14): expo/tsconfig.base, compilerOptions, allowImportingTsExtensions, noEmit, strict, exclude, extends, compilerOptions (+6 more)

### Community 5 - "withEiuTlsTrust.js"
Cohesion: 0.22
Nodes (8): applyManifestNetworkSecurityConfig(), CERT_SOURCE_PATH, fs, NETWORK_SECURITY_CONFIG_XML, path, {
  withAndroidManifest,
  withDangerousMod,
  AndroidConfig,
}, withEiuTlsTrust(), writeAndroidTlsResources()

### Community 6 - "timetableLogic.ts"
Cohesion: 0.11
Nodes (28): GradeChange, buildChangeFingerprint(), HCMC_PARTS_FORMATTER, mergeChangeHistory(), SC_TABLE, TIMETABLE_CACHE_SCHEMA_VERSION, AuthMethod, AuthSession (+20 more)

### Community 7 - "Bước 2 — Cài `.ipa` từ Windows lên iPhone bằng Apple ID miễn phí (\$0)"
Cohesion: 0.12
Nodes (14): 1. Chứng chỉ SSL `GlobalSign Root R46` (chỉ cần nếu iPhone chạy iOS cũ < 18.7), 2. Đăng nhập AAO vs Google Sign-In trên bản Sideload, Bước 1 — Build `EIU-TKB-unsigned.ipa` bằng GitHub Actions, Bước 2 — Cài `.ipa` từ Windows lên iPhone bằng Apple ID miễn phí (\$0), Bước 3 — 2 lưu ý kỹ thuật riêng cho cổng trường EIU trên iPhone, Cách A — Sideloadly *(nhanh & dễ nhất lần đầu trên Windows, ~5 phút)*, Cách B — SideStore *(khuyên dùng lâu dài — tự gia hạn trên iPhone KHÔNG cần PC)*, Cách C — LiveContainer *(nếu đã hết suất 3 app của Apple ID miễn phí)* (+6 more)

### Community 9 - "with"
Cohesion: 0.07
Nodes (26): env, runs-on, steps, timeout-minutes, CI, EXPO_IOS_UNSIGNED, EXPO_NO_TELEMETRY, EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID (+18 more)

### Community 10 - "withIosFreeSideload.js"
Cohesion: 0.32
Nodes (7): expo@~54.0.0, injectUnsignedPodfilePostInstall(), stripUnsupportedFreeEntitlements(), UNSIGNED_PODFILE_SNIPPET, {
  withEntitlementsPlist,
  withPodfile,
  CodeGenerator,
}, withIosFreeSideload(), expo

### Community 11 - "registration/types.ts"
Cohesion: 0.06
Nodes (48): executeBatch(), ComboOption, fetchStudentCtdt(), RegistrationMutationOutcome, submitSectionRegistration(), TkbDoiTuongData, doDateRangesOverlap(), doMeetingsConflict() (+40 more)

### Community 12 - "RegistrationHubView"
Cohesion: 0.08
Nodes (42): RegistrationHubView(), handleAfterMutations(), handleDeleteCustomTemplate(), handleDismissCourseThisSemester(), handleResetPlanningData(), handleRestoreDismissedCourse(), handleSaveImportedTemplate(), handleTogglePin() (+34 more)

### Community 13 - "webProxyServer.mjs"
Cohesion: 0.08
Nodes (27): CERT_PATH, config, fs, { getDefaultConfig }, https, path, proxyEiuRequest(), R46_PEM (+19 more)

### Community 14 - "GradesTabView.tsx"
Cohesion: 0.09
Nodes (26): CUSTOM_CREDIT_OPTIONS, EMPTY_SIM, formatDelta(), formatNum(), formatScoreCompact(), formatSyncedAt(), getStatusBadgeStyle(), GradeFocusTarget (+18 more)

### Community 15 - "gradeLogic.ts"
Cohesion: 0.15
Nodes (29): handleAddCustomCourse(), handleApplyNumericOverride(), buildAfterSignature(), canonicalEquivKey(), detectScale10Factor(), diffGradeChanges(), extractComponents(), extractRawCode() (+21 more)

### Community 17 - "buildStyledAuditXlsxBytes"
Cohesion: 0.17
Nodes (16): buildStyledGradesXlsxBytes(), AuditExportInput, buildStyledAuditXlsxBytes(), shortTakenFlag(), statusLabel(), statusStylePair(), ReconciledCourseStatus, CellSpec (+8 more)

### Community 18 - "WeekAgendaView.tsx"
Cohesion: 0.12
Nodes (28): expo-linear-gradient, react-native, react-native-svg, AnimatedSegmentedBar(), AnimatedSegmentedBarProps, SegmentedOption, styles, ClassCard() (+20 more)

### Community 19 - "App.tsx"
Cohesion: 0.10
Nodes (32): App(), handleQuickToggleTheme(), handleSetGradeNotifMode(), handleSetTheme(), AppMainTab, formatSyncedAt(), formatTimeConfig(), GRADE_NOTIF_OPTIONS (+24 more)

### Community 20 - "googleAuth.native.ts"
Cohesion: 0.11
Nodes (21): ensureGoogleSigninConfigured(), GOOGLE_IOS_CLIENT_ID, GOOGLE_WEB_CLIENT_ID, isGoogleSignInConfigured(), signInInteractiveForAccessToken(), signInSilentlyForAccessToken(), signOutGoogleSafely(), ensureGoogleSigninConfigured() (+13 more)

### Community 21 - "timetableLogic.test.ts"
Cohesion: 0.11
Nodes (23): send(), encodeBytesBase64(), addDaysYmd(), AUTH_SESSION_SCHEMA_VERSION, fallbackPeriodTime(), firstNonEmpty(), formatNetworkFetchError(), generateUaHeader() (+15 more)

### Community 23 - "eiuApi.ts"
Cohesion: 0.12
Nodes (40): authenticatedPost(), authenticateWithSavedPassword(), AuthExpiredError, EIU_API_BASE_URL, EIU_BASE_URL, EIU_FORGET_PASS_URL, EIU_PORTAL_ORIGIN, encodeFormBody() (+32 more)

### Community 24 - "TimeSlotSearchView.tsx"
Cohesion: 0.18
Nodes (13): BellIcon(), PinIcon(), styles, TimeSlotSearchView(), TimeSlotSearchViewProps, BLOCK_PALETTE, styles, WEEKDAYS (+5 more)

### Community 26 - "src/storage.ts"
Cohesion: 0.12
Nodes (25): handleMarkAllChangesRead(), handleUpdateMorningTime(), BASE64_LOOKUP, base64ToBytes(), bytesToBase64(), decodeBase64ToBytes(), joinByteSafeChunks(), splitIntoByteSafeChunks() (+17 more)

### Community 27 - "package.json"
Cohesion: 0.18
Nodes (13): expo-blur@~15.0.8, devDependencies, @types/node@^22.15.0, @types/react@~19.1.0, typescript@^5.8.3, main, name, private (+5 more)

### Community 28 - "logoutAndCleanup"
Cohesion: 0.29
Nodes (7): handleClearChanges(), handleLogout(), logoutAndCleanup(), clearVolatileRegistrationCache(), clearCachedGrades(), clearCachedTimetable(), clearChangeHistory()

### Community 29 - "scripts"
Cohesion: 0.22
Nodes (9): scripts, android, ios, start, test, typecheck, web, web:build (+1 more)

### Community 30 - "schedulerEngine.ts"
Cohesion: 0.12
Nodes (37): AutoSchedulerView(), handleDismissAndResolve(), foldSearchText(), getEquivalentCourseCodes(), getMeetingPeriods(), computeScheduleMetrics(), deriveCanonicalSemesterKey(), findAuditCourseForOpenCode() (+29 more)

### Community 31 - "AuditView.tsx"
Cohesion: 0.16
Nodes (20): CheckIcon(), DownloadExcelIcon(), UploadIcon(), AuditFilter, AuditView(), handleImportGoogleSheet(), handlePickFile(), AuditViewProps (+12 more)

### Community 32 - "StoredTimetableChange"
Cohesion: 0.47
Nodes (6): CachedGrades, GradesSyncOutcome, PrintedPdfOpenOutcome, SyncOutcome, CachedTimetable, StoredTimetableChange

### Community 33 - "earlyGrades.test.ts"
Cohesion: 0.16
Nodes (8): fflate, BUILT_IN_AUDIT_PRESETS, asciiBytes(), buildMinimalFlatePdf(), concatBytes(), assertOoxmlInvariants(), getStrFromU8(), getUnzipSync()

### Community 35 - "earlyGradeResolver.ts"
Cohesion: 0.16
Nodes (18): analyzeHiddenGradeDiscrepancies(), buildRawSemesters(), computeRemainingSemesterHint(), EIU_4_TO_LETTER, HiddenGradeAnalysis, LETTER_TO_4_MAP, matchPdfRowsToHiddenCourses(), nearestEiuLetter() (+10 more)

### Community 36 - "grades/types.ts"
Cohesion: 0.15
Nodes (17): formatComponentsSummary(), formatDelta(), GradesExportInput, statusStylePair(), CanonicalAttempt, CourseGradeSource, DeducedHiddenGradeHint, EarlyPdfGradeEntry (+9 more)

### Community 37 - "auditParser.ts"
Cohesion: 0.16
Nodes (21): xlsx, handleConfirmImport(), collectExcludedTranscriptKeys(), isExcludedActivityCourseCode(), isExcludedTranscriptCourse(), parseNullableCredits(), parseSingleNullableNumber(), buildAuditFromAaoCtdt() (+13 more)

### Community 38 - "ChangeHistoryModal.tsx"
Cohesion: 0.20
Nodes (16): ChangeHistoryFilter, ChangeHistoryModal(), ChangeHistoryModalProps, formatDetectedTime(), getChangeMeta(), pad2(), styles, assignOverlapLanes() (+8 more)

### Community 39 - "DraftPlansAndLiveRegView.tsx"
Cohesion: 0.23
Nodes (13): CloseIcon(), ShieldCheckIcon(), DraftPlansAndLiveRegView(), DraftPlansAndLiveRegViewProps, styles, ItemResult, LiveRegistrationConfirmModal(), LiveRegistrationConfirmModalProps (+5 more)

### Community 40 - "builtInAuditPresets.ts"
Cohesion: 0.32
Nodes (15): attachTransitiveUnlockCounts(), buildCommLangArtsCourses(), buildDigitalElectiveBlock(), buildMmtK2023Program(), buildPmK2023Program(), buildPoliticalBlock(), buildSocialElectiveBlock(), buildUniversityElectiveBlock() (+7 more)

### Community 41 - "diffTimetableChanges"
Cohesion: 0.33
Nodes (10): buildChangeNotification(), collectSessionFieldDiffs(), describeRoomCompact(), diffTimetableChanges(), evaluatePair(), pairOneToOne(), extractTkbBaseKey(), formatPeriodSpan() (+2 more)

### Community 42 - "handleGoogleLogin"
Cohesion: 0.50
Nodes (5): handleGoogleLogin(), handlePasswordLogin(), bumpAuthEpoch(), bumpSessionEpoch(), registerBackgroundSyncTask()

## Knowledge Gaps
- **1 isolated node(s):** `expo/tsconfig.base`
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 224 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **9 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `normalizeCourseCode()` connect `gradeLogic.ts` to `pdfTranscriptParser.ts`, `earlyGrades.test.ts`, `RegistrationHubView.tsx`, `earlyGradeResolver.ts`, `auditParser.ts`, `builtInAuditPresets.ts`, `registration/types.ts`, `RegistrationHubView`, `App.tsx`, `src/storage.ts`, `schedulerEngine.ts`, `AuditView.tsx`?**
  _High betweenness centrality (0.080) - this node is a cross-community bridge._
- **What connects `expo/tsconfig.base` to the rest of the system?**
  _1 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `dependencies` be split into smaller, more focused modules?**
  _Cohesion score 0.11764705882352941 - nodes in this community are weakly interconnected._
- **Why does `react-native` connect `WeekAgendaView.tsx` to `dependencies`, `notificationsAndSync.ts`, `RegistrationHubView.tsx`, `ChangeHistoryModal.tsx`, `DraftPlansAndLiveRegView.tsx`, `GradesTabView.tsx`, `App.tsx`, `googleAuth.native.ts`, `eiuApi.ts`, `TimeSlotSearchView.tsx`, `src/storage.ts`, `package.json`, `AuditView.tsx`?**
  _High betweenness centrality (0.047) - this node is a cross-community bridge._
- **Should `pdfTranscriptParser.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.08974358974358974 - nodes in this community are weakly interconnected._
- **Why does `expo` connect `withIosFreeSideload.js` to `package.json`, `withEiuTlsTrust.js`, `App.tsx`, `webProxyServer.mjs`?**
  _High betweenness centrality (0.029) - this node is a cross-community bridge._
- **Should `tsconfig.json` be split into smaller, more focused modules?**
  _Cohesion score 0.125 - nodes in this community are weakly interconnected._