# MH-WEB-002 — API Contract Alignment & Integration Readiness Handoff

**Task ID:** MH-WEB-002  
**Project:** MangaHub  
**Baseline:** Accepted MH-WEB-001 prototype (preserved at `handoffs/MH-WEB-001-handoff.md`)  
**Status:** PM Review Corrections Complete — Ready for Final Acceptance

---

## 1. PM Review Corrections Resolved (WEB-14 through WEB-17)

1. **P1 — WEB-14: Adapter Initialization (`src/services/sessionController.ts`, `src/context/AppContext.tsx`, `src/services/authService.ts`, `src/services/catalogService.ts`, `src/services/libraryService.ts`, `src/services/healthService.ts`)**
   - Introduced `AppSessionController`, instantiated synchronously on `AppProvider`'s initial render, which immediately synchronizes `AuthService`, `CatalogService`, `LibraryService`, and `HealthService` to the resolved initial data mode (from persisted `localStorage` or `VITE_DATA_MODE`) before any effect or user action runs.
   - Exposed `getMode()` across all four services so adapter alignment is directly verifiable across initialization, reload with persisted `'live'` mode, `mock -> live`, and `live -> mock` transitions.
   - Authenticated requests after every initialization or mode transition hit the exact active adapter.

2. **P1 — WEB-15: HTTP Request Lifecycle (`src/services/apiClient.ts`)**
   - Kept `AbortController` registration (`activeControllers`), external abort listener, and request timeout active across both `fetch()` AND asynchronous response body decoding (`response.json()` / `response.text()` via `raceWithAbort`).
   - Added authoritative `assertEpochActive()` validation after response headers arrive, after async body decoding completes, before `onUnauthorized` / error surfacing, and immediately before returning successful data.
   - Stale responses and stale errors (including stale `401` errors decoded after a session change) are rejected cleanly with `REQUEST_ABORTED` without firing `onUnauthorized`.
   - Centralized all timer, controller, and abort-listener cleanup inside a single `finally` block.

3. **P1 — WEB-16: Shared State Protection (`src/services/sessionController.ts`, `src/context/AppContext.tsx`, `src/services/mockAdapter.ts`, `src/screens/*.tsx`)**
   - Removed ineffective stale React closure `sessionEpoch` comparisons across `DiscoveryScreen`, `MangaDetailsScreen`, `ConnectionStatusScreen`, `HomeDashboard`, `LibraryScreen`, and `ProgressScreen`, replacing them with authoritative `getCurrentSessionEpoch()` / `isSessionEpochCurrent()` checks backed by `APIClient.getSessionEpoch()`.
   - Routed all shared state mutations through epoch-guarded `AppSessionController` methods: login completion (`signIn`), library refresh (`refreshLibrary`), add to library (`addLibraryEntry`), status updates (`updateLibraryStatus`), progress updates (`updateLibraryProgress`), deletion (`deleteLibraryEntry`), and two-step 409 conflict handling (`progressConflict`, `refreshAuthoritativeConflict`, `confirmConflictRetry`).
   - Bound `MockDataAdapter` to the authoritative session epoch (`setEpochGetter`) so delayed mock operations check epoch validity after async delays and immediately before mutating mock state or returning.
   - Added application-lifecycle regression tests (`src/__tests__/lifecycleRegressions.test.ts`) exercising real `AppSessionController` state transitions for both deferred live responses and delayed mock operations across account, adapter, and origin switches.

4. **P2 — WEB-17: Mock Account Isolation (`src/services/mockAdapter.ts`, `src/services/authService.ts`)**
   - Scoped simulated personal libraries per mock user ID (`librariesByUser: Record<string, LibraryItemDTO[]>` under `mangahub_mock_libraries_by_user_v3`).
   - Seeded default demo entries exclusively for `alice` (`usr_mock_01`); newly registered or alternate mock accounts start with isolated empty libraries and cannot view or mutate another account's library.
   - Clearing mock sessions clears `mockAdapter.activeUser`; unauthenticated mock library access returns `401 UNAUTHORIZED`.

---

## 2. API Compatibility Fixes (Accepted Baseline)

