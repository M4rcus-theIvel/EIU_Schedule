# Graph Report - MOODLE  (2026-12-30)

## Corpus Check
- 75 files · ~108,648 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 4 file(s) not represented in the graph (top: (none) 2, .example 1, .bat 1)

## Summary
- 1015 nodes · 3056 edges · 41 communities (40 shown, 1 thin omitted)
- Extraction: 100% EXTRACTED · 0% INFERRED · 0% AMBIGUOUS · INFERRED: 15 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `311e782b`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- package.json
- pdfTranscriptParser.ts
- notificationsAndSync.ts
- LiquidGlass.tsx
- tsconfig.json
- withEiuTlsTrust.js
- timetableLogic.ts
- Bước 2 — Cài `.ipa` từ Windows lên iPhone bằng Apple ID miễn phí (\$0)
- examLogic.ts
- with
- withIosFreeSideload.js
- aaoRegistrationApi.ts
- RegistrationHubView.tsx
- webProxyServer.mjs
- GradesTabView.tsx
- diffGradeChanges
- courseCatalog.ts
- buildStyledAuditXlsxBytes
- AppTheme
- App.tsx
- googleAuth.native.ts
- formatDateInHoChiMinh
- registration/types.ts
- eiuApi.ts
- schedulerEngine.ts
- normalizeCourseCode
- src/storage.ts
- devDependencies
- renewSessionInternal
- scripts
- solveRecommendedSchedules
- AuditView.tsx
- ExamScheduleView.tsx
- gradeExporter.test.ts
- googleAuth.native.ts
- earlyGradeResolver.ts
- grades/types.ts
- auditParser.ts
- ChangeHistoryModal.tsx
- DraftPlansAndLiveRegView.tsx
- expo-file-system

## God Nodes (most connected - your core abstractions)
1. `App()` - 79 edges
2. `normalizeCourseCode()` - 70 edges
3. `RegistrationHubView()` - 50 edges
4. `getEquivalentCourseCodes()` - 31 edges
5. `AppTheme` - 30 edges
6. `GradesTabView()` - 29 edges
7. `AutoSchedulerView()` - 29 edges
8. `solveRecommendedSchedules()` - 29 edges
9. `GlassSurface()` - 27 edges
10. `normalizeTranscript()` - 26 edges

## Surprising Connections (you probably didn't know these)
- `App()` --calls--> `AnimatedSegmentedBar()`  [EXTRACTED]
  App.tsx → src/components/AnimatedSegmentedBar.tsx
- `App()` --calls--> `ChangeHistoryModal()`  [EXTRACTED]
  App.tsx → src/components/ChangeHistoryModal.tsx
- `App()` --calls--> `ClassCard()`  [EXTRACTED]
  App.tsx → src/components/ClassCard.tsx
- `App()` --calls--> `ExamScheduleView()`  [EXTRACTED]
  App.tsx → src/components/ExamScheduleView.tsx
- `App()` --calls--> `GradesTabView()`  [EXTRACTED]
  App.tsx → src/components/GradesTabView.tsx

## Import Cycles
- None detected.

## Communities (41 total, 1 thin omitted)

### Community 0 - "package.json"
Cohesion: 0.08
Nodes (36): dependencies, expo-background-task@~1.0.10, expo-blur@~15.0.8, expo-document-picker@~14.0.8, expo-linear-gradient@~15.0.8, @expo/metro-runtime@~6.1.2, expo-notifications@~0.32.17, expo-secure-store@~15.0.8 (+28 more)

### Community 1 - "pdfTranscriptParser.ts"
Cohesion: 0.09
Nodes (39): ALL_VALID_LETTERS, boundedInflate(), bytesToLatin1(), concatChunks(), decodeBytesWithCMap(), decodeHexToken(), decodePdfLiteralBytes(), decodeUtf16BeHex() (+31 more)

### Community 2 - "notificationsAndSync.ts"
Cohesion: 0.16
Nodes (27): filterGradeChangesForHistory(), filterGradeChangesForPush(), summarizeGradeAlerts(), deriveLoaiNganh(), EIU_TIMETABLE_BACKGROUND_SYNC, inFlightExamSyncByKey, openOrFetchPrintedTranscriptPdf(), rescheduleMorningNotifications() (+19 more)

