import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Search, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { catalogService } from '../services';
import { AppError, Genre, Manga } from '../types/models';
import { MangaCard } from '../components/MangaCard';
import {
  CatalogGridSkeleton,
  EmptyStatePanel,
  ErrorStatePanel,
} from '../components/StatePanels';

const SUGGESTED_QUERIES = ['Kurogane', 'Orbital', 'Wisteria', 'Salt', 'Glass', 'Lantern'];

export const DiscoveryScreen: React.FC = () => {
  const {
    dataMode,
    sessionEpoch,
    getCurrentSessionEpoch,
    isSessionEpochCurrent,
    pendingDiscoveryQuery,
    consumePendingDiscoveryQuery,
    navigate,
    getLibraryEntry,
    density,
  } = useApp();

  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [selectedGenre, setSelectedGenre] = useState<string>('all');
  const [limit, setLimit] = useState<number>(10);
  const [offset, setOffset] = useState<number>(0);

  const [genres, setGenres] = useState<Genre[]>([]);
  const [items, setItems] = useState<Manga[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<AppError | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const requestCounterRef = useRef<number>(0);

  // Pick up incoming query passed from HomeDashboard Quick Search
  useEffect(() => {
    if (pendingDiscoveryQuery.trim()) {
      const next = pendingDiscoveryQuery.trim();
      setQuery(next);
      setDebouncedQuery(next);
      setOffset(0);
      consumePendingDiscoveryQuery();
    }
  }, [pendingDiscoveryQuery, consumePendingDiscoveryQuery]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(query.trim());
      setOffset(0);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [query]);

  const loadGenres = useCallback(async () => {
    const capturedEpoch = getCurrentSessionEpoch();
    try {
      const list = await catalogService.listGenres(capturedEpoch);
      if (isSessionEpochCurrent(capturedEpoch)) {
        setGenres(list);
      }
    } catch {
      if (isSessionEpochCurrent(capturedEpoch)) {
        setGenres([]);
      }
    }
  }, [getCurrentSessionEpoch, isSessionEpochCurrent]);

  const loadCatalog = useCallback(async () => {
    const trimmed = debouncedQuery.trim();

    // Backend contract requires a nonblank `q` parameter; never send empty-query requests.
    if (!trimmed) {
      setLoading(false);
      setError(null);
      setItems([]);
      setTotal(0);
      return;
    }

    const reqId = ++requestCounterRef.current;
    const capturedEpoch = getCurrentSessionEpoch();
    setLoading(true);
    setError(null);
    try {
      const res = await catalogService.listManga(
        {
          q: trimmed,
          genre: selectedGenre === 'all' ? undefined : selectedGenre,
          limit,
          offset,
        },
        capturedEpoch
      );
      if (reqId !== requestCounterRef.current || !isSessionEpochCurrent(capturedEpoch)) return;
      setItems(res.items);
      setTotal(res.total);
    } catch (err) {
      if (reqId !== requestCounterRef.current || !isSessionEpochCurrent(capturedEpoch)) return;
      if (err instanceof AppError && err.code === 'REQUEST_ABORTED') return;
      setError(
        err instanceof AppError
          ? err
          : new AppError({
              code: 'CATALOG_UNAVAILABLE',
              message: 'Failed to retrieve manga catalog.',
            })
      );
      setItems([]);
      setTotal(0);
    } finally {
      if (reqId === requestCounterRef.current && isSessionEpochCurrent(capturedEpoch)) {
        setLoading(false);
      }
    }
  }, [debouncedQuery, selectedGenre, limit, offset, getCurrentSessionEpoch, isSessionEpochCurrent]);

  useEffect(() => {
    void loadGenres();
  }, [loadGenres, dataMode, sessionEpoch]);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog, dataMode, sessionEpoch]);

  const hasActiveQuery = debouncedQuery.trim().length > 0;
  const currentPage = Math.floor(offset / limit) + 1;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const rangeStart = total === 0 ? 0 : offset + 1;
  const rangeEnd = Math.min(total, offset + items.length);

  const handleGenreSelect = (genreName: string) => {
    setSelectedGenre(genreName);
    setOffset(0);
    if (!query.trim()) {
      searchInputRef.current?.focus();
    }
  };

  const handleLimitChange = (nextLimit: number) => {
    setLimit(nextLimit);
    setOffset(0);
  };

  const handleApplySuggestion = (term: string) => {
    setQuery(term);
    setDebouncedQuery(term);
    setOffset(0);
  };

  const handleClearFilters = () => {
    setQuery('');
    setDebouncedQuery('');
    setSelectedGenre('all');
    setOffset(0);
  };

  return (
    <div className="space-y-6">
      {/* Header & Search Controls */}
      <section className="flex flex-col gap-4 border-b border-neutral-200 dark:border-neutral-800/90 pb-5 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-neutral-950 dark:text-white">
            Manga Discovery
          </h1>
          <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
            Search the catalog by keyword, refine by genre, and add series to your personal library.
          </p>
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
            <input
              ref={searchInputRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search titles or authors (required)..."
              aria-label="Search manga catalog"
              className="w-full rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#13161D] py-2 pl-9 pr-8 text-sm [&::-webkit-search-cancel-button]:appearance-none text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 focus:border-rose-500 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search query"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <label className="flex items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400 whitespace-nowrap">
            <span>Per page</span>
            <select
              value={limit}
              onChange={(e) => handleLimitChange(Number(e.target.value))}
              className="rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#13161D] px-2.5 py-2 font-mono text-xs text-neutral-900 dark:text-neutral-100 focus:border-rose-500 focus:outline-none"
            >
              <option value={6}>6</option>
              <option value={10}>10</option>
              <option value={20}>20</option>
            </select>
          </label>
        </div>
      </section>

      {/* Genre Interactive Filter Buttons */}
      <section aria-label="Genre filter" className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => handleGenreSelect('all')}
          className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
            selectedGenre === 'all'
              ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-950'
              : 'border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#13161D] text-neutral-600 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white'
          }`}
        >
          All Genres
        </button>

        {genres.map((genre) => {
          const active = selectedGenre === genre.name;
          return (
            <button
              key={genre.id}
              type="button"
              onClick={() => handleGenreSelect(genre.name)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-950'
                  : 'border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#13161D] text-neutral-600 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white'
              }`}
            >
              {genre.name}
            </button>
          );
        })}
      </section>

      {/* Query summary & endpoint transparency */}
      {hasActiveQuery && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
          <span>
            Showing {rangeStart}–{rangeEnd} of {total} series
            {selectedGenre !== 'all' ? ` in ${selectedGenre}` : ''} matching “{debouncedQuery}”
          </span>
          <span className="font-mono text-[11px]">
            GET /api/manga?q={encodeURIComponent(debouncedQuery)}
            {selectedGenre !== 'all' ? `&genre=${encodeURIComponent(selectedGenre)}` : ''}
            &limit={limit}&offset={offset}
          </span>
        </div>
      )}

      {/* Search Prompt vs Results Grid */}
      {!hasActiveQuery ? (
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#13161D] px-6 py-12 text-center space-y-5">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-lg border border-neutral-200 dark:border-neutral-800 text-neutral-500 dark:text-neutral-400">
            <Search className="h-5 w-5" />
          </div>
          <div className="space-y-1.5">
            <h2 className="font-display text-base font-semibold text-neutral-950 dark:text-white">
              Enter a search term to query the catalog
            </h2>
            <p className="mx-auto max-w-md text-sm text-neutral-500 dark:text-neutral-400">
              The MangaHub catalog API requires a nonblank <span className="font-mono text-xs">q</span> query parameter. Type a title, author, or keyword above, or try one of the terms below.
            </p>
            {selectedGenre !== 'all' && (
              <p className="text-xs text-rose-600 dark:text-rose-400">
                Genre filter active: {selectedGenre} — enter a search term to apply.
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {SUGGESTED_QUERIES.map((term) => (
              <button
                key={term}
                type="button"
                onClick={() => handleApplySuggestion(term)}
                className="rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-[#0B0D11] px-3 py-1.5 text-xs font-medium text-neutral-800 dark:text-neutral-200 hover:border-rose-500 hover:text-rose-600 dark:hover:text-rose-400 transition-colors whitespace-nowrap"
              >
                {term}
              </button>
            ))}
          </div>
        </div>
      ) : loading ? (
        <CatalogGridSkeleton count={Math.min(limit, 10)} />
      ) : error ? (
        <ErrorStatePanel
          error={error}
          onRetry={() => void loadCatalog()}
          onSignIn={() => navigate('auth')}
          onSecondaryAction={() => navigate('connection')}
          secondaryLabel="Check Connection"
        />
      ) : items.length === 0 ? (
        <EmptyStatePanel
          title="No matching manga found"
          description="Try broadening your search keywords or switching the selected genre filter."
          actionLabel="Clear Search"
          onAction={handleClearFilters}
        />
      ) : (
        <div
          className={`grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 ${
            density === 'compact' ? 'gap-4' : 'gap-6'
          }`}
        >
          {items.map((manga) => (
            <MangaCard
              key={manga.id}
              manga={manga}
              libraryEntry={getLibraryEntry(manga.id)}
              onOpen={(id) => navigate('manga-details', { mangaId: id })}
              compact={density === 'compact'}
            />
          ))}
        </div>
      )}

      {/* Pagination Bar */}
      {hasActiveQuery && !loading && !error && total > 0 && (
        <nav
          aria-label="Catalog pagination"
          className="flex items-center justify-between border-t border-neutral-200 dark:border-neutral-800/90 pt-5"
        >
          <p className="font-mono text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
            Page {currentPage} of {totalPages}
          </p>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={offset === 0}
              onClick={() => setOffset(Math.max(0, offset - limit))}
              className="inline-flex items-center gap-1 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#13161D] px-3 py-2 text-xs font-medium text-neutral-800 dark:text-neutral-100 hover:bg-neutral-50 dark:hover:bg-[#1B1F2A] disabled:opacity-40 transition-colors whitespace-nowrap"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Previous
            </button>

            <button
              type="button"
              disabled={offset + limit >= total}
              onClick={() => setOffset(offset + limit)}
              className="inline-flex items-center gap-1 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#13161D] px-3 py-2 text-xs font-medium text-neutral-800 dark:text-neutral-100 hover:bg-neutral-50 dark:hover:bg-[#1B1F2A] disabled:opacity-40 transition-colors whitespace-nowrap"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </nav>
      )}
    </div>
  );
};
