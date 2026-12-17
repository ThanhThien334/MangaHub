import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  BookmarkPlus,
  Check,
  MessageSquare,
  Minus,
  Plus,
  Trash2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { catalogService } from '../services';
import { AppError, Manga, ReadingStatus } from '../types/models';
import {
  ALL_READING_STATUSES,
  formatProgressPercent,
  formatShortDate,
  READING_STATUS_META,
} from '../utils/format';
import { MangaCover } from '../components/MangaCover';
import { ErrorStatePanel } from '../components/StatePanels';

export const MangaDetailsScreen: React.FC = () => {
  const {
    selectedMangaId,
    dataMode,
    sessionEpoch,
    getCurrentSessionEpoch,
    isSessionEpochCurrent,
    navigate,
    isAuthenticated,
    getLibraryEntry,
    refreshLibrary,
    addLibraryEntry,
    updateLibraryStatus,
    updateLibraryProgress,
    deleteLibraryEntry,
    showToast,
  } = useApp();

  const [manga, setManga] = useState<Manga | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<AppError | null>(null);
  const [actionError, setActionError] = useState<AppError | null>(null);
  const [busy, setBusy] = useState<boolean>(false);
  const [selectedStatus, setSelectedStatus] = useState<ReadingStatus>('plan_to_read');
  const [chapterInput, setChapterInput] = useState<string>('0');

  const libraryEntry = selectedMangaId ? getLibraryEntry(selectedMangaId) : undefined;

  useEffect(() => {
    setActionError(null);
    setBusy(false);
  }, [sessionEpoch]);

  const loadManga = useCallback(async () => {
    if (!selectedMangaId) {
      setError(
        new AppError({
          code: 'MANGA_NOT_FOUND',
          status: 404,
          message: 'No manga identifier was selected.',
        })
      );
      setLoading(false);
      return;
    }

    const capturedEpoch = getCurrentSessionEpoch();
    setLoading(true);
    setError(null);
    try {
      const data = await catalogService.getMangaById(selectedMangaId, capturedEpoch);
      if (!isSessionEpochCurrent(capturedEpoch)) return;
      setManga(data);
    } catch (err) {
      if (!isSessionEpochCurrent(capturedEpoch)) return;
      if (err instanceof AppError && err.code === 'REQUEST_ABORTED') return;
      setManga(null);
      setError(
        err instanceof AppError
          ? err
          : new AppError({
              code: 'MANGA_NOT_FOUND',
              status: 404,
              message: 'Unable to load manga details.',
            })
      );
    } finally {
      if (isSessionEpochCurrent(capturedEpoch)) {
        setLoading(false);
      }
    }
  }, [selectedMangaId, getCurrentSessionEpoch, isSessionEpochCurrent]);

  useEffect(() => {
    void loadManga();
  }, [loadManga, sessionEpoch]);

  useEffect(() => {
    if (libraryEntry) {
      setSelectedStatus(libraryEntry.status);
      setChapterInput(String(libraryEntry.chapter));
    } else {
      setSelectedStatus('plan_to_read');
      setChapterInput('0');
    }
  }, [libraryEntry]);

  const handleAddToLibrary = async () => {
    if (!manga) return;
    if (!isAuthenticated) {
      navigate('auth');
      return;
    }
    const capturedEpoch = getCurrentSessionEpoch();
    setBusy(true);
    setActionError(null);
    try {
      await addLibraryEntry(
        {
          manga_id: manga.id,
          status: selectedStatus,
          chapter: Number(chapterInput) || 0,
        },
        {
          title: manga.title,
          total_chapters: manga.total_chapters,
          cover_url: manga.cover_url,
          author: manga.author,
        }
      );
      if (!isSessionEpochCurrent(capturedEpoch)) return;
      showToast(`Added "${manga.title}" to your library.`, 'success');
    } catch (err) {
      if (!isSessionEpochCurrent(capturedEpoch)) return;
      if (err instanceof AppError && err.code === 'REQUEST_ABORTED') return;
      const appErr =
        err instanceof AppError
          ? err
          : new AppError({ code: 'UNKNOWN_ERROR', message: 'Failed to add to library.' });
      setActionError(appErr);
    } finally {
      if (isSessionEpochCurrent(capturedEpoch)) {
        setBusy(false);
      }
    }
  };

  const handleStatusChange = async (nextStatus: ReadingStatus) => {
    setSelectedStatus(nextStatus);
    if (!manga || !libraryEntry) return;
    const capturedEpoch = getCurrentSessionEpoch();
    setBusy(true);
    setActionError(null);
    try {
      await updateLibraryStatus(manga.id, { status: nextStatus }, libraryEntry);
      if (!isSessionEpochCurrent(capturedEpoch)) return;
      showToast(`Status updated to ${READING_STATUS_META[nextStatus].label}.`, 'success');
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
        setBusy(false);
      }
    }
  };

  const handleProgressSave = async (nextChapter: number) => {
    if (!manga || !libraryEntry) return;
    const capturedEpoch = getCurrentSessionEpoch();
    setBusy(true);
    setActionError(null);
    try {
      const merged = await updateLibraryProgress(
        manga.id,
        {
          chapter: nextChapter,
          expected_version: libraryEntry.version,
          expected_entry_id: libraryEntry.entry_id,
        },
        libraryEntry
      );
      if (!isSessionEpochCurrent(capturedEpoch)) return;
      showToast(`Saved Chapter ${merged.chapter} (v${merged.version}).`, 'success');
    } catch (err) {
      if (!isSessionEpochCurrent(capturedEpoch)) return;
      if (err instanceof AppError && err.code === 'REQUEST_ABORTED') return;
      const appErr =
        err instanceof AppError
          ? err
          : new AppError({ code: 'UNKNOWN_ERROR', message: 'Failed to save reading progress.' });
      setActionError(appErr);
    } finally {
      if (isSessionEpochCurrent(capturedEpoch)) {
        setBusy(false);
      }
    }
  };

  const handleRemove = async () => {
    if (!manga || !libraryEntry) return;
    const capturedEpoch = getCurrentSessionEpoch();
    setBusy(true);
    setActionError(null);
    try {
      await deleteLibraryEntry(manga.id);
      if (!isSessionEpochCurrent(capturedEpoch)) return;
      showToast(`Removed "${manga.title}" from your library.`, 'neutral');
    } catch (err) {
      if (!isSessionEpochCurrent(capturedEpoch)) return;
      if (err instanceof AppError && err.code === 'REQUEST_ABORTED') return;
      setActionError(
        err instanceof AppError
          ? err
          : new AppError({ code: 'UNKNOWN_ERROR', message: 'Failed to remove library entry.' })
      );
    } finally {
      if (isSessionEpochCurrent(capturedEpoch)) {
        setBusy(false);
      }
    }
  };

  if (loading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-5 w-32 rounded bg-neutral-200 dark:bg-neutral-800" />
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <div className="lg:col-span-3">
            <div className="aspect-[3/4] w-full rounded-xl bg-neutral-200 dark:bg-neutral-800" />
          </div>
          <div className="lg:col-span-9 space-y-4">
            <div className="h-8 w-2/3 rounded bg-neutral-200 dark:bg-neutral-800" />
            <div className="h-4 w-1/2 rounded bg-neutral-200 dark:bg-neutral-800" />
            <div className="h-24 w-full rounded bg-neutral-200 dark:bg-neutral-800" />
          </div>
        </div>
      </div>
    );
  }

  if (error || !manga) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => navigate('discovery')}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-600 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Discovery
        </button>

        <ErrorStatePanel
          error={
            error ||
            new AppError({
              code: 'MANGA_NOT_FOUND',
              status: 404,
              message: 'Requested manga could not be found.',
            })
          }
          onRetry={() => void loadManga()}
          onSecondaryAction={() => navigate('discovery')}
          secondaryLabel="Search Catalog"
        />
      </div>
    );
  }

  const maxChapters = manga.total_chapters > 0 ? manga.total_chapters : undefined;
  const progressPercent = libraryEntry
    ? formatProgressPercent(libraryEntry.chapter, maxChapters ?? libraryEntry.total_chapters)
    : 0;
  const matchingRoomId = dataMode === 'live' ? manga.id : `room-${manga.id.replace(/^mng-/, '')}`;

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => navigate('discovery')}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-600 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Discovery
        </button>

        <span className="font-mono text-[11px] text-neutral-400 dark:text-neutral-500">
          GET /api/manga/{manga.id}
        </span>
      </div>

      {/* Main Editorial Header Split */}
      <section className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-start">
        <div className="lg:col-span-3 max-w-[260px] w-full">
          <MangaCover manga={manga} size="lg" />
        </div>

        <div className="lg:col-span-9 space-y-6">
          <div className="space-y-2.5">
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-neutral-950 dark:text-white">
              {manga.title}
            </h1>

            {/* Clean unboxed inline metadata mapped strictly from real backend Catalog DTO */}
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-neutral-600 dark:text-neutral-400 tabular-nums">
              <span className="font-medium text-neutral-800 dark:text-neutral-200">
                {manga.author}
              </span>
              <span aria-hidden="true">·</span>
              <span className="capitalize">{manga.status}</span>
              {manga.id.startsWith('mangadex:') && (
                <a
                  href={`https://mangadex.org/title/${encodeURIComponent(manga.id.slice('mangadex:'.length))}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline underline-offset-2"
                >
                  Metadata from MangaDex
                </a>
              )}
              {manga.total_chapters > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">{manga.total_chapters} chapters</span>
                </>
              )}
            </div>

            {manga.genres.length > 0 && (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-neutral-500 dark:text-neutral-400">
                {manga.genres.map((genre, idx) => (
                  <React.Fragment key={genre}>
                    {idx > 0 && <span aria-hidden="true">/</span>}
                    <span>{genre}</span>
                  </React.Fragment>
                ))}
              </div>
            )}
          </div>

          <p className="max-w-3xl text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
            {manga.description || 'No description provided by the catalog service for this title.'}
          </p>

          {actionError && (
            <ErrorStatePanel
              error={actionError}
              onRetry={() => void refreshLibrary()}
              onSignIn={() => navigate('auth')}
              onSecondaryAction={
                actionError.code === 'VERSION_CONFLICT'
                  ? () => navigate('progress')
                  : undefined
              }
              secondaryLabel={
                actionError.code === 'VERSION_CONFLICT' ? 'Resolve in Progress' : undefined
              }
            />
          )}

          {/* Library & Progress Controls */}
          <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#13161D] p-5 space-y-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-display text-sm font-semibold text-neutral-950 dark:text-white">
                  Personal Library Tracking
                </h2>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  {libraryEntry
                    ? `In library · Revision v${libraryEntry.version}${
                        libraryEntry.updated_at
                          ? ` · Updated ${formatShortDate(libraryEntry.updated_at)}`
                          : ''
                      }`
                    : 'Not yet added to your personal library'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => navigate('discussions', { roomId: matchingRoomId })}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 px-3 py-2 text-xs font-medium text-neutral-800 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-[#1B1F2A] transition-colors whitespace-nowrap"
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                  Discussion Room
                </button>

                {libraryEntry && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleRemove()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 px-3 py-2 text-xs font-medium text-neutral-600 dark:text-neutral-400 hover:border-rose-500/40 hover:text-rose-600 dark:hover:text-rose-400 transition-colors whitespace-nowrap"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Remove
                  </button>
                )}
              </div>
            </div>

            {/* Reading Status Selector */}
            <div className="flex flex-wrap items-center gap-1.5">
              {ALL_READING_STATUSES.map((status) => {
                const active = selectedStatus === status;
                return (
                  <button
                    key={status}
                    type="button"
                    disabled={busy}
                    onClick={() => void handleStatusChange(status)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-950'
                        : 'border border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white'
                    }`}
                  >
                    {READING_STATUS_META[status].label}
                  </button>
                );
              })}
            </div>

            {libraryEntry ? (
              <div className="border-t border-neutral-200 dark:border-neutral-800 pt-4 space-y-3">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busy || libraryEntry.chapter <= 0}
                      onClick={() => void handleProgressSave(Math.max(0, libraryEntry.chapter - 1))}
                      aria-label="Decrease chapter"
                      className="flex h-9 w-9 items-center justify-center rounded-lg border border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-[#1B1F2A] disabled:opacity-40"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>

                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={0}
                        max={maxChapters}
                        value={chapterInput}
                        onChange={(e) => setChapterInput(e.target.value)}
                        aria-label="Current chapter"
                        className="w-20 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#0B0D11] px-2.5 py-2 text-center font-mono text-sm text-neutral-900 dark:text-neutral-100 tabular-nums focus:border-rose-500 focus:outline-none"
                      />
                      {maxChapters && (
                        <span className="font-mono text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
                          / {maxChapters}
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={busy || (maxChapters !== undefined && libraryEntry.chapter >= maxChapters)}
                      onClick={() =>
                        void handleProgressSave(
                          maxChapters !== undefined
                            ? Math.min(maxChapters, libraryEntry.chapter + 1)
                            : libraryEntry.chapter + 1
                        )
                      }
                      aria-label="Increase chapter"
                      className="flex h-9 w-9 items-center justify-center rounded-lg border border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-[#1B1F2A] disabled:opacity-40"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleProgressSave(Number(chapterInput))}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 text-xs font-medium text-white hover:bg-rose-500 disabled:opacity-50 transition-colors whitespace-nowrap"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Save Chapter
                    </button>
                  </div>

                  <span className="font-mono text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
                    {progressPercent}% completed
                  </span>
                </div>

                <div className="h-1.5 w-full overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800">
                  <div
                    className="h-full rounded-full bg-rose-600 transition-all duration-200"
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
              </div>
            ) : (
              <div className="border-t border-neutral-200 dark:border-neutral-800 pt-4">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleAddToLibrary()}
                  className="inline-flex items-center gap-2 rounded-lg bg-rose-600 px-4 py-2.5 text-xs font-medium text-white hover:bg-rose-500 disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  <BookmarkPlus className="h-4 w-4" />
                  {isAuthenticated ? 'Add to Personal Library' : 'Sign In to Add to Library'}
                </button>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};
