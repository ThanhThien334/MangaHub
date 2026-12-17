import React, { useCallback, useEffect, useState } from 'react';
import { Eye, EyeOff, Hash, Send } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { LiveDiscussionRoom } from './LiveDiscussionRoom';
import { discussionService } from '../services';
import { AppError, DiscussionMessage, DiscussionRoom } from '../types/models';
import { formatRelativeTime } from '../utils/format';
import {
  EmptyStatePanel,
  ErrorStatePanel,
  SimulatedNoticeBanner,
} from '../components/StatePanels';

const MockDiscussionScreen: React.FC = () => {
  const { selectedRoomId, user, navigate, showToast } = useApp();

  const [rooms, setRooms] = useState<DiscussionRoom[]>([]);
  const [activeRoomId, setActiveRoomId] = useState<string>(selectedRoomId || 'room-general');
  const [messages, setMessages] = useState<DiscussionMessage[]>([]);
  const [loadingRooms, setLoadingRooms] = useState<boolean>(true);
  const [loadingMessages, setLoadingMessages] = useState<boolean>(true);

  const [draft, setDraft] = useState('');
  const [chapterRef, setChapterRef] = useState('');
  const [markSpoiler, setMarkSpoiler] = useState(false);
  const [revealedSpoilers, setRevealedSpoilers] = useState<Record<string, boolean>>({});
  const [sendError, setSendError] = useState<AppError | null>(null);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    let mounted = true;
    async function fetchRooms() {
      setLoadingRooms(true);
      const list = await discussionService.listRooms();
      if (!mounted) return;
      setRooms(list);
      if (selectedRoomId && list.some((r) => r.id === selectedRoomId)) {
        setActiveRoomId(selectedRoomId);
      } else if (list.length > 0 && !list.some((r) => r.id === activeRoomId)) {
        setActiveRoomId(list[0].id);
      }
      setLoadingRooms(false);
    }
    void fetchRooms();
    return () => {
      mounted = false;
    };
  }, [selectedRoomId]);

  const loadMessages = useCallback(async (roomId: string) => {
    setLoadingMessages(true);
    const list = await discussionService.listMessages(roomId);
    setMessages(list);
    setLoadingMessages(false);
  }, []);

  useEffect(() => {
    if (activeRoomId) {
      void loadMessages(activeRoomId);
    }
  }, [activeRoomId, loadMessages]);

  const activeRoom = rooms.find((r) => r.id === activeRoomId) || null;

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    setSendError(null);
    if (!draft.trim()) {
      setSendError(
        new AppError({
          code: 'INVALID_INPUT',
          status: 400,
          message: 'Enter a message before posting to the discussion room.',
        })
      );
      return;
    }

    setSending(true);
    try {
      const parsedChapter = chapterRef.trim() ? Number(chapterRef) : undefined;
      const created = await discussionService.sendMessage(activeRoomId, draft, user, {
        isSpoiler: markSpoiler,
        chapterRef: Number.isFinite(parsedChapter) ? parsedChapter : undefined,
      });
      setMessages((prev) => [...prev, created]);
      setDraft('');
      setChapterRef('');
      setMarkSpoiler(false);
      showToast('Posted simulated message locally.', 'neutral');
    } catch (err) {
      setSendError(
        err instanceof AppError
          ? err
          : new AppError({ code: 'UNKNOWN_ERROR', message: 'Unable to send message.' })
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="border-b border-neutral-200 dark:border-neutral-800/90 pb-5">
        <h1 className="font-display text-2xl font-bold tracking-tight text-neutral-950 dark:text-white">
          Discussion Rooms
        </h1>
        <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
          Series-specific reader discussions with optional chapter tags and spoiler folding.
        </p>
      </section>

      <SimulatedNoticeBanner
        title="Simulated Discussion Adapter (WebSocket Contract Deferred)"
        description="Rooms, reader counts, and messages are simulated locally via DiscussionService. Live WebSocket message framing will be connected once the Go backend WebSocket contract is published."
      />

      {loadingRooms ? (
        <div className="h-96 animate-pulse rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#13161D]" />
      ) : rooms.length === 0 ? (
        <EmptyStatePanel
          title="No discussion rooms available"
          description="Simulated discussion rooms are currently empty."
        />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
          {/* Room Directory */}
          <aside className="lg:col-span-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#13161D] overflow-hidden">
            <div className="border-b border-neutral-200 dark:border-neutral-800 px-4 py-3 flex items-center justify-between">
              <h2 className="font-display text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                Rooms ({rooms.length})
              </h2>
              <span className="font-mono text-[11px] text-neutral-400 dark:text-neutral-500">
                Simulated
              </span>
            </div>

            <div className="divide-y divide-neutral-200 dark:divide-neutral-800">
              {rooms.map((room) => {
                const active = room.id === activeRoomId;
                return (
                  <button
                    key={room.id}
                    type="button"
                    onClick={() => setActiveRoomId(room.id)}
                    className={`flex w-full flex-col gap-1 px-4 py-3.5 text-left transition-colors ${
                      active
                        ? 'bg-neutral-100 dark:bg-white/[0.06]'
                        : 'hover:bg-neutral-50 dark:hover:bg-white/[0.02]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 font-display text-sm font-semibold text-neutral-950 dark:text-white truncate">
                        <Hash className="h-3.5 w-3.5 shrink-0 text-neutral-400" />
                        <span className="truncate">{room.name}</span>
                      </span>
                      <span className="font-mono text-[11px] text-neutral-500 dark:text-neutral-400 tabular-nums shrink-0">
                        {room.active_readers} sim
                      </span>
                    </div>
                    <p className="line-clamp-1 text-xs text-neutral-500 dark:text-neutral-400">
                      {room.topic}
                    </p>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Active Room Thread */}
          <section className="lg:col-span-8 flex flex-col rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#13161D] overflow-hidden">
            {activeRoom && (
              <div className="border-b border-neutral-200 dark:border-neutral-800 px-5 py-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <h2 className="font-display text-base font-semibold text-neutral-950 dark:text-white truncate">
                    {activeRoom.name}
                  </h2>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    {activeRoom.topic}
                  </p>
                </div>

                <div className="flex items-center gap-3 shrink-0 text-xs text-neutral-500 dark:text-neutral-400">
                  <span className="font-mono text-[11px] tabular-nums">
                    {activeRoom.active_readers} readers (sim)
                  </span>
                  {activeRoom.manga_id && (
                    <button
                      type="button"
                      onClick={() => navigate('manga-details', { mangaId: activeRoom.manga_id })}
                      className="font-medium text-rose-600 dark:text-rose-400 hover:underline whitespace-nowrap"
                    >
                      Series Details
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Message Feed */}
            <div className="min-h-[320px] max-h-[460px] overflow-y-auto divide-y divide-neutral-100 dark:divide-neutral-800/70 px-5 py-2">
              {loadingMessages ? (
                <div className="py-12 text-center text-xs text-neutral-500 dark:text-neutral-400">
                  Loading simulated discussion thread…
                </div>
              ) : messages.length === 0 ? (
                <div className="py-12 text-center text-sm text-neutral-500 dark:text-neutral-400">
                  No messages in this room yet. Start the discussion below.
                </div>
              ) : (
                messages.map((msg) => {
                  const isHiddenSpoiler = Boolean(msg.is_spoiler && !revealedSpoilers[msg.id]);
                  return (
                    <article key={msg.id} className="py-3.5 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                        <span className="font-semibold text-neutral-900 dark:text-neutral-100">
                          {msg.author_name}
                        </span>
                        {msg.chapter_ref !== undefined && (
                          <>
                            <span className="text-neutral-300 dark:text-neutral-700" aria-hidden="true">
                              ·
                            </span>
                            <span className="font-mono text-[11px] text-rose-600 dark:text-rose-400 tabular-nums">
                              Ch. {msg.chapter_ref}
                            </span>
                          </>
                        )}
                        <span className="text-neutral-300 dark:text-neutral-700" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-neutral-500 dark:text-neutral-400 tabular-nums">
                          {formatRelativeTime(msg.created_at)}
                        </span>
                        <span className="text-neutral-300 dark:text-neutral-700" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-[11px] text-neutral-400 dark:text-neutral-500">
                          Simulated
                        </span>
                      </div>

                      {isHiddenSpoiler ? (
                        <div className="flex items-center justify-between gap-3 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0B0D11] px-3.5 py-2.5 text-xs text-neutral-500 dark:text-neutral-400">
                          <span>Spoiler hidden for this chapter discussion.</span>
                          <button
                            type="button"
                            onClick={() =>
                              setRevealedSpoilers((prev) => ({ ...prev, [msg.id]: true }))
                            }
                            className="inline-flex items-center gap-1 font-medium text-neutral-800 dark:text-neutral-200 hover:text-rose-600 dark:hover:text-rose-400 whitespace-nowrap"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Reveal
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-start justify-between gap-3">
                          <p className="text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
                            {msg.content}
                          </p>
                          {msg.is_spoiler && (
                            <button
                              type="button"
                              onClick={() =>
                                setRevealedSpoilers((prev) => ({ ...prev, [msg.id]: false }))
                              }
                              aria-label="Hide spoiler"
                              className="text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 shrink-0"
                            >
                              <EyeOff className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </article>
                  );
                })
              )}
            </div>

            {/* Composer */}
            <form
              onSubmit={handleSend}
              className="border-t border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-[#0F1218] p-4 space-y-3"
            >
              {sendError && <ErrorStatePanel error={sendError} />}

              <div className="flex flex-col gap-2.5 sm:flex-row">
                <input
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder={`Post a simulated message in #${activeRoom?.name || 'room'}...`}
                  aria-label="Discussion message"
                  className="flex-1 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#0B0D11] px-3.5 py-2.5 text-sm text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 focus:border-rose-500 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
                />
                <button
                  type="submit"
                  disabled={sending}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2.5 text-xs font-medium text-white hover:bg-rose-500 disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  <Send className="h-3.5 w-3.5" />
                  Post Message
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-neutral-600 dark:text-neutral-400">
                <div className="flex flex-wrap items-center gap-4">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={markSpoiler}
                      onChange={(e) => setMarkSpoiler(e.target.checked)}
                      className="rounded border-neutral-400 text-rose-600 focus:ring-rose-500"
                    />
                    <span>Fold as spoiler</span>
                  </label>

                  <label className="inline-flex items-center gap-2">
                    <span>Chapter ref</span>
                    <input
                      type="number"
                      min={1}
                      value={chapterRef}
                      onChange={(e) => setChapterRef(e.target.value)}
                      placeholder="Optional"
                      className="w-20 rounded-md border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#0B0D11] px-2 py-1 font-mono text-xs text-neutral-900 dark:text-neutral-100 tabular-nums focus:border-rose-500 focus:outline-none"
                    />
                  </label>
                </div>

                <span className="text-[11px] text-neutral-400 dark:text-neutral-500">
                  Posting as {user?.username || 'guest'} (local simulation)
                </span>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
};

export function DiscussionScreen() {
  const { dataMode, selectedRoomId, sessionEpoch } = useApp();
  if (dataMode === 'mock') return <MockDiscussionScreen />;
  const room = !selectedRoomId || selectedRoomId === 'room-general' ? 'general' : selectedRoomId;
  return <LiveDiscussionRoom key={`${sessionEpoch}:${room}`} room={room} />;
}