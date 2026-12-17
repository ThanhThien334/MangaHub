# MangaHub Web Frontend (MH-WEB-003)

Responsive React + TypeScript + Tailwind CSS web frontend for the **MangaHub** manga discovery, personal library, reading progress, and discussion platform, aligned with the real Go/Gin REST backend contracts.

## Supported Runtime

- **Node.js**: `>=22.12.0` (verified on `v22.23.5` with `npm 10.9.9`; required by Vite 8 + Vitest 5)
- **Package Manager**: `npm` with reproducible `package-lock.json` (`npm ci`)

## Screens

1. **Login & Registration** — Username-based login (`POST /api/auth/login`), account creation (`POST /api/auth/register` returning the created user without auto-authenticating, then guiding the user to Login), and `GET /api/me`.
2. **Home Dashboard** — Reading metrics, Continue Reading shelf with quick `+1 Ch` versioned updates, simulated chapter release preview, and Quick Catalog Search.
3. **Manga Discovery** — Required nonblank search query (`GET /api/manga?q=...&genre=...&limit=...&offset=...`), genre filters (`GET /api/genres`), pagination, and cover grid.
4. **Manga Details** — Editorial cover & metadata view mapped strictly from backend `CatalogMangaDTO` (`description`, `author`, `genres`, `status`, `total_chapters`, `cover_url`), library CRUD, and Discussion Room link.
5. **Personal Library** — Status tabs (`plan_to_read`, `reading`, `completed`, `dropped`), table & grid views, flat `LibraryItemDTO` rendering, inline `PATCH` status updates preserving metadata, and two-step `DELETE`.
6. **Reading Progress Management** — Versioned `PUT /api/library/:manga_id/progress` (`{ chapter, expected_version }`) with nested `409` conflict snapshot display and mandatory two-step **Refresh Authoritative Progress → Confirm Retry** workflow (no automatic overwrite).
7. **Chapter Notifications** — Clearly marked **Simulated Preview** (browsers never open raw UDP sockets).
8. **Discussion Rooms** — Clearly marked **Simulated Preview** (WebSocket contract deferred).
9. **Connection Status** — `GET /api/health` probe, service channel boundary matrix, and mock error-state verifier.
10. **Settings** — Dark/Light theme toggle, grid density, Simulated Mock vs. Live Go REST adapter toggle, trusted backend origin configuration, and in-memory session controls.

## Connect to MangaHub on Windows

Start the Go Catalog, then the Go API from their repository root. With API listening at http://127.0.0.1:8080, run these PowerShell commands from this frontend folder:

```powershell
Copy-Item .env.example .env.local
npm.cmd ci
npm.cmd run dev
```

Open http://localhost:3000. If this browser previously saved Mock mode, choose Live Go REST in Settings and leave the backend origin empty to use the dev proxy. Register or sign in with an account from the running Go API. Confirm that searching for Lanterns shows the Catalog result and that a reading progress change is visible after refreshing My Library. Discussion and Notifications are labeled simulated previews in this build.

## Local Development Setup

1. Install exact locked dependencies:
   ```bash
   npm ci
   ```

2. (Optional) Create a local `.env` from `.env.example` (never commit real `.env` files):
   ```bash
   cp .env.example .env
   ```

3. Start the Vite dev server on port 3000:
   ```bash
   npm run dev
   ```

4. Run verification checks:
   ```bash
   npm test       # Vitest contract & session security tests
   npm run lint   # TypeScript strict check (tsc --noEmit)
   npm run build  # Production Vite bundle
   ```

## Local Dev Proxy vs. Production Deployment

### Local Development (Default — No Wildcard CORS Needed)
- In `vite.config.ts`, `server.proxy` forwards all same-origin `/api/*` requests from `http://localhost:3000` to `VITE_DEV_PROXY_TARGET` (default `http://127.0.0.1:8080`).
- Keep `VITE_API_BASE_URL` empty (`""`) during `vite dev` so the frontend sends relative `/api/*` requests through the Vite proxy.

### Production Deployment
- **Reverse-Proxy Topology (Recommended)**: Serve the static `dist/` bundle behind the same origin/reverse proxy as `/api/*` and keep `VITE_API_BASE_URL=""`.
- **Cross-Origin API Topology**: Set `VITE_API_BASE_URL="https://api.mangahub.example.com"` at build time (or configure the trusted origin in Settings) and configure explicit allowed origins on the Go/Gin server.

## Security & Session Guarantees

- Bearer JWT tokens are kept in memory for requests. On the same origin, an HttpOnly session cookie restores sign-in after refresh.
- Mock and live authentication states are isolated; switching adapters or changing the trusted backend origin clears active sessions and aborts in-flight requests first.
- Every request is guarded by a monotonically increasing `sessionEpoch` so stale responses or stale `401` errors from an earlier session cannot invalidate or mutate a newer session.
- Bearer tokens are attached only to relative `/api/*` routes or the exact configured trusted backend origin.
