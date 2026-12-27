import {useState, type FormEvent} from 'react';
import {Download, Loader2, MessageSquare, RefreshCw, Send} from 'lucide-react';
import {toast} from 'sonner';
import type {Announcement, ForumPostItem} from '../../types/lms';
import {
  downloadMoodleFile,
  fetchForumDiscussionPosts,
  replyToForumPost,
} from '../../services/moodleApi';
import {Card} from '../ui/card';
import {Button} from '../ui/button';
import {Input} from '../ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog';
import {Separator} from '../ui/separator';

interface AnnouncementsViewProps {
  announcements: Announcement[];
  token: string | null;
  loading?: boolean;
  refreshing: boolean;
  onRefresh: () => void;
}

export function AnnouncementsView({
  announcements,
  token,
  loading = false,
  refreshing,
  onRefresh,
}: AnnouncementsViewProps) {
  const [selected, setSelected] = useState<Announcement | null>(null);
  const [posts, setPosts] = useState<ForumPostItem[]>([]);
  const [loadingPosts, setLoadingPosts] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);

  async function handleDownload(url: string, name: string) {
    const ok = await downloadMoodleFile(url, name, token);
    if (!ok) {
      toast.error('Unable to download attachment right now.');
    }
  }

  async function handleOpenAnnouncement(ann: Announcement) {
    setSelected(ann);
    setPosts([]);
    setReplyText('');
    if (token && ann.discussionId) {
      setLoadingPosts(true);
      try {
        const loaded = await fetchForumDiscussionPosts(token, ann.discussionId);
        setPosts(loaded);
      } finally {
        setLoadingPosts(false);
      }
    }
  }

  async function handleReply(e: FormEvent) {
    e.preventDefault();
    if (!token || !selected || !replyText.trim()) return;
    const targetPost = posts[0];
    if (!targetPost) return;
    setSendingReply(true);
    try {
      const res = await replyToForumPost(
        token,
        targetPost.id,
        `Re: ${selected.title}`,
        replyText.trim(),
      );
      if (res) {
        setReplyText('');
        toast.success('Reply posted.');
        if (selected.discussionId) {
          const refreshed = await fetchForumDiscussionPosts(token, selected.discussionId);
          setPosts(refreshed);
        }
      } else {
        toast.error('Replies may be restricted for this announcement forum.');
      }
    } finally {
      setSendingReply(false);
    }
  }

  return (
    <div className="space-y-6">
      <Card className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Site Announcements</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Faculty notices fetched directly from the Moodle API
          </p>
        </div>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={onRefresh}
          disabled={refreshing || loading}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing || loading ? 'animate-spin' : ''}`} />
          Refresh notices
        </Button>
      </Card>

      {loading && announcements.length === 0 ? (
        <Card className="flex items-center justify-center gap-2 p-12 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading announcements…
        </Card>
      ) : announcements.length === 0 ? (
        <Card className="p-12 text-center">
          <p className="text-sm text-muted-foreground">No announcements returned right now.</p>
          <Button type="button" variant="secondary" size="sm" className="mt-4" onClick={onRefresh}>
            Try again
          </Button>
        </Card>
      ) : (
        <div className="space-y-4">
          {announcements.map((ann) => (
            <Card key={ann.id} className="p-6">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>
                  {ann.category} · {ann.author}
                </span>
                <span className="tabular-nums">{ann.date}</span>
              </div>
              <h2 className="mt-2 text-lg font-semibold tracking-tight text-foreground">
                {ann.title}
              </h2>
              {ann.summary ? (
                <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  {ann.summary}
                </p>
              ) : null}

              <div className="mt-4 flex flex-wrap items-center gap-3">
                {ann.attachments.map((file) => (
                  <Button
                    key={file.url}
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => handleDownload(file.url, file.name)}
                  >
                    <Download className="h-3.5 w-3.5" />
                    {file.name}
                    {file.size ? <span className="opacity-65">· {file.size}</span> : null}
                  </Button>
                ))}
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => handleOpenAnnouncement(ann)}
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                  Read full notice
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={Boolean(selected)} onOpenChange={(next) => (!next ? setSelected(null) : undefined)}>
        <DialogContent className="flex max-h-[86vh] w-[calc(100%-1.5rem)] max-w-[680px] flex-col overflow-hidden p-0">
          {selected ? (
            <>
              <div className="p-6 pb-4">
                <DialogHeader className="pr-8 text-left">
                  <p className="text-xs font-medium text-muted-foreground">
                    {selected.category} · {selected.author}
                  </p>
                  <DialogTitle className="pt-1 text-xl leading-snug">{selected.title}</DialogTitle>
                  <DialogDescription className="tabular-nums">{selected.date}</DialogDescription>
                </DialogHeader>
              </div>
              <Separator />
              <div className="glass-scroll flex-1 space-y-5 overflow-y-auto p-6">
                <div className="whitespace-pre-line text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                  {selected.summary || 'No additional body text was included with this notice.'}
                </div>

                {selected.attachments.length > 0 ? (
                  <div className="flex flex-wrap gap-2.5">
                    {selected.attachments.map((file) => (
                      <Button
                        key={file.url}
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => handleDownload(file.url, file.name)}
                      >
                        <Download className="h-3.5 w-3.5" />
                        {file.name}
                      </Button>
                    ))}
                  </div>
                ) : null}

                {token && selected.discussionId ? (
                  <>
                    <Separator />
                    <div className="space-y-3">
                      <p className="text-xs font-semibold text-muted-foreground">Discussion replies</p>
                      {loadingPosts ? (
                        <div className="flex items-center gap-2 py-3 text-xs text-muted-foreground">
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          Loading replies…
                        </div>
                      ) : posts.length <= 1 ? (
                        <p className="text-xs text-muted-foreground">No replies yet.</p>
                      ) : (
                        <div className="space-y-2.5">
                          {posts.slice(1).map((p) => (
                            <div
                              key={p.id}
                              className="rounded-[16px] bg-slate-900/[0.035] p-3.5 text-xs dark:bg-white/[0.05]"
                            >
                              <div className="flex items-center justify-between gap-2 text-muted-foreground">
                                <span className="font-semibold text-foreground">{p.author}</span>
                                <span className="tabular-nums">{p.dateLabel}</span>
                              </div>
                              <p className="mt-1.5 whitespace-pre-line leading-relaxed text-slate-700 dark:text-slate-200">
                                {p.message}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}

                      {posts[0]?.canReply ? (
                        <form onSubmit={handleReply} className="flex items-center gap-2 pt-2">
                          <Input
                            value={replyText}
                            onChange={(e) => setReplyText(e.target.value)}
                            placeholder="Write a reply…"
                          />
                          <Button type="submit" size="sm" disabled={sendingReply || !replyText.trim()}>
                            {sendingReply ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Send className="h-3.5 w-3.5" />
                            )}
                            Reply
                          </Button>
                        </form>
                      ) : null}
                    </div>
                  </>
                ) : null}
              </div>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
