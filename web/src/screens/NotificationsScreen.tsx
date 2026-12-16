import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BellPlus, CheckCheck, ExternalLink } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { notificationService } from '../services';
import { NotificationItem } from '../types/models';
import { formatRelativeTime } from '../utils/format';
import {
  EmptyStatePanel,
  ListRowsSkeleton,
  SimulatedNoticeBanner,
} from '../components/StatePanels';

export const NotificationsScreen: React.FC = () => {
  const { navigate, getLibraryEntry, refreshUnreadCount, showToast } = useApp();

  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [filter, setFilter] = useState<'all' | 'unread' | 'library'>('all');

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    try {
      const list = await notificationService.listNotifications();
      setItems(list);
      await refreshUnreadCount();
    } finally {
      setLoading(false);
    }
  }, [refreshUnreadCount]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  const filtered = useMemo(() => {
    return items.filter((item) => {
      if (filter === 'unread') return !item.read;
      if (filter === 'library') return Boolean(getLibraryEntry(item.manga_id));
      return true;
    });
  }, [items, filter, getLibraryEntry]);

  const unreadCount = useMemo(() => items.filter((i) => !i.read).length, [items]);

  const handleMarkRead = async (id: string) => {
    const updated = await notificationService.markAsRead(id);
    setItems(updated);
    await refreshUnreadCount();
  };

  const handleMarkAllRead = async () => {
    const updated = await notificationService.markAllAsRead();
    setItems(updated);
    await refreshUnreadCount();
    showToast('All simulated chapter notifications marked as read.', 'success');
  };

  const handleSimulateRelease = async () => {
    const created = await notificationService.simulateChapterRelease();
    setItems((prev) => [created, ...prev]);
    await refreshUnreadCount();
    showToast(
      `Simulated chapter alert: ${created.manga_title} Ch. ${created.chapter_number}.`,
      'neutral'
    );
  };

  return (
    <div className="space-y-6">
      <section className="flex flex-col gap-4 border-b border-neutral-200 dark:border-neutral-800/90 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-neutral-950 dark:text-white">
            Chapter Notifications
          </h1>
          <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
            Track new chapter releases for followed manga series.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void handleSimulateRelease()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#13161D] px-3.5 py-2 text-xs font-medium text-neutral-800 dark:text-neutral-100 hover:bg-neutral-50 dark:hover:bg-[#1B1F2A] transition-colors whitespace-nowrap"
          >
            <BellPlus className="h-3.5 w-3.5" />
            Simulate Release
          </button>

          <button
            type="button"
            disabled={unreadCount === 0}
            onClick={() => void handleMarkAllRead()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-rose-500 disabled:opacity-40 transition-colors whitespace-nowrap"
          >
            <CheckCheck className="h-3.5 w-3.5" />
            Mark All Read
          </button>
        </div>
      </section>

      <SimulatedNoticeBanner
        title="Simulated Notification Feed (Browser-Safe Preview)"
        description="The Go backend broadcasts chapter releases over internal UDP sockets, which browsers cannot consume directly. All entries shown here are simulated locally via NotificationService until a backend REST/SSE/WebSocket notification bridge is finalized."
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5" role="tablist" aria-label="Notification filters">
          {(
            [
              { id: 'all', label: 'All Alerts', count: items.length },
              { id: 'unread', label: 'Unread', count: unreadCount },
              { id: 'library', label: 'In My Library', count: items.filter((i) => Boolean(getLibraryEntry(i.manga_id))).length },
            ] as const
          ).map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(tab.id)}
                className={`inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-950'
                    : 'border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#13161D] text-neutral-600 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white'
                }`}
              >
                <span>{tab.label}</span>
                <span className="font-mono text-[11px] opacity-75 tabular-nums">{tab.count}</span>
              </button>
            );
          })}
        </div>

        <span className="font-mono text-[11px] text-neutral-400 dark:text-neutral-500">
          Source: Simulated NotificationService
        </span>
      </div>

      {loading ? (
        <ListRowsSkeleton rows={5} />
      ) : filtered.length === 0 ? (
        <EmptyStatePanel
          title="No chapter notifications in this view"
          description="Use Simulate Release above to preview how incoming chapter alerts appear in the feed."
          actionLabel="Simulate Chapter Release"
          onAction={() => void handleSimulateRelease()}
        />
      ) : (
        <div className="divide-y divide-neutral-200 dark:divide-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#13161D]">
          {filtered.map((item) => {
            const libEntry = getLibraryEntry(item.manga_id);
            return (
              <div
                key={item.id}
                className={`flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between transition-colors ${
                  item.read ? 'opacity-75' : ''
                }`}
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        void handleMarkRead(item.id);
                        navigate('manga-details', { mangaId: item.manga_id });
                      }}
                      className="font-display text-sm font-semibold text-neutral-950 dark:text-white hover:text-rose-600 dark:hover:text-rose-400 transition-colors text-left"
                    >
                      {item.manga_title}
                    </button>
                    <span className="font-mono text-xs font-medium text-rose-600 dark:text-rose-400 tabular-nums">
                      Ch. {item.chapter_number}
                    </span>
                    <span className="text-xs text-neutral-500 dark:text-neutral-400">
                      — {item.chapter_title}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
                    <span>{formatRelativeTime(item.received_at)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{item.transport_label}</span>
                    <span aria-hidden="true">·</span>
                    <span className={item.read ? '' : 'font-medium text-neutral-900 dark:text-neutral-100'}>
                      {item.read ? 'Read' : 'Unread'}
                    </span>
                    {libEntry && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>Your progress: Ch. {libEntry.chapter}</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  {!item.read && (
                    <button
                      type="button"
                      onClick={() => void handleMarkRead(item.id)}
                      className="text-xs font-medium text-neutral-600 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white transition-colors whitespace-nowrap"
                    >
                      Mark read
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      void handleMarkRead(item.id);
                      navigate('manga-details', { mangaId: item.manga_id });
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-neutral-300 dark:border-neutral-700 px-3 py-1.5 text-xs font-medium text-neutral-800 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-[#1B1F2A] transition-colors whitespace-nowrap"
                  >
                    Open Series
                    <ExternalLink className="h-3 w-3" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
