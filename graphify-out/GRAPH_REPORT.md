# Graph Report - MOODLE  (2026-12-28)

## Corpus Check
- 57 files · ~63,937 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 3 file(s) not represented in the graph (top: (none) 2, .example 1)

## Summary
- 721 nodes · 1978 edges · 38 communities (31 shown, 7 thin omitted)
- Extraction: 100% EXTRACTED · 0% INFERRED · 0% AMBIGUOUS · INFERRED: 9 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `9717f359`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- dependencies
- App.tsx
- eiuApi.ts
- builtInAuditPresets.ts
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
- normalizeCourseCode
- AuditView.tsx
- reconcileAudit
- auditExporter.ts
- TimeSlotSearchView.tsx
- notificationsAndSync.ts
- googleAuth.native.ts
- src/storage.ts
- WeekAgendaView.tsx
- expo-sharing
- AppTheme
- timetableLogic.test.ts
- ChangeHistoryModal.tsx
- package.json
- normalizeTimetableResponse
- scripts
- diffTimetableChanges
- @expo/metro-runtime@~6.1.2
- expo-document-picker
- @react-native-async-storage/async-storage
- @react-native-google-signin/google-signin
- xlsx
- react-native-web@^0.21.0
- auditParser.ts

## God Nodes (most connected - your core abstractions)
1. `App()` - 56 edges
2. `RegistrationHubView()` - 41 edges
3. `normalizeCourseCode()` - 40 edges
4. `AppTheme` - 26 edges
5. `GlassSurface()` - 23 edges
6. `react-native` - 22 edges
7. `reconcileAudit()` - 20 edges
8. `formatDateInHoChiMinh()` - 20 edges
9. `run()` - 18 edges
10. `buildStyledAuditXlsxBytes()` - 18 edges

## Surprising Connections (you probably didn't know these)
- `App()` --calls--> `ChangeHistoryModal()`  [EXTRACTED]
  App.tsx → src/components/ChangeHistoryModal.tsx
- `App()` --calls--> `ClassCard()`  [EXTRACTED]
  App.tsx → src/components/ClassCard.tsx
- `App()` --calls--> `BellIcon()`  [EXTRACTED]
  App.tsx → src/components/Icons.tsx
- `App()` --calls--> `ChevronLeftIcon()`  [EXTRACTED]
  App.tsx → src/components/Icons.tsx
- `App()` --calls--> `ChevronRightIcon()`  [EXTRACTED]
  App.tsx → src/components/Icons.tsx

## Import Cycles
- None detected.

## Communities (38 total, 7 thin omitted)

### Community 0 - "dependencies"
Cohesion: 0.12
Nodes (17): dependencies, expo-background-task@~1.0.10, expo-blur@~15.0.8, expo-linear-gradient@~15.0.8, expo-notifications@~0.32.17, expo-secure-store@~15.0.8, expo-status-bar@~3.0.9, react@19.1.0 (+9 more)

### Community 1 - "App.tsx"
Cohesion: 0.11
Nodes (33): App(), handleGoogleLogin(), handlePasswordLogin(), handleQuickToggleTheme(), handleSetTheme(), AppMainTab, formatSyncedAt(), formatTimeConfig() (+25 more)

### Community 2 - "eiuApi.ts"
Cohesion: 0.10
Nodes (50): handleLogout(), authenticatedPost(), send(), authenticateWithSavedPassword(), AuthExpiredError, EIU_API_BASE_URL, EIU_BASE_URL, EIU_FORGET_PASS_URL (+42 more)

### Community 3 - "builtInAuditPresets.ts"
Cohesion: 0.26
Nodes (16): buildAuditFromAaoCtdt(), attachTransitiveUnlockCounts(), buildCommLangArtsCourses(), buildDigitalElectiveBlock(), buildMmtK2023Program(), buildPmK2023Program(), buildPoliticalBlock(), buildSocialElectiveBlock() (+8 more)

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
Cohesion: 0.14
Nodes (22): HCMC_PARTS_FORMATTER, SC_TABLE, AuthMethod, AuthSession, EiuApiEnvelope, EiuLoginResponse, EiuPeriodSlot, EiuRawTimetableItem (+14 more)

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
Cohesion: 0.10
Nodes (24): AutoSchedulerViewProps, SHIFT_OPTIONS, styles, ItemResult, LiveRegistrationConfirmModalProps, TimeSlotSearchViewProps, AuditBlockKind, AuditPresetDescriptor (+16 more)

