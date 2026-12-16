import React from 'react';
import { LibraryEntry, Manga } from '../types/models';
import { READING_STATUS_META } from '../utils/format';
import { MangaCover } from './MangaCover';

interface MangaCardProps {
  manga: Manga;
  libraryEntry?: LibraryEntry;
  onOpen: (mangaId: string) => void;
  compact?: boolean;
}

export const MangaCard: React.FC<MangaCardProps> = ({
  manga,
  libraryEntry,
  onOpen,
  compact = false,
}) => {
  const statusMeta = libraryEntry ? READING_STATUS_META[libraryEntry.status] : null;

  return (
    <button
      type="button"
      onClick={() => onOpen(manga.id)}
      className="group flex flex-col text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 rounded-lg transition-colors"
    >
      <div className="relative w-full">
        <MangaCover manga={manga} size={compact ? 'sm' : 'md'} />
      </div>

      <div className={compact ? 'mt-2.5 space-y-0.5' : 'mt-3 space-y-1'}>
        <h3 className="font-display text-sm font-semibold leading-snug text-neutral-900 dark:text-neutral-100 group-hover:text-rose-600 dark:group-hover:text-rose-400 transition-colors line-clamp-1">
          {manga.title}
        </h3>

        <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
          {manga.author}
        </p>

        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
          <span>{manga.genres[0] || manga.status}</span>
          {manga.total_chapters > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-[11px]">{manga.total_chapters} ch</span>
            </>
          )}
          {statusMeta && libraryEntry && (
            <>
              <span aria-hidden="true">·</span>
              <span className={`font-medium ${statusMeta.toneClass}`}>
                {statusMeta.shortLabel} ({libraryEntry.chapter})
              </span>
            </>
          )}
        </div>
      </div>
    </button>
  );
};
