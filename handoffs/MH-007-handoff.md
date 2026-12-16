# MH-007 — Stabilization, Verification & Release

Base: ThanhThien334/MangaHub main at `b8d58b919ca2b8e355a3fa9c3175d44aa66800cf`, which merged MH-006 in PR #1. MH-007 was merged in PR #2. CP7 technical verification passed on 2026-12-15 based on Owner evidence. Formal PM acceptance and CP8 remain open.

## Stabilization

When TCP reconnected before Catalog recovered, `GET /api/library` could fail once and leave the TUI on an old library view until the user pressed `r`. The TUI now retries network and HTTP 5xx snapshot failures with a delay from 500 ms up to 8 s. Manual refresh and TCP reconnect replace pending retries. Logout and application exit cancel them. A successful snapshot reconciles events received while it was in flight; stale events from a failed attempt are discarded before requesting a fresh snapshot.

The regression test `TestLibraryReconnectRetriesWhenCatalogRecovers` uses a live TCP listener, the Gin REST router, a simulated terminal, and controlled gRPC Catalog failures. It expects the TUI to display the updated chapter after Catalog recovers without any keypress.

The focused regression passed on Windows with `go test -buildvcs=false -count=1 -timeout=90s -run '^TestLibraryReconnectRetriesWhenCatalogRecovers$' -v ./internal/tui`. The terminal was simulated. The later native run is recorded below.

Windows workspace verification passed for `go build -buildvcs=false ./...`, `go vet -buildvcs=false ./...`, and `go test -buildvcs=false -count=1 -timeout=120s ./...`. The full `go test -race -count=1 ./...` run exited 1 because `internal/tui` reported `ThreadSanitizer: failed to restore address`. All other packages with tests passed that race run. The Owner's later Windows race run passed as recorded below.

### TUI integration

The shared footer shows HTTP API health, TCP synchronization, UDP subscription and WebSocket status. Help is available from Main, with F1, or with ? outside text inputs. Esc restores focus after Help and closes registration or Library dialogs. Ctrl+L signs out and Ctrl+Q quits. The existing live WebSocket TUI regression now verifies that Help preserves a draft and restores input focus before sending. The health worker is joined during application shutdown.

The updated full test suite passed with go test -buildvcs=false -count=1 -timeout=120s ./... on Windows. Build and vet also passed with -buildvcs=false. This run used a simulated TUI for automated screen coverage. The updated full race run again stopped in internal/tui with ThreadSanitizer: failed to restore address. All other packages with tests passed.

## CP7 acceptance evidence — 2026-12-15

Owner-reported Windows run on MH-007, using the native Go TUI with three sessions, loopback services and temporary SQLite databases. Catalog ran on 9092, API and WebSocket on 8080, TCP on 9000 and UDP on 9001.

| Check | Observed result |
| --- | --- |
| HTTP and gRPC | Account login and Catalog-backed search/details worked in the TUI. A added Lanterns Beyond the Vale to My Library. |
| TCP progress and account isolation | A saved chapter 1 at version 2. B displayed chapter 1 and version 2 under the same account. C, signed in as a different account, showed an empty library. |
| UDP subscriptions | The release endpoint returned manga-001 with 43 chapters. Both subscribed TUIs displayed the chapter 43 alert. C was OFF and showed no alert. |
| WebSocket room chat | Owner confirmed both A-to-B and B-to-A message delivery in general. C was in the manga room and did not receive the general traffic. |
| Help and navigation | F1 opened MangaHub Help. Esc returned to the Message field with the testing help draft intact. Owner confirmed navigation, logout with account isolation, and quit passed. |
| Catalog outage and recovery | My Library displayed the Catalog-unavailable retry message. After Catalog returned, the message cleared, chapter 1 and version 2 were preserved, and the Catalog total refreshed from 42 to 43. |
| Windows race test | Owner ran go test -race -count=1 ./... with CGO_ENABLED=1. All packages with tests passed, including internal/tui. This supersedes the earlier failed race run for CP7. |

