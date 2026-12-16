import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowRight, Plus, Search } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { notificationService } from '../services';
import { AppError, LibraryEntry, NotificationItem } from '../types/models';
import { formatProgressPercent, formatRelativeTime } from '../utils/format';
import { MangaCover } from '../components/MangaCover';
import {
  EmptyStatePanel,
  ErrorStatePanel,
  ListRowsSkeleton,
} from '../components/StatePanels';

const QUICK_SEARCH_TOPICS = ['Kurogane', 'Orbital', 'Wisteria', 'Salt', 'Glass', 'Sci-Fi'];

export const HomeDashboard: React.FC = () => {
  const {
    user,
    isAuthenticated,
    dataMode,
    getCurrentSessionEpoch,
    isSessionEpochCurrent,
    navigate,
    library,
    libraryLoading,
    libraryError,
    refreshLibrary,
    updateLibraryProgress,
    showToast,
  } = useApp();

  const [recentNotifications, setRecentNotifications] = useState<NotificationItem[]>([]);
  const [incrementingId, setIncrementingId] = useState<string | null>(null);
  const [quickQuery, setQuickQuery] = useState('');

  const loadNotifications = useCallback(async () => {
    const capturedEpoch = getCurrentSessionEpoch();
    try {
      const notifRes = await notificationService.listNotifications();
      if (!isSessionEpochCurrent(capturedEpoch)) return;
      setRecentNotifications(notifRes.slice(0, 4));
    } catch {
      if (!isSessionEpochCurrent(capturedEpoch)) return;
      setRecentNotifications([]);
    }
  }, [getCurrentSessionEpoch, isSessionEpochCurrent]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications, dataMode]);

  const activeReading = useMemo(
    () =>
      library
        .filter((item) => item.status === 'reading')
        .sort(
          (a, b) =>
            new Date(b.updated_at || 0).getTime() - new Date(a.updated_at || 0).getTime()
        ),
    [library]
  );

  const stats = useMemo(() => {
    const readingCount = library.filter((e) => e.status === 'reading').length;
    const completedCount = library.filter((e) => e.status === 'completed').length;
    const totalChaptersRead = library.reduce((sum, e) => sum + e.chapter, 0);
    const unreadAlerts = recentNotifications.filter((n) => !n.read).length;
    return { readingCount, completedCount, totalChaptersRead, unreadAlerts };
  }, [library, recentNotifications]);

  const handleQuickIncrement = async (entry: LibraryEntry) => {
    const maxCh = entry.total_chapters;
    if (maxCh !== undefined && maxCh > 0 && entry.chapter >= maxCh) {
      showToast('Already at the latest available chapter.', 'neutral');
      return;
    }

    const capturedEpoch = getCurrentSessionEpoch();
    setIncrementingId(entry.manga_id);
    try {
      const updated = await updateLibraryProgress(
        entry.manga_id,
        {
          chapter: entry.chapter + 1,
          expected_version: entry.version,
          expected_entry_id: entry.entry_id,
        },
        entry
      );
      if (!isSessionEpochCurrent(capturedEpoch)) return;
      showToast(
        `${updated.title} updated to Ch. ${updated.chapter} (v${updated.version}).`,
        'success'
      );
    } catch (err) {
      if (!isSessionEpochCurrent(capturedEpoch)) return;
      if (err instanceof AppError && err.code === 'REQUEST_ABORTED') return;
      if (err instanceof AppError && err.code === 'VERSION_CONFLICT') {
        showToast(
          `Version conflict on ${entry.title}. Open Reading Progress to refresh authoritative state.`,
          'warning'
        );
      } else {
        const msg =
          err instanceof AppError ? err.message : 'Failed to update reading progress.';
        showToast(msg, 'error');
      }
    } finally {
      if (isSessionEpochCurrent(capturedEpoch)) {
        setIncrementingId(null);
      }
    }
  };

  const handleQuickSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = quickQuery.trim();
    if (!trimmed) {
      navigate('discovery');
      return;
    }
    navigate('discovery', { searchQuery: trimmed });
  };

  return (
    <div className="space-y-8">
      {/* Greeting Header */}
      <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-neutral-200 dark:border-neutral-800/90 pb-6">
        <div>
          <p className="text-xs text-neutral-500 dark:text-neutral-400">
            {dataMode === 'mock'
              ? 'Development Preview · Simulated Mock Adapter'
              : 'Live Go REST Workspace'}
          </p>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold tracking-tight text-neutral-950 dark:text-white">
            {isAuthenticated && user
              ? `Welcome back, ${user.display_name || user.username}`
              : 'MangaHub Workspace'}
          </h1>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => navigate('progress')}
            className="rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#13161D] px-3.5 py-2 text-xs font-medium text-neutral-800 dark:text-neutral-100 hover:bg-neutral-50 dark:hover:bg-[#1B1F2A] transition-colors whitespace-nowrap"
          >
            Manage Progress
          </button>
          <button
            type="button"
            onClick={() => navigate('library')}
            className="rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-rose-500 transition-colors whitespace-nowrap"
          >
            Open Library
          </button>
        </div>
      </section>

      {/* Compact 4-Metric KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-neutral-200 dark:divide-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#13161D]">
        <div className="p-4 sm:p-5">
          <p className="text-xs text-neutral-500 dark:text-neutral-400">Currently Reading</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-neutral-950 dark:text-white tabular-nums">
            {stats.readingCount}
          </p>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-xs text-neutral-500 dark:text-neutral-400">Completed Series</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-neutral-950 dark:text-white tabular-nums">
            {stats.completedCount}
          </p>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-xs text-neutral-500 dark:text-neutral-400">Chapters Logged</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-neutral-950 dark:text-white tabular-nums">
            {stats.totalChaptersRead}
          </p>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-xs text-neutral-500 dark:text-neutral-400">
            Unread Alerts <span className="text-neutral-400 dark:text-neutral-500">(Sim)</span>
          </p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-neutral-950 dark:text-white tabular-nums">
            {stats.unreadAlerts}
          </p>
        </div>
      </section>

      {/* Continue Reading + Recent Chapter Releases Split */}
      <section className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-start">
        <div className="lg:col-span-8 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold text-neutral-950 dark:text-white">
              Continue Reading
            </h2>
            <button
              type="button"
              onClick={() => navigate('progress')}
              className="inline-flex items-center gap-1 text-xs font-medium text-neutral-600 dark:text-neutral-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
            >
              All progress
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {!isAuthenticated ? (
            <EmptyStatePanel
              title="Sign in to view your reading shelf"
              description="Personal library and reading progress endpoints require a Bearer JWT session."
              actionLabel="Sign In"
              onAction={() => navigate('auth')}
            />
          ) : libraryLoading ? (
            <ListRowsSkeleton rows={4} />
          ) : libraryError ? (
            <ErrorStatePanel
              error={libraryError}
              onRetry={() => void refreshLibrary()}
              onSignIn={() => navigate('auth')}
            />
          ) : activeReading.length === 0 ? (
            <EmptyStatePanel
              title="No active manga in progress"
              description="Search the catalog in Discovery and mark a series as Reading to track chapters here."
              actionLabel="Search Catalog"
              onAction={() => navigate('discovery')}
            />
          ) : (
            <div className="divide-y divide-neutral-200 dark:divide-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#13161D]">
              {activeReading.slice(0, 5).map((entry) => {
                const total = entry.total_chapters;
                const percent = formatProgressPercent(entry.chapter, total);
                const isUpdating = incrementingId === entry.manga_id;

                return (
                  <div
                    key={entry.manga_id}
                    className="flex items-center gap-4 px-4 py-3.5 hover:bg-neutral-50/80 dark:hover:bg-white/[0.02] transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => navigate('manga-details', { mangaId: entry.manga_id })}
                      className="w-11 shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 rounded"
                    >
                      <MangaCover manga={entry} title={entry.title} size="xs" />
                    </button>

                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => navigate('manga-details', { mangaId: entry.manga_id })}
                          className="truncate text-left font-display text-sm font-semibold text-neutral-900 dark:text-neutral-100 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
                        >
                          {entry.title}
                        </button>
                        <span className="font-mono text-xs text-neutral-500 dark:text-neutral-400 tabular-nums shrink-0">
                          Ch. {entry.chapter}
                          {total ? ` / ${total}` : ''}
                        </span>
                      </div>

                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800">
                        <div
                          className="h-full rounded-full bg-rose-600 transition-all duration-200"
                          style={{ width: `${percent}%` }}
                        />
                      </div>

                      <div className="flex items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
                        <span>{percent}% complete</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-[11px]">v{entry.version}</span>
                        {entry.updated_at && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>Updated {formatRelativeTime(entry.updated_at)}</span>
                          </>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={isUpdating || (total !== undefined && total > 0 && entry.chapter >= total)}
                      onClick={() => void handleQuickIncrement(entry)}
                      className="inline-flex h-9 items-center gap-1 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#1B1F2A] px-3 text-xs font-medium text-neutral-900 dark:text-neutral-100 hover:border-rose-500 hover:text-rose-600 dark:hover:text-rose-400 disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>{isUpdating ? 'Saving' : '1 Ch'}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right column: Recent Simulated Chapter Releases */}
        <div className="lg:col-span-4 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-lg font-semibold text-neutral-950 dark:text-white">
                Chapter Releases
              </h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Simulated preview · local adapter
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('notifications')}
              className="text-xs font-medium text-neutral-600 dark:text-neutral-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
            >
              View all
            </button>
          </div>

          <div className="divide-y divide-neutral-200 dark:divide-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#13161D]">
            {recentNotifications.length === 0 ? (
              <div className="p-5 text-xs text-neutral-500 dark:text-neutral-400">
                No simulated chapter alerts available.
              </div>
            ) : (
              recentNotifications.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigate('manga-details', { mangaId: item.manga_id })}
                  className="flex w-full flex-col gap-1 px-4 py-3.5 text-left hover:bg-neutral-50 dark:hover:bg-white/[0.02] transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-medium text-neutral-900 dark:text-neutral-100">
                      {item.manga_title}
                    </span>
                    <span className="font-mono text-xs text-rose-600 dark:text-rose-400 tabular-nums shrink-0">
                      Ch. {item.chapter_number}
                    </span>
                  </div>
                  <p className="truncate text-xs text-neutral-500 dark:text-neutral-400">
                    {item.chapter_title}
                  </p>
                  <div className="flex items-center gap-1.5 text-[11px] text-neutral-400 dark:text-neutral-500">
                    <span>{formatRelativeTime(item.received_at)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{item.read ? 'Read' : 'Unread'}</span>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      </section>

      {/* Catalog Quick Search (respects backend nonblank q requirement) */}
      <section className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#13161D] p-5 sm:p-6 space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="font-display text-lg font-semibold text-neutral-950 dark:text-white">
              Search the Manga Catalog
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Catalog queries require a nonblank search term via{' '}
              <span className="font-mono">GET /api/manga?q=...</span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('discovery')}
            className="inline-flex items-center gap-1 text-xs font-medium text-neutral-600 dark:text-neutral-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
          >
            Open Discovery
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <form onSubmit={handleQuickSearchSubmit} className="flex flex-col gap-2.5 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
            <input
              type="search"
              value={quickQuery}
              onChange={(e) => setQuickQuery(e.target.value)}
              placeholder="Search by title, author, or theme (e.g. Kurogane, Orbital, Sci-Fi)..."
              aria-label="Quick catalog search"
              className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#0B0D11] py-2.5 pl-9 pr-3 text-sm text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 focus:border-rose-500 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
            />
          </div>
          <button
            type="submit"
            disabled={!quickQuery.trim()}
            className="rounded-lg bg-rose-600 px-5 py-2.5 text-xs font-medium text-white hover:bg-rose-500 disabled:opacity-45 transition-colors whitespace-nowrap"
          >
            Search Catalog
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-neutral-500 dark:text-neutral-400">Quick queries:</span>
          {QUICK_SEARCH_TOPICS.map((term) => (
            <button
              key={term}
              type="button"
              onClick={() => navigate('discovery', { searchQuery: term })}
              className="rounded-lg border border-neutral-200 dark:border-neutral-800 px-2.5 py-1 text-xs text-neutral-700 dark:text-neutral-300 hover:border-rose-500/50 hover:text-rose-600 dark:hover:text-rose-400 transition-colors whitespace-nowrap"
            >
              {term}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
};
