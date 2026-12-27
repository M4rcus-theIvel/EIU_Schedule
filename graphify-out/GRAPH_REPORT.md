# Graph Report - MOODLE  (2026-12-27)

## Corpus Check
- 15 files · ~9,801 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 2 file(s) not represented in the graph (top: .example 1, (none) 1)

## Summary
- 193 nodes · 449 edges · 9 communities (8 shown, 1 thin omitted)
- Extraction: 100% EXTRACTED · 0% INFERRED · 0% AMBIGUOUS · INFERRED: 1 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- package.json
- App.tsx
- eiuApi.ts
- timetableLogic.ts
- tsconfig.json
- types.ts
- storage.ts
- EIU Thời Khóa Biểu (Android & iOS)
- app.config.js

## God Nodes (most connected - your core abstractions)
1. `App()` - 25 edges
2. `renewSession()` - 12 edges
3. `run()` - 12 edges
4. `formatDateInHoChiMinh()` - 10 edges
5. `loginWithPassword()` - 9 edges
6. `exchangeGoogleAccessToken()` - 9 edges
7. `logoutAndCleanup()` - 9 edges
8. `loadAuthSession()` - 9 edges
9. `fetchCurrentTimetable()` - 8 edges
10. `ensureNotificationSetup()` - 8 edges

## Surprising Connections (you probably didn't know these)
- `App()` --calls--> `addDaysYmd()`  [EXTRACTED]
  App.tsx → src/timetableLogic.ts
- `App()` --calls--> `formatShortDm()`  [EXTRACTED]
  App.tsx → src/timetableLogic.ts
- `App()` --calls--> `formatShortWeekdayLabel()`  [EXTRACTED]
  App.tsx → src/timetableLogic.ts
- `App()` --calls--> `formatVietnameseDayLabel()`  [EXTRACTED]
  App.tsx → src/timetableLogic.ts
- `App()` --calls--> `getClassesForDate()`  [EXTRACTED]
  App.tsx → src/timetableLogic.ts

## Import Cycles
- None detected.

## Communities (9 total, 1 thin omitted)

### Community 0 - "package.json"
Cohesion: 0.07
Nodes (38): dependencies, expo@~54.0.0, expo-background-task@~1.0.10, expo-notifications@~0.32.17, expo-secure-store@~15.0.8, expo-status-bar@~3.0.9, expo-task-manager@~14.0.9, react@19.1.0 (+30 more)

### Community 1 - "App.tsx"
Cohesion: 0.13
Nodes (35): App(), handleGoogleLogin(), handleLogout(), handlePasswordLogin(), handleTestNotification(), handleUpdateMorningTime(), ClassCard(), formatSyncedAt() (+27 more)

### Community 2 - "eiuApi.ts"
Cohesion: 0.13
Nodes (26): authenticatedPost(), send(), AuthExpiredError, EIU_BASE_URL, encodeFormBody(), ensureGoogleSigninConfigured(), exchangeGoogleAccessToken(), GOOGLE_IOS_CLIENT_ID (+18 more)

### Community 3 - "timetableLogic.ts"
Cohesion: 0.13
Nodes (24): addDaysYmd(), buildChangeNotification(), diffTimetableChanges(), evaluatePair(), fallbackPeriodTime(), formatShortDm(), formatShortWeekdayLabel(), formatVietnameseDayLabel() (+16 more)

### Community 4 - "tsconfig.json"
Cohesion: 0.12
Nodes (14): expo/tsconfig.base, compilerOptions, allowImportingTsExtensions, noEmit, strict, exclude, extends, compilerOptions (+6 more)

### Community 5 - "types.ts"
Cohesion: 0.12
Nodes (15): FetchedTimetableResult, AuthMethod, AuthSession, ClassSession, EiuApiEnvelope, EiuLoginResponse, EiuPeriodSlot, EiuRawTimetableItem (+7 more)

### Community 6 - "storage.ts"
Cohesion: 0.21
Nodes (13): base64ToBytes(), bytesToBase64(), encodeBytesBase64(), joinByteSafeChunks(), splitIntoByteSafeChunks(), clearAuthSession(), DEFAULT_MORNING_TIME, deleteSecureItem() (+5 more)

### Community 7 - "EIU Thời Khóa Biểu (Android & iOS)"
Cohesion: 0.40
Nodes (4): Build file cài đặt độc lập (APK / IPA) bằng EAS Cloud, Cấu hình Đăng nhập Google (3 bước trên Google Cloud Console), EIU Thời Khóa Biểu (Android & iOS), Kiểm tra cục bộ

## Knowledge Gaps
- **1 isolated node(s):** `expo/tsconfig.base`
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 48 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **1 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react-native` connect `package.json` to `App.tsx`, `eiuApi.ts`?**
  _High betweenness centrality (0.050) - this node is a cross-community bridge._
- **What connects `expo/tsconfig.base` to the rest of the system?**
  _1 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.06882591093117409 - nodes in this community are weakly interconnected._
- **Why does `@react-native-google-signin/google-signin` connect `package.json` to `eiuApi.ts`?**
  _High betweenness centrality (0.028) - this node is a cross-community bridge._
- **Should `App.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.13229018492176386 - nodes in this community are weakly interconnected._
- **Should `eiuApi.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.13333333333333333 - nodes in this community are weakly interconnected._
- **Should `timetableLogic.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.12643678160919541 - nodes in this community are weakly interconnected._