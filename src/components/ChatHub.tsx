import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCheck,
  Loader2,
  MessageSquare,
  Search,
  Send,
  Shield,
} from 'lucide-react';
import { auth, authFetch } from '../lib/firebase';
import { formatRelativeDate } from '../lib/constants';
import type { ChatMessage, ChatThreadSummary, UserProfile } from '../lib/types';

interface ChatHubProps {
  profile: UserProfile;
  onUnreadChange: (count: number) => void;
}

const CLIENT_QUICK_STARTERS = [
  'Need help with my Orange Money payment',
  'Can you guide me on a video prompt?',
  'Question about plans or credits',
];

const ADMIN_QUICK_REPLIES = [
  'Payment received — upgrading your plan now!',
  'Tell me your video idea and I will guide you step by step.',
  'Try adding camera movement, lighting, and mood to your prompt.',
];

function appendUniqueMessage(list: ChatMessage[], incoming: ChatMessage): ChatMessage[] {
  if (list.some((m) => m.id === incoming.id)) return list;
  return [...list, incoming].sort((a, b) => {
    const dt = Date.parse(a.createdAt) - Date.parse(b.createdAt);
    return dt !== 0 ? dt : a.id - b.id;
  });
}

function formatMessageTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export function ChatHub({ profile, onUnreadChange }: ChatHubProps) {
  const isAdmin = profile.role === 'admin';
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [threads, setThreads] = useState<ChatThreadSummary[]>([]);
  const [selectedClientId, setSelectedClientId] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadingThread, setLoadingThread] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [adminOnline, setAdminOnline] = useState(false);
  const [wsConnected, setWsConnected] = useState(false);

  const selectedClientIdRef = useRef<number | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    selectedClientIdRef.current = selectedClientId;
  }, [selectedClientId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, selectedClientId]);

  async function loadClientMessages() {
    setLoading(true);
    setError('');
    try {
      const res = await authFetch('/api/chat/messages');
      const data = (await res.json()) as {
        messages?: ChatMessage[];
        adminOnline?: boolean;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || 'Could not load chat messages.');
        return;
      }
      setMessages(data.messages ?? []);
      setAdminOnline(Boolean(data.adminOnline));
      onUnreadChange(0);
    } catch {
      setError('Unable to reach the chat server.');
    } finally {
      setLoading(false);
    }
  }

  async function loadAdminThreads(autoSelectFirst = false) {
    try {
      const res = await authFetch('/api/admin/chat/threads');
      const data = (await res.json()) as {
        threads?: ChatThreadSummary[];
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || 'Could not load client chats.');
        return;
      }
      const list = data.threads ?? [];
      setThreads(list);
      const totalUnread = list.reduce((sum, t) => sum + t.unreadCount, 0);
      onUnreadChange(totalUnread);
      if (autoSelectFirst && !selectedClientIdRef.current && list.length > 0) {
        setSelectedClientId(list[0].userId);
      }
    } catch {
      setError('Unable to load client conversations.');
    } finally {
      setLoading(false);
    }
  }

  async function loadThreadMessages(clientId: number) {
    setLoadingThread(true);
    setError('');
    try {
      const res = await authFetch(`/api/admin/chat/threads/${clientId}/messages`);
      const data = (await res.json()) as {
        messages?: ChatMessage[];
        online?: boolean;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || 'Could not load messages.');
        return;
      }
      setMessages(data.messages ?? []);
      setThreads((prev) => {
        const next = prev.map((t) =>
          t.userId === clientId
            ? { ...t, unreadCount: 0, online: data.online ?? t.online }
            : t,
        );
        onUnreadChange(next.reduce((sum, t) => sum + t.unreadCount, 0));
        return next;
      });
    } catch {
      setError('Unable to load conversation.');
    } finally {
      setLoadingThread(false);
    }
  }

  // Initial load
  useEffect(() => {
    if (isAdmin) {
      void loadAdminThreads(false);
    } else {
      void loadClientMessages();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin]);

  // Load selected client thread messages when admin switches thread
  useEffect(() => {
    if (isAdmin && selectedClientId) {
      void loadThreadMessages(selectedClientId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, selectedClientId]);

  // Real-time WebSocket connection with auto-reconnect and token auth frame
  useEffect(() => {
    let active = true;
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let pingTimer: number | null = null;
    let attempt = 0;

    async function connect() {
      if (!active) return;
      await auth.authStateReady();
      const user = auth.currentUser;
      if (!user || !active) return;

      let token = '';
      try {
        token = await user.getIdToken();
      } catch {
        return;
      }
      if (!active) return;

      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      ws = new WebSocket(`${proto}//${window.location.host}/ws/chat`);

      ws.onopen = () => {
        attempt = 0;
        ws?.send(JSON.stringify({ type: 'auth', token }));
      };

      ws.onmessage = (event) => {
        let payload: Record<string, unknown>;
        try {
          payload = JSON.parse(String(event.data)) as Record<string, unknown>;
        } catch {
          return;
        }

        if (payload['type'] === 'chat:ready') {
          setWsConnected(true);
          if (typeof payload['adminOnline'] === 'boolean') {
            setAdminOnline(payload['adminOnline']);
          }
          if (Array.isArray(payload['onlineClientIds'])) {
            const onlineSet = new Set(payload['onlineClientIds'] as number[]);
            setThreads((prev) =>
              prev.map((t) => ({ ...t, online: onlineSet.has(t.userId) })),
            );
          }
          if (pingTimer) window.clearInterval(pingTimer);
          pingTimer = window.setInterval(() => {
            if (ws?.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: 'ping' }));
            }
          }, 25_000);
          // Re-sync after reconnect to close any missed-message gap
          if (isAdmin) {
            void loadAdminThreads(false);
            if (selectedClientIdRef.current) {
              void loadThreadMessages(selectedClientIdRef.current);
            }
          } else {
            void loadClientMessages();
          }
          return;
        }

        if (payload['type'] === 'chat:presence') {
          if (typeof payload['adminOnline'] === 'boolean') {
            setAdminOnline(payload['adminOnline']);
          }
          if (Array.isArray(payload['onlineClientIds'])) {
            const onlineSet = new Set(payload['onlineClientIds'] as number[]);
            setThreads((prev) =>
              prev.map((t) => ({ ...t, online: onlineSet.has(t.userId) })),
            );
          }
          return;
        }

        if (payload['type'] === 'chat:read') {
          const clientUserId = Number(payload['clientUserId']);
          const readerRole = payload['readerRole'];
          if (isAdmin && readerRole === 'user' && selectedClientIdRef.current === clientUserId) {
            setMessages((prev) =>
              prev.map((m) =>
                m.senderRole === 'admin' ? { ...m, isReadByUser: true } : m,
              ),
            );
          } else if (!isAdmin && readerRole === 'admin') {
            setMessages((prev) =>
              prev.map((m) =>
                m.senderRole === 'user' ? { ...m, isReadByAdmin: true } : m,
              ),
            );
          }
          return;
        }

        if (payload['type'] === 'chat:message' && payload['message']) {
          const incoming = payload['message'] as ChatMessage;

          if (isAdmin) {
            const viewingThread = selectedClientIdRef.current === incoming.clientUserId;
            if (viewingThread) {
              setMessages((prev) => appendUniqueMessage(prev, incoming));
              if (incoming.senderRole === 'user') {
                void authFetch(
                  `/api/admin/chat/threads/${incoming.clientUserId}/messages`,
                );
              }
            }
            setThreads((prev) => {
              const exists = prev.some((t) => t.userId === incoming.clientUserId);
              if (!exists) {
                void loadAdminThreads(false);
                return prev;
              }
              const updated = prev
                .map((t) => {
                  if (t.userId !== incoming.clientUserId) return t;
                  const incUnread =
                    incoming.senderRole === 'user' && !viewingThread ? 1 : 0;
                  return {
                    ...t,
                    lastMessage: incoming,
                    unreadCount: viewingThread ? 0 : t.unreadCount + incUnread,
                  };
                })
                .sort((a, b) => {
                  if (b.unreadCount !== a.unreadCount) return b.unreadCount - a.unreadCount;
                  const aTime = a.lastMessage ? Date.parse(a.lastMessage.createdAt) : 0;
                  const bTime = b.lastMessage ? Date.parse(b.lastMessage.createdAt) : 0;
                  return bTime - aTime;
                });
              onUnreadChange(updated.reduce((sum, t) => sum + t.unreadCount, 0));
              return updated;
            });
          } else if (incoming.clientUserId === profile.id) {
            setMessages((prev) => appendUniqueMessage(prev, incoming));
            if (incoming.senderRole === 'admin') {
              void authFetch('/api/chat/messages');
              onUnreadChange(0);
            }
          }
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (pingTimer) {
          window.clearInterval(pingTimer);
          pingTimer = null;
        }
        if (!active) return;
        const delay = Math.min(10_000, 1000 * 2 ** Math.min(attempt, 4));
        attempt += 1;
        reconnectTimer = window.setTimeout(() => void connect(), delay);
      };
    }

    void connect();

    return () => {
      active = false;
      if (pingTimer) window.clearInterval(pingTimer);
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      ws?.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, profile.id]);

  async function sendMessage(textOverride?: string) {
    const body = (textOverride ?? draft).trim();
    if (!body || sending) return;
    if (isAdmin && !selectedClientId) return;

    setSending(true);
    setError('');
    try {
      const endpoint = isAdmin
        ? `/api/admin/chat/threads/${selectedClientId}/messages`
        : '/api/chat/messages';
      const res = await authFetch(endpoint, {
        method: 'POST',
        body: JSON.stringify({ body }),
      });
      const data = (await res.json()) as { message?: ChatMessage; error?: string };
      if (!res.ok || !data.message) {
        setError(data.error || 'Could not send message.');
        return;
      }
      setMessages((prev) => appendUniqueMessage(prev, data.message!));
      if (isAdmin) {
        setThreads((prev) =>
          prev.map((t) =>
            t.userId === selectedClientId ? { ...t, lastMessage: data.message! } : t,
          ),
        );
      }
      if (!textOverride) setDraft('');
    } catch {
      setError('Unable to send message. Please try again.');
    } finally {
      setSending(false);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendMessage();
    }
  }

  const filteredThreads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return threads;
    return threads.filter(
      (t) =>
        t.displayName.toLowerCase().includes(q) ||
        t.email.toLowerCase().includes(q) ||
        (t.lastMessage?.body.toLowerCase().includes(q) ?? false),
    );
  }, [threads, searchQuery]);

  const selectedThread = useMemo(
    () => threads.find((t) => t.userId === selectedClientId) ?? null,
    [threads, selectedClientId],
  );

  // -----------------------------
  // Client 1-on-1 Chat View
  // -----------------------------
  if (!isAdmin) {
    return (
      <div className="max-w-4xl mx-auto flex flex-col h-[calc(100vh-8.5rem)] min-h-[500px] rounded-2xl border border-[#1E212B] bg-[#0B0D12] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#1E212B] bg-[#0E1016] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-10 w-10 rounded-full bg-indigo-500/20 border border-indigo-500/30 flex items-center justify-center shrink-0">
              <Shield className="h-5 w-5 text-indigo-300" />
            </div>
            <div className="min-w-0">
              <p className="font-display text-sm sm:text-base font-semibold text-white truncate">
                SMK AI Studio Owner
              </p>
              <p className="text-xs flex items-center gap-1.5 text-slate-400">
                <span
                  className={`h-2 w-2 rounded-full ${
                    adminOnline ? 'bg-emerald-400' : 'bg-slate-500'
                  }`}
                />
                <span>
                  {adminOnline ? 'Online now' : 'Away — reply will arrive here'}
                </span>
              </p>
            </div>
          </div>
          {!wsConnected && (
            <span className="text-[11px] text-amber-300">Reconnecting…</span>
          )}
        </div>

        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-3">
          {loading ? (
            <div className="h-full flex items-center justify-center text-sm text-slate-400 gap-2">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Loading conversation…</span>
            </div>
          ) : messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-4">
              <div className="h-12 w-12 rounded-full bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center mb-3">
                <MessageSquare className="h-6 w-6 text-indigo-300" />
              </div>
              <p className="font-display text-base font-semibold text-white">
                Start a conversation
              </p>
              <p className="mt-1 text-xs text-slate-400 max-w-sm">
                Message the studio owner directly for help with prompts, video direction, credits, or Orange Money payments.
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                {CLIENT_QUICK_STARTERS.map((starter) => (
                  <button
                    key={starter}
                    type="button"
                    onClick={() => void sendMessage(starter)}
                    className="px-3 py-2 rounded-lg border border-[#232736] bg-[#11141D] hover:border-indigo-500/50 text-xs text-slate-200 transition-colors cursor-pointer"
                  >
                    {starter}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((m) => {
              const mine = m.senderRole === 'user';
              return (
                <div
                  key={m.id}
                  className={`flex ${mine ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[82%] sm:max-w-[70%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap break-words ${
                      mine
                        ? 'bg-indigo-600 text-white rounded-br-sm'
                        : 'bg-[#151925] border border-[#232736] text-slate-100 rounded-bl-sm'
                    }`}
                  >
                    <p>{m.body}</p>
                    <div
                      className={`mt-1 flex items-center gap-1 text-[10px] ${
                        mine ? 'justify-end text-indigo-200/80' : 'text-slate-400'
                      }`}
                    >
                      <span>{formatMessageTime(m.createdAt)}</span>
                      {mine &&
                        (m.isReadByAdmin ? (
                          <CheckCheck className="h-3 w-3" />
                        ) : (
                          <Check className="h-3 w-3" />
                        ))}
                    </div>
                  </div>
                </div>
              );
            })
          )}
          <div ref={endRef} />
        </div>

        {error && (
          <div className="px-5 py-2 text-xs text-rose-300 bg-rose-500/10 border-t border-rose-500/20">
            {error}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage();
          }}
          className="p-3 sm:p-4 border-t border-[#1E212B] bg-[#0E1016] flex items-end gap-2.5"
        >
          <textarea
            rows={1}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Write a message to the studio owner…"
            maxLength={2000}
            className="flex-1 max-h-32 min-h-[42px] resize-none rounded-xl bg-[#07080B] border border-[#232736] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-indigo-500/60"
          />
          <button
            type="submit"
            disabled={sending || !draft.trim()}
            className="accent-btn h-[42px] px-4 rounded-xl text-xs font-medium text-white inline-flex items-center gap-1.5 shrink-0 disabled:opacity-50 cursor-pointer"
          >
            {sending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
            <span className="hidden sm:inline">Send</span>
          </button>
        </form>
      </div>
    );
  }

  // -----------------------------
  // Admin Client Chat Inbox View
  // -----------------------------
  return (
    <div className="flex flex-col h-[calc(100vh-8.5rem)] min-h-[540px] rounded-2xl border border-[#1E212B] bg-[#0B0D12] overflow-hidden">
      <div className="flex-1 flex min-h-0">
        {/* Left Thread List */}
        <aside
          className={`w-full md:w-80 lg:w-96 border-r border-[#1E212B] bg-[#0E1016] flex flex-col min-h-0 ${
            selectedClientId ? 'hidden md:flex' : 'flex'
          }`}
        >
          <div className="p-4 border-b border-[#1E212B] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h1 className="font-display text-lg font-semibold text-white">Client Chat</h1>
                <p className="text-[11px] text-slate-400">
                  {threads.length} {threads.length === 1 ? 'client' : 'clients'} registered
                </p>
              </div>
              <span
                className={`text-[11px] flex items-center gap-1.5 ${
                  wsConnected ? 'text-emerald-300' : 'text-amber-300'
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    wsConnected ? 'bg-emerald-400' : 'bg-amber-400'
                  }`}
                />
                {wsConnected ? 'Live' : 'Syncing'}
              </span>
            </div>
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search clients or messages…"
                className="w-full h-9 pl-8 pr-3 rounded-lg bg-[#07080B] border border-[#232736] text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-indigo-500/60"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-[#171A24]">
            {loading ? (
              <div className="p-8 flex items-center justify-center text-xs text-slate-400 gap-2">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Loading clients…</span>
              </div>
            ) : filteredThreads.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No clients match your search yet.
              </div>
            ) : (
              filteredThreads.map((t) => {
                const active = t.userId === selectedClientId;
                return (
                  <button
                    key={t.userId}
                    type="button"
                    onClick={() => setSelectedClientId(t.userId)}
                    className={`w-full px-4 py-3.5 text-left flex items-start gap-3 transition-colors cursor-pointer ${
                      active ? 'bg-[#171B28]' : 'hover:bg-white/[0.03]'
                    }`}
                  >
                    <div className="relative shrink-0">
                      <div className="h-9 w-9 rounded-full bg-indigo-500/20 border border-indigo-500/30 flex items-center justify-center text-xs font-medium text-indigo-200 overflow-hidden">
                        {t.avatarUrl ? (
                          <img
                            src={t.avatarUrl}
                            alt={t.displayName}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          t.displayName.slice(0, 1).toUpperCase()
                        )}
                      </div>
                      <span
                        className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#0E1016] ${
                          t.online ? 'bg-emerald-400' : 'bg-slate-600'
                        }`}
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-white truncate">
                          {t.displayName}
                        </p>
                        {t.lastMessage && (
                          <span className="text-[10px] text-slate-500 shrink-0">
                            {formatRelativeDate(t.lastMessage.createdAt)}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-400 truncate mt-0.5">
                        {t.lastMessage ? (
                          <>
                            {t.lastMessage.senderRole === 'admin' ? 'You: ' : ''}
                            {t.lastMessage.body}
                          </>
                        ) : (
                          t.email
                        )}
                      </p>
                      <div className="mt-1 flex items-center justify-between gap-2">
                        <span className="text-[10px] text-slate-500 capitalize">
                          {t.planId} plan · {t.credits.toLocaleString()} credits
                        </span>
                        {t.unreadCount > 0 && (
                          <span className="min-w-[18px] h-[18px] px-1.5 rounded-full bg-indigo-500 text-[10px] font-semibold text-white inline-flex items-center justify-center">
                            {t.unreadCount}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Right Conversation Pane */}
        <section
          className={`flex-1 flex flex-col min-w-0 min-h-0 ${
            selectedClientId ? 'flex' : 'hidden md:flex'
          }`}
        >
          {!selectedThread ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center px-6">
              <div className="h-12 w-12 rounded-full bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center mb-3">
                <MessageSquare className="h-6 w-6 text-indigo-300" />
              </div>
              <p className="font-display text-base font-semibold text-white">
                Select a client to start chatting
              </p>
              <p className="mt-1 text-xs text-slate-400 max-w-sm">
                Pick any client from the list to give prompt directions, answer Orange Money questions, or follow up directly.
              </p>
            </div>
          ) : (
            <>
              <div className="px-4 sm:px-5 py-3.5 border-b border-[#1E212B] bg-[#0E1016] flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setSelectedClientId(null)}
                  aria-label="Back to clients"
                  className="md:hidden h-8 w-8 rounded-lg border border-[#232736] text-slate-300 inline-flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
                <div className="min-w-0 flex-1">
                  <p className="font-display text-sm font-semibold text-white truncate">
                    {selectedThread.displayName}
                  </p>
                  <p className="text-[11px] text-slate-400 truncate flex items-center gap-1.5">
                    <span
                      className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                        selectedThread.online ? 'bg-emerald-400' : 'bg-slate-500'
                      }`}
                    />
                    <span className="truncate">
                      {selectedThread.online ? 'Online' : 'Offline'} · {selectedThread.email} ·{' '}
                      <span className="capitalize">{selectedThread.planId}</span>
                    </span>
                  </p>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-3">
                {loadingThread ? (
                  <div className="h-full flex items-center justify-center text-xs text-slate-400 gap-2">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Loading messages…</span>
                  </div>
                ) : messages.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center px-4">
                    <p className="text-sm font-medium text-white">No messages yet</p>
                    <p className="mt-1 text-xs text-slate-400">
                      Send the first message to {selectedThread.displayName}.
                    </p>
                  </div>
                ) : (
                  messages.map((m) => {
                    const mine = m.senderRole === 'admin';
                    return (
                      <div
                        key={m.id}
                        className={`flex ${mine ? 'justify-end' : 'justify-start'}`}
                      >
                        <div
                          className={`max-w-[82%] sm:max-w-[70%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap break-words ${
                            mine
                              ? 'bg-indigo-600 text-white rounded-br-sm'
                              : 'bg-[#151925] border border-[#232736] text-slate-100 rounded-bl-sm'
                          }`}
                        >
                          <p>{m.body}</p>
                          <div
                            className={`mt-1 flex items-center gap-1 text-[10px] ${
                              mine ? 'justify-end text-indigo-200/80' : 'text-slate-400'
                            }`}
                          >
                            <span>{formatMessageTime(m.createdAt)}</span>
                            {mine &&
                              (m.isReadByUser ? (
                                <CheckCheck className="h-3 w-3" />
                              ) : (
                                <Check className="h-3 w-3" />
                              ))}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={endRef} />
              </div>

              <div className="px-3 sm:px-4 py-2 border-t border-[#171A24] bg-[#0B0D12] flex flex-wrap gap-1.5">
                {ADMIN_QUICK_REPLIES.map((reply) => (
                  <button
                    key={reply}
                    type="button"
                    onClick={() => setDraft(reply)}
                    className="px-2.5 py-1 rounded-md border border-[#232736] bg-[#11141D] hover:border-indigo-500/40 text-[11px] text-slate-300 transition-colors cursor-pointer"
                  >
                    {reply}
                  </button>
                ))}
              </div>

              {error && (
                <div className="px-5 py-2 text-xs text-rose-300 bg-rose-500/10 border-t border-rose-500/20">
                  {error}
                </div>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void sendMessage();
                }}
                className="p-3 sm:p-4 border-t border-[#1E212B] bg-[#0E1016] flex items-end gap-2.5"
              >
                <textarea
                  rows={1}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder={`Reply to ${selectedThread.displayName}…`}
                  maxLength={2000}
                  className="flex-1 max-h-32 min-h-[42px] resize-none rounded-xl bg-[#07080B] border border-[#232736] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-indigo-500/60"
                />
                <button
                  type="submit"
                  disabled={sending || !draft.trim()}
                  className="accent-btn h-[42px] px-4 rounded-xl text-xs font-medium text-white inline-flex items-center gap-1.5 shrink-0 disabled:opacity-50 cursor-pointer"
                >
                  {sending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                  <span className="hidden sm:inline">Send</span>
                </button>
              </form>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
