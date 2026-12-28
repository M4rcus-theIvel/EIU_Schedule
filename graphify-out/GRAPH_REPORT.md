# Graph Report - MOODLE  (2026-12-28)

## Corpus Check
- 57 files · ~60,868 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 3 file(s) not represented in the graph (top: (none) 2, .example 1)

## Summary
- 714 nodes · 1943 edges · 31 communities (21 shown, 10 thin omitted)
- Extraction: 100% EXTRACTED · 0% INFERRED · 0% AMBIGUOUS · INFERRED: 9 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `ecea4179`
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
- registration/types.ts
- AuditView.tsx
- reconcileAudit
- auditExporter.ts
- expo-background-task
- expo-blur
- googleAuth.native.ts
- expo-notifications
- expo-status-bar
- expo-task-manager
- react-native-svg
- package.json
- scripts
- expo-sharing
- expo-document-picker
- react-native-web@^0.21.0
- auditParser.ts

## God Nodes (most connected - your core abstractions)
1. `App()` - 56 edges
2. `RegistrationHubView()` - 39 edges
3. `normalizeCourseCode()` - 37 edges
4. `AppTheme` - 26 edges
5. `GlassSurface()` - 23 edges
6. `react-native` - 22 edges
7. `formatDateInHoChiMinh()` - 20 edges
8. `run()` - 18 edges
9. `buildStyledAuditXlsxBytes()` - 18 edges
10. `OpenCourseSection` - 18 edges

## Surprising Connections (you probably didn't know these)
- `App()` --calls--> `AnimatedSegmentedBar()`  [EXTRACTED]
  App.tsx → src/components/AnimatedSegmentedBar.tsx
- `App()` --calls--> `ChangeHistoryModal()`  [EXTRACTED]
  App.tsx → src/components/ChangeHistoryModal.tsx
- `App()` --calls--> `ClassCard()`  [EXTRACTED]
  App.tsx → src/components/ClassCard.tsx
- `App()` --calls--> `BellIcon()`  [EXTRACTED]
  App.tsx → src/components/Icons.tsx
- `App()` --calls--> `CalendarTabIcon()`  [EXTRACTED]
  App.tsx → src/components/Icons.tsx

## Import Cycles
- None detected.

## Communities (31 total, 10 thin omitted)

### Community 0 - "dependencies"
Cohesion: 0.14
Nodes (14): dependencies, @expo/metro-runtime@~6.1.2, expo-secure-store@~15.0.8, react@19.1.0, react-dom@19.1.0, react-native@0.81.5, @react-native-async-storage/async-storage@2.2.0, @react-native-google-signin/google-signin@^17.0.0 (+6 more)

### Community 1 - "App.tsx"
Cohesion: 0.06
Nodes (77): AppMainTab, formatSyncedAt(), formatTimeConfig(), MORNING_PRESETS, pad2(), shiftMorningTime(), styles, THEME_OPTIONS (+69 more)

### Community 2 - "eiuApi.ts"
Cohesion: 0.06
Nodes (96): App(), handleClearChanges(), handleGoogleLogin(), handleLogout(), handleMarkAllChangesRead(), handlePasswordLogin(), handleQuickToggleTheme(), handleSetTheme() (+88 more)

### Community 3 - "builtInAuditPresets.ts"
Cohesion: 0.20
Nodes (18): buildCommLangArtsCourses(), buildDigitalElectiveBlock(), buildMmtK2023Program(), buildPmK2023Program(), buildPoliticalBlock(), buildSocialElectiveBlock(), buildUniversityElectiveBlock(), BUILT_IN_AUDIT_PRESETS (+10 more)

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
Nodes (62): base64ToBytes(), bytesToBase64(), encodeBytesBase64(), joinByteSafeChunks(), splitIntoByteSafeChunks(), addDaysYmd(), assignOverlapLanes(), AUTH_SESSION_SCHEMA_VERSION (+54 more)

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
Cohesion: 0.12
Nodes (16): AuditBlockKind, AuditProgramSource, CourseManualOverride, EiuCtdtCourseItem, EiuCtdtSemester, EiuDkmhRawSection, EiuDkmhRegisteredRow, EiuDkmhSubjectRef (+8 more)

