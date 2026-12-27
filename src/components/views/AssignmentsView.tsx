import {useMemo, useState} from 'react';
import {
  ChevronRight,
  FileCheck2,
  LogIn,
  Paperclip,
  RefreshCw,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import type {Assignment, AssignmentStatus, Course, QuizItem} from '../../types/lms';
import {detectPrimaryBatch, extractCoursePeriod} from '../../lib/batch';
import {AssignmentSubmitModal} from '../AssignmentSubmitModal';
import {QuizRunnerModal} from '../QuizRunnerModal';
import {Card} from '../ui/card';
import {Button} from '../ui/button';
import {Input} from '../ui/input';
import {Switch} from '../ui/switch';
import {Tabs, TabsList, TabsTrigger} from '../ui/tabs';

interface AssignmentsViewProps {
  assignments: Assignment[];
  quizzes: QuizItem[];
  courses?: Course[];
  token: string | null;
  userId: number;
  syncing?: boolean;
  onRefresh?: () => void;
  onAssignmentStatusUpdated: (
    assignmentId: number,
    nextStatus: Assignment['status'],
    note?: string,
    grade?: string,
    submissionState?: Assignment['submissionState'],
  ) => void;
  onQuizAttempted?: (quizId: number, bestGrade?: string | null) => void;
  onOpenSignIn: () => void;
}

const STATUS_META: Record<AssignmentStatus, {label: string; dot: string; tone: string}> = {
  overdue: {
    label: 'Overdue',
    dot: 'bg-rose-500',
    tone: 'text-rose-600 dark:text-rose-300',
  },
  due_soon: {
    label: 'Due soon',
    dot: 'bg-amber-500',
    tone: 'text-amber-700 dark:text-amber-300',
  },
  upcoming: {
    label: 'Upcoming',
    dot: 'bg-sky-500',
    tone: 'text-sky-700 dark:text-sky-300',
  },
  submitted: {
    label: 'Submitted',
    dot: 'bg-emerald-500',
    tone: 'text-emerald-700 dark:text-emerald-300',
  },
  graded: {
    label: 'Graded',
    dot: 'bg-emerald-500',
    tone: 'text-emerald-700 dark:text-emerald-300',
  },
};

type ViewTab = 'all' | 'pending' | 'done' | 'quizzes';
type TaskSort = 'due_asc' | 'due_desc' | 'course' | 'title';

function formatRelativeDue(dueMs: number, status?: AssignmentStatus): string | null {
  if (!dueMs || dueMs <= 0) return null;
  if (status === 'submitted' || status === 'graded') return null;
  const diffMs = dueMs - Date.now();
  const absMin = Math.round(Math.abs(diffMs) / 60000);
  if (absMin < 60) {
    return diffMs < 0 ? `${absMin}m ago` : `in ${absMin}m`;
  }
  const absHrs = Math.round(absMin / 60);
  if (absHrs < 48) {
    return diffMs < 0 ? `${absHrs}h ago` : `in ${absHrs}h`;
  }
  const absDays = Math.round(absHrs / 24);
  return diffMs < 0 ? `${absDays}d ago` : `in ${absDays}d`;
}

function getAssignmentDisplayMeta(a: Assignment): {label: string; dot: string; tone: string} {
  if (a.status === 'graded') return STATUS_META.graded;
  if (a.status === 'submitted') return STATUS_META.submitted;
  if (a.submissionState === 'draft') {
    return {
      label: 'Draft saved',
      dot: 'bg-amber-500',
      tone: 'text-amber-700 dark:text-amber-300',
    };
  }
  if (a.submissionState === 'nosubmission') {
    return {
      label: 'No submission',
      dot: 'bg-slate-400',
      tone: 'text-muted-foreground',
    };
  }
  if (a.cutoffTimestamp && a.cutoffTimestamp < Date.now() && a.status === 'overdue') {
    return {
      label: 'Closed',
      dot: 'bg-slate-400',
      tone: 'text-muted-foreground',
    };
  }
  return STATUS_META[a.status];
}

export function AssignmentsView({
  assignments,
  quizzes,
  courses = [],
  token,
  userId,
  syncing = false,
  onRefresh,
  onAssignmentStatusUpdated,
  onQuizAttempted,
  onOpenSignIn,
}: AssignmentsViewProps) {
  const [tab, setTab] = useState<ViewTab>('all');
  const [courseFilter, setCourseFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<TaskSort>('due_desc');
  const [query, setQuery] = useState('');
  const [onlyMyBatch, setOnlyMyBatch] = useState(false);
  const [showPastQuizzes, setShowPastQuizzes] = useState(false);
  const [selected, setSelected] = useState<Assignment | null>(null);
  const [selectedQuiz, setSelectedQuiz] = useState<QuizItem | null>(null);

  const detectedBatch = useMemo(() => detectPrimaryBatch(courses), [courses]);

  const batchCourseIds = useMemo(() => {
    if (!detectedBatch) return null;
    const ids = new Set<number>();
    for (const c of courses) {
      if (c.enrolled && extractCoursePeriod(c) === detectedBatch) {
        ids.add(c.id);
      }
    }
    return ids.size > 0 ? ids : null;
  }, [courses, detectedBatch]);

  const scopedAssignments = useMemo(() => {
    if (!onlyMyBatch || !batchCourseIds) return assignments;
    return assignments.filter((a) => batchCourseIds.has(a.courseId));
  }, [assignments, onlyMyBatch, batchCourseIds]);

  const scopedQuizzes = useMemo(() => {
    if (!onlyMyBatch || !batchCourseIds) return quizzes;
    return quizzes.filter((q) => batchCourseIds.has(q.courseId));
  }, [quizzes, onlyMyBatch, batchCourseIds]);

  const courseOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of scopedAssignments) map.set(a.courseCode, a.courseName);
    for (const q of scopedQuizzes) map.set(q.courseCode, q.courseName);
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [scopedAssignments, scopedQuizzes]);

  const summary = useMemo(() => {
    let overdue = 0;
    let dueSoon = 0;
    let pending = 0;
    let done = 0;
    for (const a of scopedAssignments) {
      if (a.status === 'overdue') {
        overdue += 1;
        pending += 1;
      } else if (a.status === 'due_soon') {
        dueSoon += 1;
        pending += 1;
      } else if (a.status === 'upcoming') {
        pending += 1;
      } else {
        done += 1;
      }
    }
    return {overdue, dueSoon, pending, done};
  }, [scopedAssignments]);

  const sortAssignments = (items: Assignment[]) => {
    const sorted = [...items];
    if (sortBy === 'due_asc') {
      sorted.sort((a, b) => (a.dueTimestamp || Infinity) - (b.dueTimestamp || Infinity));
    }
    if (sortBy === 'due_desc') {
      sorted.sort((a, b) => (b.dueTimestamp || 0) - (a.dueTimestamp || 0));
    }
    if (sortBy === 'course') sorted.sort((a, b) => a.courseCode.localeCompare(b.courseCode));
    if (sortBy === 'title') sorted.sort((a, b) => a.title.localeCompare(b.title));
    return sorted;
  };

  const filteredAssignments = useMemo(() => {
    if (tab === 'quizzes') return [];
    const q = query.trim().toLowerCase();
    const list = scopedAssignments.filter((a) => {
      if (tab === 'pending' && (a.status === 'submitted' || a.status === 'graded')) return false;
      if (tab === 'done' && a.status !== 'submitted' && a.status !== 'graded') return false;
      if (courseFilter !== 'all' && a.courseCode !== courseFilter) return false;
      if (!q) return true;
      return (
        a.title.toLowerCase().includes(q) ||
        a.courseCode.toLowerCase().includes(q) ||
        a.courseName.toLowerCase().includes(q) ||
        a.brief.toLowerCase().includes(q)
      );
    });
    return sortAssignments(list);
  }, [scopedAssignments, tab, courseFilter, sortBy, query]);

  const groupedAssignments = useMemo(() => {
    const now = Date.now();
    const isClosedPast = (a: Assignment) =>
      Boolean(a.cutoffTimestamp && a.cutoffTimestamp < now && a.status === 'overdue');
    const isNoSub = (a: Assignment) => a.submissionState === 'nosubmission';

    const attention = filteredAssignments.filter(
      (a) =>
        !isNoSub(a) &&
        !isClosedPast(a) &&
        (a.status === 'overdue' || a.status === 'due_soon' || a.submissionState === 'draft'),
    );
    const upcoming = filteredAssignments.filter(
      (a) => a.status === 'upcoming' && a.submissionState !== 'draft' && !isNoSub(a),
    );
    const completed = filteredAssignments.filter(
      (a) =>
        a.status === 'submitted' ||
        a.status === 'graded' ||
        isClosedPast(a) ||
        isNoSub(a),
    );
    return {attention, upcoming, completed};
  }, [filteredAssignments]);

  function getQuizEffectiveStatus(qz: QuizItem): 'open' | 'upcoming' | 'closed' | 'attempted' {
    const nowSec = Math.floor(Date.now() / 1000);
    if (qz.timeOpen && qz.timeOpen > nowSec) return 'upcoming';
    if (qz.bestGrade || qz.status === 'attempted') return 'attempted';
    if (qz.timeClose && qz.timeClose > 0 && qz.timeClose <= nowSec) return 'closed';
    if (qz.status === 'closed') return 'closed';
    return 'open';
  }

  function getQuizDisplayMeta(qz: QuizItem): {
    label: string;
    subLabel: string;
    dot: string;
    tone: string;
    relative: string | null;
    isPast: boolean;
  } {
    const st = getQuizEffectiveStatus(qz);
    if (st === 'upcoming') {
      return {
        label: 'Opens soon',
        subLabel: `/${qz.maxGrade}`,
        dot: 'bg-sky-500',
        tone: 'text-sky-700 dark:text-sky-300',
        relative: qz.timeOpen ? formatRelativeDue(qz.timeOpen * 1000) : null,
        isPast: false,
      };
    }
    if (st === 'attempted') {
      return {
        label: 'Attempted',
        subLabel: qz.bestGrade ? `Best ${qz.bestGrade}` : `/${qz.maxGrade}`,
        dot: 'bg-emerald-500',
        tone: 'text-emerald-700 dark:text-emerald-300',
        relative: null,
        isPast: true,
      };
    }
    if (st === 'closed') {
      return {
        label: 'Closed',
        subLabel: `/${qz.maxGrade}`,
        dot: 'bg-slate-400',
        tone: 'text-muted-foreground',
        relative: qz.timeClose ? formatRelativeDue(qz.timeClose * 1000) : null,
        isPast: true,
      };
    }
    return {
      label: 'Open quiz',
      subLabel: `/${qz.maxGrade}`,
      dot: qz.timeClose && qz.timeClose * 1000 - Date.now() < 48 * 3600 * 1000 ? 'bg-amber-500' : 'bg-indigo-500',
      tone: 'text-indigo-700 dark:text-indigo-300',
      relative: qz.timeClose ? formatRelativeDue(qz.timeClose * 1000) : null,
      isPast: false,
    };
  }

  const filteredQuizzes = useMemo(() => {
    if (tab !== 'all' && tab !== 'quizzes') return [];
    const q = query.trim().toLowerCase();
    const nowSec = Math.floor(Date.now() / 1000);
    const list = scopedQuizzes.filter((item) => {
      if (courseFilter !== 'all' && item.courseCode !== courseFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.courseCode.toLowerCase().includes(q) ||
        item.courseName.toLowerCase().includes(q)
      );
    });

    const targetTime = (qz: QuizItem): number => {
      if (qz.timeOpen && qz.timeOpen > nowSec) return qz.timeOpen;
      if (qz.timeClose && qz.timeClose > nowSec) return qz.timeClose;
      return 0;
    };

    const sorted = [...list];
    if (sortBy === 'due_asc') {
      sorted.sort((a, b) => {
        const ta = targetTime(a);
        const tb = targetTime(b);
        if (ta > 0 && tb > 0) return ta - tb;
        if (ta > 0) return -1;
        if (tb > 0) return 1;
        return (b.timeClose || b.timeOpen || 0) - (a.timeClose || a.timeOpen || 0);
      });
    } else if (sortBy === 'due_desc') {
      sorted.sort(
        (a, b) => (b.timeClose || b.timeOpen || 0) - (a.timeClose || a.timeOpen || 0),
      );
    } else if (sortBy === 'course') {
      sorted.sort((a, b) => a.courseCode.localeCompare(b.courseCode));
    } else if (sortBy === 'title') {
      sorted.sort((a, b) => a.title.localeCompare(b.title));
    }
    return sorted;
  }, [scopedQuizzes, tab, courseFilter, sortBy, query]);

  const groupedQuizzes = useMemo(() => {
    const active: QuizItem[] = [];
    const past: QuizItem[] = [];
    for (const qz of filteredQuizzes) {
      const st = getQuizEffectiveStatus(qz);
      if (st === 'closed' || st === 'attempted') past.push(qz);
      else active.push(qz);
    }
    return {active, past};
  }, [filteredQuizzes]);

  const hasFilters =
    tab !== 'all' || courseFilter !== 'all' || query.trim().length > 0 || sortBy !== 'due_desc';

  function resetFilters() {
    setTab('all');
    setCourseFilter('all');
    setQuery('');
    setSortBy('due_desc');
  }

  function renderAssignmentRow(a: Assignment) {
    const meta = getAssignmentDisplayMeta(a);
    const relative =
      a.submissionState === 'nosubmission' ? null : formatRelativeDue(a.dueTimestamp, a.status);
    const attachCount = a.introAttachments?.length || 0;
    const isCompleted = a.status === 'submitted' || a.status === 'graded';

    return (
      <button
        key={a.id}
        type="button"
        onClick={() => setSelected(a)}
        className="group flex w-full items-center justify-between gap-4 px-5 py-4 text-left transition-colors first:rounded-t-[26px] last:rounded-b-[26px] hover:bg-white/50 dark:hover:bg-white/[0.045] cursor-pointer"
      >
        <div className="flex min-w-0 flex-1 items-start gap-3.5">
          <span
            aria-hidden="true"
            className={`mt-2 h-2 w-2 shrink-0 rounded-full ${meta.dot}`}
          />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
              <span className="font-mono font-medium text-foreground/75">{a.courseCode}</span>
              <span className="truncate">{a.courseName}</span>
            </div>
            <h3
              className={`mt-0.5 text-[15px] font-semibold tracking-tight leading-snug ${
                isCompleted ? 'text-foreground/85' : 'text-foreground'
              }`}
            >
              {a.title}
            </h3>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground tabular-nums">
              <span>{a.dueLabel}</span>
              {relative ? (
                <span className={`font-semibold ${meta.tone}`}>{relative}</span>
              ) : null}
              {attachCount > 0 ? (
                <span className="inline-flex items-center gap-1">
                  <Paperclip className="h-3 w-3" />
                  {attachCount}
                </span>
              ) : null}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-3">
          <div className="text-right">
            <p className={`text-xs font-semibold ${meta.tone}`}>{meta.label}</p>
            <p className="mt-0.5 font-mono text-[11px] text-muted-foreground tabular-nums">
              {a.grade ? a.grade : `/${a.maxGrade}`}
            </p>
          </div>
          <ChevronRight className="h-4 w-4 text-muted-foreground/60 transition-transform group-hover:translate-x-0.5 group-hover:text-foreground" />
        </div>
      </button>
    );
  }

  if (!token) {
    return (
      <Card className="flex flex-col items-center justify-center p-12 text-center sm:p-16">
        <div className="flex h-12 w-12 items-center justify-center rounded-[16px] bg-sky-500/12 text-sky-700 dark:bg-sky-400/15 dark:text-sky-300">
          <FileCheck2 className="h-5 w-5" />
        </div>
        <h1 className="mt-4 text-xl font-semibold tracking-tight">Assignments & Quizzes</h1>
        <p className="mt-2 max-w-md text-sm text-muted-foreground">
          Coursework due dates, file submissions, and quizzes are private to your account.
        </p>
        <Button type="button" className="mt-6" onClick={onOpenSignIn}>
          <LogIn className="h-4 w-4" />
          Sign in to load tasks
        </Button>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* Unified Header, Summary & Controls Card */}
      <Card className="p-6">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl font-semibold tracking-tight">Assignments & Quizzes</h1>
              {detectedBatch && batchCourseIds ? (
                <label
                  htmlFor="tasks-batch-toggle"
                  className="inline-flex cursor-pointer select-none items-center gap-2 rounded-[14px] bg-slate-900/5 px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:bg-slate-900/8 dark:bg-white/8 dark:hover:bg-white/12 whitespace-nowrap"
                >
                  <Switch
                    id="tasks-batch-toggle"
                    checked={onlyMyBatch}
                    onCheckedChange={setOnlyMyBatch}
                    aria-label={`Show only ${detectedBatch} tasks`}
                  />
                  <span>Only {detectedBatch}</span>
                </label>
              ) : null}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-muted-foreground tabular-nums">
              {summary.overdue > 0 ? (
                <button
                  type="button"
                  onClick={() => setTab('pending')}
                  className="font-semibold text-rose-600 hover:underline dark:text-rose-300 cursor-pointer"
                >
                  {summary.overdue} overdue
                </button>
              ) : null}
              {summary.dueSoon > 0 ? (
                <button
                  type="button"
                  onClick={() => setTab('pending')}
                  className="font-semibold text-amber-700 hover:underline dark:text-amber-300 cursor-pointer"
                >
                  {summary.dueSoon} due soon
                </button>
              ) : null}
              <span>{summary.pending} pending</span>
              <span>{summary.done} completed</span>
              <span>
                {scopedQuizzes.filter((q) => {
                  const st = getQuizEffectiveStatus(q);
                  return st === 'open' || st === 'upcoming';
                }).length}{' '}
                open/upcoming quizzes
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Tabs value={tab} onValueChange={(v) => setTab(v as ViewTab)}>
              <TabsList>
                <TabsTrigger value="all">
                  All{' '}
                  <span className="ml-1.5 opacity-65 tabular-nums">
                    {scopedAssignments.length + scopedQuizzes.length}
                  </span>
                </TabsTrigger>
                <TabsTrigger value="pending">
                  Pending <span className="ml-1.5 opacity-65 tabular-nums">{summary.pending}</span>
                </TabsTrigger>
                <TabsTrigger value="done">
                  Completed <span className="ml-1.5 opacity-65 tabular-nums">{summary.done}</span>
                </TabsTrigger>
                <TabsTrigger value="quizzes">
                  Quizzes{' '}
                  <span className="ml-1.5 opacity-65 tabular-nums">{scopedQuizzes.length}</span>
                </TabsTrigger>
              </TabsList>
            </Tabs>

            {onRefresh ? (
              <Button
                type="button"
                variant="secondary"
                size="icon"
                aria-label="Refresh tasks"
                onClick={onRefresh}
                disabled={syncing}
                className="h-9 w-9"
              >
                <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
              </Button>
            ) : null}
          </div>
        </div>

        {/* Search + Course + Sort */}
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search task title, brief, or course code…"
              className="h-10 pl-10 pr-9"
            />
            {query ? (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-foreground cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>

          <select
            aria-label="Filter by course"
            value={courseFilter}
            onChange={(e) => setCourseFilter(e.target.value)}
            className="h-10 max-w-[240px] rounded-full border border-slate-900/12 bg-white px-3.5 text-xs font-medium text-foreground focus-visible:border-[var(--primary)] focus-visible:outline-none dark:border-white/12 dark:bg-[#141d2b]"
          >
            <option value="all">All courses ({courseOptions.length})</option>
            {courseOptions.map(([code, name]) => (
              <option key={code} value={code}>
                {code} — {name.slice(0, 28)}
              </option>
            ))}
          </select>

          <select
            aria-label="Sort tasks"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as TaskSort)}
            className="h-10 rounded-full border border-slate-900/12 bg-white px-3.5 text-xs font-medium text-foreground focus-visible:border-[var(--primary)] focus-visible:outline-none dark:border-white/12 dark:bg-[#141d2b]"
          >
            <option value="due_desc">Due date: Latest</option>
            <option value="due_asc">Due date: Soonest</option>
            <option value="course">Course code</option>
            <option value="title">Title (A–Z)</option>
          </select>

          {hasFilters ? (
            <Button type="button" variant="ghost" size="sm" onClick={resetFilters} className="h-10">
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </Button>
          ) : null}
        </div>
      </Card>

      {/* Empty State */}
      {filteredAssignments.length === 0 && filteredQuizzes.length === 0 ? (
        <Card className="p-12 text-center">
          <p className="text-sm font-medium text-foreground">No tasks match your filters.</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Try clearing your search or switching back to all courses.
          </p>
          <Button type="button" variant="secondary" size="sm" className="mt-4" onClick={resetFilters}>
            <RotateCcw className="h-3.5 w-3.5" />
            Reset filters
          </Button>
        </Card>
      ) : (
        <div className="space-y-6">
          {/* Grouped Assignments */}
          {groupedAssignments.attention.length > 0 ? (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-rose-600 dark:text-rose-300">
                  Needs attention
                </h2>
                <span className="font-mono text-xs text-muted-foreground tabular-nums">
                  {groupedAssignments.attention.length}
                </span>
              </div>
              <Card className="divide-y divide-slate-900/6 p-0 dark:divide-white/8">
                {groupedAssignments.attention.map(renderAssignmentRow)}
              </Card>
            </section>
          ) : null}

          {groupedAssignments.upcoming.length > 0 ? (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Upcoming assignments
                </h2>
                <span className="font-mono text-xs text-muted-foreground tabular-nums">
                  {groupedAssignments.upcoming.length}
                </span>
              </div>
              <Card className="divide-y divide-slate-900/6 p-0 dark:divide-white/8">
                {groupedAssignments.upcoming.map(renderAssignmentRow)}
              </Card>
            </section>
          ) : null}

          {groupedAssignments.completed.length > 0 ? (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Completed assignments
                </h2>
                <span className="font-mono text-xs text-muted-foreground tabular-nums">
                  {groupedAssignments.completed.length}
                </span>
              </div>
              <Card className="divide-y divide-slate-900/6 p-0 dark:divide-white/8">
                {groupedAssignments.completed.map(renderAssignmentRow)}
              </Card>
            </section>
          ) : null}

          {/* Open & Upcoming Quizzes Section */}
          {groupedQuizzes.active.length > 0 ? (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                  Open & upcoming quizzes
                </h2>
                <span className="font-mono text-xs text-muted-foreground tabular-nums">
                  {groupedQuizzes.active.length}
                </span>
              </div>
              <Card className="divide-y divide-slate-900/6 p-0 dark:divide-white/8">
                {groupedQuizzes.active.map((qz) => {
                  const meta = getQuizDisplayMeta(qz);
                  return (
                    <button
                      key={qz.id}
                      type="button"
                      onClick={() => setSelectedQuiz(qz)}
                      className="group flex w-full items-center justify-between gap-4 px-5 py-4 text-left transition-colors first:rounded-t-[26px] last:rounded-b-[26px] hover:bg-white/50 dark:hover:bg-white/[0.045] cursor-pointer"
                    >
                      <div className="flex min-w-0 flex-1 items-start gap-3.5">
                        <span
                          aria-hidden="true"
                          className={`mt-2 h-2 w-2 shrink-0 rounded-full ${meta.dot}`}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                            <span className="font-mono font-medium text-foreground/75">
                              {qz.courseCode}
                            </span>
                            <span className="truncate">{qz.courseName}</span>
                          </div>
                          <h3 className="mt-0.5 text-[15px] font-semibold tracking-tight text-foreground leading-snug">
                            {qz.title}
                          </h3>
                          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground tabular-nums">
                            <span>{qz.dueLabel}</span>
                            {qz.openLabel ? <span>{qz.openLabel}</span> : null}
                            {meta.relative ? (
                              <span className={`font-semibold ${meta.tone}`}>{meta.relative}</span>
                            ) : null}
                          </div>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-3">
                        <div className="text-right">
                          <p className={`text-xs font-semibold ${meta.tone}`}>{meta.label}</p>
                          <p className="mt-0.5 font-mono text-[11px] text-muted-foreground tabular-nums">
                            {meta.subLabel}
                          </p>
                        </div>
                        <ChevronRight className="h-4 w-4 text-muted-foreground/60 transition-transform group-hover:translate-x-0.5 group-hover:text-foreground" />
                      </div>
                    </button>
                  );
                })}
              </Card>
            </section>
          ) : tab === 'quizzes' ? (
            <Card className="p-8 text-center">
              <p className="text-sm font-medium text-foreground">No open or upcoming quizzes</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {groupedQuizzes.past.length > 0
                  ? 'All matching quizzes are already closed or attempted.'
                  : 'No quizzes were returned for your current filters.'}
              </p>
            </Card>
          ) : null}

          {/* Past & Attempted Quizzes (collapsed by default so older quizzes never bury upcoming ones) */}
          {groupedQuizzes.past.length > 0 ? (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Past & attempted quizzes
                </h2>
                <button
                  type="button"
                  onClick={() => setShowPastQuizzes((prev) => !prev)}
                  className="text-xs font-medium text-sky-700 hover:underline dark:text-sky-300 cursor-pointer"
                >
                  {showPastQuizzes
                    ? 'Hide'
                    : `Show ${groupedQuizzes.past.length}`}
                </button>
              </div>
              {showPastQuizzes ? (
                <Card className="divide-y divide-slate-900/6 p-0 dark:divide-white/8">
                  {groupedQuizzes.past.map((qz) => {
                    const meta = getQuizDisplayMeta(qz);
                    return (
                      <button
                        key={qz.id}
                        type="button"
                        onClick={() => setSelectedQuiz(qz)}
                        className="group flex w-full items-center justify-between gap-4 px-5 py-4 text-left transition-colors first:rounded-t-[26px] last:rounded-b-[26px] hover:bg-white/50 dark:hover:bg-white/[0.045] cursor-pointer"
                      >
                        <div className="flex min-w-0 flex-1 items-start gap-3.5">
                          <span
                            aria-hidden="true"
                            className={`mt-2 h-2 w-2 shrink-0 rounded-full ${meta.dot}`}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                              <span className="font-mono font-medium text-foreground/75">
                                {qz.courseCode}
                              </span>
                              <span className="truncate">{qz.courseName}</span>
                            </div>
                            <h3 className="mt-0.5 text-[15px] font-semibold tracking-tight text-foreground/85 leading-snug">
                              {qz.title}
                            </h3>
                            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground tabular-nums">
                              <span>{qz.dueLabel}</span>
                              {meta.relative ? <span>{meta.relative}</span> : null}
                            </div>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-3">
                          <div className="text-right">
                            <p className={`text-xs font-semibold ${meta.tone}`}>{meta.label}</p>
                            <p className="mt-0.5 font-mono text-[11px] text-muted-foreground tabular-nums">
                              {meta.subLabel}
                            </p>
                          </div>
                          <ChevronRight className="h-4 w-4 text-muted-foreground/60 transition-transform group-hover:translate-x-0.5 group-hover:text-foreground" />
                        </div>
                      </button>
                    );
                  })}
                </Card>
              ) : null}
            </section>
          ) : null}
        </div>
      )}

      <AssignmentSubmitModal
        assignment={selected}
        token={token}
        userId={userId}
        onClose={() => setSelected(null)}
        onStatusUpdated={onAssignmentStatusUpdated}
      />

      <QuizRunnerModal
        quiz={selectedQuiz}
        token={token}
        userId={userId}
        onClose={() => setSelectedQuiz(null)}
        onQuizAttempted={onQuizAttempted}
      />
    </div>
  );
}