### Community 3 - "LiquidGlass.tsx"
Cohesion: 0.14
Nodes (14): expo-linear-gradient, react, AnimatedSegmentedBar(), AnimatedSegmentedBarProps, SegmentedOption, styles, AmbientBackdrop(), GlassSurfaceProps (+6 more)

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
Cohesion: 0.06
Nodes (63): normalizeGoogleClientId(), normalizeGoogleIosClientId(), stripQuotes(), PrintedPdfOpenOutcome, BASE64_LOOKUP, base64ToBytes(), bytesToBase64(), decodeBase64ToBytes() (+55 more)

### Community 7 - "Bước 2 — Cài `.ipa` từ Windows lên iPhone bằng Apple ID miễn phí (\$0)"
Cohesion: 0.12
Nodes (14): 1. Chứng chỉ SSL `GlobalSign Root R46` (chỉ cần nếu iPhone chạy iOS cũ < 18.7), 2. Đăng nhập AAO vs Google Sign-In trên bản Sideload, Bước 1 — Build `EIU-TKB-unsigned.ipa` bằng GitHub Actions, Bước 2 — Cài `.ipa` từ Windows lên iPhone bằng Apple ID miễn phí (\$0), Bước 3 — 2 lưu ý kỹ thuật riêng cho cổng trường EIU trên iPhone, Cách A — Sideloadly *(nhanh & dễ nhất lần đầu trên Windows, ~5 phút)*, Cách B — SideStore *(khuyên dùng lâu dài — tự gia hạn trên iPhone KHÔNG cần PC)*, Cách C — LiveContainer *(nếu đã hết suất 3 app của Apple ID miễn phí)* (+6 more)

### Community 8 - "examLogic.ts"
Cohesion: 0.15
Nodes (23): computeExamEpochWindow(), CourseFinalExamSummary, EXAMS_CACHE_SCHEMA_VERSION, extractEnvelopeNotice(), formatDisplayDate(), mergeSemesterExamRecord(), normalizeExamSchedulePayload(), addList() (+15 more)

### Community 9 - "with"
Cohesion: 0.06
Nodes (35): env, runs-on, steps, timeout-minutes, CI, EXPO_IOS_UNSIGNED, EXPO_NO_TELEMETRY, EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID (+27 more)

### Community 10 - "withIosFreeSideload.js"
Cohesion: 0.24
Nodes (9): { iosUrlScheme }, expo@~54.0.0, injectUnsignedPodfilePostInstall(), resolveGoogleIosUrlScheme(), stripUnsupportedFreeEntitlements(), UNSIGNED_PODFILE_SNIPPET, {
  withEntitlementsPlist,
  withPodfile,
  CodeGenerator,
}, withIosFreeSideload() (+1 more)

### Community 11 - "aaoRegistrationApi.ts"
Cohesion: 0.18
Nodes (20): ComboOption, RegistrationMutationOutcome, TkbDoiTuongData, doDateRangesOverlap(), doMeetingsConflict(), doSectionsConflict(), normalizeDkmhOfferings(), normalizeSingleDkmhSection() (+12 more)

### Community 12 - "RegistrationHubView.tsx"
Cohesion: 0.11
Nodes (33): DraftPlansAndLiveRegViewProps, handleDeleteCustomTemplate(), handleResetPlanningData(), handleSaveImportedTemplate(), RegistrationHubViewProps, styles, SUB_TABS, SubTab (+25 more)

### Community 13 - "webProxyServer.mjs"
Cohesion: 0.07
Nodes (27): CERT_PATH, config, fs, { getDefaultConfig }, https, path, proxyEiuRequest(), R46_PEM (+19 more)

### Community 14 - "GradesTabView.tsx"
Cohesion: 0.10
Nodes (22): CUSTOM_CREDIT_OPTIONS, EMPTY_SIM, formatDelta(), formatNum(), formatScoreCompact(), formatSyncedAt(), getStatusBadgeStyle(), GradeFocusTarget (+14 more)

### Community 15 - "diffGradeChanges"
Cohesion: 0.23
Nodes (13): handleAddCustomCourse(), handleApplyNumericOverride(), buildAfterSignature(), canonicalPendingStatus(), diffGradeChanges(), extractComponents(), foldComponentKey(), formatScoreBadge() (+5 more)

### Community 16 - "courseCatalog.ts"
Cohesion: 0.19
Nodes (19): buildCourseCatalog(), addEntry(), buildStatusLookup(), CatalogCourseStudentStatus, foldCompactCode(), foldSearchText(), searchCourseCatalog(), SORT_PRIORITY (+11 more)

### Community 17 - "buildStyledAuditXlsxBytes"
Cohesion: 0.10
Nodes (25): fflate@^0.8.4, fflate, handleExportExcel(), handleExportExcel(), buildStyledGradesXlsxBytes(), AuditExportInput, buildStyledAuditXlsxBytes(), shortTakenFlag() (+17 more)