### Community 12 - "RegistrationHubView.tsx"
Cohesion: 0.08
Nodes (43): RegistrationHubView(), handleAfterMutations(), handleDeleteCustomTemplate(), handleDismissCourseThisSemester(), handleResetPlanningData(), handleRestoreDismissedCourse(), handleSaveImportedTemplate(), handleTogglePin() (+35 more)

### Community 13 - "webProxyServer.mjs"
Cohesion: 0.07
Nodes (27): CERT_PATH, config, fs, { getDefaultConfig }, https, path, proxyEiuRequest(), R46_PEM (+19 more)

### Community 14 - "registration/types.ts"
Cohesion: 0.08
Nodes (54): BellIcon(), PinIcon(), SparklesIcon(), AutoSchedulerView(), handleDismissAndResolve(), handleRunSolver(), AutoSchedulerViewProps, SHIFT_OPTIONS (+46 more)

### Community 15 - "AuditView.tsx"
Cohesion: 0.12
Nodes (24): expo-file-system@~19.0.24, expo-file-system, CheckIcon(), DownloadExcelIcon(), UploadIcon(), AuditFilter, AuditView(), handleConfirmImport() (+16 more)

### Community 16 - "reconcileAudit"
Cohesion: 0.51
Nodes (10): getMatchingCodes(), reconcileAudit(), findGrade(), findOverride(), getOpenStats(), isCodeEverStudied(), isCodeInProgress(), isCodeOpenThisTerm() (+2 more)

### Community 17 - "auditExporter.ts"
Cohesion: 0.13
Nodes (15): fflate@^0.8.4, fflate, AuditExportInput, buildStyledAuditXlsxBytes(), CellSpec, colLetter(), getStrToU8(), getZipSync() (+7 more)

### Community 20 - "googleAuth.native.ts"
Cohesion: 0.11
Nodes (21): ensureGoogleSigninConfigured(), GOOGLE_IOS_CLIENT_ID, GOOGLE_WEB_CLIENT_ID, isGoogleSignInConfigured(), signInInteractiveForAccessToken(), signInSilentlyForAccessToken(), signOutGoogleSafely(), ensureGoogleSigninConfigured() (+13 more)

### Community 27 - "package.json"
Cohesion: 0.21
Nodes (11): devDependencies, @types/node@^22.15.0, @types/react@~19.1.0, typescript@^5.8.3, main, name, private, version (+3 more)

### Community 29 - "scripts"
Cohesion: 0.22
Nodes (9): scripts, android, ios, start, test, typecheck, web, web:build (+1 more)

### Community 37 - "auditParser.ts"
Cohesion: 0.16
Nodes (20): xlsx, buildAuditFromAaoCtdt(), buildEquivalentLookup(), buildGradeLookup(), cellStr(), detectCoupledSequenceGroup(), EQUIV_MAP, extractRequiredSubGroups() (+12 more)

## Knowledge Gaps
- **1 isolated node(s):** `expo/tsconfig.base`
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 185 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **10 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react-native` connect `App.tsx` to `dependencies`, `eiuApi.ts`, `RegistrationHubView.tsx`, `registration/types.ts`, `AuditView.tsx`, `googleAuth.native.ts`, `package.json`?**
  _High betweenness centrality (0.069) - this node is a cross-community bridge._
- **What connects `expo/tsconfig.base` to the rest of the system?**
  _1 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `dependencies` be split into smaller, more focused modules?**
  _Cohesion score 0.14285714285714285 - nodes in this community are weakly interconnected._
- **Why does `expo` connect `withIosFreeSideload.js` to `withEiuTlsTrust.js`, `eiuApi.ts`, `package.json`, `webProxyServer.mjs`?**
  _High betweenness centrality (0.037) - this node is a cross-community bridge._
- **Should `App.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.05543345543345543 - nodes in this community are weakly interconnected._
- **Why does `RegistrationHubView()` connect `RegistrationHubView.tsx` to `App.tsx`, `eiuApi.ts`, `builtInAuditPresets.ts`, `auditParser.ts`, `registration/types.ts`, `AuditView.tsx`, `reconcileAudit`?**
  _High betweenness centrality (0.033) - this node is a cross-community bridge._
- **Should `eiuApi.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.055166217430368376 - nodes in this community are weakly interconnected._