### Community 12 - "RegistrationHubView.tsx"
Cohesion: 0.06
Nodes (62): DraftPlansAndLiveRegViewProps, executeBatch(), RegistrationHubView(), handleAfterMutations(), handleDeleteCustomTemplate(), handleDismissCourseThisSemester(), handleResetPlanningData(), handleRestoreDismissedCourse() (+54 more)

### Community 13 - "webProxyServer.mjs"
Cohesion: 0.07
Nodes (27): CERT_PATH, config, fs, { getDefaultConfig }, https, path, proxyEiuRequest(), R46_PEM (+19 more)

### Community 14 - "normalizeCourseCode"
Cohesion: 0.16
Nodes (25): SparklesIcon(), AutoSchedulerView(), handleDismissAndResolve(), handleRunSolver(), EQUIVALENT_LOOKUP, normalizeCourseCode(), doMeetingsConflict(), doSectionsConflict() (+17 more)

### Community 15 - "AuditView.tsx"
Cohesion: 0.12
Nodes (23): expo-file-system@~19.0.24, expo-file-system, DownloadExcelIcon(), PinIcon(), UploadIcon(), AuditFilter, AuditView(), handleConfirmImport() (+15 more)

### Community 16 - "reconcileAudit"
Cohesion: 0.34
Nodes (14): handleToggleSingleWaitingCoursePass(), getMatchingCodes(), isWaitingCourseEstimatedPass(), reconcileAudit(), findGrade(), findOverride(), getOpenStats(), isCodeEverStudied() (+6 more)

### Community 17 - "auditExporter.ts"
Cohesion: 0.13
Nodes (14): fflate@^0.8.4, fflate, buildStyledAuditXlsxBytes(), CellSpec, colLetter(), getStrToU8(), getZipSync(), sanitizeSheetName() (+6 more)

### Community 18 - "TimeSlotSearchView.tsx"
Cohesion: 0.16
Nodes (19): BellIcon(), CloseIcon(), ShieldCheckIcon(), GlassSurface(), DraftPlansAndLiveRegView(), styles, LiveRegistrationConfirmModal(), styles (+11 more)

### Community 19 - "notificationsAndSync.ts"
Cohesion: 0.16
Nodes (21): handleTestNotification(), bumpAuthEpoch(), EIU_TIMETABLE_BACKGROUND_SYNC, ensureNotificationSetup(), rescheduleMorningNotifications(), sendImmediateAlert(), sendSeatAlertNotification(), sendTestNotification() (+13 more)

### Community 20 - "googleAuth.native.ts"
Cohesion: 0.11
Nodes (21): ensureGoogleSigninConfigured(), GOOGLE_IOS_CLIENT_ID, GOOGLE_WEB_CLIENT_ID, isGoogleSignInConfigured(), signInInteractiveForAccessToken(), signInSilentlyForAccessToken(), signOutGoogleSafely(), ensureGoogleSigninConfigured() (+13 more)

### Community 21 - "src/storage.ts"
Cohesion: 0.14
Nodes (18): handleClearChanges(), handleMarkAllChangesRead(), handleUpdateMorningTime(), appendChangeHistory(), clearCachedTimetable(), clearChangeHistory(), DEFAULT_MORNING_TIME, enqueueHistoryMutation() (+10 more)

### Community 22 - "WeekAgendaView.tsx"
Cohesion: 0.22
Nodes (14): react-native, ClassCard(), styles, ArrowUpRightIcon(), ChevronLeftIcon(), ChevronRightIcon(), formatHourMark(), getCurrentMinutesHcmc() (+6 more)