### Community 18 - "AppTheme"
Cohesion: 0.17
Nodes (18): react-native, ClassCard(), ClassCardProps, styles, ArrowUpRightIcon(), ChevronLeftIcon(), ChevronRightIcon(), formatHourMark() (+10 more)

### Community 19 - "App.tsx"
Cohesion: 0.10
Nodes (37): App(), handleGoogleLogin(), handlePasswordLogin(), handleQuickToggleTheme(), handleSetGradeNotifMode(), handleSetTheme(), handleTestNotification(), handleUpdateMorningTime() (+29 more)

### Community 20 - "googleAuth.native.ts"
Cohesion: 0.18
Nodes (15): ensureGoogleSigninConfigured(), ENV_WEB_CLIENT_ID, getCustomGoogleWebClientId(), getEffectiveGoogleWebClientId(), getGoogleAuthDiagnostics(), getWebGlobal(), GisErrorResponse, GisOauth2 (+7 more)

### Community 21 - "formatDateInHoChiMinh"
Cohesion: 0.20
Nodes (15): authenticatedPost(), fetchCurrentTimetable(), isTokenExpiredPayload(), FetchedSemesterExamResult, fetchExamSemesters(), fetchSemesterExamRecord(), SemesterExamRecord, syncStudentExamSchedule() (+7 more)

### Community 22 - "registration/types.ts"
Cohesion: 0.10
Nodes (21): AuditViewProps, AuditBlockKind, AuditPresetDescriptor, AuditProgram, AuditProgramSource, CourseManualOverride, CourseManualOverrideMap, EiuCtdtCourseItem (+13 more)

### Community 23 - "eiuApi.ts"
Cohesion: 0.11
Nodes (26): send(), bumpAuthEpoch(), EIU_API_BASE_URL, EIU_BASE_URL, EIU_FORGET_PASS_URL, EIU_PORTAL_ORIGIN, encodeFormBody(), loginWithGoogleInteractive() (+18 more)

### Community 24 - "schedulerEngine.ts"
Cohesion: 0.14
Nodes (26): PinIcon(), AutoSchedulerViewProps, styles, TimeSlotSearchView(), TimeSlotSearchViewProps, BLOCK_PALETTE, styles, WEEKDAYS (+18 more)

### Community 25 - "normalizeCourseCode"
Cohesion: 0.17
Nodes (17): handleDismissAndResolve(), RegistrationHubView(), handleAfterMutations(), handleDismissCourseThisSemester(), handleRestoreDismissedCourse(), handleTogglePin(), handleToggleSingleWaitingCoursePass(), handleToggleWaive() (+9 more)

### Community 26 - "src/storage.ts"
Cohesion: 0.09
Nodes (33): handleClearChanges(), handleLogout(), handleMarkAllChangesRead(), mergeGradeChangeHistory(), logoutAndCleanup(), appendChangeHistory(), clearAuthSession(), clearCachedExamSchedule() (+25 more)

### Community 27 - "devDependencies"
Cohesion: 0.29
Nodes (7): devDependencies, @types/node@^22.15.0, @types/react@~19.1.0, typescript@^5.8.3, @types/node, @types/react, typescript

### Community 28 - "renewSessionInternal"
Cohesion: 0.32
Nodes (15): authenticateWithSavedPassword(), AuthExpiredError, exchangeGoogleAccessToken(), getAuthEpoch(), InvalidCredentialsError, isAuthRejectionStatus(), loginWithPassword(), renewSessionInternal() (+7 more)

### Community 29 - "scripts"
Cohesion: 0.22
Nodes (9): scripts, android, ios, start, test, typecheck, web, web:build (+1 more)

### Community 30 - "solveRecommendedSchedules"
Cohesion: 0.22
Nodes (14): minSubGroupCredits(), sectionTimeSignature(), solveRecommendedSchedules(), canPickCourseIntoBuckets(), collectPairwiseConflicts(), dedupeRepresentatives(), dfs(), formatSlotLabel() (+6 more)

### Community 31 - "AuditView.tsx"
Cohesion: 0.11
Nodes (30): CheckIcon(), DownloadExcelIcon(), SparklesIcon(), UploadIcon(), AuditFilter, AuditView(), handleImportGoogleSheet(), handlePickFile() (+22 more)

### Community 32 - "ExamScheduleView.tsx"
Cohesion: 0.27
Nodes (9): ExamScheduleView(), formatDaysUntil(), formatSyncedAt(), KindFilter, pad2(), StatusFilter, styles, GridSearchIcon() (+1 more)

