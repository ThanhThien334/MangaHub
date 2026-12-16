import React, { useEffect, useState } from 'react';
import { CoverArtworkFallback } from '../types/models';

interface CoverSubject {
  title?: string;
  author?: string;
  cover_url?: string;
  cover_fallback?: CoverArtworkFallback;
}

interface MangaCoverProps {
  manga?: CoverSubject;
  title?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

const DEFAULT_FALLBACK: CoverArtworkFallback = {
  palette: ['#1E222B', '#111319'],
  accent: '#E11D48',
  pattern: 'grid',
  issueLabel: 'ARCHIVE',
  kanjiMark: '漫画',
};

function EditorialPattern({
  pattern,
  accent,
}: {
  pattern: CoverArtworkFallback['pattern'];
  accent: string;
}) {
  switch (pattern) {
    case 'grid':
      return (
        <svg className="absolute inset-0 h-full w-full opacity-25" viewBox="0 0 180 240" fill="none" aria-hidden="true">
          <path d="M0 48H180M0 96H180M0 144H180M0 192H180M45 0V240M90 0V240M135 0V240" stroke="currentColor" strokeWidth="0.75" />
          <rect x="45" y="48" width="45" height="48" fill={accent} fillOpacity="0.32" />
          <rect x="90" y="144" width="45" height="48" stroke={accent} strokeWidth="1.2" />
        </svg>
      );
    case 'lines':
      return (
        <svg className="absolute inset-0 h-full w-full opacity-30" viewBox="0 0 180 240" fill="none" aria-hidden="true">
          <path d="M-20 180L200 60M-20 205L200 85M-20 230L200 110M-20 155L200 35" stroke="currentColor" strokeWidth="0.9" />
          <path d="M18 24H162" stroke={accent} strokeWidth="2.5" />
        </svg>
      );
    case 'arcs':
      return (
        <svg className="absolute inset-0 h-full w-full opacity-30" viewBox="0 0 180 240" fill="none" aria-hidden="true">
          <circle cx="135" cy="84" r="56" stroke="currentColor" strokeWidth="0.9" />
          <circle cx="135" cy="84" r="36" stroke={accent} strokeWidth="1.5" />
          <circle cx="135" cy="84" r="14" fill={accent} fillOpacity="0.35" />
        </svg>
      );
    case 'blocks':
      return (
        <svg className="absolute inset-0 h-full w-full opacity-30" viewBox="0 0 180 240" fill="none" aria-hidden="true">
          <rect x="20" y="28" width="60" height="84" stroke="currentColor" strokeWidth="1" />
          <rect x="88" y="64" width="72" height="96" fill={accent} fillOpacity="0.22" />
          <rect x="20" y="122" width="60" height="48" stroke={accent} strokeWidth="1.2" />
        </svg>
      );
    case 'radial':
      return (
        <svg className="absolute inset-0 h-full w-full opacity-25" viewBox="0 0 180 240" fill="none" aria-hidden="true">
          <circle cx="90" cy="108" r="24" stroke={accent} strokeWidth="1.4" />
          <circle cx="90" cy="108" r="46" stroke="currentColor" strokeWidth="0.8" />
          <circle cx="90" cy="108" r="68" stroke="currentColor" strokeWidth="0.8" strokeDasharray="3 4" />
        </svg>
      );
    case 'steps':
    default:
      return (
        <svg className="absolute inset-0 h-full w-full opacity-30" viewBox="0 0 180 240" fill="none" aria-hidden="true">
          <path d="M18 168H62V132H106V96H162" stroke={accent} strokeWidth="2" />
          <path d="M18 188H82V152H126V116H162" stroke="currentColor" strokeWidth="0.9" />
        </svg>
      );
  }
}

export const MangaCover: React.FC<MangaCoverProps> = ({
  manga,
  title,
  size = 'md',
  className = '',
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [manga?.cover_url]);

  const displayTitle = manga?.title || title || 'Untitled Series';
  const fallback = manga?.cover_fallback || DEFAULT_FALLBACK;
  const showImage = Boolean(manga?.cover_url) && !imgFailed;

  const isCompact = size === 'xs' || size === 'sm';

  return (
    <div
      className={`relative aspect-[3/4] w-full overflow-hidden rounded-lg border border-neutral-200/90 dark:border-neutral-800 bg-[#151821] select-none ${className}`}
    >
      {showImage ? (
        <img
          src={manga!.cover_url}
          alt={`${displayTitle} manga cover illustration`}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover transition-transform duration-200 ease-out group-hover:scale-[1.03]"
        />
      ) : (
        <div
          className="relative flex h-full w-full flex-col justify-between p-3 text-neutral-100"
          style={{
            background: `linear-gradient(155deg, ${fallback.palette[0]} 0%, ${fallback.palette[1]} 100%)`,
          }}
        >
          <EditorialPattern pattern={fallback.pattern} accent={fallback.accent} />

          <div className="relative z-10 flex items-start justify-between gap-2">
            {!isCompact && (
              <span className="font-mono text-[10px] tracking-wider text-neutral-300/80">
                {fallback.issueLabel}
              </span>
            )}
            <span
              className={`ml-auto font-display font-semibold tracking-widest opacity-85 ${
                isCompact ? 'text-xs' : 'text-sm'
              }`}
              style={{ color: fallback.accent }}
            >
              {fallback.kanjiMark}
            </span>
          </div>

          <div className="relative z-10 mt-auto">
            {!isCompact && (
              <div
                className="mb-2 h-0.5 w-6"
                style={{ backgroundColor: fallback.accent }}
              />
            )}
            <p
              className={`font-display font-semibold leading-tight text-white line-clamp-3 ${
                size === 'xs'
                  ? 'text-[10px]'
                  : size === 'sm'
                    ? 'text-xs'
                    : 'text-sm'
              }`}
            >
              {displayTitle}
            </p>
            {!isCompact && manga?.author && (
              <p className="mt-1 truncate text-[11px] text-neutral-400">
                {manga.author}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
