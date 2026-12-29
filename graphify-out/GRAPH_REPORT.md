# Graph Report - MOODLE  (2026-12-30)

## Corpus Check
- 67 files · ~94,705 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 3 file(s) not represented in the graph (top: (none) 2, .example 1)

## Summary
- 923 nodes · 2666 edges · 40 communities (32 shown, 8 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 15 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `a1967ec3`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- dependencies
- pdfTranscriptParser.ts
- notificationsAndSync.ts
- AutoSchedulerView.tsx
- tsconfig.json
- withEiuTlsTrust.js
- timetableLogic.ts
- Bước 2 — Cài `.ipa` từ Windows lên iPhone bằng Apple ID miễn phí (\$0)
- app.config.js
- with
- withIosFreeSideload.js
- registration/types.ts
- RegistrationHubView.tsx
- webProxyServer.mjs
- GradesTabView.tsx
- gradeLogic.ts
- expo-notifications
- buildStyledAuditXlsxBytes
- Icons.tsx
- App.tsx
- googleAuth.native.ts
- normalizeCourseCode
- expo-sharing
- eiuApi.ts
- schedulerEngine.ts
- expo-status-bar
- src/storage.ts
- package.json
- logoutAndCleanup
- scripts
- solveRecommendedSchedules
- AuditView.tsx
- StoredTimetableChange
- expo-blur
- @react-native-google-signin/google-signin
- earlyGradeResolver.ts
- grades/types.ts
- auditParser.ts
- @expo/metro-runtime@~6.1.2
- react-native-svg

## God Nodes (most connected - your core abstractions)
1. `App()` - 65 edges
2. `normalizeCourseCode()` - 56 edges
3. `RegistrationHubView()` - 50 edges
4. `AutoSchedulerView()` - 29 edges
5. `solveRecommendedSchedules()` - 29 edges
6. `AppTheme` - 28 edges
7. `GradesTabView()` - 25 edges
8. `GlassSurface()` - 25 edges
9. `syncStudentGrades()` - 25 edges
10. `react-native` - 23 edges

## Surprising Connections (you probably didn't know these)
- `App()` --calls--> `GradesTabView()`  [EXTRACTED]
  App.tsx → src/components/GradesTabView.tsx
- `App()` --calls--> `exportPdfBytes()`  [EXTRACTED]
  App.tsx → src/registration/fileExport.ts
- `App()` --calls--> `AnimatedSegmentedBar()`  [EXTRACTED]
  App.tsx → src/components/AnimatedSegmentedBar.tsx
- `App()` --calls--> `ChangeHistoryModal()`  [EXTRACTED]
  App.tsx → src/components/ChangeHistoryModal.tsx
- `App()` --calls--> `ClassCard()`  [EXTRACTED]
  App.tsx → src/components/ClassCard.tsx

## Import Cycles
- None detected.

## Communities (40 total, 8 thin omitted)

### Community 0 - "dependencies"
Cohesion: 0.11
Nodes (18): dependencies, expo-background-task@~1.0.10, expo-file-system@~19.0.24, expo-linear-gradient@~15.0.8, expo-task-manager@~14.0.9, fflate@^0.8.4, react@19.1.0, react-dom@19.1.0 (+10 more)

### Community 1 - "pdfTranscriptParser.ts"
Cohesion: 0.07
Nodes (49): ALL_VALID_LETTERS, boundedInflate(), bytesToLatin1(), concatChunks(), decodeBytesWithCMap(), decodeHexToken(), decodePdfLiteralBytes(), decodeUtf16BeHex() (+41 more)

### Community 2 - "notificationsAndSync.ts"
Cohesion: 0.12
Nodes (41): handleGoogleLogin(), handlePasswordLogin(), bumpAuthEpoch(), fetchCurrentTimetable(), analyzeHiddenGradeDiscrepancies(), buildRawSemesters(), matchPdfRowsToHiddenCourses(), pruneCarryForwardEarlyGrades() (+33 more)

### Community 3 - "AutoSchedulerView.tsx"
Cohesion: 0.17
Nodes (12): GridSearchIcon(), SparklesIcon(), arraysEqual(), AutoSchedulerView(), commitLecturerInputs(), handleRunSolver(), foldSearchText(), parseLecturerList() (+4 more)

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
Cohesion: 0.05
Nodes (74): ChangeHistoryFilter, ChangeHistoryModal(), ChangeHistoryModalProps, formatDetectedTime(), getChangeMeta(), pad2(), styles, send() (+66 more)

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
Cohesion: 0.09
Nodes (35): ComboOption, RegistrationMutationOutcome, TkbDoiTuongData, doDateRangesOverlap(), normalizeDkmhOfferings(), normalizeSingleDkmhSection(), normalizeTkbHocKyFallback(), parseClockMinutes() (+27 more)

### Community 12 - "RegistrationHubView.tsx"
Cohesion: 0.14
Nodes (26): handleDeleteCustomTemplate(), handleResetPlanningData(), handleSaveImportedTemplate(), RegistrationHubViewProps, styles, SUB_TABS, SubTab, suggestPresetIdFromStudentId() (+18 more)

### Community 13 - "webProxyServer.mjs"
Cohesion: 0.07
Nodes (27): CERT_PATH, config, fs, { getDefaultConfig }, https, path, proxyEiuRequest(), R46_PEM (+19 more)

### Community 14 - "GradesTabView.tsx"
Cohesion: 0.12
Nodes (18): CUSTOM_CREDIT_OPTIONS, EMPTY_SIM, formatDelta(), formatNum(), formatScoreCompact(), formatSyncedAt(), getStatusBadgeStyle(), GradeFocusTarget (+10 more)

### Community 15 - "gradeLogic.ts"
Cohesion: 0.15
Nodes (28): handleAddCustomCourse(), handleApplyNumericOverride(), handleSetOverrideLetter(), buildAfterSignature(), CanonicalAttempt, canonicalEquivKey(), detectScale10Factor(), diffGradeChanges() (+20 more)

### Community 17 - "buildStyledAuditXlsxBytes"
Cohesion: 0.12
Nodes (23): handleExportExcel(), handleExportExcel(), buildStyledGradesXlsxBytes(), AuditExportInput, buildStyledAuditXlsxBytes(), shortTakenFlag(), statusLabel(), statusStylePair() (+15 more)

### Community 18 - "Icons.tsx"
Cohesion: 0.07
Nodes (60): expo-linear-gradient, react, react-native, AnimatedSegmentedBar(), AnimatedSegmentedBarProps, SegmentedOption, styles, ClassCard() (+52 more)

### Community 19 - "App.tsx"
Cohesion: 0.10
Nodes (35): App(), handleQuickToggleTheme(), handleSetGradeNotifMode(), handleSetTheme(), handleTestNotification(), handleUpdateMorningTime(), AppMainTab, formatSyncedAt() (+27 more)

### Community 20 - "googleAuth.native.ts"
Cohesion: 0.10
Nodes (23): ensureGoogleSigninConfigured(), GOOGLE_IOS_CLIENT_ID, GOOGLE_WEB_CLIENT_ID, isGoogleSignInConfigured(), signInInteractiveForAccessToken(), signInSilentlyForAccessToken(), signOutGoogleSafely(), ensureGoogleSigninConfigured() (+15 more)

### Community 21 - "normalizeCourseCode"
Cohesion: 0.16
Nodes (17): handleDismissAndResolve(), RegistrationHubView(), handleAfterMutations(), handleDismissCourseThisSemester(), handleRestoreDismissedCourse(), handleTogglePin(), handleToggleSingleWaitingCoursePass(), handleToggleWaive() (+9 more)

### Community 23 - "eiuApi.ts"
Cohesion: 0.18
Nodes (30): authenticatedPost(), authenticateWithSavedPassword(), AuthExpiredError, EIU_API_BASE_URL, EIU_BASE_URL, EIU_PORTAL_ORIGIN, encodeFormBody(), exchangeGoogleAccessToken() (+22 more)

### Community 24 - "schedulerEngine.ts"
Cohesion: 0.24
Nodes (15): AutoSchedulerViewProps, doMeetingsConflict(), doSectionsConflict(), getMeetingPeriods(), deriveCanonicalSemesterKey(), findSectionsFittingTimeFilter(), generateRecommendedSchedules(), isAuditCourseSuggestible() (+7 more)

### Community 26 - "src/storage.ts"
Cohesion: 0.14
Nodes (21): handleClearChanges(), handleMarkAllChangesRead(), clearChangeHistory(), DEFAULT_MORNING_TIME, deleteSecureItem(), enqueueHistoryMutation(), getSecureItem(), getSecureOptions() (+13 more)

### Community 27 - "package.json"
Cohesion: 0.15
Nodes (15): expo-document-picker@~14.0.8, expo-secure-store@~15.0.8, devDependencies, @types/node@^22.15.0, @types/react@~19.1.0, typescript@^5.8.3, main, name (+7 more)

### Community 28 - "logoutAndCleanup"
Cohesion: 0.33
Nodes (6): handleLogout(), signOutGoogleSafely(), logoutAndCleanup(), clearVolatileRegistrationCache(), clearCachedGrades(), clearCachedTimetable()

### Community 29 - "scripts"
Cohesion: 0.22
Nodes (9): scripts, android, ios, start, test, typecheck, web, web:build (+1 more)

### Community 30 - "solveRecommendedSchedules"
Cohesion: 0.19
Nodes (20): computeScheduleMetrics(), findAuditCourseForOpenCode(), getSectionLockKey(), minSubGroupCredits(), satisfiesCoreqs(), sectionTimeSignature(), solveRecommendedSchedules(), canPickCourseIntoBuckets() (+12 more)

### Community 31 - "AuditView.tsx"
Cohesion: 0.16
Nodes (20): CheckIcon(), DownloadExcelIcon(), UploadIcon(), AuditFilter, AuditView(), handleImportGoogleSheet(), handlePickFile(), AuditViewProps (+12 more)

### Community 32 - "StoredTimetableChange"
Cohesion: 0.47
Nodes (6): CachedGrades, GradesSyncOutcome, PrintedPdfOpenOutcome, SyncOutcome, CachedTimetable, StoredTimetableChange

### Community 35 - "earlyGradeResolver.ts"
Cohesion: 0.13
Nodes (16): computeRemainingSemesterHint(), EIU_4_TO_LETTER, HiddenGradeAnalysis, LETTER_TO_4_MAP, nearestEiuLetter(), NON_GPA_LETTERS, parseNum(), RawCourseLite (+8 more)

### Community 36 - "grades/types.ts"
Cohesion: 0.15
Nodes (17): formatComponentsSummary(), formatDelta(), GradesExportInput, statusStylePair(), CourseGradeSource, DeducedHiddenGradeHint, EarlyPdfGradeEntry, GpaSimCourseOverride (+9 more)

### Community 37 - "auditParser.ts"
Cohesion: 0.07
Nodes (51): xlsx@^0.18.5, xlsx, handleConfirmImport(), buildAuditFromAaoCtdt(), buildGradeLookup(), cellStr(), detectCoupledSequenceGroup(), extractRequiredSubGroups() (+43 more)

## Knowledge Gaps
- **1 isolated node(s):** `expo/tsconfig.base`
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 224 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **8 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `normalizeCourseCode()` connect `normalizeCourseCode` to `pdfTranscriptParser.ts`, `notificationsAndSync.ts`, `earlyGradeResolver.ts`, `AutoSchedulerView.tsx`, `auditParser.ts`, `registration/types.ts`, `RegistrationHubView.tsx`, `gradeLogic.ts`, `Icons.tsx`, `schedulerEngine.ts`, `src/storage.ts`, `solveRecommendedSchedules`, `AuditView.tsx`?**
  _High betweenness centrality (0.061) - this node is a cross-community bridge._
- **What connects `expo/tsconfig.base` to the rest of the system?**
  _1 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `dependencies` be split into smaller, more focused modules?**
  _Cohesion score 0.1111111111111111 - nodes in this community are weakly interconnected._
- **Why does `react-native` connect `Icons.tsx` to `dependencies`, `notificationsAndSync.ts`, `AutoSchedulerView.tsx`, `timetableLogic.ts`, `RegistrationHubView.tsx`, `GradesTabView.tsx`, `buildStyledAuditXlsxBytes`, `App.tsx`, `googleAuth.native.ts`, `eiuApi.ts`, `src/storage.ts`, `package.json`, `AuditView.tsx`?**
  _High betweenness centrality (0.049) - this node is a cross-community bridge._
- **Should `pdfTranscriptParser.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.06748911465892599 - nodes in this community are weakly interconnected._
- **Why does `RegistrationHubView()` connect `normalizeCourseCode` to `notificationsAndSync.ts`, `AutoSchedulerView.tsx`, `auditParser.ts`, `RegistrationHubView.tsx`, `Icons.tsx`, `App.tsx`, `eiuApi.ts`, `schedulerEngine.ts`, `solveRecommendedSchedules`, `AuditView.tsx`?**
  _High betweenness centrality (0.031) - this node is a cross-community bridge._
- **Should `notificationsAndSync.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.1207897793263647 - nodes in this community are weakly interconnected._