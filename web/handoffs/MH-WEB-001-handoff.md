# MH-WEB-001 — MangaHub Web Frontend Handoff

**Task ID:** MH-WEB-001  
**Project:** MangaHub  
**Scope:** Web Frontend Prototype (React + TypeScript + Tailwind CSS + Lucide Icons)  
**Status:** Ready for Project Manager Review

---

## 1. Architecture Overview

The frontend strictly separates UI presentation from data access, state management, and development mocking:

- **Typed Domain & API Models (`src/types/models.ts`)**: Defines request/response interfaces aligned with the Go/Gin REST contracts (`User`, `AuthResponse`, `Manga`, `MangaListResponse`, `Genre`, `ReadingStatus`, `LibraryEntry`, `UpdateProgressRequest`, `HealthResponse`), standardized error codes (`AppError`, `ErrorCode`), and clearly tagged simulated models (`NotificationItem`, `DiscussionRoom`, `DiscussionMessage`).
- **HTTP Client (`src/services/apiClient.ts`)**: Centralized `fetch`-based `APIClient` defaulting to `http://127.0.0.1:8080` (configurable via `VITE_API_BASE_URL` or Settings UI). Automatically attaches `Authorization: Bearer <token>` headers for protected routes, enforces request timeouts, triggers unauthorized callbacks on HTTP `401`, and maps HTTP status codes (`400`, `401`, `404`, `409`, `502/503/504`, network failures) into typed `AppError` instances.
- **Service Layer (`src/services/`)**:
  - `AuthService` (`POST /api/auth/register`, `POST /api/auth/login`, `GET /api/me`, JWT persistence)
  - `CatalogService` (`GET /api/manga?q=...&genre=...&limit=...&offset=...`, `GET /api/manga/:id`, `GET /api/genres`)
  - `LibraryService` (`GET /api/library`, `POST /api/library`, `PATCH /api/library/:manga_id`, `DELETE /api/library/:manga_id`, `PUT /api/library/:manga_id/progress`)
  - `HealthService` (`GET /api/health` + honest browser-vs-backend channel topology builder)
  - `NotificationService` (explicitly marked simulated browser adapter)
  - `DiscussionService` (explicitly marked simulated browser adapter)
- **Isolated Mock Adapter (`src/services/mockData.ts`, `src/services/mockAdapter.ts`)**: Contains all development sample data and stateful mock handlers (including optimistic revision checking for `409 Version Conflict` and developer fault simulation for all 8 error/empty/loading states). UI components do not hardcode sample data.
- **Application State (`src/context/AppContext.tsx`)**: Manages navigation, Dark/Light theme (`@custom-variant dark` class on `<html>`), compact/comfortable grid density, `mock` vs. `live` adapter mode, configurable API base URL, active Bearer session, shared personal library cache, unread notification counter, and transient feedback toasts.
- **Reusable Component System (`src/components/`)**:
  - `AppShell.tsx`: Desktop-first `240px` compact sidebar navigation, mobile slide-over drawer, and minimal contextual header bar.
  - `MangaCover.tsx`: High-craft manga cover renderer supporting generated cover artwork plus resilient geometric editorial fallback covers (zero broken images).
  - `MangaCard.tsx`: Clean cover card with unboxed inline metadata and tabular chapter metrics.
  - `StatePanels.tsx`: Unified `Loading` skeletons (`CatalogGridSkeleton`, `ListRowsSkeleton`), `EmptyStatePanel`, `ErrorStatePanel` covering all 8 required states, and `SimulatedNoticeBanner`.

### Browser-to-Backend Boundary Enforcement

The frontend communicates **strictly over HTTP REST** when connected to the Go backend. It never attempts direct browser access to SQLite, gRPC Catalog, raw TCP sockets, or raw UDP sockets.

---

## 2. Implemented Screens (10 / 10)

