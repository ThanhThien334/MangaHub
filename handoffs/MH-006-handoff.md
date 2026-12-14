# MH-006 — WebSocket Discussion

## Delivery status

Implementation is on branch `codex/MH-006-websocket-discussion`, based on local `main` commit `1b6325efe7d83b78422d3fd369a4db314aa48195`. The branch target is `ThanhThien334/MangaHub` (`origin`); the source tree at the base matched `char704/MangaHub/main` at `4d8ca459436a3e2ad1663c975ec72962ace3dc55`. No merge has been made.

The WebSocket backend, client, and TUI are implemented. Automated checks for formatting, build, vet, and uncached full tests passed. The focused Discussion TUI test passed under the race detector. Full race verification is blocked by a reproducible `ThreadSanitizer: failed to restore address` in the broader `internal/tui` package on the current MSYS2 GCC toolchain. CP6 is not marked PASS: the native three-TUI Windows demo and API restart scenario have not been run.

## Changed files

- `go.mod`, `go.sum`
- `cmd/api/main.go`
- `internal/chat/hub.go`, `internal/chat/hub_test.go`
- `internal/httpapi/chat.go`, `internal/httpapi/chat_test.go`, `internal/httpapi/router.go`
- `internal/client/ws.go`, `internal/client/ws_test.go`
- `internal/tui/app.go`, `internal/tui/discussion.go`, `internal/tui/discussion_test.go`, `internal/tui/manga.go`, `internal/tui/screens/discussion.go`, `internal/tui/screens/main.go`, `internal/tui/screens/manga.go`
- `internal/tui/library_test.go` (keeps the logout test selecting Logout after adding the Discussion menu item)
- `README.md`, `HANDOFF.md`

No Web Frontend files, database migrations, Catalog RPCs, or changes to accepted TCP/UDP contracts are included. No code comments were added.

## Contract

- `GET /ws?room=<roomID>` shares the API HTTP listener. Authentication uses `Authorization: Bearer <JWT>` before upgrade. Query-string tokens are not accepted.
- `room` is `general` or up to 64 ASCII characters from letters, digits, `_`, `-`, `.`, and `:`; the first character must be alphanumeric. A connected client is fixed to one room.
- Native clients without `Origin` are allowed. A supplied Origin must match the API request scheme and host. Invalid room/auth/origin/capacity responses use the standard JSON error envelope with 400/401/403/503.
- Client messages are `{"type":"chat","room":"general","text":"..."}`. The server trims and validates text, ignores any supplied sender, and broadcasts `type`, `room`, JWT-derived `user`, `text`, and UTC RFC3339 `ts`. Join/leave events are room-local and memory-only.
- Frames are limited to 4096 bytes, text to 500 Unicode code points, and blank/control-character text is rejected with an error frame. Binary, malformed, wrong-type, and wrong-room messages are not broadcast.
- The Hub caps connections at 256 globally, 64 per room, and 256 rooms, with a 32-message queue per client. A slow client is removed without blocking other clients. One writer owns server data and control frames. Ping runs every 30 seconds; the read deadline is 60 seconds and is bounded by JWT expiry.
- Chat is not persisted and has no replay. The TUI reconnects with exponential backoff up to 15 seconds, does not automatically resend, and cancels its session on room exit, logout, or application shutdown. Main opens `general`; Manga Details opens the manga ID room.
- Browser-safe authentication and Web Frontend integration remain separate work.

## Verification observed

| Command/check | Result |
| --- | --- |
| `gofmt -l .` | Exit 0, empty output |
| `go mod tidy` | Exit 0 |
| `go test -count=1 ./...` | Exit 0 across all packages |
| `go build ./...` | Exit 0 |
| `go vet ./...` | Exit 0 |
| `go test -race ./internal/tui -run '^TestDiscussionTUISendsAndDisplaysLiveMessages$' -count=1 -timeout=30s` | Exit 0; simulated TUI sent a message, reconnected after its first socket was closed, and displayed the server reply |
| `go test -race -count=1 ./...` | Failed at `internal/tui` with `ThreadSanitizer: failed to restore address`; all other listed packages completed successfully in that run |
| `go test -race -count=1 ./internal/tui -timeout=120s` | Reproduced the same ThreadSanitizer failure. The current `gcc` resolves to `C:\msys64\ucrt64\bin\gcc.exe`; this environment does not have the WinLibs GCC path cited in earlier CP handoffs |

Automated WebSocket tests cover same-room exchange, cross-room isolation, server-owned sender identity, missing/expired JWT, invalid room, cross-origin rejection, invalid message classes, oversized frame close, disconnect cleanup, client auth/header/room encoding, and the TUI message/reconnect flow. The TUI test uses tcell simulation and a real local WebSocket connection; it is not native terminal evidence.

## CP6 native check still required

Run Catalog, API, and three `go run ./cmd/tui` sessions on Windows. Sign two sessions into the same room and one into another room. Verify two-way delivery, no cross-room delivery, sender names, abrupt exit and continued chat. Restart API while the remaining TUIs stay open; verify reconnect and continued chat. Also verify an expired/invalid token is rejected and blank/long input is handled. Record actual observations and rerun race checks with the supported Windows race toolchain before requesting PM acceptance.

## Next action

Resolve or document the Windows race-toolchain blocker, run the native CP6 scenario, then update this single handoff with evidence. Submit one PR against `ThanhThien334/MangaHub` and stop at PM acceptance for its exact head. MH-007 follows CP6; it consolidates Phase 7/8 stabilization, final verification, report, demo, and packaging.
