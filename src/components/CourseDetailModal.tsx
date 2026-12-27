import {useEffect, useState, type FormEvent} from 'react';
import {
  CheckCircle2,
  Circle,
  Download,
  ExternalLink,
  FileText,
  Folder,
  HelpCircle,
  Link2,
  Loader2,
  MessageSquare,
  Plus,
  Send,
  Trash2,
} from 'lucide-react';
import {toast} from 'sonner';
import type {
  Assignment,
  Course,
  CourseModule,
  CourseNote,
  CoursePageItem,
  CourseSection,
  CourseUrlItem,
  ForumDiscussionItem,
  ForumPostItem,
  QuizItem,
} from '../types/lms';
import {
  createCourseNote,
  createForumDiscussion,
  deleteCourseNote,
  downloadMoodleFile,
  fetchCourseForumDiscussions,
  fetchCourseNotes,
  fetchCoursePages,
  fetchCourseSections,
  fetchCourseUrls,
  fetchForumDiscussionPosts,
  fetchQuizHasFinishedAttempt,
  logModuleView,
  replyToForumPost,
  safeThirdPartyHref,
  updateActivityCompletion,
} from '../services/moodleApi';
import {
  clearCourseStudyChecks,
  computeHybridCourseProgress,
  getModuleCompletionInfo,
  loadCourseStudyChecks,
  setCourseStudyCheck,
} from '../lib/studyProgress';
import {CourseImage} from './CourseImage';
import {Dialog, DialogContent, DialogTitle} from './ui/dialog';
import {Tabs, TabsContent, TabsList, TabsTrigger} from './ui/tabs';
import {Progress} from './ui/progress';
import {Button} from './ui/button';
import {Input} from './ui/input';
import {Separator} from './ui/separator';

interface CourseDetailModalProps {
  course: Course | null;
  onClose: () => void;
  token: string | null;
  userId: number;
  username?: string;
  assignments?: Assignment[];
  quizzes?: QuizItem[];
  onToggleModuleLocal: (courseId: number, moduleId: number, completed: boolean) => void;
  onCourseProgressUpdated?: (courseId: number, progress: number) => void;
  onOpenAssignment?: (assignment: Assignment) => void;
  onOpenQuiz?: (quiz: QuizItem) => void;
  onQuizAttempted?: (quizId: number, bestGrade?: string | null) => void;
}