### Community 33 - "gradeExporter.test.ts"
Cohesion: 0.31
Nodes (7): canonicalEquivKey(), isNonGpaLetter(), sanitizeActiveSimulationInputs(), simulateWhatIfGpa(), assertOoxmlInvariants(), getStrFromU8(), getUnzipSync()

### Community 34 - "googleAuth.native.ts"
Cohesion: 0.17
Nodes (11): expo-application@~7.0.8, @react-native-google-signin/google-signin@^17.0.0, expo-application, @react-native-google-signin/google-signin, ensureGoogleSigninConfigured(), getGoogleAuthDiagnostics(), GOOGLE_WEB_CLIENT_ID, GoogleAuthDiagnostics (+3 more)

### Community 35 - "earlyGradeResolver.ts"
Cohesion: 0.14
Nodes (21): analyzeHiddenGradeDiscrepancies(), buildRawSemesters(), computeRemainingSemesterHint(), EIU_4_TO_LETTER, HiddenGradeAnalysis, LETTER_TO_4_MAP, matchPdfRowsToHiddenCourses(), nearestEiuLetter() (+13 more)

### Community 36 - "grades/types.ts"
Cohesion: 0.14
Nodes (25): ExamScheduleViewProps, formatComponentsSummary(), formatDelta(), GradesExportInput, statusStylePair(), CanonicalAttempt, EiuGradeScaleEntry, GRADES_CACHE_SCHEMA_VERSION (+17 more)

### Community 37 - "auditParser.ts"
Cohesion: 0.08
Nodes (50): handleConfirmImport(), buildAuditFromAaoCtdt(), buildGradeLookup(), cellStr(), detectCoupledSequenceGroup(), extractRequiredSubGroups(), getMatchingCodes(), getXlsx() (+42 more)

### Community 38 - "ChangeHistoryModal.tsx"
Cohesion: 0.20
Nodes (16): ChangeHistoryFilter, ChangeHistoryModal(), ChangeHistoryModalProps, formatDetectedTime(), getChangeMeta(), pad2(), styles, assignOverlapLanes() (+8 more)

### Community 39 - "DraftPlansAndLiveRegView.tsx"
Cohesion: 0.23
Nodes (12): BellIcon(), CloseIcon(), ShieldCheckIcon(), GlassSurface(), DraftPlansAndLiveRegView(), styles, ItemResult, LiveRegistrationConfirmModal() (+4 more)

## Knowledge Gaps
- **1 isolated node(s):** `expo/tsconfig.base`
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 241 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **1 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `normalizeCourseCode()` connect `normalizeCourseCode` to `ExamScheduleView.tsx`, `gradeExporter.test.ts`, `pdfTranscriptParser.ts`, `earlyGradeResolver.ts`, `grades/types.ts`, `auditParser.ts`, `DraftPlansAndLiveRegView.tsx`, `examLogic.ts`, `aaoRegistrationApi.ts`, `RegistrationHubView.tsx`, `courseCatalog.ts`, `App.tsx`, `schedulerEngine.ts`, `src/storage.ts`, `solveRecommendedSchedules`, `AuditView.tsx`?**
  _High betweenness centrality (0.057) - this node is a cross-community bridge._
- **What connects `expo/tsconfig.base` to the rest of the system?**
  _1 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.07507507507507508 - nodes in this community are weakly interconnected._
- **Why does `react-native` connect `AppTheme` to `package.json`, `ExamScheduleView.tsx`, `googleAuth.native.ts`, `LiquidGlass.tsx`, `notificationsAndSync.ts`, `ChangeHistoryModal.tsx`, `DraftPlansAndLiveRegView.tsx`, `RegistrationHubView.tsx`, `GradesTabView.tsx`, `buildStyledAuditXlsxBytes`, `App.tsx`, `eiuApi.ts`, `schedulerEngine.ts`, `src/storage.ts`, `AuditView.tsx`?**
  _High betweenness centrality (0.050) - this node is a cross-community bridge._
- **Should `pdfTranscriptParser.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.08974358974358974 - nodes in this community are weakly interconnected._
- **Why does `expo` connect `withIosFreeSideload.js` to `package.json`, `withEiuTlsTrust.js`, `App.tsx`, `webProxyServer.mjs`?**
  _High betweenness centrality (0.032) - this node is a cross-community bridge._
- **Should `LiquidGlass.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.13970588235294118 - nodes in this community are weakly interconnected._