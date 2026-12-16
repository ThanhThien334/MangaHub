import React, { useEffect, useMemo, useState } from 'react';
import { Check, GitCompare, Minus, Plus, RefreshCw } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { libraryService } from '../services';
import { AppError, LibraryEntry } from '../types/models';
import {
  formatProgressPercent,
  formatRelativeTime,
  READING_STATUS_META,
} from '../utils/format';
import { MangaCover } from '../components/MangaCover';
import {
  EmptyStatePanel,
  ErrorStatePanel,
  ListRowsSkeleton,
  SimulatedNoticeBanner,
} from '../components/StatePanels';

export const ProgressScreen: React.FC = () => {
  const {
    isAuthenticated,
    dataMode,
    sessionEpoch,
    getCurrentSessionEpoch,
    isSessionEpochCurrent,
    navigate,
    library,
    libraryLoading,
    libraryError,
    refreshLibrary,
    updateLibraryProgress,
    progressConflict: conflict,
    refreshingConflict,
    refreshAuthoritativeConflict,
    confirmConflictRetry,
    clearProgressConflict,
    showToast,
  } = useApp();

  const [draftChapters, setDraftChapters] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [generalError, setGeneralError] = useState<AppError | null>(null);
  const [filterActiveOnly, setFilterActiveOnly] = useState<boolean>(false);

  // Clear local drafts and transient errors whenever session/adapter/account changes
  useEffect(() => {
    setDraftChapters({});
    setBusyId(null);
    setGeneralError(null);
  }, [sessionEpoch]);

  const entries = useMemo(() => {
    const list = filterActiveOnly
      ? library.filter((e) => e.status === 'reading' || e.status === 'plan_to_read')
      : library;
    return [...list].sort(
      (a, b) => new Date(b.updated_at || 0).getTime() - new Date(a.updated_at || 0).getTime()
    );
  }, [library, filterActiveOnly]);

  const getDraftValue = (entry: LibraryEntry): string =>
    draftChapters[entry.manga_id] !== undefined
      ? draftChapters[entry.manga_id]
      : String(entry.chapter);

  const commitProgress = async (
    entry: LibraryEntry,
    nextChapter: number,
    overrideExpectedVersion?: number,
    overrideExpectedEntryId?: string
  ) => {
    const capturedEpoch = getCurrentSessionEpoch();
    setBusyId(entry.manga_id);
    setGeneralError(null);
    try {
      const merged = await updateLibraryProgress(
        entry.manga_id,
        {
          chapter: nextChapter,
          expected_version: overrideExpectedVersion ?? entry.version,
          expected_entry_id: overrideExpectedEntryId ?? entry.entry_id,
        },
        entry
      );
      if (!isSessionEpochCurrent(capturedEpoch)) return;
      setDraftChapters((prev) => {
        const next = { ...prev };
        delete next[entry.manga_id];
        return next;
      });
      showToast(
        `${merged.title} saved at Ch. ${merged.chapter} (v${merged.version}).`,
        'success'
      );
    } catch (err) {
      if (!isSessionEpochCurrent(capturedEpoch)) return;
      if (err instanceof AppError && err.code === 'REQUEST_ABORTED') return;
      const appErr =
        err instanceof AppError
          ? err
          : new AppError({
              code: 'UNKNOWN_ERROR',
              message: 'Unable to save progress update.',
            });

      if (appErr.code !== 'VERSION_CONFLICT') {
        setGeneralError(appErr);
      }
    } finally {
      if (isSessionEpochCurrent(capturedEpoch)) {
        setBusyId(null);
      }
    }
  };

  const handleSimulateRemoteConflict = async (entry: LibraryEntry) => {
    const capturedEpoch = getCurrentSessionEpoch();
    await libraryService.simulateRemoteVersionBump(entry.manga_id);
    if (!isSessionEpochCurrent(capturedEpoch)) return;
    // Deliberately submit using the stale client version so HTTP 409 conflict triggers cleanly
    await commitProgress(entry, entry.chapter + 2, entry.version, entry.entry_id);
  };

  /**
   * Step 1 of conflict resolution: refresh authoritative progress from backend
   * BEFORE enabling an explicit user-confirmed retry. Never auto-overwrites.
   */
  const handleRefreshAuthoritative = async () => {
    if (!conflict) return;
    const capturedEpoch = getCurrentSessionEpoch();
    const targetMangaId = conflict.mangaId;
    const result = await refreshAuthoritativeConflict();
    if (!isSessionEpochCurrent(capturedEpoch) || !result) return;

    setDraftChapters((prev) => {
      const next = { ...prev };
      delete next[targetMangaId];
      return next;
    });

    if (result.removed) {
      showToast('Entry was removed on the server. Authoritative library refreshed.', 'warning');
      return;
    }

    if (result.entry) {
      showToast(
        `Refreshed authoritative state: Ch. ${result.entry.chapter} (v${result.entry.version}).`,
        'success'
      );
    }
  };

  /**
   * Step 2 of conflict resolution: explicitly confirmed retry ONLY after authoritative refresh.
   */
  const handleConfirmOverwrite = async () => {
    if (!conflict || !conflict.authoritativeRefreshed || !conflict.refreshedEntry) return;
    const capturedEpoch = getCurrentSessionEpoch();
    const targetMangaId = conflict.mangaId;
    setBusyId(targetMangaId);
    setGeneralError(null);
    try {
      const merged = await confirmConflictRetry();
      if (!isSessionEpochCurrent(capturedEpoch) || !merged) return;
      setDraftChapters((prev) => {
        const next = { ...prev };
        delete next[targetMangaId];
        return next;
      });
      showToast(
        `${merged.title} saved at Ch. ${merged.chapter} (v${merged.version}).`,
        'success'
      );
    } catch (err) {
      if (!isSessionEpochCurrent(capturedEpoch)) return;
      if (err instanceof AppError && err.code === 'REQUEST_ABORTED') return;
      const appErr =
        err instanceof AppError
          ? err
          : new AppError({
              code: 'UNKNOWN_ERROR',
              message: 'Unable to save progress update.',
            });
      if (appErr.code !== 'VERSION_CONFLICT') {
        setGeneralError(appErr);
      }
    } finally {
      if (isSessionEpochCurrent(capturedEpoch)) {
        setBusyId(null);
      }
    }
  };

  if (!isAuthenticated) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-neutral-950 dark:text-white">
            Reading Progress
          </h1>
          <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
            Update chapter progress with optimistic version control via PUT /api/library/:manga_id/progress.
          </p>
        </div>
        <EmptyStatePanel
          title="Sign in to manage reading progress"
          description="Progress updates require an authenticated Bearer JWT session."
          actionLabel="Sign In"
          onAction={() => navigate('auth')}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <section className="flex flex-col gap-4 border-b border-neutral-200 dark:border-neutral-800/90 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-neutral-950 dark:text-white">
            Reading Progress Management
          </h1>
          <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
            Submits <span className="font-mono text-xs">{`{ "chapter", "expected_version" }`}</span> to{' '}
            <span className="font-mono text-xs">PUT /api/library/:manga_id/progress</span>.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="inline-flex rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#13161D] p-1">
            <button
              type="button"
              onClick={() => setFilterActiveOnly(false)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                !filterActiveOnly
                  ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-950'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
              }`}
            >
              All Tracked
            </button>
            <button
              type="button"
              onClick={() => setFilterActiveOnly(true)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                filterActiveOnly
                  ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-950'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
              }`}
            >
              Active & Queued
            </button>
          </div>

          <button
            type="button"
            onClick={() => void refreshLibrary()}
            aria-label="Reload progress revisions"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#13161D] text-neutral-600 dark:text-neutral-300 hover:text-neutral-950 dark:hover:text-white transition-colors"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
      </section>

      <SimulatedNoticeBanner
        title="Transport Boundary: Server-Side TCP Progress Sync"
        description={
          dataMode === 'mock'
            ? 'The browser submits progress over HTTP REST only and never opens raw TCP sockets. In Mock mode, nested 409 conflict snapshots and partial PUT responses follow the Go backend contract.'
            : 'The browser submits versioned progress updates over HTTP REST PUT. Downstream TCP synchronization is handled exclusively by the Go backend.'
        }
      />

      {/* Explicit Two-Step 409 Conflict Resolution Panel (no automatic overwrite) */}
      {conflict && (
        <div
          role="alert"
          className="rounded-xl border border-amber-500/40 bg-amber-500/[0.07] p-5 space-y-4"
        >
          <div className="flex items-start gap-3">
            <GitCompare className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-sm font-semibold text-neutral-950 dark:text-white">
                  409 Version Conflict — {conflict.title}
                </h2>
                {conflict.error.backendCode && (
                  <span className="font-mono text-[11px] text-amber-700 dark:text-amber-300">
                    {conflict.error.backendCode}
                  </span>
                )}
              </div>
              <p className="text-sm text-neutral-700 dark:text-neutral-300">
                {conflict.error.message}
              </p>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 font-mono text-xs text-neutral-700 dark:text-neutral-300 tabular-nums">
                <span>Your attempted save: Ch. {conflict.attemptedChapter}</span>
                {conflict.snapshot && (
                  <span>
                    Server authoritative snapshot: Ch. {conflict.snapshot.chapter} (v
                    {conflict.snapshot.version}
                    {conflict.snapshot.entry_id ? `, entry ${conflict.snapshot.entry_id}` : ''})
                  </span>
                )}
              </div>

              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                {conflict.authoritativeRefreshed
                  ? 'Authoritative progress has been refreshed. Keep the server value or explicitly confirm overwriting it with your attempted chapter.'
                  : 'Refresh authoritative progress from the backend before deciding whether to keep it or confirm an overwrite.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pl-8">
            <button
              type="button"
              disabled={refreshingConflict}
              onClick={() => void handleRefreshAuthoritative()}
              className="rounded-lg bg-neutral-900 dark:bg-white px-3.5 py-2 text-xs font-medium text-white dark:text-neutral-950 hover:opacity-90 disabled:opacity-50 transition-opacity whitespace-nowrap"
            >
              {refreshingConflict ? 'Refreshing…' : '1. Refresh Authoritative Progress'}
            </button>

            <button
              type="button"
              disabled={!conflict.authoritativeRefreshed || !conflict.refreshedEntry || busyId === conflict.mangaId}
              onClick={() => void handleConfirmOverwrite()}
              className="rounded-lg border border-rose-500/50 bg-white dark:bg-[#13161D] px-3.5 py-2 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 disabled:opacity-40 transition-colors whitespace-nowrap"
            >
              2. Confirm Retry with Ch. {conflict.attemptedChapter}
              {conflict.refreshedEntry ? ` (v${conflict.refreshedEntry.version})` : ''}
            </button>

            {conflict.authoritativeRefreshed && (
              <button
                type="button"
                onClick={clearProgressConflict}
                className="rounded-lg border border-neutral-300 dark:border-neutral-700 px-3 py-2 text-xs font-medium text-neutral-700 dark:text-neutral-300 hover:text-neutral-950 dark:hover:text-white transition-colors whitespace-nowrap"
              >
                Keep Server Value
              </button>
            )}
          </div>
        </div>
      )}

      {generalError && (
        <ErrorStatePanel
          error={generalError}
          onRetry={() => void refreshLibrary()}
          onSignIn={() => navigate('auth')}
        />
      )}

      {libraryLoading ? (
        <ListRowsSkeleton rows={5} />
      ) : libraryError ? (
        <ErrorStatePanel
          error={libraryError}
          onRetry={() => void refreshLibrary()}
          onSignIn={() => navigate('auth')}
        />
      ) : entries.length === 0 ? (
        <EmptyStatePanel
          title="No tracked manga to update"
          description="Add a series to your Personal Library to start logging chapter progress."
          actionLabel="Search Discovery"
          onAction={() => navigate('discovery')}
        />
      ) : (
        <div className="divide-y divide-neutral-200 dark:divide-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#13161D]">
          {entries.map((entry) => {
            const total = entry.total_chapters;
            const draftStr = getDraftValue(entry);
            const draftNum = Number(draftStr);
            const isDirty = draftStr !== String(entry.chapter);
            const percent = formatProgressPercent(entry.chapter, total);
            const isBusy = busyId === entry.manga_id;
            const statusMeta = READING_STATUS_META[entry.status];

            return (
              <div
                key={entry.manga_id}
                className="flex flex-col gap-4 px-4 py-4 lg:flex-row lg:items-center lg:justify-between"
              >
                <div className="flex items-start gap-3.5 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => navigate('manga-details', { mangaId: entry.manga_id })}
                    className="w-11 shrink-0"
                  >
                    <MangaCover manga={entry} title={entry.title} size="xs" />
                  </button>

                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <button
                        type="button"
                        onClick={() => navigate('manga-details', { mangaId: entry.manga_id })}
                        className="font-display text-sm font-semibold text-neutral-950 dark:text-white hover:text-rose-600 dark:hover:text-rose-400 transition-colors truncate"
                      >
                        {entry.title}
                      </button>
                      <span className={`text-xs font-medium ${statusMeta.toneClass}`}>
                        {statusMeta.label}
                      </span>
                      <span className="font-mono text-[11px] text-neutral-400 dark:text-neutral-500 tabular-nums">
                        rev v{entry.version}
                      </span>
                    </div>

                    <div className="max-w-md space-y-1">
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800">
                        <div
                          className="h-full rounded-full bg-rose-600 transition-all duration-200"
                          style={{ width: `${percent}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-neutral-500 dark:text-neutral-400 tabular-nums">
                        <span>
                          {total ? `${percent}% · ` : ''}Ch. {entry.chapter}
                          {total ? ` of ${total}` : ''}
                        </span>
                        {entry.updated_at && (
                          <span>Synced {formatRelativeTime(entry.updated_at)}</span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Controls */}
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={isBusy || entry.chapter <= 0}
                    onClick={() => void commitProgress(entry, Math.max(0, entry.chapter - 1))}
                    aria-label={`Decrement chapter for ${entry.title}`}
                    className="flex h-9 w-9 items-center justify-center rounded-lg border border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-[#1B1F2A] disabled:opacity-40"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>

                  <input
                    type="number"
                    min={0}
                    max={total && total > 0 ? total : undefined}
                    value={draftStr}
                    onChange={(e) =>
                      setDraftChapters((prev) => ({
                        ...prev,
                        [entry.manga_id]: e.target.value,
                      }))
                    }
                    aria-label={`Chapter number for ${entry.title}`}
                    className="h-9 w-20 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#0B0D11] px-2.5 text-center font-mono text-sm text-neutral-900 dark:text-neutral-100 tabular-nums focus:border-rose-500 focus:outline-none"
                  />

                  <button
                    type="button"
                    disabled={isBusy || (total !== undefined && total > 0 && entry.chapter >= total)}
                    onClick={() =>
                      void commitProgress(
                        entry,
                        total !== undefined && total > 0
                          ? Math.min(total, entry.chapter + 1)
                          : entry.chapter + 1
                      )
                    }
                    aria-label={`Increment chapter for ${entry.title}`}
                    className="flex h-9 w-9 items-center justify-center rounded-lg border border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-[#1B1F2A] disabled:opacity-40"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>

                  <button
                    type="button"
                    disabled={isBusy || !isDirty}
                    onClick={() => void commitProgress(entry, draftNum)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-rose-600 px-3 text-xs font-medium text-white hover:bg-rose-500 disabled:opacity-40 transition-colors whitespace-nowrap"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Save
                  </button>

                  {dataMode === 'mock' && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleSimulateRemoteConflict(entry)}
                      title="Simulate a stale version write to preview two-step 409 conflict resolution"
                      className="h-9 rounded-lg border border-neutral-300 dark:border-neutral-700 px-2.5 text-xs text-neutral-600 dark:text-neutral-400 hover:border-amber-500/60 hover:text-amber-600 dark:hover:text-amber-400 transition-colors whitespace-nowrap"
                    >
                      Test 409
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
