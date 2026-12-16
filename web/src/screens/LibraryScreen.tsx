import React, { useEffect, useMemo, useState } from 'react';
import { LayoutGrid, List, Search, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { AppError, LibraryEntry, ReadingStatus } from '../types/models';
import {
  ALL_READING_STATUSES,
  formatProgressPercent,
  formatRelativeTime,
  READING_STATUS_META,
} from '../utils/format';
import { MangaCover } from '../components/MangaCover';
import {
  EmptyStatePanel,
  ErrorStatePanel,
  ListRowsSkeleton,
} from '../components/StatePanels';

export const LibraryScreen: React.FC = () => {
  const {
    isAuthenticated,
    sessionEpoch,
    getCurrentSessionEpoch,
    isSessionEpochCurrent,
    navigate,
    library,
    libraryLoading,
    libraryError,
    refreshLibrary,
    updateLibraryStatus,
    deleteLibraryEntry,
    showToast,
  } = useApp();

  const [statusFilter, setStatusFilter] = useState<'all' | ReadingStatus>('all');
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<'table' | 'grid'>('table');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<AppError | null>(null);

  useEffect(() => {
    setBusyId(null);
    setConfirmRemoveId(null);
    setActionError(null);
  }, [sessionEpoch]);

  const counts = useMemo(() => {
    const map: Record<'all' | ReadingStatus, number> = {
      all: library.length,
      reading: 0,
      plan_to_read: 0,
      completed: 0,
      dropped: 0,
    };
    for (const item of library) {
      map[item.status] += 1;
    }
    return map;
  }, [library]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return library.filter((entry) => {
      const matchesStatus = statusFilter === 'all' || entry.status === statusFilter;
      const matchesSearch =
        !q ||
        entry.title.toLowerCase().includes(q) ||
        entry.manga_id.toLowerCase().includes(q) ||
        (entry.author || '').toLowerCase().includes(q);
      return matchesStatus && matchesSearch;
    });
  }, [library, statusFilter, search]);

  const handleStatusUpdate = async (entry: LibraryEntry, nextStatus: ReadingStatus) => {
    const capturedEpoch = getCurrentSessionEpoch();
    setBusyId(entry.manga_id);
    setActionError(null);
    try {
      const merged = await updateLibraryStatus(entry.manga_id, { status: nextStatus }, entry);
      if (!isSessionEpochCurrent(capturedEpoch)) return;
      showToast(
        `Moved "${merged.title}" to ${READING_STATUS_META[nextStatus].label}.`,
        'success'
      );
    } catch (err) {
      if (!isSessionEpochCurrent(capturedEpoch)) return;
      if (err instanceof AppError && err.code === 'REQUEST_ABORTED') return;
      setActionError(
        err instanceof AppError
          ? err
          : new AppError({ code: 'UNKNOWN_ERROR', message: 'Failed to update status.' })
      );
    } finally {
      if (isSessionEpochCurrent(capturedEpoch)) {
        setBusyId(null);
      }
    }
  };

  const handleRemove = async (entry: LibraryEntry) => {
    const capturedEpoch = getCurrentSessionEpoch();
    setBusyId(entry.manga_id);
    setActionError(null);
    try {
      await deleteLibraryEntry(entry.manga_id);
      if (!isSessionEpochCurrent(capturedEpoch)) return;
      setConfirmRemoveId(null);
      showToast(`Removed "${entry.title}".`, 'neutral');
    } catch (err) {
      if (!isSessionEpochCurrent(capturedEpoch)) return;
      if (err instanceof AppError && err.code === 'REQUEST_ABORTED') return;
      setActionError(
        err instanceof AppError
          ? err
          : new AppError({ code: 'UNKNOWN_ERROR', message: 'Failed to remove entry.' })
      );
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
            Personal Library
          </h1>
          <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
            Organize tracked series across Reading, Plan to Read, Completed, and Dropped lists.
          </p>
        </div>
        <EmptyStatePanel
          title="Sign in to access your Personal Library"
          description="Your library is stored per user account on the MangaHub backend via /api/library."
          actionLabel="Sign In"
          onAction={() => navigate('auth')}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <section className="flex flex-col gap-4 border-b border-neutral-200 dark:border-neutral-800/90 pb-5 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-neutral-950 dark:text-white">
            Personal Library
          </h1>
          <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
            Manage reading shelves and status transitions synced via /api/library.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter library..."
              aria-label="Filter personal library"
              className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#13161D] py-2 pl-9 pr-3 text-sm text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 focus:border-rose-500 focus:outline-none"
            />
          </div>

          <div className="inline-flex rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#13161D] p-1">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              aria-label="Table view"
              className={`flex h-8 w-8 items-center justify-center rounded-md transition-colors ${
                viewMode === 'table'
                  ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-950'
                  : 'text-neutral-500 hover:text-neutral-900 dark:hover:text-white'
              }`}
            >
              <List className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              aria-label="Cover grid view"
              className={`flex h-8 w-8 items-center justify-center rounded-md transition-colors ${
                viewMode === 'grid'
                  ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-950'
                  : 'text-neutral-500 hover:text-neutral-900 dark:hover:text-white'
              }`}
            >
              <LayoutGrid className="h-4 w-4" />
            </button>
          </div>
        </div>
      </section>

      {/* Status Filter Tabs */}
      <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Library status filter">
        {(['all', ...ALL_READING_STATUSES] as const).map((status) => {
          const active = statusFilter === status;
          const label = status === 'all' ? 'All' : READING_STATUS_META[status].label;
          return (
            <button
              key={status}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setStatusFilter(status)}
              className={`inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-950'
                  : 'border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#13161D] text-neutral-600 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white'
              }`}
            >
              <span>{label}</span>
              <span className="font-mono text-[11px] opacity-75 tabular-nums">
                {counts[status]}
              </span>
            </button>
          );
        })}
      </div>

      {actionError && (
        <ErrorStatePanel
          error={actionError}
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
      ) : filtered.length === 0 ? (
        <EmptyStatePanel
          title={library.length === 0 ? 'Your library is empty' : 'No titles match this filter'}
          description={
            library.length === 0
              ? 'Search manga in Discovery and add series to begin tracking.'
              : 'Clear your search text or switch to another reading status shelf.'
          }
          actionLabel={library.length === 0 ? 'Search Discovery' : 'Show All'}
          onAction={() => {
            if (library.length === 0) {
              navigate('discovery');
            } else {
              setStatusFilter('all');
              setSearch('');
            }
          }}
        />
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {filtered.map((entry) => {
            const statusMeta = READING_STATUS_META[entry.status];
            return (
              <button
                key={entry.manga_id}
                type="button"
                onClick={() => navigate('manga-details', { mangaId: entry.manga_id })}
                className="group flex flex-col text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 rounded-lg"
              >
                <MangaCover manga={entry} title={entry.title} size="md" />
                <div className="mt-3 space-y-1">
                  <h3 className="font-display text-sm font-semibold leading-snug text-neutral-900 dark:text-neutral-100 group-hover:text-rose-600 dark:group-hover:text-rose-400 transition-colors line-clamp-1">
                    {entry.title}
                  </h3>
                  <div className="flex flex-wrap items-center gap-x-1.5 text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
                    <span className={`font-medium ${statusMeta.toneClass}`}>
                      {statusMeta.shortLabel}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-[11px]">
                      Ch. {entry.chapter}
                      {entry.total_chapters ? ` / ${entry.total_chapters}` : ''}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#13161D]">
          <table className="w-full min-w-[680px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-neutral-200 dark:border-neutral-800 text-xs text-neutral-500 dark:text-neutral-400">
                <th className="px-4 py-3 font-medium">Series</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium text-right">Progress</th>
                <th className="px-4 py-3 font-medium text-right">Revision</th>
                <th className="px-4 py-3 font-medium text-right">Updated</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
              {filtered.map((entry) => {
                const total = entry.total_chapters;
                const percent = formatProgressPercent(entry.chapter, total);
                const isBusy = busyId === entry.manga_id;

                return (
                  <tr
                    key={entry.manga_id}
                    className="hover:bg-neutral-50/80 dark:hover:bg-white/[0.02] transition-colors"
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <button
                          type="button"
                          onClick={() => navigate('manga-details', { mangaId: entry.manga_id })}
                          className="w-9 shrink-0"
                        >
                          <MangaCover manga={entry} title={entry.title} size="xs" />
                        </button>
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => navigate('manga-details', { mangaId: entry.manga_id })}
                            className="block truncate font-display text-sm font-semibold text-neutral-900 dark:text-neutral-100 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
                          >
                            {entry.title}
                          </button>
                          <p className="truncate font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
                            {entry.author || entry.manga_id}
                          </p>
                        </div>
                      </div>
                    </td>

                    <td className="px-4 py-3">
                      <select
                        aria-label={`Reading status for ${entry.title}`}
                        disabled={isBusy}
                        value={entry.status}
                        onChange={(e) =>
                          void handleStatusUpdate(entry, e.target.value as ReadingStatus)
                        }
                        className="rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#0B0D11] px-2.5 py-1.5 text-xs font-medium text-neutral-800 dark:text-neutral-200 focus:border-rose-500 focus:outline-none"
                      >
                        {ALL_READING_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {READING_STATUS_META[s].label}
                          </option>
                        ))}
                      </select>
                    </td>

                    <td className="px-4 py-3 text-right font-mono text-xs text-neutral-800 dark:text-neutral-200 tabular-nums">
                      <div>
                        Ch. {entry.chapter}
                        {total ? ` / ${total}` : ''}
                      </div>
                      {total ? (
                        <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                          {percent}%
                        </div>
                      ) : null}
                    </td>

                    <td className="px-4 py-3 text-right font-mono text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
                      v{entry.version}
                    </td>

                    <td className="px-4 py-3 text-right text-xs text-neutral-500 dark:text-neutral-400 tabular-nums whitespace-nowrap">
                      {formatRelativeTime(entry.updated_at)}
                    </td>

                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {confirmRemoveId === entry.manga_id ? (
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleRemove(entry)}
                            className="text-xs font-medium text-rose-600 dark:text-rose-400 hover:underline"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmRemoveId(null)}
                            className="text-xs text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => navigate('progress')}
                            className="text-xs font-medium text-neutral-700 dark:text-neutral-300 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
                          >
                            Progress
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmRemoveId(entry.manga_id)}
                            aria-label={`Remove ${entry.title}`}
                            className="flex h-8 w-8 items-center justify-center rounded-md text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
