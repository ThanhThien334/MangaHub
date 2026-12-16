import React from 'react';
import {
  AlertTriangle,
  BookOpen,
  CopyCheck,
  FileWarning,
  GitCompare,
  Info,
  Lock,
  RefreshCw,
  ServerOff,
  WifiOff,
} from 'lucide-react';
import { AppError } from '../types/models';

export const SimulatedNoticeBanner: React.FC<{
  title: string;
  description: string;
  action?: React.ReactNode;
}> = ({ title, description, action }) => (
  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-lg border border-amber-500/25 bg-amber-500/[0.06] dark:bg-amber-400/[0.06] px-4 py-3 text-sm">
    <div className="flex items-start gap-3">
      <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
      <div>
        <p className="font-medium text-neutral-900 dark:text-neutral-100">{title}</p>
        <p className="mt-0.5 text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
          {description}
        </p>
      </div>
    </div>
    {action && <div className="shrink-0">{action}</div>}
  </div>
);

export const EmptyStatePanel: React.FC<{
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}> = ({ title, description, actionLabel, onAction }) => (
  <div className="flex flex-col items-center justify-center rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#13161D] px-6 py-12 text-center">
    <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg border border-neutral-200 dark:border-neutral-800 text-neutral-500 dark:text-neutral-400">
      <BookOpen className="h-5 w-5" />
    </div>
    <h3 className="font-display text-base font-semibold text-neutral-900 dark:text-neutral-100">
      {title}
    </h3>
    <p className="mt-1.5 max-w-md text-sm text-neutral-500 dark:text-neutral-400">
      {description}
    </p>
    {actionLabel && onAction && (
      <button
        type="button"
        onClick={onAction}
        className="mt-5 inline-flex items-center justify-center rounded-lg bg-rose-600 px-4 py-2 text-xs font-medium text-white hover:bg-rose-500 transition-colors whitespace-nowrap"
      >
        {actionLabel}
      </button>
    )}
  </div>
);

export const ErrorStatePanel: React.FC<{
  error: AppError;
  onRetry?: () => void;
  onSignIn?: () => void;
  onSecondaryAction?: () => void;
  secondaryLabel?: string;
}> = ({ error, onRetry, onSignIn, onSecondaryAction, secondaryLabel }) => {
  const configMap = {
    UNAUTHORIZED: {
      icon: Lock,
      heading: 'Unauthorized Session',
      hint: 'Your Bearer JWT session is missing, expired, or rejected by the backend.',
    },
    INVALID_INPUT: {
      icon: FileWarning,
      heading: 'Invalid Input',
      hint: 'One or more submitted fields did not satisfy server validation rules.',
    },
    MANGA_NOT_FOUND: {
      icon: BookOpen,
      heading: 'Manga Not Found',
      hint: 'The requested catalog title or library record could not be located.',
    },
    DUPLICATE_LIBRARY_ENTRY: {
      icon: CopyCheck,
      heading: 'Already in Library',
      hint: 'This series already exists in your personal library. Update its status or progress instead.',
    },
    VERSION_CONFLICT: {
      icon: GitCompare,
      heading: 'Version Conflict Detected',
      hint: 'Reading progress was modified elsewhere. Refresh authoritative progress before confirming a retry.',
    },
    CATALOG_UNAVAILABLE: {
      icon: ServerOff,
      heading: 'Catalog Service Unavailable',
      hint: 'The Go REST gateway could not reach the upstream gRPC Catalog Service.',
    },
    CONNECTION_FAILURE: {
      icon: WifiOff,
      heading: 'Backend Connection Failure',
      hint: 'The browser could not reach the configured Go REST endpoint.',
    },
    REQUEST_ABORTED: {
      icon: RefreshCw,
      heading: 'Request Cancelled',
      hint: 'The request was superseded by a newer action or session change.',
    },
    UNKNOWN_ERROR: {
      icon: AlertTriangle,
      heading: 'Request Failed',
      hint: 'An unexpected error occurred while processing the request.',
    },
  };

  const meta = configMap[error.code] || configMap.UNKNOWN_ERROR;
  const Icon = meta.icon;

  return (
    <div
      role="alert"
      className="rounded-xl border border-rose-500/30 bg-rose-500/[0.05] dark:bg-rose-500/[0.07] p-5"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3.5">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-rose-500/30 text-rose-600 dark:text-rose-400">
            <Icon className="h-4 w-4" />
          </div>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                {meta.heading}
              </h3>
              {error.status && (
                <span className="font-mono text-xs text-rose-600 dark:text-rose-400 tabular-nums">
                  HTTP {error.status}
                </span>
              )}
              {error.backendCode && (
                <span className="font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
                  {error.backendCode}
                </span>
              )}
            </div>
            <p className="text-sm text-neutral-700 dark:text-neutral-300">{error.message}</p>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">{meta.hint}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {error.code === 'UNAUTHORIZED' && onSignIn && (
            <button
              type="button"
              onClick={onSignIn}
              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-rose-500 transition-colors whitespace-nowrap"
            >
              Sign In
            </button>
          )}
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#1B1F2A] px-3.5 py-2 text-xs font-medium text-neutral-800 dark:text-neutral-100 hover:bg-neutral-50 dark:hover:bg-[#232836] transition-colors whitespace-nowrap"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry
            </button>
          )}
          {onSecondaryAction && secondaryLabel && (
            <button
              type="button"
              onClick={onSecondaryAction}
              className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 px-3.5 py-2 text-xs font-medium text-neutral-700 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white transition-colors whitespace-nowrap"
            >
              {secondaryLabel}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export const CatalogGridSkeleton: React.FC<{ count?: number }> = ({ count = 8 }) => (
  <div className="grid grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
    {Array.from({ length: count }).map((_, index) => (
      <div key={index} className="animate-pulse space-y-2.5">
        <div className="aspect-[3/4] w-full rounded-lg bg-neutral-200 dark:bg-neutral-800/80" />
        <div className="h-3.5 w-3/4 rounded bg-neutral-200 dark:bg-neutral-800/80" />
        <div className="h-3 w-1/2 rounded bg-neutral-200 dark:bg-neutral-800/70" />
      </div>
    ))}
  </div>
);

export const ListRowsSkeleton: React.FC<{ rows?: number }> = ({ rows = 5 }) => (
  <div className="divide-y divide-neutral-200 dark:divide-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#13161D]">
    {Array.from({ length: rows }).map((_, index) => (
      <div key={index} className="flex items-center gap-4 px-4 py-3.5 animate-pulse">
        <div className="h-12 w-9 shrink-0 rounded bg-neutral-200 dark:bg-neutral-800" />
        <div className="flex-1 space-y-2">
          <div className="h-3.5 w-48 rounded bg-neutral-200 dark:bg-neutral-800" />
          <div className="h-3 w-32 rounded bg-neutral-200 dark:bg-neutral-800/70" />
        </div>
        <div className="h-8 w-24 rounded bg-neutral-200 dark:bg-neutral-800" />
      </div>
    ))}
  </div>
);