| # | Screen | File | Summary |
|---|---|---|---|
| 1 | Login & Registration | `src/screens/AuthScreen.tsx` | Sign-in and registration tabs, client + server validation display, REST endpoint summary, demo credential fill in mock mode. |
| 2 | Home Dashboard | `src/screens/HomeDashboard.tsx` | 4-metric tabular reading summary, Continue Reading shelf with quick `+1 Ch` versioned updates, simulated chapter release preview, featured catalog strip. |
| 3 | Manga Discovery | `src/screens/DiscoveryScreen.tsx` | Debounced search (`q`), interactive genre filter buttons (`GET /api/genres`), selectable page size (`6` / `10` / `20`), `offset` pagination, full loading/empty/error handling. |
| 4 | Manga Details | `src/screens/MangaDetailsScreen.tsx` | 2-column cover & metadata layout, synopsis, add/remove library actions, reading status switcher, chapter stepper, recent chapter index, Discussion Room link, `404` handling. |
| 5 | Personal Library | `src/screens/LibraryScreen.tsx` | Filter tabs (`All`, `Reading`, `Plan to Read`, `Completed`, `Dropped`), inline search, Table/Grid view toggle, inline status `PATCH`, two-step `DELETE` confirmation. |
| 6 | Reading Progress Management | `src/screens/ProgressScreen.tsx` | Tracked series list with `-1`/`+1`/numeric chapter editor, progress bar, revision counter (`vN`), `409 Version Conflict` recovery banner (reload or retry), plus mock `Test 409` trigger. |
| 7 | Chapter Notifications | `src/screens/NotificationsScreen.tsx` | Explicitly labeled **Simulated Feed (UDP Broker Preview)** with All/Unread/In Library filters, mark read, mark all read, and Simulate Release action. |
| 8 | Discussion Rooms | `src/screens/DiscussionScreen.tsx` | Explicitly labeled **Simulated Discussion (WebSocket Preview)** with room directory, chapter references, spoiler folding/reveal, and local message composer. |
| 9 | Connection Status | `src/screens/ConnectionStatusScreen.tsx` | Live/mock `GET /api/health` probe, 5-channel transport boundary table, and Mock Mode error-state injector for testing all 8 error/empty/loading UI states. |
| 10 | Settings | `src/screens/SettingsScreen.tsx` | Dark/Light theme switcher, catalog density preference, Simulated Mock vs. Live Go REST mode switch, configurable API base URL, session inspection/sign-out, and mock data reset. |

---

## 3. Changed & Added Files

### Modified Files
- `metadata.json` — Set MangaHub name and description.
- `index.html` — Set MangaHub title/meta tags, default dark class, and Google Fonts (`Plus Jakarta Sans`, `DM Sans`, `JetBrains Mono`).
- `.env.example` — Added `VITE_API_BASE_URL` and `VITE_DATA_MODE` configuration entries (no secrets).
- `src/index.css` — Added Tailwind v4 `@custom-variant dark`, font theme variables, reduced-motion defaults, and tabular numeral utility.
- `src/App.tsx` — Wired `AppProvider`, `AppShell`, and 10-screen router.

### Added Files
- `README.md`
- `handoffs/MH-WEB-001-handoff.md`
- `src/types/models.ts`
- `src/utils/format.ts`
- `src/services/apiClient.ts`
- `src/services/mockData.ts`
- `src/services/mockAdapter.ts`
- `src/services/authService.ts`
- `src/services/catalogService.ts`
- `src/services/libraryService.ts`
- `src/services/notificationService.ts`
- `src/services/discussionService.ts`
- `src/services/healthService.ts`
- `src/services/index.ts`
- `src/context/AppContext.tsx`
- `src/components/MangaCover.tsx`
- `src/components/MangaCard.tsx`
- `src/components/StatePanels.tsx`
- `src/components/AppShell.tsx`
- `src/screens/AuthScreen.tsx`
- `src/screens/HomeDashboard.tsx`
- `src/screens/DiscoveryScreen.tsx`
- `src/screens/MangaDetailsScreen.tsx`
- `src/screens/LibraryScreen.tsx`
- `src/screens/ProgressScreen.tsx`
- `src/screens/NotificationsScreen.tsx`
- `src/screens/DiscussionScreen.tsx`
- `src/screens/ConnectionStatusScreen.tsx`
- `src/screens/SettingsScreen.tsx`
- Generated manga cover assets under `src/assets/images/`:
  - `cover_kurogane_drift_1796910872382.jpg`
  - `cover_wisteria_blade_1796910869469.jpg`
  - `cover_glass_greenhouse_1796910871031.jpg`
  - `cover_orbital_relay_1796910871705.jpg`
  - `cover_salt_citadel_1796910872866.jpg`
  - `cover_midnight_ramen_1796910874085.jpg`