export function CourseDetailModal({
  course,
  onClose,
  token,
  userId,
  username = '',
  assignments = [],
  quizzes = [],
  onToggleModuleLocal,
  onCourseProgressUpdated,
  onOpenAssignment,
  onOpenQuiz,
  onQuizAttempted,
}: CourseDetailModalProps) {
  const [tab, setTab] = useState<'modules' | 'forums' | 'notes'>('modules');
  const [sections, setSections] = useState<CourseSection[]>([]);
  const [localChecks, setLocalChecks] = useState<Set<number>>(() => new Set());
  const [finishedQuizIds, setFinishedQuizIds] = useState<Set<number>>(() => new Set());
  const [togglingId, setTogglingId] = useState<number | null>(null);
  const [pages, setPages] = useState<CoursePageItem[]>([]);
  const [courseUrls, setCourseUrls] = useState<CourseUrlItem[]>([]);
  const [activePage, setActivePage] = useState<CoursePageItem | null>(null);
  const [notes, setNotes] = useState<CourseNote[]>([]);
  const [noteDraft, setNoteDraft] = useState('');
  const [forumId, setForumId] = useState<number | null>(null);
  const [discussions, setDiscussions] = useState<ForumDiscussionItem[]>([]);
  const [forumName, setForumName] = useState('Course forum');
  const [expandedDiscussionId, setExpandedDiscussionId] = useState<number | null>(null);
  const [discussionPosts, setDiscussionPosts] = useState<ForumPostItem[]>([]);
  const [loadingPosts, setLoadingPosts] = useState(false);
  const [replyDraft, setReplyDraft] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [newTopicSubject, setNewTopicSubject] = useState('');
  const [newTopicMessage, setNewTopicMessage] = useState('');
  const [creatingTopic, setCreatingTopic] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingExtras, setLoadingExtras] = useState(false);
  const [downloadingId, setDownloadingId] = useState<number | null>(null);

  useEffect(() => {
    if (!course) return;
    let cancelled = false;
    setTab('modules');
    setActivePage(null);
    setLocalChecks(loadCourseStudyChecks(username, course.id));
    setFinishedQuizIds(new Set());
    setTogglingId(null);
    setExpandedDiscussionId(null);
    setDiscussionPosts([]);
    setReplyDraft('');
    setNewTopicSubject('');
    setNewTopicMessage('');
    if (token) {
      setLoading(true);
      setLoadingExtras(true);
      fetchCourseSections(token, course.id, userId)
        .then((data) => {
          if (cancelled) return;
          setSections(data);
          // Check strictly finished quiz attempts (never in-progress peeks)
          const quizIdsToCheck = Array.from(
            new Set(
              data
                .flatMap((s) => s.modules)
                .filter((m) => m.modname === 'quiz' && !m.completed && m.instance)
                .map((m) => Number(m.instance))
                .filter((id) => id > 0),
            ),
          );
          if (quizIdsToCheck.length > 0) {
            Promise.all(
              quizIdsToCheck.map(async (quizId) => ({
                quizId,
                finished: await fetchQuizHasFinishedAttempt(token, quizId, userId),
              })),
            ).then((results) => {
              if (cancelled) return;
              const finished = results.filter((r) => r.finished).map((r) => r.quizId);
              if (finished.length > 0) {
                setFinishedQuizIds(new Set(finished));
                for (const id of finished) {
                  onQuizAttempted?.(id);
                }
              }
            });
          }
        })
        .catch(() => {
          if (!cancelled) setSections(course.sections || []);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });

      Promise.all([
        fetchCourseNotes(token, course.id, userId),
        fetchCourseForumDiscussions(token, course.id),
        fetchCoursePages(token, course.id),
        fetchCourseUrls(token, course.id),
      ])
        .then(([loadedNotes, forumData, loadedPages, loadedUrls]) => {
          if (cancelled) return;
          setNotes(loadedNotes);
          setForumId(forumData.forumId);
          setForumName(forumData.forumName);
          setDiscussions(forumData.discussions);
          setPages(loadedPages);
          setCourseUrls(loadedUrls);
        })
        .finally(() => {
          if (!cancelled) setLoadingExtras(false);
        });
    } else {
      setSections(course.sections || []);
      setPages([]);
      setCourseUrls([]);
      setNotes([]);
      setForumId(null);
      setForumName('Course Forum');
      setDiscussions([]);
      setLoading(false);
      setLoadingExtras(false);
    }
    return () => {
      cancelled = true;
    };
  }, [course, token, userId, username]);

  async function handleToggleDiscussion(d: ForumDiscussionItem) {
    if (expandedDiscussionId === d.id) {
      setExpandedDiscussionId(null);
      return;
    }
    setExpandedDiscussionId(d.id);
    setDiscussionPosts([]);
    setReplyDraft('');
    if (!token) return;
    setLoadingPosts(true);
    try {
      const posts = await fetchForumDiscussionPosts(token, d.id);
      setDiscussionPosts(posts);
    } finally {
      setLoadingPosts(false);
    }
  }

  async function handleSendReply(e: FormEvent, d: ForumDiscussionItem) {
    e.preventDefault();
    if (!token || !replyDraft.trim()) return;
    const rootPost = discussionPosts[0];
    if (!rootPost) return;
    setSendingReply(true);
    try {
      const res = await replyToForumPost(token, rootPost.id, `Re: ${d.name}`, replyDraft.trim());
      if (res) {
        setReplyDraft('');
        toast.success('Reply posted to forum.');
        const refreshed = await fetchForumDiscussionPosts(token, d.id);
        setDiscussionPosts(refreshed);
      } else {
        toast.error('Could not post reply in this forum.');
      }
    } finally {
      setSendingReply(false);
    }
  }

  async function handleCreateTopic(e: FormEvent) {
    e.preventDefault();
    if (!token || !forumId || !course || !newTopicSubject.trim() || !newTopicMessage.trim()) return;
    setCreatingTopic(true);
    try {
      const res = await createForumDiscussion(
        token,
        forumId,
        newTopicSubject.trim(),
        newTopicMessage.trim(),
      );
      if (res) {
        setNewTopicSubject('');
        setNewTopicMessage('');
        toast.success('Discussion started.');
        const forumData = await fetchCourseForumDiscussions(token, course.id);
        setDiscussions(forumData.discussions);
      } else {
        toast.error('Could not start a new topic in this forum.');
      }
    } finally {
      setCreatingTopic(false);
    }
  }

  function moduleIcon(modname: CourseModule['modname']) {
    switch (modname) {
      case 'assign':
        return <FileText className="h-4 w-4 text-amber-600 dark:text-amber-300" />;
      case 'quiz':
        return <HelpCircle className="h-4 w-4 text-indigo-600 dark:text-indigo-300" />;
      case 'forum':
        return <MessageSquare className="h-4 w-4 text-sky-600 dark:text-sky-300" />;
      case 'folder':
        return <Folder className="h-4 w-4 text-teal-600 dark:text-teal-300" />;
      case 'url':
        return <Link2 className="h-4 w-4 text-cyan-600 dark:text-cyan-300" />;
      default:
        return <FileText className="h-4 w-4 text-slate-600 dark:text-slate-300" />;
    }
  }

  async function handleToggle(mod: CourseModule) {
    if (!course || togglingId === mod.id) return;

    const info = getModuleCompletionInfo(
      mod,
      course.id,
      localChecks,
      assignments,
      quizzes,
      finishedQuizIds,
    );
    if (!info.trackable) return;

    // Auto-completed or submitted/attempted items on Moodle cannot be unchecked via Moodle API,
    // so only allow toggling personal covered check if not locked complete on Moodle.
    const next = !info.done;

    // 1. If Moodle supports manual completion for this activity, sync straight to Moodle first
    if (token && mod.cmid && mod.completionMode === 'manual') {
      setTogglingId(mod.id);
      const prevMoodle = mod.completed;
      setSections((prev) =>
        prev.map((sec) => ({
          ...sec,
          modules: sec.modules.map((m) => (m.id === mod.id ? {...m, completed: next} : m)),
        })),
      );
      onToggleModuleLocal(course.id, mod.id, next);
      try {
        const result = await updateActivityCompletion(token, mod.cmid, next);
        if (result.ok) {
          const updatedChecks = setCourseStudyCheck(username, course.id, mod.id, next);
          setLocalChecks(updatedChecks);
          toast.success(next ? 'Completed & synced with Moodle' : 'Unchecked & synced with Moodle');
        } else {
          // Revert Moodle flag, keep personal checklist consistent with user intent
          setSections((prev) =>
            prev.map((sec) => ({
              ...sec,
              modules: sec.modules.map((m) =>
                m.id === mod.id ? {...m, completed: prevMoodle} : m,
              ),
            })),
          );
          onToggleModuleLocal(course.id, mod.id, prevMoodle);
          const updatedChecks = setCourseStudyCheck(username, course.id, mod.id, next);
          setLocalChecks(updatedChecks);
          toast.message(
            next
              ? 'Marked covered in your study checklist.'
              : 'Removed from your study checklist.',
          );
        }
      } finally {
        setTogglingId(null);
      }
      return;
    }

    // 2. Otherwise (auto-tracked or untracked by lecturer): save persistently to local study checklist
    if (info.moodleDone && !next) {
      toast.message(
        info.source === 'submitted'
          ? 'Already submitted on Moodle.'
          : info.source === 'attempted'
            ? 'Already attempted on Moodle.'
            : 'Completed automatically on Moodle.',
      );
      return;
    }

    const updatedChecks = setCourseStudyCheck(username, course.id, mod.id, next);
    setLocalChecks(updatedChecks);
    toast.success(next ? 'Marked covered' : 'Marked not covered');
  }

  function handleResetLocalChecklist() {
    if (!course) return;
    clearCourseStudyChecks(username, course.id);
    setLocalChecks(new Set());
    toast.message('Personal study checklist cleared.');
  }

  async function handleDownload(mod: CourseModule) {
    if (!mod.fileUrl) return;
    setDownloadingId(mod.id);
    if (token && mod.instance) {
      void logModuleView(token, mod.modname, mod.instance);
    }
    const ok = await downloadMoodleFile(mod.fileUrl, mod.name, token);
    setDownloadingId(null);
    if (!ok) {
      toast.error('Could not download file. Try opening the module directly in LMS.');
    }
  }

  async function handleAddNote(e: FormEvent) {
    e.preventDefault();
    if (!course || !noteDraft.trim()) return;
    const text = noteDraft.trim();
    setNoteDraft('');
    let noteId = Date.now();
    if (token) {
      const liveId = await createCourseNote(token, course.id, userId, text);
      if (liveId) {
        noteId = liveId;
        toast.success('Note saved to LMS.');
      } else {
        toast.message('Saved locally; personal notes may be restricted for this role.');
      }
    }
    setNotes((prev) => [
      {
        id: noteId,
        courseId: course.id,
        content: text,
        publishState: 'personal',
        createdLabel: 'Just now',
      },
      ...prev,
    ]);
  }

  async function handleDeleteNote(noteId: number) {
    setNotes((prev) => prev.filter((n) => n.id !== noteId));
    if (token) {
      await deleteCourseNote(token, noteId);
    }
  }

  const allModules = sections.flatMap((s) => s.modules);
  const hybrid = course
    ? computeHybridCourseProgress(
        allModules,
        course.id,
        localChecks,
        assignments,
        quizzes,
        finishedQuizIds,
      )
    : {
        total: 0,
        done: 0,
        pct: 0,
        moodleTotal: 0,
        moodleDone: 0,
        notesTotal: 0,
        notesDone: 0,
        localCount: 0,
      };
  const computedProgress = course
    ? hybrid.total > 0
      ? hybrid.pct
      : course.progress
    : 0;

  const courseId = course?.id;
  const courseProgress = course?.progress;
  useEffect(() => {
    if (courseId == null || loading || hybrid.total === 0) return;
    if (hybrid.pct !== courseProgress) {
      onCourseProgressUpdated?.(courseId, hybrid.pct);
    }
  }, [courseId, courseProgress, hybrid.pct, hybrid.total, loading, onCourseProgressUpdated]);

  return (
    <>
    <Dialog open={Boolean(course)} onOpenChange={(next) => (!next ? onClose() : undefined)}>
      <DialogContent className="flex max-h-[90vh] w-[calc(100%-1.5rem)] max-w-[840px] flex-col overflow-hidden p-0">
        {course ? (
          <>
            <div className="relative h-48 shrink-0 overflow-hidden sm:h-52">
              <CourseImage
                src={course.coverImage}
                alt={course.fullname}
                label={course.code}
                className="h-full w-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/88 via-slate-950/48 to-slate-950/15" />

              <div className="absolute inset-x-6 bottom-5 pr-10">
                <p className="text-xs font-medium text-white/85">
                  {course.code} · {course.categoryName} · {course.semester}
                  {course.dateRangeLabel && course.dateRangeLabel !== course.semester
                    ? ` · ${course.dateRangeLabel}`
                    : ''}
                </p>
                <DialogTitle className="mt-1 text-2xl font-semibold leading-tight text-white">
                  {course.fullname}
                </DialogTitle>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-4">
                  <span className="text-xs text-white/85">
                    {course.instructor} · {course.credits} Credits
                  </span>
                  <div className="flex flex-wrap items-center gap-3">
                    <Progress
                      value={computedProgress}
                      className="h-1.5 w-28 bg-white/25"
                      indicatorClassName="bg-white from-white to-sky-100"
                    />
                    <span className="text-xs font-semibold text-white tabular-nums">
                      {hybrid.total > 0
                        ? `${computedProgress}% · ${hybrid.done}/${hybrid.total}`
                        : `${computedProgress}% complete`}
                    </span>
                    {hybrid.moodleTotal > 0 ? (
                      <span className="text-[11px] font-medium text-white/75 tabular-nums">
                        ({hybrid.moodleDone}/{hybrid.moodleTotal} Moodle)
                      </span>
                    ) : null}
                  </div>
                </div>
              </div>
            </div>

            <div className="glass-scroll min-h-0 flex-1 overflow-y-auto px-6 pb-6 pt-5">
              {course.summary ? (
                <>
                  <p className="max-w-3xl text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                    {course.summary}
                  </p>
                  <Separator className="my-5" />
                </>
              ) : null}

              <Tabs value={tab} onValueChange={(v) => setTab(v as 'modules' | 'forums' | 'notes')}>
                <TabsList>
                  <TabsTrigger value="modules">Modules ({allModules.length})</TabsTrigger>
                  <TabsTrigger value="forums">Forums ({discussions.length})</TabsTrigger>
                  <TabsTrigger value="notes">Notes ({notes.length})</TabsTrigger>
                </TabsList>

                <TabsContent value="modules" className="mt-5 space-y-6">
                  {loading ? (
                    <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Loading live course contents…
                    </div>
                  ) : sections.length === 0 ? (
                    <div className="rounded-[22px] bg-slate-900/[0.035] px-5 py-10 text-center text-sm text-muted-foreground dark:bg-white/[0.04]">
                      No modules are currently published for this course.
                    </div>
                  ) : (
                    <>
                      {hybrid.total > 0 ? (
                        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[18px] surface-inset px-4 py-3 text-xs">
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 tabular-nums text-muted-foreground">
                            <span>
                              Overall:{' '}
                              <span className="font-semibold text-foreground">
                                {hybrid.done}/{hybrid.total}
                              </span>{' '}
                              covered
                            </span>
                            {hybrid.notesTotal > 0 ? (
                              <span>
                                Lecture notes:{' '}
                                <span className="font-semibold text-foreground">
                                  {hybrid.notesDone}/{hybrid.notesTotal}
                                </span>
                              </span>
                            ) : null}
                            {hybrid.moodleTotal > 0 ? (
                              <span>
                                Moodle:{' '}
                                <span className="font-semibold text-foreground">
                                  {hybrid.moodleDone}/{hybrid.moodleTotal}
                                </span>
                              </span>
                            ) : null}
                          </div>
                          {hybrid.localCount > 0 ? (
                            <button
                              type="button"
                              onClick={handleResetLocalChecklist}
                              className="font-medium text-muted-foreground transition-colors hover:text-foreground cursor-pointer"
                            >
                              Reset checklist
                            </button>
                          ) : null}
                        </div>
                      ) : null}

                      {sections.map((sec) => (
                      <section key={sec.id} className="space-y-2.5">
                        <div>
                          <h3 className="text-base font-semibold tracking-tight text-foreground">
                            {sec.name}
                          </h3>
                          {sec.summary ? (
                            <p className="mt-0.5 text-xs text-muted-foreground">{sec.summary}</p>
                          ) : null}
                        </div>
                        <div className="divide-y divide-slate-900/6 rounded-[22px] bg-white/50 dark:divide-white/8 dark:bg-white/[0.04]">
                          {sec.modules.map((mod) => {
                            const status = getModuleCompletionInfo(
                              mod,
                              course.id,
                              localChecks,
                              assignments,
                              quizzes,
                              finishedQuizIds,
                            );
                            const statusLabel =
                              status.source === 'moodle'
                                ? 'Synced with Moodle'
                                : status.source === 'submitted'
                                  ? 'Submitted'
                                  : status.source === 'attempted'
                                    ? 'Attempted'
                                    : status.source === 'local'
                                      ? 'Covered'
                                      : mod.completionMode === 'manual'
                                        ? 'Syncs to Moodle'
                                        : '';

                            return (
                              <div
                                key={mod.id}
                                className="flex items-center justify-between gap-3 px-4 py-3.5 transition-colors first:rounded-t-[22px] last:rounded-b-[22px] hover:bg-white/75 dark:hover:bg-white/[0.07]"
                              >
                                <div className="flex min-w-0 items-center gap-3">
                                  {status.trackable ? (
                                    <button
                                      type="button"
                                      disabled={togglingId === mod.id}
                                      onClick={() => void handleToggle(mod)}
                                      title={
                                        status.done
                                          ? status.moodleDone && mod.completionMode !== 'manual'
                                            ? statusLabel
                                            : 'Mark as not covered'
                                          : mod.completionMode === 'manual'
                                            ? 'Mark complete (syncs to Moodle)'
                                            : 'Mark covered in study checklist'
                                      }
                                      aria-label={
                                        status.done
                                          ? `Unmark ${mod.name}`
                                          : `Mark ${mod.name} as covered`
                                      }
                                      className="shrink-0 text-slate-400 transition-colors hover:text-[var(--primary)] disabled:opacity-60 cursor-pointer"
                                    >
                                      {togglingId === mod.id ? (
                                        <Loader2 className="h-5 w-5 animate-spin text-[var(--primary)]" />
                                      ) : status.done ? (
                                        <CheckCircle2
                                          className={`h-5 w-5 ${
                                            status.source === 'local'
                                              ? 'text-[var(--primary)]'
                                              : 'text-emerald-600 dark:text-emerald-400'
                                          }`}
                                        />
                                      ) : (
                                        <Circle className="h-5 w-5" />
                                      )}
                                    </button>
                                  ) : null}
                                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-slate-900/5 dark:bg-white/10">
                                    {moduleIcon(mod.modname)}
                                  </div>
                                  <div className="min-w-0">
                                    <p
                                      className={`truncate text-sm font-medium ${
                                        status.done
                                          ? 'text-slate-600 dark:text-slate-300'
                                          : 'text-foreground'
                                      }`}
                                    >
                                      {mod.name}
                                    </p>
                                    <p className="text-xs capitalize text-muted-foreground">
                                      {mod.modname === 'assign' ? 'Assignment' : mod.modname}
                                      {mod.dueDate ? ` · Due ${mod.dueDate}` : ''}
                                      {statusLabel ? ` · ${statusLabel}` : ''}
                                    </p>
                                  </div>
                                </div>

                                {(() => {
                                  const matchedAssignment =
                                    mod.modname === 'assign' && onOpenAssignment
                                      ? assignments.find(
                                          (a) =>
                                            (mod.cmid && a.cmid === mod.cmid) ||
                                            (course &&
                                              a.courseId === course.id &&
                                              ((mod.url && a.url === mod.url) ||
                                                a.title.toLowerCase() === mod.name.toLowerCase())),
                                        )
                                      : undefined;
                                  const matchedQuiz =
                                    mod.modname === 'quiz' && onOpenQuiz
                                      ? quizzes.find(
                                          (q) =>
                                            (mod.cmid && q.cmid === mod.cmid) ||
                                            (course &&
                                              q.courseId === course.id &&
                                              ((mod.url && q.url === mod.url) ||
                                                q.title.toLowerCase() === mod.name.toLowerCase())),
                                        )
                                      : undefined;

                                  if (matchedAssignment) {
                                    return (
                                      <Button
                                        type="button"
                                        size="sm"
                                        onClick={() => onOpenAssignment?.(matchedAssignment)}
                                      >
                                        Open task
                                      </Button>
                                    );
                                  }

                                  if (matchedQuiz) {
                                    return (
                                      <Button
                                        type="button"
                                        size="sm"
                                        onClick={() => onOpenQuiz?.(matchedQuiz)}
                                      >
                                        Take quiz
                                      </Button>
                                    );
                                  }

                                  if (mod.fileUrl) {
                                    return (
                                      <Button
                                        type="button"
                                        variant="secondary"
                                        size="sm"
                                        disabled={downloadingId === mod.id}
                                        onClick={() => handleDownload(mod)}
                                      >
                                        {downloadingId === mod.id ? (
                                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                        ) : (
                                          <Download className="h-3.5 w-3.5" />
                                        )}
                                        Download
                                      </Button>
                                    );
                                  }

                                  const matchedPage =
                                    mod.modname === 'page'
                                      ? pages.find(
                                          (p) =>
                                            (mod.cmid && p.cmid === mod.cmid) ||
                                            p.name.toLowerCase() === mod.name.toLowerCase(),
                                        )
                                      : undefined;

                                  if (matchedPage) {
                                    return (
                                      <Button
                                        type="button"
                                        variant="secondary"
                                        size="sm"
                                        onClick={() => {
                                          if (token && mod.instance) {
                                            void logModuleView(token, 'page', mod.instance);
                                          }
                                          setActivePage(matchedPage);
                                        }}
                                      >
                                        Read
                                      </Button>
                                    );
                                  }

                                  if (mod.modname === 'forum') {
                                    return (
                                      <Button
                                        type="button"
                                        variant="secondary"
                                        size="sm"
                                        onClick={() => {
                                          if (token && mod.instance) {
                                            void logModuleView(token, 'forum', mod.instance);
                                          }
                                          setTab('forums');
                                        }}
                                      >
                                        View forum
                                      </Button>
                                    );
                                  }

                                  const resolvedUrl =
                                    mod.modname === 'url'
                                      ? courseUrls.find(
                                          (u) =>
                                            (mod.cmid && u.cmid === mod.cmid) ||
                                            u.name.toLowerCase() === mod.name.toLowerCase(),
                                        )?.externalUrl
                                      : undefined;
                                  const thirdPartyUrl = safeThirdPartyHref(resolvedUrl);

                                  if (thirdPartyUrl) {
                                    return (
                                      <Button asChild variant="secondary" size="sm">
                                        <a
                                          href={thirdPartyUrl}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          onClick={() => {
                                            if (token && mod.instance) {
                                              void logModuleView(token, 'url', mod.instance);
                                            }
                                          }}
                                        >
                                          Open link
                                          <ExternalLink className="h-3.5 w-3.5" />
                                        </a>
                                      </Button>
                                    );
                                  }

                                  return null;
                                })()}
                              </div>
                            );
                          })}
                        </div>
                      </section>
                    ))}
                    </>
                  )}
                </TabsContent>

                <TabsContent value="forums" className="mt-5 space-y-4">
                  <p className="text-xs font-medium text-muted-foreground">{forumName}</p>

                  {token && forumId ? (
                    <form
                      onSubmit={handleCreateTopic}
                      className="space-y-2.5 rounded-[20px] bg-slate-900/[0.03] p-4 dark:bg-white/[0.04]"
                    >
                      <Input
                        value={newTopicSubject}
                        onChange={(e) => setNewTopicSubject(e.target.value)}
                        placeholder="Start a new topic…"
                      />
                      <div className="flex items-center gap-2">
                        <Input
                          value={newTopicMessage}
                          onChange={(e) => setNewTopicMessage(e.target.value)}
                          placeholder="Write your message…"
                        />
                        <Button
                          type="submit"
                          size="sm"
                          disabled={creatingTopic || !newTopicSubject.trim() || !newTopicMessage.trim()}
                        >
                          {creatingTopic ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Plus className="h-3.5 w-3.5" />
                          )}
                          Post
                        </Button>
                      </div>
                    </form>
                  ) : null}

                  {loadingExtras ? (
                    <div className="flex items-center justify-center gap-2 py-10 text-xs text-muted-foreground">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Loading discussions…
                    </div>
                  ) : discussions.length === 0 ? (
                    <div className="rounded-[20px] bg-slate-900/[0.035] p-8 text-center text-xs text-muted-foreground dark:bg-white/[0.04]">
                      No forum discussions posted in this course yet.
                    </div>
                  ) : (
                    discussions.map((d) => {
                      const expanded = expandedDiscussionId === d.id;
                      return (
                        <div
                          key={d.id}
                          className="rounded-[20px] bg-white/55 p-4 dark:bg-white/[0.05]"
                        >
                          <button
                            type="button"
                            onClick={() => handleToggleDiscussion(d)}
                            className="w-full text-left cursor-pointer"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                              <span>{d.author}</span>
                              <span className="tabular-nums">
                                {d.dateLabel} · {d.replyCount} {d.replyCount === 1 ? 'reply' : 'replies'}
                              </span>
                            </div>
                            <h4 className="mt-1 text-sm font-semibold text-foreground">{d.name}</h4>
                            {d.message && !expanded ? (
                              <p className="mt-1.5 line-clamp-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                                {d.message}
                              </p>
                            ) : null}
                          </button>

                          {expanded ? (
                            <div className="mt-3 space-y-3 border-t border-slate-900/8 pt-3 dark:border-white/10">
                              {loadingPosts ? (
                                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  Loading thread…
                                </div>
                              ) : discussionPosts.length === 0 ? (
                                <p className="whitespace-pre-line text-xs leading-relaxed text-slate-700 dark:text-slate-200">
                                  {d.message}
                                </p>
                              ) : (
                                <div className="space-y-2.5">
                                  {discussionPosts.map((p) => (
                                    <div
                                      key={p.id}
                                      className="rounded-[14px] bg-slate-900/[0.035] p-3 text-xs dark:bg-white/[0.05]"
                                    >
                                      <div className="flex items-center justify-between gap-2 text-muted-foreground">
                                        <span className="font-semibold text-foreground">{p.author}</span>
                                        <span className="tabular-nums">{p.dateLabel}</span>
                                      </div>
                                      <p className="mt-1 whitespace-pre-line leading-relaxed text-slate-700 dark:text-slate-200">
                                        {p.message}
                                      </p>
                                    </div>
                                  ))}
                                </div>
                              )}

                              {token && discussionPosts[0]?.canReply ? (
                                <form
                                  onSubmit={(e) => handleSendReply(e, d)}
                                  className="flex items-center gap-2"
                                >
                                  <Input
                                    value={replyDraft}
                                    onChange={(e) => setReplyDraft(e.target.value)}
                                    placeholder="Reply to this thread…"
                                  />
                                  <Button
                                    type="submit"
                                    size="sm"
                                    disabled={sendingReply || !replyDraft.trim()}
                                  >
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
                          ) : null}
                        </div>
                      );
                    })
                  )}
                </TabsContent>

                <TabsContent value="notes" className="mt-5 space-y-4">
                  <form onSubmit={handleAddNote} className="flex items-center gap-2">
                    <Input
                      value={noteDraft}
                      onChange={(e) => setNoteDraft(e.target.value)}
                      placeholder="Add a personal study note for this course…"
                    />
                    <Button type="submit" disabled={!noteDraft.trim()}>
                      <Plus className="h-4 w-4" />
                      Save
                    </Button>
                  </form>

                  {notes.length === 0 ? (
                    <div className="rounded-[20px] bg-slate-900/[0.035] p-8 text-center text-xs text-muted-foreground dark:bg-white/[0.04]">
                      No personal notes yet for this course.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {notes.map((n) => (
                        <div
                          key={n.id}
                          className="flex items-start justify-between gap-3 rounded-[18px] bg-white/55 p-4 dark:bg-white/[0.05]"
                        >
                          <div>
                            <p className="text-sm text-foreground">{n.content}</p>
                            <p className="mt-1 text-xs capitalize text-muted-foreground">
                              {n.publishState} · {n.createdLabel}
                            </p>
                          </div>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label="Delete note"
                            onClick={() => handleDeleteNote(n.id)}
                          >
                            <Trash2 className="h-4 w-4 text-muted-foreground hover:text-rose-500" />
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}
                </TabsContent>
              </Tabs>
            </div>
          </>
        ) : null}
      </DialogContent>
    </Dialog>

    <Dialog open={Boolean(activePage)} onOpenChange={(next) => (!next ? setActivePage(null) : undefined)}>
      <DialogContent className="flex max-h-[85vh] w-[calc(100%-1.5rem)] max-w-[680px] flex-col overflow-hidden p-0">
        {activePage ? (
          <>
            <div className="p-6 pb-4">
              <DialogTitle className="pr-8 text-xl leading-snug">{activePage.name}</DialogTitle>
              {activePage.intro ? (
                <p className="mt-1 text-xs text-muted-foreground">{activePage.intro}</p>
              ) : null}
            </div>
            <Separator />
            <div className="glass-scroll flex-1 space-y-4 overflow-y-auto p-6">
              {activePage.images.length > 0 ? (
                <div className="space-y-3">
                  {activePage.images.map((src, idx) => (
                    <img
                      key={idx}
                      src={src}
                      alt=""
                      className="max-h-72 rounded-[16px] border border-slate-900/8 object-contain dark:border-white/10"
                    />
                  ))}
                </div>
              ) : null}
              <div className="whitespace-pre-line text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                {activePage.content || 'This page does not contain any text content.'}
              </div>
            </div>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  </>
  );
}
