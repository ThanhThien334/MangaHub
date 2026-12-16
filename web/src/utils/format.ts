import { ReadingStatus } from '../types/models';

export const READING_STATUS_META: Record<
  ReadingStatus,
  { label: string; shortLabel: string; toneClass: string }
> = {
  reading: {
    label: 'Reading',
    shortLabel: 'Reading',
    toneClass: 'text-rose-600 dark:text-rose-400',
  },
  plan_to_read: {
    label: 'Plan to Read',
    shortLabel: 'Plan to Read',
    toneClass: 'text-amber-600 dark:text-amber-400',
  },
  completed: {
    label: 'Completed',
    shortLabel: 'Completed',
    toneClass: 'text-emerald-600 dark:text-emerald-400',
  },
  dropped: {
    label: 'Dropped',
    shortLabel: 'Dropped',
    toneClass: 'text-neutral-500 dark:text-neutral-400',
  },
};

export const ALL_READING_STATUSES: ReadingStatus[] = [
  'reading',
  'plan_to_read',
  'completed',
  'dropped',
];

export function formatRelativeTime(isoString?: string): string {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';
  const diffMs = Date.now() - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) return `${diffDays}d ago`;
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatShortDate(isoString?: string): string {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatProgressPercent(current: number, total?: number): number {
  if (!total || total <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((current / total) * 100)));
}
