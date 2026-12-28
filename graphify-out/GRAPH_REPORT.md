# Graph Report - MOODLE  (2026-12-28)

## Corpus Check
- 57 files · ~69,636 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 3 file(s) not represented in the graph (top: (none) 2, .example 1)

## Summary
- 747 nodes · 2110 edges · 36 communities (27 shown, 9 thin omitted)
- Extraction: 100% EXTRACTED · 0% INFERRED · 0% AMBIGUOUS · INFERRED: 9 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `9d731b4a`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- dependencies
- App.tsx
- eiuApi.ts
- solveRecommendedSchedules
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
- schedulerEngine.ts
- AuditView.tsx
- RegistrationHubView
- auditExporter.ts
- Icons.tsx
- notificationsAndSync.ts
- googleAuth.native.ts
- src/storage.ts
- AutoSchedulerView.tsx
- fileExport.ts
- GoogleNotConfiguredError
- expo-blur
- expo-secure-store
- package.json
- react-dom@19.1.0
- scripts
- @expo/metro-runtime@~6.1.2
- expo-document-picker
- @react-native-async-storage/async-storage
- @react-native-google-signin/google-signin
- react-native-web@^0.21.0
- auditParser.ts

## God Nodes (most connected - your core abstractions)
1. `App()` - 56 edges
2. `RegistrationHubView()` - 49 edges
3. `normalizeCourseCode()` - 45 edges
4. `AutoSchedulerView()` - 29 edges
5. `solveRecommendedSchedules()` - 29 edges
6. `AppTheme` - 26 edges
7. `GlassSurface()` - 23 edges
8. `AuditView()` - 22 edges
9. `react-native` - 22 edges
10. `OpenCourseSection` - 20 edges

## Surprising Connections (you probably didn't know these)
- `App()` --calls--> `RegistrationHubView()`  [EXTRACTED]
  App.tsx → src/components/registration/RegistrationHubView.tsx
- `App()` --calls--> `ChangeHistoryModal()`  [EXTRACTED]
  App.tsx → src/components/ChangeHistoryModal.tsx
- `App()` --calls--> `ClassCard()`  [EXTRACTED]
  App.tsx → src/components/ClassCard.tsx
- `App()` --calls--> `BellIcon()`  [EXTRACTED]
  App.tsx → src/components/Icons.tsx
- `App()` --calls--> `CheckIcon()`  [EXTRACTED]
  App.tsx → src/components/Icons.tsx

## Import Cycles
- None detected.

## Communities (36 total, 9 thin omitted)

### Community 0 - "dependencies"
Cohesion: 0.13
Nodes (15): dependencies, expo-background-task@~1.0.10, expo-linear-gradient@~15.0.8, expo-notifications@~0.32.17, expo-status-bar@~3.0.9, expo-task-manager@~14.0.9, react@19.1.0, react-native@0.81.5 (+7 more)

### Community 1 - "App.tsx"
Cohesion: 0.10
Nodes (35): App(), handleGoogleLogin(), handleQuickToggleTheme(), handleSetTheme(), handleUpdateMorningTime(), AppMainTab, formatSyncedAt(), formatTimeConfig() (+27 more)

### Community 2 - "eiuApi.ts"
Cohesion: 0.19
Nodes (29): authenticatedPost(), send(), authenticateWithSavedPassword(), AuthExpiredError, EIU_API_BASE_URL, EIU_BASE_URL, EIU_PORTAL_ORIGIN, encodeFormBody() (+21 more)

### Community 3 - "solveRecommendedSchedules"
Cohesion: 0.18
Nodes (20): computeScheduleMetrics(), getSectionLockKey(), matchesLockedSection(), minSubGroupCredits(), positiveCredits(), sectionTimeSignature(), solveRecommendedSchedules(), canPickCourseIntoBuckets() (+12 more)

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
Nodes (69): ChangeHistoryModal(), ChangeHistoryModalProps, formatDetectedTime(), getChangeMeta(), pad2(), styles, base64ToBytes(), bytesToBase64() (+61 more)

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
Cohesion: 0.08
Nodes (43): handleAfterMutations(), ComboOption, fetchOpenOfferings(), fetchRegisteredSections(), fetchStudentCtdt(), fetchStudentGrades(), RegistrationMutationOutcome, TkbDoiTuongData (+35 more)

### Community 12 - "RegistrationHubView.tsx"
Cohesion: 0.14
Nodes (26): handleDeleteCustomTemplate(), handleResetPlanningData(), handleSaveImportedTemplate(), styles, SUB_TABS, SubTab, suggestPresetIdFromStudentId(), sanitizeSchedulerPreferences() (+18 more)

### Community 13 - "webProxyServer.mjs"
Cohesion: 0.07
Nodes (27): CERT_PATH, config, fs, { getDefaultConfig }, https, path, proxyEiuRequest(), R46_PEM (+19 more)

### Community 14 - "schedulerEngine.ts"
Cohesion: 0.24
Nodes (15): AutoSchedulerViewProps, TimeSlotSearchViewProps, getMeetingPeriods(), deriveCanonicalSemesterKey(), findSectionsFittingTimeFilter(), generateRecommendedSchedules(), isAuditCourseSuggestible(), sectionFitsAllowedSlots() (+7 more)

