# Graph Report - MOODLE  (2026-12-28)

## Corpus Check
- 56 files · ~54,811 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 3 file(s) not represented in the graph (top: (none) 2, .example 1)

## Summary
- 674 nodes · 1777 edges · 38 communities (31 shown, 7 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 9 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `64bb3485`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- dependencies
- App.tsx
- eiuApi.ts
- normalizeTimetableResponse
- tsconfig.json
- withEiuTlsTrust.js
- timetableLogic.ts
- Bước 2 — Cài `.ipa` từ Windows lên iPhone bằng Apple ID miễn phí (\$0)
- app.config.js
- with
- withIosFreeSideload.js
- AppTheme
- RegistrationHubView.tsx
- webProxyServer.mjs
- normalizeCourseCode
- auditParser.ts
- DraftPlansAndLiveRegView.tsx
- auditExporter.ts
- AuditView.tsx
- src/storage.ts
- googleAuth.native.ts
- timetableLogic.test.ts
- registration/types.ts
- WeekAgendaView.tsx
- ChangeHistoryModal.tsx
- builtInAuditPresets.ts
- AutoSchedulerView.tsx
- package.json
- diffTimetableChanges
- scripts
- reconcileAudit
- expo-sharing
- expo-document-picker
- @expo/metro-runtime@~6.1.2
- @react-native-async-storage/async-storage
- @react-native-google-signin/google-signin
- react-native-web@^0.21.0
- xlsx

## God Nodes (most connected - your core abstractions)
1. `App()` - 49 edges
2. `RegistrationHubView()` - 32 edges
3. `normalizeCourseCode()` - 29 edges
4. `AppTheme` - 24 edges
5. `react-native` - 21 edges
6. `GlassSurface()` - 21 edges
7. `run()` - 18 edges
8. `buildStyledAuditXlsxBytes()` - 18 edges
9. `OpenCourseSection` - 18 edges
10. `formatDateInHoChiMinh()` - 16 edges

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
Nodes (32): App(), handleQuickToggleTheme(), handleSetTheme(), handleTestNotification(), handleUpdateMorningTime(), AppMainTab, formatSyncedAt(), formatTimeConfig() (+24 more)

### Community 2 - "eiuApi.ts"
Cohesion: 0.17
Nodes (23): authenticatedPost(), AuthExpiredError, EIU_API_BASE_URL, EIU_BASE_URL, EIU_FORGET_PASS_URL, EIU_PORTAL_ORIGIN, encodeFormBody(), exchangeGoogleAccessToken() (+15 more)

### Community 3 - "normalizeTimetableResponse"
Cohesion: 0.21
Nodes (14): addDaysYmd(), fallbackPeriodTime(), firstNonEmpty(), getWeekDatesFromYmd(), normalizeOnlineLink(), normalizeTime(), normalizeTimetableResponse(), pad2() (+6 more)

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
Nodes (28): ChangeHistoryModalProps, SyncOutcome, assignOverlapLanes(), HCMC_PARTS_FORMATTER, parseClockMinutes(), SC_TABLE, AuthMethod, AuthSession (+20 more)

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

### Community 11 - "AppTheme"
Cohesion: 0.14
Nodes (16): expo-linear-gradient, react-native-svg, ClassCardProps, AmbientBackdrop(), GlassSurfaceProps, GlassVariant, styles, RegistrationHubViewProps (+8 more)

### Community 12 - "RegistrationHubView.tsx"
Cohesion: 0.07
Nodes (55): handleClearChanges(), handleLogout(), RegistrationHubView(), handleAfterMutations(), handleDeleteCustomTemplate(), handleResetPlanningData(), handleSaveImportedTemplate(), handleToggleWatch() (+47 more)

### Community 13 - "webProxyServer.mjs"
Cohesion: 0.08
Nodes (27): CERT_PATH, config, fs, { getDefaultConfig }, https, path, proxyEiuRequest(), R46_PEM (+19 more)

### Community 14 - "normalizeCourseCode"
Cohesion: 0.14
Nodes (31): executeBatch(), handleTogglePin(), handleToggleWaive(), submitSectionRegistration(), normalizeCourseCode(), doDateRangesOverlap(), doMeetingsConflict(), doSectionsConflict() (+23 more)

### Community 15 - "auditParser.ts"
Cohesion: 0.11
Nodes (25): buildAuditFromAaoCtdt(), buildEquivalentLookup(), buildGradeLookup(), cellStr(), detectCoupledSequenceGroup(), EQUIV_MAP, extractRequiredSubGroups(), getXlsx() (+17 more)

### Community 16 - "DraftPlansAndLiveRegView.tsx"
Cohesion: 0.14
Nodes (23): react, BellIcon(), PinIcon(), ShieldCheckIcon(), GlassSurface(), DraftPlansAndLiveRegView(), DraftPlansAndLiveRegViewProps, styles (+15 more)

### Community 17 - "auditExporter.ts"
Cohesion: 0.13
Nodes (14): fflate@^0.8.4, fflate, buildStyledAuditXlsxBytes(), CellSpec, colLetter(), getStrToU8(), getZipSync(), sanitizeSheetName() (+6 more)

### Community 18 - "AuditView.tsx"
Cohesion: 0.12
Nodes (23): expo-file-system@~19.0.24, expo-file-system, DownloadExcelIcon(), UploadIcon(), AuditFilter, AuditView(), handleConfirmImport(), handleExportExcel() (+15 more)

### Community 19 - "src/storage.ts"
Cohesion: 0.16
Nodes (21): handleMarkAllChangesRead(), appendChangeHistory(), clearAuthSession(), DEFAULT_MORNING_TIME, deleteSecureItem(), enqueueHistoryMutation(), getSecureItem(), getSecureOptions() (+13 more)

### Community 20 - "googleAuth.native.ts"
Cohesion: 0.15
Nodes (11): ensureGoogleSigninConfigured(), GOOGLE_IOS_CLIENT_ID, GOOGLE_WEB_CLIENT_ID, isGoogleSignInConfigured(), signInInteractiveForAccessToken(), signInSilentlyForAccessToken(), signOutGoogleSafely(), signInInteractiveForAccessToken() (+3 more)

### Community 21 - "timetableLogic.test.ts"
Cohesion: 0.14
Nodes (12): send(), base64ToBytes(), bytesToBase64(), encodeBytesBase64(), joinByteSafeChunks(), splitIntoByteSafeChunks(), AUTH_SESSION_SCHEMA_VERSION, formatNetworkFetchError() (+4 more)

### Community 22 - "registration/types.ts"
Cohesion: 0.10
Nodes (19): AuditBlock, AuditBlockKind, AuditPresetDescriptor, AuditProgramSource, CourseManualOverride, EiuCtdtCourseItem, EiuCtdtSemester, EiuDkmhMutationData (+11 more)

### Community 23 - "WeekAgendaView.tsx"
Cohesion: 0.20
Nodes (15): react-native, ClassCard(), styles, ArrowUpRightIcon(), ChevronLeftIcon(), ChevronRightIcon(), CloseIcon(), formatHourMark() (+7 more)

### Community 24 - "ChangeHistoryModal.tsx"
Cohesion: 0.24
Nodes (15): handleGoogleLogin(), handlePasswordLogin(), ChangeHistoryModal(), formatDetectedTime(), getChangeMeta(), pad2(), styles, bumpSessionEpoch() (+7 more)

### Community 25 - "builtInAuditPresets.ts"
Cohesion: 0.36
Nodes (13): attachTransitiveUnlockCounts(), buildCommLangArtsCourses(), buildDigitalElectiveBlock(), buildMmtK2023Program(), buildPmK2023Program(), buildPoliticalBlock(), buildSocialElectiveBlock(), buildUniversityElectiveBlock() (+5 more)

### Community 26 - "AutoSchedulerView.tsx"
Cohesion: 0.18
Nodes (11): SparklesIcon(), AutoSchedulerView(), handleRunSolver(), AutoSchedulerViewProps, SHIFT_OPTIONS, styles, TimeSlotSearchViewProps, AuditExportInput (+3 more)

### Community 27 - "package.json"
Cohesion: 0.21
Nodes (11): devDependencies, @types/node@^22.15.0, @types/react@~19.1.0, typescript@^5.8.3, main, name, private, version (+3 more)

### Community 28 - "diffTimetableChanges"
Cohesion: 0.33
Nodes (10): buildChangeNotification(), collectSessionFieldDiffs(), describeRoomCompact(), diffTimetableChanges(), evaluatePair(), pairOneToOne(), extractTkbBaseKey(), formatPeriodSpan() (+2 more)

### Community 29 - "scripts"
Cohesion: 0.22
Nodes (9): scripts, android, ios, start, test, typecheck, web, web:build (+1 more)

### Community 30 - "reconcileAudit"
Cohesion: 0.47
Nodes (9): getMatchingCodes(), reconcileAudit(), findGrade(), findOverride(), getOpenStats(), isCodeEverStudied(), isCodeInProgress(), isCodeOpenThisTerm() (+1 more)

### Community 31 - "expo-sharing"
Cohesion: 0.33
Nodes (4): expo-sharing@~14.0.8, expo-task-manager@~14.0.9, expo-sharing, expo-task-manager

## Knowledge Gaps
- **1 isolated node(s):** `expo/tsconfig.base`
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 173 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **7 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react-native` connect `WeekAgendaView.tsx` to `dependencies`, `App.tsx`, `eiuApi.ts`, `AppTheme`, `RegistrationHubView.tsx`, `DraftPlansAndLiveRegView.tsx`, `AuditView.tsx`, `src/storage.ts`, `googleAuth.native.ts`, `ChangeHistoryModal.tsx`, `AutoSchedulerView.tsx`, `package.json`?**
  _High betweenness centrality (0.071) - this node is a cross-community bridge._
- **What connects `expo/tsconfig.base` to the rest of the system?**
  _1 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `dependencies` be split into smaller, more focused modules?**
  _Cohesion score 0.11764705882352941 - nodes in this community are weakly interconnected._
- **Why does `expo` connect `withIosFreeSideload.js` to `App.tsx`, `withEiuTlsTrust.js`, `package.json`, `webProxyServer.mjs`?**
  _High betweenness centrality (0.039) - this node is a cross-community bridge._
- **Should `App.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.10634920634920635 - nodes in this community are weakly interconnected._
- **Why does `RegistrationHubView()` connect `RegistrationHubView.tsx` to `App.tsx`, `normalizeCourseCode`, `auditParser.ts`, `DraftPlansAndLiveRegView.tsx`, `AuditView.tsx`, `builtInAuditPresets.ts`, `AutoSchedulerView.tsx`, `reconcileAudit`?**
  _High betweenness centrality (0.028) - this node is a cross-community bridge._
- **Should `tsconfig.json` be split into smaller, more focused modules?**
  _Cohesion score 0.125 - nodes in this community are weakly interconnected._