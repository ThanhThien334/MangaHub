# MH-007 — Stabilization, Verification & Release

Base: ThanhThien334/MangaHub main at `b8d58b919ca2b8e355a3fa9c3175d44aa66800cf`, which merged MH-006 in PR #1. CP7 and CP8 are open.

## Stabilization

When TCP reconnected before Catalog recovered, `GET /api/library` could fail once and leave the TUI on an old library view until the user pressed `r`. The TUI now retries network and HTTP 5xx snapshot failures with a delay from 500 ms up to 8 s. Manual refresh and TCP reconnect replace pending retries. Logout and application exit cancel them. A successful snapshot reconciles events received while it was in flight; stale events from a failed attempt are discarded before requesting a fresh snapshot.

The regression test `TestLibraryReconnectRetriesWhenCatalogRecovers` uses a live TCP listener, the Gin REST router, a simulated terminal, and controlled gRPC Catalog failures. It expects the TUI to display the updated chapter after Catalog recovers without any keypress.

The focused regression passed on Windows with `go test -buildvcs=false -count=1 -timeout=90s -run '^TestLibraryReconnectRetriesWhenCatalogRecovers$' -v ./internal/tui`. The terminal was simulated, so the native demo still needs its own evidence.

Windows workspace verification passed for `go build -buildvcs=false ./...`, `go vet -buildvcs=false ./...`, and `go test -buildvcs=false -count=1 -timeout=120s ./...`. The full `go test -race -count=1 ./...` run exited 1 because `internal/tui` reported `ThreadSanitizer: failed to restore address`. All other packages with tests passed that race run. Repeat the full race check in the Windows environment that passed MH-006.

### TUI integration

The shared footer shows HTTP API health, TCP synchronization, UDP subscription and WebSocket status. Help is available from Main, with F1, or with ? outside text inputs. Esc restores focus after Help and closes registration or Library dialogs. Ctrl+L signs out and Ctrl+Q quits. The existing live WebSocket TUI regression now verifies that Help preserves a draft and restores input focus before sending. The health worker is joined during application shutdown.

The updated full test suite passed with go test -buildvcs=false -count=1 -timeout=120s ./... on Windows. Build and vet also passed with -buildvcs=false. This run used a simulated TUI for automated screen coverage. The updated full race run again stopped in internal/tui with ThreadSanitizer: failed to restore address. All other packages with tests passed.

## Native demo and evidence

Use separate temporary SQLite databases and loopback endpoints. Start Catalog, API, and three TUIs following the README. Use Alice in A and B for progress sync and Charlie in C for account isolation. Sign B in as Bob for the separate chat portion. Record ports, date, branch commit, and actual outcomes.

| Time | Action | Expected result |
| --- | --- | --- |
| 0–2 min | Log in, search the Catalog, and add a manga. | Gin retrieves Catalog data over gRPC and saves the library to SQLite. |
| 2–3 min | In A increase the chapter. In B observe the same library. Try a chapter beyond the title limit. | B updates without refresh, C's library is unchanged, and invalid progress is rejected. |
| 3–4 min | Subscribe in the TUI and trigger a protected chapter release using the README commands. | The subscribed TUI displays the UDP alert. An unauthorized release is rejected. |
| 4–6 min | A and B exchange unique messages in general; C stays in the manga room. Close B, then restart API. | C receives neither general message. A sees Bob leave, reconnects after API restart, and can send again. |
| 6–7 min | Stop Catalog and trigger search. Restart API while Catalog is down, then restart Catalog. | Search reports a bounded error. The library recovers after the services return without pressing `r`, and SQLite data persists. |
| 7–10 min | Both students trace the five protocol paths and explain one failure mode each. | Use actual endpoints and show the relevant code paths. |
| 10–15 min | Show a reproducible negative test and rehearse a small adaptation or debugging task. | Both students can explain the symptom, fix, and retest. Confirm orderly TUI/API/Catalog exit. |

Prior MH-006 evidence reported by the Owner includes a successful Windows `go test -race ./...`, `bob left` observed by Alice, and sending again after API restart. These results are for MH-006. Record the chapter recovery, integrated five-protocol demo, and release checks for the MH-007 candidate separately.

### Verify automatic library recovery on Windows

1. Start Catalog and API with the loopback settings in the README. Use fresh database paths for this demo and keep those paths and the JWT secret the same across restarts.
2. Sign in to one TUI, add a title, change its chapter, and leave My Library open. Record the displayed chapter.
3. Stop Catalog, then stop API using Ctrl+C in their respective terminals. Restart API while Catalog is still offline. Keep the TUI open and wait for My Library to show the retry message.
4. Restart Catalog with its original database path. Watch My Library without pressing `r`. The retry message should clear and the library should display the saved chapter. With retry delays capped at 8 seconds, allow time for the next retry and the Catalog connection to recover.
5. Record the observed outcome and any error text. Repeat with a second TUI signed into the same account if the demo includes verifying continued live progress synchronization after recovery.

## Release checks

- Run build, vet, the full test suite and race detector from a clean clone of the candidate. Record actual results.
- Recheck UDP listener degradation and graceful exit. The current server logs UDP bind/runtime failure and continues serving HTTP, TCP, and WebSocket. TCP and UDP demo traffic stays on loopback.
- Prepare the English technical report with 4–5 pages of main content. Include a labeled system diagram, protocol rationale and failure modes, two end-to-end flows, observed test results, the reconnect defect and retest, each member’s contributions, and three AI-assisted interactions including a verification decision.
- Confirm the group number and both members’ contribution details. Assemble `GroupXX_MangaHub.zip` with Go source, module files, proto and stubs, seed and migrations, tests, short README, sample configuration, and `REPORT.pdf`. Check the archive contents for local databases, credentials, binaries, and nested archives before submission.
