# Graph Report - MOODLE  (2026-12-28)

## Corpus Check
- 26 files · ~22,518 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 3 file(s) not represented in the graph (top: (none) 2, .example 1)

## Summary
- 343 nodes · 817 edges · 12 communities (11 shown, 1 thin omitted)
- Extraction: 100% EXTRACTED · 0% INFERRED · 0% AMBIGUOUS · INFERRED: 1 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `ccffcbc4`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- package.json
- App.tsx
- eiuApi.ts
- timetableLogic.ts
- tsconfig.json
- withEiuTlsTrust.js
- storage.ts
- Bước 2 — Cài `.ipa` từ Windows lên iPhone bằng Apple ID miễn phí (\$0)
- app.config.js
- with
- withIosFreeSideload.js
- ChangeHistoryModal.tsx

## God Nodes (most connected - your core abstractions)
1. `App()` - 46 edges
2. `run()` - 14 edges
3. `renewSession()` - 12 edges
4. `formatDateInHoChiMinh()` - 12 edges
5. `formatShortDm()` - 12 edges
6. `normalizeTimetableResponse()` - 11 edges
7. `diffTimetableChanges()` - 11 edges
8. `react-native` - 10 edges
9. `ChangeHistoryModal()` - 10 edges
10. `logoutAndCleanup()` - 10 edges

## Surprising Connections (you probably didn't know these)
- `App()` --calls--> `ChangeHistoryModal()`  [EXTRACTED]
  App.tsx → src/components/ChangeHistoryModal.tsx
- `App()` --calls--> `ClassCard()`  [EXTRACTED]
  App.tsx → src/components/ClassCard.tsx
- `App()` --calls--> `GlassSurface()`  [EXTRACTED]
  App.tsx → src/components/LiquidGlass.tsx
- `App()` --calls--> `loadAuthSession()`  [EXTRACTED]
  App.tsx → src/storage.ts
- `App()` --calls--> `addDaysYmd()`  [EXTRACTED]
  App.tsx → src/timetableLogic.ts

## Import Cycles
- None detected.

## Communities (12 total, 1 thin omitted)

### Community 0 - "package.json"
Cohesion: 0.06
Nodes (42): dependencies, expo@~54.0.0, expo-background-task@~1.0.10, expo-blur@~15.0.8, expo-linear-gradient@~15.0.8, expo-notifications@~0.32.17, expo-secure-store@~15.0.8, expo-status-bar@~3.0.9 (+34 more)

### Community 1 - "App.tsx"
Cohesion: 0.08
Nodes (55): App(), handleClearChanges(), handleGoogleLogin(), handlePasswordLogin(), handleQuickToggleTheme(), handleSetTheme(), handleTestNotification(), handleUpdateMorningTime() (+47 more)

### Community 2 - "eiuApi.ts"
Cohesion: 0.10
Nodes (35): handleLogout(), authenticatedPost(), send(), AuthExpiredError, EIU_BASE_URL, EIU_FORGET_PASS_URL, encodeFormBody(), ensureGoogleSigninConfigured() (+27 more)

### Community 3 - "timetableLogic.ts"
Cohesion: 0.08
Nodes (44): ChangeHistoryModal(), formatDetectedTime(), addDaysYmd(), assertValidEiuEnvelope(), AUTH_SESSION_SCHEMA_VERSION, buildChangeFingerprint(), buildChangeNotification(), buildMorningSummaries() (+36 more)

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

### Community 6 - "storage.ts"
Cohesion: 0.08
Nodes (35): handleMarkAllChangesRead(), base64ToBytes(), bytesToBase64(), encodeBytesBase64(), joinByteSafeChunks(), splitIntoByteSafeChunks(), appendChangeHistory(), DEFAULT_MORNING_TIME (+27 more)

### Community 7 - "Bước 2 — Cài `.ipa` từ Windows lên iPhone bằng Apple ID miễn phí (\$0)"
Cohesion: 0.12
Nodes (14): 1. Chứng chỉ SSL `GlobalSign Root R46` (chỉ cần nếu iPhone chạy iOS cũ < 18.7), 2. Đăng nhập AAO vs Google Sign-In trên bản Sideload, Bước 1 — Build `EIU-TKB-unsigned.ipa` bằng GitHub Actions, Bước 2 — Cài `.ipa` từ Windows lên iPhone bằng Apple ID miễn phí (\$0), Bước 3 — 2 lưu ý kỹ thuật riêng cho cổng trường EIU trên iPhone, Cách A — Sideloadly *(nhanh & dễ nhất lần đầu trên Windows, ~5 phút)*, Cách B — SideStore *(khuyên dùng lâu dài — tự gia hạn trên iPhone KHÔNG cần PC)*, Cách C — LiveContainer *(nếu đã hết suất 3 app của Apple ID miễn phí)* (+6 more)

### Community 9 - "with"
Cohesion: 0.07
Nodes (26): env, runs-on, steps, timeout-minutes, CI, EXPO_IOS_UNSIGNED, EXPO_NO_TELEMETRY, EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID (+18 more)

### Community 10 - "withIosFreeSideload.js"
Cohesion: 0.47
Nodes (5): injectUnsignedPodfilePostInstall(), stripUnsupportedFreeEntitlements(), UNSIGNED_PODFILE_SNIPPET, {
  withEntitlementsPlist,
  withPodfile,
  CodeGenerator,
}, withIosFreeSideload()

### Community 11 - "ChangeHistoryModal.tsx"
Cohesion: 0.15
Nodes (23): react, react-native, ChangeHistoryModalProps, getChangeMeta(), pad2(), styles, ClassCard(), ClassCardProps (+15 more)

## Knowledge Gaps
- **1 isolated node(s):** `expo/tsconfig.base`
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 98 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **1 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `App()` connect `App.tsx` to `ChangeHistoryModal.tsx`, `eiuApi.ts`, `timetableLogic.ts`, `storage.ts`?**
  _High betweenness centrality (0.037) - this node is a cross-community bridge._
- **What connects `expo/tsconfig.base` to the rest of the system?**
  _1 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.06201550387596899 - nodes in this community are weakly interconnected._
- **Why does `react-native` connect `ChangeHistoryModal.tsx` to `package.json`, `App.tsx`, `eiuApi.ts`?**
  _High betweenness centrality (0.028) - this node is a cross-community bridge._
- **Should `App.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.07948568088836938 - nodes in this community are weakly interconnected._
- **Why does `expo` connect `package.json` to `App.tsx`, `withIosFreeSideload.js`, `withEiuTlsTrust.js`?**
  _High betweenness centrality (0.026) - this node is a cross-community bridge._
- **Should `eiuApi.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.10384615384615385 - nodes in this community are weakly interconnected._