### Community 15 - "AuditView.tsx"
Cohesion: 0.18
Nodes (17): CheckIcon(), DownloadExcelIcon(), UploadIcon(), AuditFilter, AuditView(), handleImportGoogleSheet(), handlePickFile(), AuditViewProps (+9 more)

### Community 16 - "RegistrationHubView"
Cohesion: 0.21
Nodes (14): handleDismissAndResolve(), RegistrationHubView(), handleDismissCourseThisSemester(), handleRestoreDismissedCourse(), handleTogglePin(), handleToggleSingleWaitingCoursePass(), handleToggleWaive(), handleToggleWatch() (+6 more)

### Community 17 - "auditExporter.ts"
Cohesion: 0.13
Nodes (15): fflate@^0.8.4, fflate, AuditExportInput, buildStyledAuditXlsxBytes(), CellSpec, colLetter(), getStrToU8(), getZipSync() (+7 more)

### Community 18 - "Icons.tsx"
Cohesion: 0.06
Nodes (63): expo-linear-gradient, react, react-native, react-native-svg, AnimatedSegmentedBarProps, SegmentedOption, styles, ClassCard() (+55 more)

### Community 19 - "notificationsAndSync.ts"
Cohesion: 0.12
Nodes (30): handleLogout(), handlePasswordLogin(), handleTestNotification(), bumpAuthEpoch(), fetchCurrentTimetable(), signOutGoogleSafely(), bumpSessionEpoch(), EIU_TIMETABLE_BACKGROUND_SYNC (+22 more)

### Community 20 - "googleAuth.native.ts"
Cohesion: 0.11
Nodes (21): ensureGoogleSigninConfigured(), GOOGLE_IOS_CLIENT_ID, GOOGLE_WEB_CLIENT_ID, isGoogleSignInConfigured(), signInInteractiveForAccessToken(), signInSilentlyForAccessToken(), signOutGoogleSafely(), ensureGoogleSigninConfigured() (+13 more)

### Community 21 - "src/storage.ts"
Cohesion: 0.17
Nodes (18): handleClearChanges(), handleMarkAllChangesRead(), clearChangeHistory(), DEFAULT_MORNING_TIME, deleteSecureItem(), enqueueHistoryMutation(), getSecureItem(), getSecureOptions() (+10 more)

### Community 22 - "AutoSchedulerView.tsx"
Cohesion: 0.17
Nodes (13): GridSearchIcon(), SparklesIcon(), getStatusBadge(), arraysEqual(), AutoSchedulerView(), commitLecturerInputs(), handleRunSolver(), foldSearchText() (+5 more)

### Community 23 - "fileExport.ts"
Cohesion: 0.29
Nodes (7): expo-file-system@~19.0.24, expo-sharing@~14.0.8, expo-file-system, expo-sharing, handleExportExcel(), exportXlsxBytes(), sanitizeExportFilename()

### Community 24 - "GoogleNotConfiguredError"
Cohesion: 0.33
Nodes (3): signInInteractiveForAccessToken(), GoogleAudienceRejectedError, GoogleNotConfiguredError

### Community 27 - "package.json"
Cohesion: 0.21
Nodes (11): devDependencies, @types/node@^22.15.0, @types/react@~19.1.0, typescript@^5.8.3, main, name, private, version (+3 more)

### Community 29 - "scripts"
Cohesion: 0.22
Nodes (9): scripts, android, ios, start, test, typecheck, web, web:build (+1 more)

### Community 37 - "auditParser.ts"
Cohesion: 0.08
Nodes (51): handleConfirmImport(), buildAuditFromAaoCtdt(), buildGradeLookup(), cellStr(), detectCoupledSequenceGroup(), extractRequiredSubGroups(), getMatchingCodes(), getXlsx() (+43 more)

## Knowledge Gaps
- **1 isolated node(s):** `expo/tsconfig.base`
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 187 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **9 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react-native` connect `Icons.tsx` to `dependencies`, `App.tsx`, `eiuApi.ts`, `timetableLogic.ts`, `RegistrationHubView.tsx`, `AuditView.tsx`, `notificationsAndSync.ts`, `googleAuth.native.ts`, `src/storage.ts`, `AutoSchedulerView.tsx`, `fileExport.ts`, `package.json`?**
  _High betweenness centrality (0.067) - this node is a cross-community bridge._
- **What connects `expo/tsconfig.base` to the rest of the system?**
  _1 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `dependencies` be split into smaller, more focused modules?**
  _Cohesion score 0.13333333333333333 - nodes in this community are weakly interconnected._
- **Why does `RegistrationHubView()` connect `RegistrationHubView` to `App.tsx`, `solveRecommendedSchedules`, `auditParser.ts`, `registration/types.ts`, `RegistrationHubView.tsx`, `schedulerEngine.ts`, `AuditView.tsx`, `Icons.tsx`, `notificationsAndSync.ts`, `AutoSchedulerView.tsx`?**
  _High betweenness centrality (0.040) - this node is a cross-community bridge._
- **Should `App.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.09957325746799431 - nodes in this community are weakly interconnected._
- **Why does `expo` connect `withIosFreeSideload.js` to `App.tsx`, `withEiuTlsTrust.js`, `package.json`, `webProxyServer.mjs`?**
  _High betweenness centrality (0.034) - this node is a cross-community bridge._
- **Should `tsconfig.json` be split into smaller, more focused modules?**
  _Cohesion score 0.125 - nodes in this community are weakly interconnected._