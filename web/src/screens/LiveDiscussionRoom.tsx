import { useEffect, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';
import { apiClient, catalogService } from '../services';

type ChatMessage = {
  type: 'chat' | 'system';
  room: string;
  user?: string;
  text: string;
  ts?: string;
};

export function LiveDiscussionRoom({ room }: { room: string }) {
  const { apiBaseUrl, navigate } = useApp();
  const [title, setTitle] = useState(room === 'general' ? 'General' : room);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [status, setStatus] = useState<'connecting' | 'connected' | 'disconnected'>('connecting');
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const socket = useRef<WebSocket | null>(null);
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (room === 'general') return;
    let active = true;
    void catalogService.getMangaById(room).then((manga) => {
      if (active) setTitle(manga.title);
    }).catch(() => {});
    return () => { active = false; };
  }, [room]);

  useEffect(() => {
    if (apiBaseUrl) {
      setStatus('disconnected');
      setError('Clear Trusted Backend Origin in Settings to use the local chat proxy.');
      return;
    }
    const request = new AbortController();
    let connection: WebSocket | undefined;
    let timer: number | undefined;
    setStatus('connecting');
    setError('');
    void apiClient.request<{ ticket: string }>('/api/discussion/ticket', {
      method: 'POST', body: { room }, requiresAuth: true, signal: request.signal,
    }).then(({ ticket }) => {
      if (request.signal.aborted) return;
      const url = new URL('/api/discussion/ws', window.location.origin);
      url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
      url.searchParams.set('room', room);
      connection = new WebSocket(url, ['mangahub.chat', `mangahub.ticket.${ticket}`]);
      socket.current = connection;
      timer = window.setTimeout(() => connection?.close(), 8000);
      connection.onopen = () => {
        window.clearTimeout(timer);
        setStatus('connected');
      };
      connection.onclose = () => {
        window.clearTimeout(timer);
        if (request.signal.aborted) return;
        socket.current = null;
        setStatus('disconnected');
        setError('Chat disconnected. Reconnect to continue.');
      };
      connection.onmessage = ({ data }) => {
        if (request.signal.aborted || typeof data !== 'string') return;
        try {
          const message = JSON.parse(data);
          if (message.type === 'error' && typeof message.message === 'string') {
            setError(message.message);
          } else if (message.room === room && ['chat', 'system'].includes(message.type) && typeof message.text === 'string') {
            setMessages((previous) => [...previous.slice(-199), message]);
          }
        } catch {}
      };
    }).catch((err) => {
      if (request.signal.aborted) return;
      setStatus('disconnected');
      setError(err instanceof Error ? err.message : 'Unable to connect to chat.');
    });

    return () => {
      request.abort();
      window.clearTimeout(timer);
      connection?.close();
      socket.current = null;
    };
  }, [room, apiBaseUrl, attempt]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'nearest' });
  }, [messages]);

  function send() {
    const text = draft.trim();
    if (!text || socket.current?.readyState !== WebSocket.OPEN) return;
    setError('');
    socket.current.send(JSON.stringify({ type: 'chat', room, text }));
    setDraft('');
  }

  return (
    <section className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="font-display text-2xl font-bold">{title} Discussion</h1>
          <p role="status" className="text-sm text-neutral-500">WebSocket: {status}</p>
        </div>
        {room !== 'general' && (
          <button className="rounded-lg border px-3 py-2 text-sm" onClick={() => navigate('manga-details', { mangaId: room })}>Back to manga</button>
        )}
      </header>
      <div role="log" aria-label="Chat messages" className="h-[55vh] space-y-3 overflow-y-auto rounded-lg border border-neutral-700 p-4">
        {messages.length === 0 && <p className="text-sm text-neutral-500">No messages yet.</p>}
        {messages.map((message, index) => (
          <p key={`${message.ts ?? ''}:${index}`} className="break-words text-sm">
            {message.type === 'chat' ? <><strong>{message.user}: </strong>{message.text}</> : <span className="text-neutral-500">{message.text}</span>}
          </p>
        ))}
        <div ref={bottom} />
      </div>
      {error && <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">{error}</p>}
      <form className="flex gap-2" onSubmit={(event) => { event.preventDefault(); send(); }}>
        <input className="min-w-0 flex-1 rounded-lg border border-neutral-700 bg-transparent px-3 py-2" aria-label="Message" placeholder="Write a message" value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={500} />
        <button type="submit" className="rounded-lg bg-rose-700 px-4 py-2 text-white disabled:opacity-50" disabled={status !== 'connected' || !draft.trim()}>Send</button>
        {status === 'disconnected' && !apiBaseUrl && <button type="button" className="rounded-lg border px-3 py-2" onClick={() => setAttempt((value) => value + 1)}>Reconnect</button>}
      </form>
    </section>
  );
}