PM acceptance is tracked separately from the technical result. This record does not attribute an additional abrupt WebSocket disconnect or API restart while chatting to the CP7 run. Those outcomes were reported during MH-006. CP8 still requires clean-clone startup verification, the final demo rehearsal, the English technical report, and the submission archive.

## Demo runbook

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

Prior MH-006 evidence reported by the Owner includes a successful Windows `go test -race ./...`, `bob left` observed by Alice, and sending again after API restart. These results are for MH-006. See the CP7 evidence above for the MH-007 run. Record the final CP8 rehearsal separately.

### Verify automatic library recovery on Windows

1. Start Catalog and API with the loopback settings in the README. Use fresh database paths for this demo and keep those paths and the JWT secret the same across restarts.
2. Sign in to one TUI, add a title, change its chapter, and leave My Library open. Record the displayed chapter.
3. Stop Catalog, then stop API using Ctrl+C in their respective terminals. Restart API while Catalog is still offline. Keep the TUI open and wait for My Library to show the retry message.
4. Restart Catalog with its original database path. Watch My Library without pressing `r`. The retry message should clear and the library should display the saved chapter. With retry delays capped at 8 seconds, allow time for the next retry and the Catalog connection to recover.
5. Record the observed outcome and any error text. Repeat with a second TUI signed into the same account if the demo includes verifying continued live progress synchronization after recovery.

## CP8 technical verification — 2026-12-16

The Owner tested a clean clone of main at `740b900673135be0a38907a76f1a68c5f2c205f9` on Windows amd64 with Go 1.27.3 and disposable SQLite databases.

| Check | Observed result |
| --- | --- |
| Clean clone and automated checks | `go mod download`, `go mod verify`, `go build ./...`, `go test -count=1 ./...`, and `go vet ./...` passed. With CGO enabled, `go test -race -count=3 ./...` passed across all packages with tests, including `internal/tui`. |
| Native startup and validation | Catalog, API, and TUI ran from the clean clone. The Owner confirmed login, manga discovery, adding to the library, and rejection of an invalid chapter. Library requests without a token and with an invalid token returned unauthorized. |
| TCP progress | A advanced to chapter 13, B updated without refresh, and the separate account in C kept an empty library. |
| UDP release | The API returned chapter 43 for manga-001. One screenshot shows the chapter 43 alert, and the Owner confirmed the two subscribed sessions received it while C was OFF. |
| WebSocket | A displayed Bob's message and departure, then sent another message while still connected. The Owner reported that C in the other room received no general messages. |
| Restart and persistence | Search showed a Catalog outage and My Library displayed automatic retry. The Owner confirmed automatic recovery and that saved progress was still present after signing back in. |
| Git hygiene | The working tree was clean. Git listed no tracked .env, SQLite database or sidecar files, or .exe files in the checked patterns. |

The technical run above is complete. The older Guide 08 checks for interruption during an active SQLite write and before-and-after goroutine counts were not measured in this run. CP8 as a release checkpoint still awaits the final rehearsal, report, and submission archive. Formal PM acceptance remains separate.

## Release checks

- Clean-clone build, vet, full tests, race checks, and native startup were verified on the candidate above.
- Recheck UDP listener degradation and graceful exit. The current server logs UDP bind/runtime failure and continues serving HTTP, TCP, and WebSocket. TCP and UDP demo traffic stays on loopback.
- Prepare the English technical report with 4–5 pages of main content. Include a labeled system diagram, protocol rationale and failure modes, two end-to-end flows, observed test results, the reconnect defect and retest, each member’s contributions, and three AI-assisted interactions including a verification decision.
- Confirm the group number and both members’ contribution details. Assemble `GroupXX_MangaHub.zip` with Go source, module files, proto and stubs, seed and migrations, tests, short README, sample configuration, and `REPORT.pdf`. Check the archive contents for local databases, credentials, binaries, and nested archives before submission.
