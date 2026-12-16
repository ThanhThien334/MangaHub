# MH-WEB-003 — Live REST Integration

## Implemented

- Vite runs on loopback and forwards /api to the Go API. The sample configuration selects Live Go REST.
- Library updates send the expected entry identity when available. Progress also uses the expected version.
- Browser Discussion and Notifications remain simulated previews.

## Verification

| Check | Result |
| --- | --- |
| Frontend checks | TypeScript, Vite build, and all 26 automated tests passed. |
| Live API through Vite | Health, registration, login, profile, Catalog search, library add, progress, status update, and delete passed against the Go API. |
| Web and TUI on CP8 | The Owner signed in using the same account in both clients. A Web progress update appeared automatically in the connected TUI. |
| Stale progress protection | The Owner observed HTTP 409 when Web tried to write with v23 after TUI had saved chapter 16 at v24. Refresh Authoritative Progress displayed chapter 16 at v24. |

## Git delivery

The frontend source is in a separate local folder. Publish it on the frontend workstream branch with package-lock.json and .env.example. Before committing, inspect the staged files for local environment files, SQLite databases, node_modules, and build output.
