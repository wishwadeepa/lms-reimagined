import {useEffect, useState, type FormEvent} from 'react';
import {Loader2, LogIn, MessageCircle, Send} from 'lucide-react';
import {toast} from 'sonner';
import type {LmsUser, MessageConversation, MessageEntry} from '../../types/lms';
import {
  fetchConversationMessages,
  markConversationRead,
  sendConversationMessage,
} from '../../services/moodleApi';
import {Card} from '../ui/card';
import {Button} from '../ui/button';
import {Input} from '../ui/input';
import {UserAvatar} from '../ui/avatar';
import {Separator} from '../ui/separator';

interface MessagesViewProps {
  conversations: MessageConversation[];
  user: LmsUser;
  token: string | null;
  onUpdateConversations: (updater: (prev: MessageConversation[]) => MessageConversation[]) => void;
  onOpenSignIn: () => void;
}

export function MessagesView({
  conversations,
  user,
  token,
  onUpdateConversations,
  onOpenSignIn,
}: MessagesViewProps) {
  const [selectedId, setSelectedId] = useState<number | null>(conversations[0]?.id ?? null);
  const [loadingThread, setLoadingThread] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);

  const active = conversations.find((c) => c.id === selectedId) || conversations[0] || null;

  useEffect(() => {
    if (!selectedId && conversations[0]) {
      setSelectedId(conversations[0].id);
    }
  }, [conversations, selectedId]);

  useEffect(() => {
    if (!active || !token) return;
    if (active.messages.length > 0) {
      if (active.unreadCount > 0) {
        markConversationRead(token, user.id, active.id);
        onUpdateConversations((prev) =>
          prev.map((c) => (c.id === active.id ? {...c, unreadCount: 0} : c)),
        );
      }
      return;
    }

    let cancelled = false;
    setLoadingThread(true);
    fetchConversationMessages(token, active.id, user.id)
      .then((msgs) => {
        if (cancelled) return;
        onUpdateConversations((prev) =>
          prev.map((c) => (c.id === active.id ? {...c, messages: msgs, unreadCount: 0} : c)),
        );
        if (active.unreadCount > 0) {
          markConversationRead(token, user.id, active.id);
        }
      })
      .catch(() => {
        if (!cancelled) toast.error('Could not load conversation messages.');
      })
      .finally(() => {
        if (!cancelled) setLoadingThread(false);
      });
    return () => {
      cancelled = true;
    };
  }, [active?.id, token, user.id]);

  async function handleSend(e: FormEvent) {
    e.preventDefault();
    if (!active || !draft.trim()) return;
    const text = draft.trim();
    setDraft('');

    const optimistic: MessageEntry = {
      id: Date.now(),
      userIdFrom: user.id,
      senderName: user.fullname,
      text,
      timeCreated: Date.now(),
      timeLabel: new Date().toLocaleTimeString('en-LK', {
        timeZone: 'Asia/Colombo',
        hour: 'numeric',
        minute: '2-digit',
      }),
      mine: true,
    };

    onUpdateConversations((prev) =>
      prev.map((c) =>
        c.id === active.id
          ? {
              ...c,
              lastMessage: text,
              lastTimeLabel: 'Just now',
              messages: [...c.messages, optimistic],
            }
          : c,
      ),
    );

    if (token) {
      setSending(true);
      const ok = await sendConversationMessage(token, active.id, text);
      setSending(false);
      if (!ok) {
        toast.error('Failed to send message via LMS.');
      }
    }
  }

  if (!token) {
    return (
      <Card className="flex flex-col items-center justify-center p-12 text-center sm:p-16">
        <div className="flex h-12 w-12 items-center justify-center rounded-[16px] bg-sky-500/12 text-sky-700 dark:bg-sky-400/15 dark:text-sky-300">
          <MessageCircle className="h-5 w-5" />
        </div>
        <h1 className="mt-4 text-xl font-semibold tracking-tight">Messages</h1>
        <p className="mt-2 max-w-md text-sm text-muted-foreground">
          Direct messages and course group threads require signing in to your lms.tech.cmb.ac.lk account.
        </p>
        <Button type="button" className="mt-6" onClick={onOpenSignIn}>
          <LogIn className="h-4 w-4" />
          Sign in to view messages
        </Button>
      </Card>
    );
  }

  return (
    <div className="grid gap-5 lg:h-[calc(100vh-9.5rem)] lg:max-h-[760px] lg:min-h-[480px] lg:grid-cols-12">
      {/* Conversation List */}
      <Card className="flex max-h-[320px] min-h-0 flex-col overflow-hidden p-4 lg:col-span-4 lg:max-h-none">
        <div className="shrink-0 px-2 pb-3 pt-1">
          <h1 className="text-xl font-semibold tracking-tight">Messages</h1>
          <p className="text-xs text-muted-foreground">Synced with Moodle messaging</p>
        </div>

        <Separator className="mb-3 shrink-0" />

        <div className="glass-scroll min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-0.5">
          {conversations.length === 0 ? (
            <div className="flex h-40 flex-col items-center justify-center text-center text-xs text-muted-foreground">
              <MessageCircle className="mb-2 h-6 w-6 opacity-40" />
              <p>No conversations yet.</p>
            </div>
          ) : (
            conversations.map((conv) => {
              const selected = active?.id === conv.id;
              return (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => setSelectedId(conv.id)}
                  className={`flex w-full items-center gap-3 rounded-[18px] p-3 text-left transition-all cursor-pointer ${
                    selected
                      ? 'bg-primary text-primary-foreground shadow-sm'
                      : 'hover:bg-white/60 dark:hover:bg-white/[0.07]'
                  }`}
                >
                  <UserAvatar src={conv.avatarUrl} name={conv.title} size="md" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-sm font-semibold">{conv.title}</p>
                      <span
                        className={`shrink-0 text-[10px] tabular-nums ${
                          selected ? 'text-primary-foreground/75' : 'text-muted-foreground'
                        }`}
                      >
                        {conv.lastTimeLabel}
                      </span>
                    </div>
                    <p
                      className={`mt-0.5 truncate text-xs ${
                        selected ? 'text-primary-foreground/80' : 'text-muted-foreground'
                      }`}
                    >
                      {conv.lastMessage}
                    </p>
                  </div>
                  {conv.unreadCount > 0 && !selected ? (
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-sky-500" />
                  ) : null}
                </button>
              );
            })
          )}
        </div>
      </Card>

      {/* Active Thread */}
      <Card className="flex h-[520px] min-h-0 flex-col overflow-hidden p-0 lg:col-span-8 lg:h-full">
        {!active ? (
          <div className="flex flex-1 flex-col items-center justify-center p-12 text-center text-sm text-muted-foreground">
            <MessageCircle className="mb-2 h-8 w-8 opacity-35" />
            <p>Select a conversation to read and reply.</p>
          </div>
        ) : (
          <>
            <div className="flex shrink-0 items-center gap-3 border-b border-slate-900/6 px-6 py-4 dark:border-white/8">
              <UserAvatar src={active.avatarUrl} name={active.title} size="md" />
              <div className="min-w-0">
                <h2 className="truncate text-base font-semibold tracking-tight text-foreground">
                  {active.title}
                </h2>
                <p className="truncate text-xs text-muted-foreground">{active.subtitle}</p>
              </div>
            </div>

            <div className="glass-scroll min-h-0 flex-1 space-y-3 overflow-y-auto p-5 sm:p-6">
              {loadingThread ? (
                <div className="flex items-center justify-center gap-2 py-12 text-xs text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Loading messages…
                </div>
              ) : active.messages.length === 0 ? (
                <p className="py-12 text-center text-xs text-muted-foreground">
                  Start the conversation below.
                </p>
              ) : (
                active.messages.map((m) => (
                  <div
                    key={m.id}
                    className={`flex flex-col ${m.mine ? 'items-end' : 'items-start'}`}
                  >
                    {!m.mine && active.isGroup ? (
                      <span className="mb-1 px-1 text-[11px] font-medium text-muted-foreground">
                        {m.senderName}
                      </span>
                    ) : null}
                    <div
                      className={`max-w-[82%] break-words whitespace-pre-line rounded-[20px] px-4 py-2.5 text-sm leading-relaxed [overflow-wrap:anywhere] ${
                        m.mine
                          ? 'bg-primary text-primary-foreground'
                          : 'bg-white/75 text-slate-900 shadow-sm dark:bg-white/10 dark:text-slate-100'
                      }`}
                    >
                      {m.text}
                    </div>
                    <span className="mt-1 px-1 text-[10px] text-muted-foreground tabular-nums">
                      {m.timeLabel}
                    </span>
                  </div>
                ))
              )}
            </div>

            <form
              onSubmit={handleSend}
              className="flex shrink-0 items-center gap-2.5 border-t border-slate-900/6 p-4 dark:border-white/8"
            >
              <Input
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={`Message ${active.title}…`}
                className="flex-1"
              />
              <Button type="submit" disabled={!draft.trim() || sending}>
                <Send className="h-4 w-4" />
                Send
              </Button>
            </form>
          </>
        )}
      </Card>
    </div>
  );
}
