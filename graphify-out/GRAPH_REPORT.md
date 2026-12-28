# Graph Report - MOODLE  (2026-12-28)

## Corpus Check
- 56 files · ~56,339 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 3 file(s) not represented in the graph (top: (none) 2, .example 1)

## Summary
- 691 nodes · 1824 edges · 25 communities (18 shown, 7 thin omitted)
- Extraction: 100% EXTRACTED · 0% INFERRED · 0% AMBIGUOUS · INFERRED: 9 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `f05fcd7f`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- dependencies
- App.tsx
- eiuApi.ts
- tsconfig.json
- withEiuTlsTrust.js
- timetableLogic.ts
- Bước 2 — Cài `.ipa` từ Windows lên iPhone bằng Apple ID miễn phí (\$0)
- app.config.js
- with
- withIosFreeSideload.js
- RegistrationHubView.tsx
- webProxyServer.mjs
- registration/types.ts
- auditParser.ts
- auditExporter.ts
- googleAuth.native.ts
- package.json
- scripts
- expo-sharing
- expo-document-picker
- @expo/metro-runtime@~6.1.2
- @react-native-async-storage/async-storage
- @react-native-google-signin/google-signin
- react-native-web@^0.21.0
- xlsx

## God Nodes (most connected - your core abstractions)
1. `App()` - 54 edges
2. `RegistrationHubView()` - 32 edges
3. `normalizeCourseCode()` - 29 edges
4. `AppTheme` - 24 edges
5. `GlassSurface()` - 21 edges
6. `react-native` - 21 edges
7. `run()` - 18 edges
8. `OpenCourseSection` - 18 edges
9. `buildStyledAuditXlsxBytes()` - 18 edges
10. `formatDateInHoChiMinh()` - 16 edges

## Surprising Connections (you probably didn't know these)
- `App()` --calls--> `ChangeHistoryModal()`  [EXTRACTED]
  App.tsx → src/components/ChangeHistoryModal.tsx
- `App()` --calls--> `RegistrationHubView()`  [EXTRACTED]
  App.tsx → src/components/registration/RegistrationHubView.tsx
- `App()` --calls--> `ensureGoogleSigninConfigured()`  [EXTRACTED]
  App.tsx → src/googleAuth.ts
- `App()` --calls--> `getCustomGoogleWebClientId()`  [EXTRACTED]
  App.tsx → src/googleAuth.ts
- `App()` --calls--> `getEffectiveGoogleWebClientId()`  [EXTRACTED]
  App.tsx → src/googleAuth.ts

## Import Cycles
- None detected.

## Communities (25 total, 7 thin omitted)

### Community 0 - "dependencies"
Cohesion: 0.12
Nodes (17): dependencies, expo-background-task@~1.0.10, expo-blur@~15.0.8, expo-linear-gradient@~15.0.8, expo-notifications@~0.32.17, expo-secure-store@~15.0.8, expo-status-bar@~3.0.9, react@19.1.0 (+9 more)

### Community 1 - "App.tsx"
Cohesion: 0.06
Nodes (70): App(), handleQuickToggleTheme(), handleSetTheme(), AppMainTab, formatSyncedAt(), formatTimeConfig(), MORNING_PRESETS, pad2() (+62 more)

### Community 2 - "eiuApi.ts"
Cohesion: 0.06
Nodes (79): handleClearChanges(), handleGoogleLogin(), handleLogout(), handleMarkAllChangesRead(), handlePasswordLogin(), handleTestNotification(), handleUpdateMorningTime(), handleToggleWatch() (+71 more)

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
Nodes (72): ChangeHistoryModal(), formatDetectedTime(), getChangeMeta(), pad2(), styles, base64ToBytes(), bytesToBase64(), encodeBytesBase64() (+64 more)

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

### Community 12 - "RegistrationHubView.tsx"
Cohesion: 0.11
Nodes (38): DraftPlansAndLiveRegViewProps, RegistrationHubView(), handleAfterMutations(), handleDeleteCustomTemplate(), handleResetPlanningData(), handleSaveImportedTemplate(), styles, SUB_TABS (+30 more)

### Community 13 - "webProxyServer.mjs"
Cohesion: 0.07
Nodes (27): CERT_PATH, config, fs, { getDefaultConfig }, https, path, proxyEiuRequest(), R46_PEM (+19 more)

### Community 14 - "registration/types.ts"
Cohesion: 0.06
Nodes (69): PinIcon(), SparklesIcon(), AutoSchedulerView(), handleRunSolver(), AutoSchedulerViewProps, SHIFT_OPTIONS, styles, ItemResult (+61 more)

### Community 15 - "auditParser.ts"
Cohesion: 0.05
Nodes (72): expo-file-system@~19.0.24, expo-file-system, DownloadExcelIcon(), UploadIcon(), AuditFilter, AuditView(), handleConfirmImport(), handleExportExcel() (+64 more)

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

### Community 31 - "expo-sharing"
Cohesion: 0.33
Nodes (4): expo-sharing@~14.0.8, expo-task-manager@~14.0.9, expo-sharing, expo-task-manager

## Knowledge Gaps
- **1 isolated node(s):** `expo/tsconfig.base`
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 180 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **7 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react-native` connect `App.tsx` to `dependencies`, `eiuApi.ts`, `timetableLogic.ts`, `RegistrationHubView.tsx`, `registration/types.ts`, `auditParser.ts`, `googleAuth.native.ts`, `package.json`?**
  _High betweenness centrality (0.075) - this node is a cross-community bridge._
- **What connects `expo/tsconfig.base` to the rest of the system?**
  _1 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `dependencies` be split into smaller, more focused modules?**
  _Cohesion score 0.11764705882352941 - nodes in this community are weakly interconnected._
- **Why does `expo` connect `withIosFreeSideload.js` to `App.tsx`, `withEiuTlsTrust.js`, `package.json`, `webProxyServer.mjs`?**
  _High betweenness centrality (0.039) - this node is a cross-community bridge._
- **Should `App.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.06138841078600115 - nodes in this community are weakly interconnected._
- **Why does `RegistrationHubView()` connect `RegistrationHubView.tsx` to `App.tsx`, `eiuApi.ts`, `registration/types.ts`, `auditParser.ts`?**
  _High betweenness centrality (0.028) - this node is a cross-community bridge._
- **Should `eiuApi.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.05747126436781609 - nodes in this community are weakly interconnected._