---

## 4. Actual Verification Results

| Check | Result | Details |
|---|---|---|
| TypeScript typecheck (`npm run lint` / `tsc --noEmit`) | **Passed** | First run flagged a union type narrowing error in `src/services/catalogService.ts` (`TS2339`); fixed and re-verified with exit code `0`. |
| Production build (`npm run build` / `vite build`) | **Passed** | Compiled cleanly into `dist/` with no bundler errors. |
| Live Go backend integration (`http://127.0.0.1:8080`) | **Not Executed** | No running Go backend instance exists inside this frontend-only workspace. Live REST endpoints are implemented against the documented contracts but have **not yet been verified against the live Go server**. |

---

## 5. Mock vs. Live Functionality

| Capability | Mock Mode (`mock`) | Live Mode (`live`) | Notes |
|---|---|---|---|
| Auth (`/api/auth/login`, `/api/auth/register`, `/api/me`) | Simulated locally in `MockDataAdapter` | Live HTTP REST + Bearer JWT via `APIClient` | Untested against live Go server; ready for integration testing. |
| Catalog (`/api/manga`, `/api/manga/:id`, `/api/genres`) | 12 curated mock series + 8 genres | Live HTTP REST via `APIClient` | Supports `items`, `data`, or array envelope shapes defensively. |
| Library & Progress (`/api/library*`) | Stateful localStorage-backed mock adapter with revision checks | Live HTTP REST + Bearer JWT via `APIClient` | Sends `expected_version` on `PUT /api/library/:manga_id/progress` and handles `409 Conflict`. |
| Health (`/api/health`) | Simulated response | Live HTTP `GET /api/health` probe with latency measurement | Displays clear error state when unreachable. |
| Chapter Notifications | **Simulated Only** | **Simulated Only** | Browser cannot access raw UDP sockets; clearly labeled as simulated preview. |
| Discussion Rooms | **Simulated Only** | **Simulated Only** | WebSocket contract not assumed; clearly labeled as simulated preview. |

---

## 6. Known Limitations

1. **Unverified Live Payload Shapes**: Although `CatalogService` and `LibraryService` defensively accept common JSON envelope variants (`items`, `data`, or bare arrays), exact field names returned by the Go/Gin backend (e.g., `expected_version` vs. `version`, `current_chapter` vs. `chapter`, error JSON keys) must be validated during live integration.
2. **Client-Side State Routing**: Screen navigation currently uses in-memory React state (`NavRoute` in `AppContext`) rather than browser URL history routes (`react-router-dom`) to keep dependencies minimal and iframe-safe. Deep-linking via browser URL bar can be added if required in the next milestone.
3. **CORS Requirement**: Connecting from Vite (`http://localhost:3000`) to Go/Gin (`http://127.0.0.1:8080`) requires CORS headers (`Access-Control-Allow-Origin`, `Authorization`, `Content-Type`, and `OPTIONS` preflight handling) on the Go backend or a Vite dev proxy.
4. **Simulated Real-Time Features**: Chapter notifications and discussion rooms persist only in local browser storage under mock mode and do not transmit over the network.

---

## 7. Recommended Integration Steps

1. **Enable CORS or Configure Vite Dev Proxy**: Allow `http://localhost:3000` (and `Authorization` header) in the Go/Gin server, or configure a `server.proxy` rule for `/api` in `vite.config.ts` for local development.
2. **Run Live Health & Auth Smoke Test**: Start the Go backend at `http://127.0.0.1:8080`, switch **Settings → Data Adapter Mode** to **Live Go REST**, run **Connection Status → Check /api/health**, and test registration, login, and `/api/me`.
3. **Confirm Exact JSON Contracts**: Compare live Go responses for `/api/manga`, `/api/library`, and `409` conflict payloads against `src/types/models.ts` and adjust field mappings exclusively inside `src/services/*` without modifying UI components.
4. **Finalize Browser Push & WebSocket Contracts (Future Task)**: Once the Go backend exposes a browser-accessible notification stream (SSE or WebSocket) and finalized WebSocket discussion message schema, replace the internals of `NotificationService` and `DiscussionService` while removing the simulated preview banners.