### Community 23 - "expo-sharing"
Cohesion: 0.33
Nodes (4): expo-sharing@~14.0.8, expo-task-manager@~14.0.9, expo-sharing, expo-task-manager

### Community 24 - "AppTheme"
Cohesion: 0.13
Nodes (19): expo-linear-gradient, react, react-native-svg, AnimatedSegmentedBarProps, SegmentedOption, styles, ChangeHistoryModalProps, ClassCardProps (+11 more)

### Community 25 - "timetableLogic.test.ts"
Cohesion: 0.19
Nodes (9): base64ToBytes(), bytesToBase64(), encodeBytesBase64(), joinByteSafeChunks(), splitIntoByteSafeChunks(), AUTH_SESSION_SCHEMA_VERSION, generateUaHeader(), rnd() (+1 more)

### Community 26 - "ChangeHistoryModal.tsx"
Cohesion: 0.29
Nodes (12): ChangeHistoryModal(), formatDetectedTime(), getChangeMeta(), pad2(), styles, assignOverlapLanes(), computeWeekGridLayout(), formatShortDm() (+4 more)

### Community 27 - "package.json"
Cohesion: 0.21
Nodes (11): devDependencies, @types/node@^22.15.0, @types/react@~19.1.0, typescript@^5.8.3, main, name, private, version (+3 more)

### Community 28 - "normalizeTimetableResponse"
Cohesion: 0.23
Nodes (13): addDaysYmd(), fallbackPeriodTime(), getWeekDatesFromYmd(), normalizeOnlineLink(), normalizeTime(), normalizeTimetableResponse(), pad2(), parseEiuDateToYmd() (+5 more)

### Community 29 - "scripts"
Cohesion: 0.22
Nodes (9): scripts, android, ios, start, test, typecheck, web, web:build (+1 more)

### Community 30 - "diffTimetableChanges"
Cohesion: 0.33
Nodes (10): buildChangeNotification(), collectSessionFieldDiffs(), describeRoomCompact(), diffTimetableChanges(), evaluatePair(), pairOneToOne(), extractTkbBaseKey(), formatPeriodSpan() (+2 more)

### Community 37 - "auditParser.ts"
Cohesion: 0.12
Nodes (22): handleImportGoogleSheet(), buildGradeLookup(), cellStr(), detectCoupledSequenceGroup(), extractRequiredSubGroups(), getXlsx(), listAuditWorkbookSheets(), NormalizedGradeAttempt (+14 more)

## Knowledge Gaps
- **1 isolated node(s):** `expo/tsconfig.base`
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 186 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **7 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react-native` connect `WeekAgendaView.tsx` to `dependencies`, `App.tsx`, `eiuApi.ts`, `registration/types.ts`, `RegistrationHubView.tsx`, `AuditView.tsx`, `TimeSlotSearchView.tsx`, `notificationsAndSync.ts`, `googleAuth.native.ts`, `src/storage.ts`, `AppTheme`, `ChangeHistoryModal.tsx`, `package.json`?**
  _High betweenness centrality (0.069) - this node is a cross-community bridge._
- **What connects `expo/tsconfig.base` to the rest of the system?**
  _1 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `dependencies` be split into smaller, more focused modules?**
  _Cohesion score 0.11764705882352941 - nodes in this community are weakly interconnected._
- **Why does `expo` connect `withIosFreeSideload.js` to `App.tsx`, `withEiuTlsTrust.js`, `package.json`, `webProxyServer.mjs`?**
  _High betweenness centrality (0.037) - this node is a cross-community bridge._
- **Should `App.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.1111111111111111 - nodes in this community are weakly interconnected._
- **Why does `RegistrationHubView()` connect `RegistrationHubView.tsx` to `App.tsx`, `builtInAuditPresets.ts`, `normalizeCourseCode`, `AuditView.tsx`, `reconcileAudit`, `TimeSlotSearchView.tsx`, `notificationsAndSync.ts`?**
  _High betweenness centrality (0.036) - this node is a cross-community bridge._
- **Should `eiuApi.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.09649122807017543 - nodes in this community are weakly interconnected._