1. **Username-Based Authentication (`src/services/authService.ts`, `src/screens/AuthScreen.tsx`)**
   - `POST /api/auth/login` submits `{ "username": "...", "password": "..." }`.
   - `POST /api/auth/register` submits `{ "username": "...", "email": "...", "password": "..." }`, returns the created `User` without auto-authenticating, and guides the user to Sign In.
2. **Catalog DTO Mapping & Nonblank Search Query (`src/services/mappers.ts`, `src/services/catalogService.ts`, `src/screens/DiscoveryScreen.tsx`, `src/screens/HomeDashboard.tsx`, `src/screens/MangaDetailsScreen.tsx`)**
   - Explicitly maps backend `CatalogMangaDTO` (`id`, `title`, `author`, `description`, `genres`, `status`, `total_chapters`, `cover_url`) without relying on mock-only metadata.
   - Enforces nonblank `q` on `/api/manga` and displays a search prompt when no query is active.
3. **Flat Library DTO Mapping & Partial Response Preservation (`src/services/mappers.ts`, `src/services/libraryService.ts`, `src/screens/LibraryScreen.tsx`, `src/screens/ProgressScreen.tsx`)**
   - Explicitly maps flat `LibraryItemDTO` records without assuming a nested `manga` object.
   - `PUT /api/library/:manga_id/progress` sends `{ "chapter", "expected_version" }` (and optional `expected_entry_id` when present, prepared for MH-004B).
   - Merges partial `PATCH` and `PUT` responses via `mergePartialLibraryEntry`, preserving existing metadata.
4. **Nested 409 Conflict Decoding & Two-Step Resolution (`src/services/apiClient.ts`, `src/services/sessionController.ts`, `src/screens/ProgressScreen.tsx`)**
   - Decodes `{ "error": { "code", "message" }, "current": { "manga_id", "chapter", "version" } }`.
   - Distinguishes `DUPLICATE_LIBRARY_ENTRY` from `VERSION_CONFLICT` and requires an authoritative refresh before allowing an explicitly confirmed retry.
5. **Authentication, Session & Origin Security**
   - Strict in-memory token storage (purging legacy `mangahub_auth_token`), separated mock vs. live auth slots, pre-origin-change session clearing, trusted-origin Bearer header guards, sanitized media URLs, and configurable Vite `/api` dev proxy (`vite.config.ts`).

---

## 3. Dependency Cleanup & Lockfile

- Removed unused template packages (`@google/genai`, `express`, `dotenv`, `motion`, `@types/express`, `autoprefixer`, `esbuild`, `tsx`, and legacy `bun.lock`).
- Retained required frontend, Tailwind v4, Vite 8, TypeScript, and Vitest 5 packages with deterministic `package-lock.json` and `engines.node >=22.12.0`.

---

## 4. Changed & Added Files

### Modified Files
- `package.json`, `vite.config.ts`, `.env.example`, `README.md`
- `src/types/models.ts`, `src/utils/format.ts`
- `src/services/apiClient.ts`, `src/services/authService.ts`, `src/services/catalogService.ts`, `src/services/libraryService.ts`, `src/services/healthService.ts`, `src/services/mockData.ts`, `src/services/mockAdapter.ts`, `src/services/index.ts`
- `src/context/AppContext.tsx`
- `src/components/MangaCover.tsx`, `src/components/MangaCard.tsx`, `src/components/StatePanels.tsx`
- `src/screens/AuthScreen.tsx`, `src/screens/HomeDashboard.tsx`, `src/screens/DiscoveryScreen.tsx`, `src/screens/MangaDetailsScreen.tsx`, `src/screens/LibraryScreen.tsx`, `src/screens/ProgressScreen.tsx`, `src/screens/NotificationsScreen.tsx`, `src/screens/ConnectionStatusScreen.tsx`, `src/screens/SettingsScreen.tsx`
- `handoffs/MH-WEB-002-handoff.md` (updated in place)

### Added Files
- `package-lock.json`
- `src/services/mappers.ts`
- `src/services/sessionController.ts`
- `src/__tests__/apiContracts.test.ts` (11 tests)
- `src/__tests__/sessionSecurity.test.ts` (5 tests)
- `src/__tests__/lifecycleRegressions.test.ts` (10 tests for WEB-14, WEB-15, WEB-16, WEB-17)

