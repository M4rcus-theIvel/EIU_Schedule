# Graph Report - MOODLE  (2026-12-28)

## Corpus Check
- 19 files · ~13,977 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 2 file(s) not represented in the graph (top: .example 1, (none) 1)

## Summary
- 266 nodes · 563 edges · 11 communities (10 shown, 1 thin omitted)
- Extraction: 100% EXTRACTED · 0% INFERRED · 0% AMBIGUOUS · INFERRED: 1 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `38e7355e`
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

## God Nodes (most connected - your core abstractions)
1. `App()` - 26 edges
2. `renewSession()` - 12 edges
3. `run()` - 12 edges
4. `normalizeTimetableResponse()` - 11 edges
5. `formatDateInHoChiMinh()` - 10 edges
6. `exchangeGoogleAccessToken()` - 9 edges
7. `loginWithPassword()` - 9 edges
8. `fetchCurrentTimetable()` - 9 edges
9. `logoutAndCleanup()` - 9 edges
10. `loadAuthSession()` - 9 edges

## Surprising Connections (you probably didn't know these)
- `handleLogout()` --calls--> `logoutAndCleanup()`  [EXTRACTED]
  App.tsx → src/notificationsAndSync.ts
- `App()` --calls--> `addDaysYmd()`  [EXTRACTED]
  App.tsx → src/timetableLogic.ts
- `App()` --calls--> `getDayOfWeekFromYmd()`  [EXTRACTED]
  App.tsx → src/timetableLogic.ts
- `App()` --calls--> `getWeekDatesFromYmd()`  [EXTRACTED]
  App.tsx → src/timetableLogic.ts
- `handleGoogleLogin()` --calls--> `isGoogleSignInConfigured()`  [EXTRACTED]
  App.tsx → src/eiuApi.ts

## Import Cycles
- None detected.

## Communities (11 total, 1 thin omitted)

### Community 0 - "package.json"
Cohesion: 0.07
Nodes (38): dependencies, expo@~54.0.0, expo-background-task@~1.0.10, expo-notifications@~0.32.17, expo-secure-store@~15.0.8, expo-status-bar@~3.0.9, expo-task-manager@~14.0.9, react@19.1.0 (+30 more)

### Community 1 - "App.tsx"
Cohesion: 0.11
Nodes (42): App(), handleGoogleLogin(), handleLogout(), handlePasswordLogin(), handleTestNotification(), handleUpdateMorningTime(), ClassCard(), formatSyncedAt() (+34 more)

### Community 2 - "eiuApi.ts"
Cohesion: 0.12
Nodes (31): authenticatedPost(), send(), AuthExpiredError, EIU_BASE_URL, encodeFormBody(), ensureGoogleSigninConfigured(), exchangeGoogleAccessToken(), GOOGLE_IOS_CLIENT_ID (+23 more)

### Community 3 - "timetableLogic.ts"
Cohesion: 0.07
Nodes (40): FetchedTimetableResult, addDaysYmd(), assertValidEiuEnvelope(), AUTH_SESSION_SCHEMA_VERSION, fallbackPeriodTime(), firstNonEmpty(), generateUaHeader(), getDayOfWeekFromYmd() (+32 more)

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
Cohesion: 0.20
Nodes (13): base64ToBytes(), bytesToBase64(), encodeBytesBase64(), joinByteSafeChunks(), splitIntoByteSafeChunks(), clearCachedTimetable(), DEFAULT_MORNING_TIME, getSecureItem() (+5 more)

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

## Knowledge Gaps
- **1 isolated node(s):** `expo/tsconfig.base`
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 87 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **1 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `expo` connect `package.json` to `App.tsx`, `withIosFreeSideload.js`, `withEiuTlsTrust.js`?**
  _High betweenness centrality (0.034) - this node is a cross-community bridge._
- **What connects `expo/tsconfig.base` to the rest of the system?**
  _1 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.06882591093117409 - nodes in this community are weakly interconnected._
- **Why does `react-native` connect `package.json` to `App.tsx`, `eiuApi.ts`?**
  _High betweenness centrality (0.028) - this node is a cross-community bridge._
- **Should `App.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.10909090909090909 - nodes in this community are weakly interconnected._
- **Should `eiuApi.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.11904761904761904 - nodes in this community are weakly interconnected._
- **Should `timetableLogic.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.0746606334841629 - nodes in this community are weakly interconnected._