### Removed Files
- `bun.lock` (replaced by `package-lock.json`)
- Prior prototype/pre-patch ZIP archives (removed before exporting clean `mangahub-web-MH-WEB-002.zip`)

---

## 5. Actual Verification Results

### Automated Checks (Executed in Workspace — Node.js `v22.23.5`, npm `10.9.9`)

| Command | Result | Details |
|---|---|---|
| `npm ci` | **Passed** | Clean deterministic install from `package-lock.json` (62 packages installed, 0 vulnerabilities). |
| `npm test` (`vitest run`) | **Passed** | **3 test files, 26 / 26 tests passed** (`apiContracts.test.ts`: 11, `sessionSecurity.test.ts`: 5, `lifecycleRegressions.test.ts`: 10). |
| `npm run lint` (`tsc --noEmit`) | **Passed** | Exit code `0`, zero TypeScript errors across app and test suites. |
| `npm run build` (`vite build`) | **Passed** | Clean production build in `dist/` (1689 modules transformed, built in ~646ms). |

### Regression Test Coverage Added for PM Review Findings
- **WEB-14 (3 tests)**: Direct live initialization (`envDataMode: 'live'`), reload with `mangahub_data_mode: 'live'` persisted in storage, and `mock -> live -> mock` transitions — asserting `AuthService`, `CatalogService`, `LibraryService`, and `HealthService` stay synchronized and authenticate against the active adapter after every transition.
- **WEB-15 (3 tests)**: Session epoch change after HTTP response headers arrive and before `response.json()` resolves (confirming `AbortController` stays active through body decoding and cleans up in `finally`), stale `401` during body decoding suppressing `onUnauthorized`, and timeout firing during slow body decoding.
- **WEB-16 (3 tests)**: Application-lifecycle tests via `AppSessionController` covering stale live login completion, stale live library refresh/add/status/progress/delete/409-conflict responses, and delayed `MockDataAdapter` operations + conflict refresh across account and backend-origin switches.
- **WEB-17 (1 test)**: Mock account isolation verifying `bob` starts with an empty library (never seeing `alice`'s entries), `bob`'s additions never leak into `alice`'s library, and each account retains its own personal library upon re-login.

### Fixture-Based Testing vs. Live Integration Status
- **Fixture-Based Testing (Executed & Passing)**: All 26 Vitest tests verify REST contracts, DTO mapping, session/origin security, HTTP body-decode lifecycle, shared state protection, and mock account isolation against documented Go/Gin fixtures and `MockDataAdapter`.
- **Live Go Backend Integration (Not Executed Here)**: The real Go/Gin backend binary is not running inside this container, so live network calls against `http://127.0.0.1:8080` remain pending local integration testing.

---

## 6. Known Limitations

1. **Live Backend Smoke Test Pending**: Real end-to-end verification against the running Go/Gin backend on `http://127.0.0.1:8080` must be executed in an environment running both frontend and Go services.
2. **MH-004B `entry_id` / `expected_entry_id` Unverified**: Types, mappers, conflict snapshots, and `PUT` request builders are prepared for these fields, but live contract verification awaits MH-004B completion.
3. **In-Memory Token Trade-Off**: Live Bearer tokens are held strictly in memory, so full page reloads require signing in again until/unless an HttpOnly refresh mechanism is introduced on the backend.
4. **Simulated Real-Time Features**: Chapter Notifications and Discussion Rooms remain clearly labeled simulated previews with no browser TCP/UDP sockets or speculative WebSocket framing.

---

## 7. Recommended Live Integration Checklist

1. Start the Go/Gin backend on `http://127.0.0.1:8080`.
2. Run `npm ci && npm run dev` in this frontend workspace (`http://localhost:3000`, Vite `/api` proxy -> `http://127.0.0.1:8080`).
3. Switch **Settings → Data Adapter Mode** to **Live Go REST**, reload the page to verify persisted live initialization, and run **Connection Status → Check /api/health**.
4. Register a new account (verifying no auto-login), sign in with `username` + `password`, run a nonblank catalog search in **Discovery**, and verify add/status/progress/delete and two-step `409` conflict recovery against the Go backend.
