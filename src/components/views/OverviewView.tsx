import {useEffect, useState} from 'react';
import {
  ArrowRight,
  Award,
  BookOpen,
  Cake,
  CalendarDays,
  ChevronRight,
  Clock,
  FileCheck2,
  FolderOpen,
  HelpCircle,
  Megaphone,
  MessageSquare,
} from 'lucide-react';
import {MEDIA_ASSETS} from '../../data/mockData';
import {extractCourseSemester, sortCoursesCurrentFirst} from '../../lib/batch';
import {extractSmartGreetingName} from '../../lib/greeting';
import {
  checkVaultBirthdayToday,
  readVaultGreetingName,
  type VaultStatus,
} from '../../lib/profileVault';
import type {
  Announcement,
  Assignment,
  BadgeItem,
  CalendarEvent,
  Course,
  CourseCategory,
  LmsPublicConfig,
  LmsUser,
  NavSection,
  QuizItem,
  RecentActivityItem,
} from '../../types/lms';
import {CourseImage} from '../CourseImage';
import {Card} from '../ui/card';
import {Button} from '../ui/button';
import {Progress} from '../ui/progress';

interface OverviewViewProps {
  user: LmsUser;
  vaultStatus?: VaultStatus;
  vaultVersion?: number;
  token: string | null;
  publicConfig: LmsPublicConfig | null;
  loadingPublic: boolean;
  courses: Course[];
  categories: CourseCategory[];
  assignments: Assignment[];
  quizzes?: QuizItem[];
  announcements: Announcement[];
  events: CalendarEvent[];
  badges: BadgeItem[];
  recentItems: RecentActivityItem[];
  onNavigate: (section: NavSection) => void;
  onOpenCourse: (course: Course) => void;
  onOpenCategory: (categoryId: number) => void;
  onOpenRecentItem?: (item: RecentActivityItem) => void;
  onOpenEvent?: (event: CalendarEvent) => void;
  onOpenSignIn: () => void;
}

export function OverviewView({
  user,
  vaultStatus = 'locked',
  vaultVersion = 0,
  courses,
  categories,
  assignments,
  quizzes = [],
  announcements,
  events,
  badges,
  recentItems,
  onNavigate,
  onOpenCourse,
  onOpenCategory,
  onOpenRecentItem,
  onOpenEvent,
  onOpenSignIn,
}: OverviewViewProps) {
  const [firstName, setFirstName] = useState<string>(() => extractSmartGreetingName(user.fullname));
  const [birthdayToday, setBirthdayToday] = useState(false);

  // Just-in-time session-gated vault lookup: only fetches greeting name and a boolean birthday flag
  useEffect(() => {
    let cancelled = false;
    if (!user.isLive || vaultStatus !== 'unlocked') {
      setFirstName(extractSmartGreetingName(user.fullname));
      setBirthdayToday(false);
      return;
    }

    Promise.all([
      readVaultGreetingName(user.fullname),
      checkVaultBirthdayToday(),
    ]).then(([resolvedName, isBday]) => {
      if (cancelled) return;
      setFirstName(resolvedName);
      setBirthdayToday(isBday);
    });

    return () => {
      cancelled = true;
    };
  }, [user.isLive, user.fullname, vaultStatus, vaultVersion]);
  const enrolledCourses = sortCoursesCurrentFirst(courses.filter((c) => c.enrolled));
  const nowSec = Math.floor(Date.now() / 1000);
  const pendingAssignments = assignments.filter(
    (a) => a.status === 'due_soon' || a.status === 'upcoming' || a.status === 'overdue',
  );
  const upcomingQuizzes = quizzes.filter((q) => {
    if (q.bestGrade || q.status === 'attempted' || q.status === 'closed') return false;
    if (q.timeClose && q.timeClose <= nowSec) return false;
    return true;
  });
  const upcomingFeed = [
    ...pendingAssignments.map((a) => ({
      key: `assign-${a.id}`,
      kind: 'assign' as const,
      title: a.title,
      courseCode: a.courseCode,
      courseName: a.courseName,
      dueLabel: a.dueLabel,
      tone:
        a.status === 'overdue'
          ? 'text-rose-600 dark:text-rose-300'
          : a.status === 'due_soon'
            ? 'text-amber-700 dark:text-amber-300'
            : 'text-muted-foreground',
      sortMs:
        a.dueTimestamp && a.dueTimestamp > Date.now()
          ? a.dueTimestamp
          : a.dueTimestamp > 0
            ? a.dueTimestamp
            : Number.MAX_SAFE_INTEGER,
    })),
    ...upcomingQuizzes.map((q) => {
      const targetSec =
        q.timeOpen && q.timeOpen > nowSec
          ? q.timeOpen
          : q.timeClose && q.timeClose > nowSec
            ? q.timeClose
            : 0;
      return {
        key: `quiz-${q.id}`,
        kind: 'quiz' as const,
        title: q.title,
        courseCode: q.courseCode,
        courseName: q.courseName,
        dueLabel: q.dueLabel,
        tone:
          q.status === 'upcoming'
            ? 'text-sky-700 dark:text-sky-300'
            : 'text-indigo-700 dark:text-indigo-300',
        sortMs: targetSec ? targetSec * 1000 : Number.MAX_SAFE_INTEGER - 1,
      };
    }),
  ].sort((a, b) => {
    const aUndated = a.sortMs >= Number.MAX_SAFE_INTEGER - 1;
    const bUndated = b.sortMs >= Number.MAX_SAFE_INTEGER - 1;
    if (aUndated && bUndated) return 0;
    if (aUndated) return 1;
    if (bUndated) return -1;
    return b.sortMs - a.sortMs;
  });
  const avgProgress =
    enrolledCourses.length > 0
      ? Math.round(enrolledCourses.reduce((sum, c) => sum + c.progress, 0) / enrolledCourses.length)
      : 0;
  const latestNotice = announcements[0] ?? null;

  function renderModIcon(modname: string) {
    if (modname === 'assign') {
      return (
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] bg-amber-500/12 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300">
          <FileCheck2 className="h-4 w-4" />
        </div>
      );
    }
    if (modname === 'quiz') {
      return (
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] bg-indigo-500/12 text-indigo-700 dark:bg-indigo-400/15 dark:text-indigo-300">
          <HelpCircle className="h-4 w-4" />
        </div>
      );
    }
    if (modname === 'forum') {
      return (
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] bg-sky-500/12 text-sky-700 dark:bg-sky-400/15 dark:text-sky-300">
          <MessageSquare className="h-4 w-4" />
        </div>
      );
    }
    return (
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] bg-slate-900/[0.06] text-slate-600 dark:bg-white/10 dark:text-slate-300">
        <FolderOpen className="h-4 w-4" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Cinematic Architectural Glass Hero */}
      <section className="relative overflow-hidden rounded-[36px] border border-white/40 shadow-[0_24px_64px_-24px_rgba(15,23,42,0.34)] dark:border-white/18 dark:shadow-[0_28px_72px_-24px_rgba(2,6,23,0.68)]">
        <img
          src={MEDIA_ASSETS.campusHero}
          alt="Faculty of Technology, University of Colombo"
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover object-center"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-slate-950/72 via-slate-950/38 to-slate-950/10" />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/64 via-transparent to-slate-950/12" />

        <div className="relative flex min-h-[250px] flex-col justify-between gap-6 p-7 sm:min-h-[280px] sm:p-9 lg:flex-row lg:items-end lg:p-10">
          <div className="max-w-2xl">
            <p className="flex flex-wrap items-center gap-2 text-xs font-medium tracking-wide text-white/75">
              <span>Faculty of Technology · University of Colombo</span>
              {birthdayToday ? (
                <span className="inline-flex items-center gap-1.5 text-amber-200">
                  <Cake className="h-3.5 w-3.5" />
                  Birthday today
                </span>
              ) : null}
            </p>
            <h1 className="mt-2 text-balance text-[clamp(2rem,3.6vw,3rem)] font-bold leading-[1.08] tracking-[-0.025em] text-white">
              {user.isLive
                ? birthdayToday
                  ? `Happy Birthday, ${firstName}!`
                  : `Welcome back, ${firstName}`
                : 'Welcome to LMS Technology'}
            </h1>
            <p className="mt-2.5 max-w-xl text-pretty text-sm leading-relaxed text-white/80 sm:text-[15px]">
              {user.isLive
                ? birthdayToday
                  ? `Wishing you a wonderful year ahead · ${enrolledCourses.length} courses · ${pendingAssignments.length} pending tasks`
                  : `${enrolledCourses.length} enrolled courses · ${pendingAssignments.length} pending tasks · ${avgProgress}% average progress`
                : 'Sign in with your university account to sync courses, assignments, and grades.'}
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              {user.isLive ? (
                <>
                  <Button
                    type="button"
                    size="default"
                    onClick={() => onNavigate('courses')}
                    className="rounded-full bg-white px-5 text-slate-950 shadow-lg hover:bg-white/92 dark:bg-white dark:text-slate-950"
                  >
                    Browse courses
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="glass"
                    size="default"
                    onClick={() => onNavigate('assignments')}
                    className="rounded-full border-white/25 bg-white/14 px-5 text-white backdrop-blur-xl hover:bg-white/24 dark:border-white/20 dark:bg-white/14 dark:hover:bg-white/24"
                  >
                    View tasks
                  </Button>
                </>
              ) : (
                <Button
                  type="button"
                  size="default"
                  onClick={onOpenSignIn}
                  className="rounded-full bg-white px-5 text-slate-950 shadow-lg hover:bg-white/92"
                >
                  Sign in
                  <ArrowRight className="h-4 w-4" />
                </Button>
              )}
            </div>
          </div>

          {latestNotice ? (
            <button
              type="button"
              onClick={() => onNavigate('announcements')}
              className="group flex w-full max-w-sm items-center gap-3.5 rounded-full border border-white/30 bg-slate-950/32 px-4 py-3 text-left shadow-[inset_0_1px_0_rgba(255,255,255,0.42)] backdrop-blur-2xl transition-all duration-200 hover:border-white/45 hover:bg-slate-950/46 cursor-pointer"
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/18 text-white">
                <Megaphone className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-medium text-white/65 tabular-nums">
                  Latest notice · {latestNotice.date}
                </p>
                <p className="truncate text-sm font-semibold text-white">{latestNotice.title}</p>
              </div>
              <ChevronRight className="h-4 w-4 shrink-0 text-white/75 transition-transform group-hover:translate-x-0.5 group-hover:text-white" />
            </button>
          ) : null}
        </div>
      </section>

      {/* Full-Width Single-Elevation Frosted Metric Strip */}
      {user.isLive ? (
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <button
            type="button"
            onClick={() => onNavigate('courses')}
            className="surface-solid glass-interactive flex items-center justify-between rounded-[26px] p-5 text-left cursor-pointer"
          >
            <div>
              <p className="text-xs font-medium text-muted-foreground">Enrolled courses</p>
              <p className="mt-1.5 text-3xl font-bold tracking-[-0.03em] tabular-nums text-foreground">
                {enrolledCourses.length}
              </p>
            </div>
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--accent-surface)] text-[var(--accent-foreground)]">
              <BookOpen className="h-5 w-5" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('assignments')}
            className="surface-solid glass-interactive flex items-center justify-between rounded-[26px] p-5 text-left cursor-pointer"
          >
            <div>
              <p className="text-xs font-medium text-muted-foreground">Pending tasks</p>
              <p className="mt-1.5 text-3xl font-bold tracking-[-0.03em] tabular-nums text-foreground">
                {pendingAssignments.length}
              </p>
            </div>
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#ff9500]/14 text-[#e08200] dark:bg-[#ff9f0a]/20 dark:text-[#ffb340]">
              <FileCheck2 className="h-5 w-5" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('grades')}
            className="surface-solid glass-interactive flex items-center justify-between rounded-[26px] p-5 text-left cursor-pointer"
          >
            <div>
              <p className="text-xs font-medium text-muted-foreground">Average progress</p>
              <p className="mt-1.5 text-3xl font-bold tracking-[-0.03em] tabular-nums text-foreground">
                {avgProgress}%
              </p>
            </div>
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#34c759]/14 text-[#249e44] dark:bg-[#30d158]/20 dark:text-[#4ade80]">
              <Award className="h-5 w-5" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('calendar')}
            className="surface-solid glass-interactive flex items-center justify-between rounded-[26px] p-5 text-left cursor-pointer"
          >
            <div>
              <p className="text-xs font-medium text-muted-foreground">Upcoming events</p>
              <p className="mt-1.5 text-3xl font-bold tracking-[-0.03em] tabular-nums text-foreground">
                {events.length}
              </p>
            </div>
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#5856d6]/14 text-[#5856d6] dark:bg-[#5e5ce6]/22 dark:text-[#8e8cff]">
              <CalendarDays className="h-5 w-5" />
            </div>
          </button>
        </section>
      ) : null}

      {/* Asymmetric Translucent Bento Grid */}
      <div className="grid gap-6 xl:grid-cols-12">
        {/* Left Main Column */}
        <div className="space-y-6 xl:col-span-8">
          {user.isLive ? (
            <Card className="p-6 sm:p-7">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold tracking-tight text-foreground">
                    Your courses
                  </h2>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Jump back into active modules and lecture materials
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => onNavigate('courses')}
                >
                  View all
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>

              {enrolledCourses.length === 0 ? (
                <p className="py-10 text-center text-sm text-muted-foreground">
                  No enrolled courses loaded yet.
                </p>
              ) : (
                <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {enrolledCourses.slice(0, 6).map((course) => (
                    <button
                      key={course.id}
                      type="button"
                      onClick={() => onOpenCourse(course)}
                      className="surface-inset glass-interactive group flex flex-col overflow-hidden rounded-[22px] text-left cursor-pointer"
                    >
                      <div className="relative h-32 overflow-hidden">
                        <CourseImage
                          src={course.coverImage}
                          alt={course.fullname}
                          label={course.code}
                          className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/78 via-slate-950/20 to-transparent" />
                        <div className="absolute inset-x-3.5 bottom-2.5 flex items-center justify-between gap-2 text-[11px] font-medium text-white/95">
                          <span className="truncate">{course.code}</span>
                          {extractCourseSemester(course).shortLabel ? (
                            <span className="shrink-0 opacity-90">
                              {extractCourseSemester(course).shortLabel}
                            </span>
                          ) : null}
                        </div>
                      </div>
                      <div className="flex flex-1 flex-col justify-between p-4">
                        <h3 className="line-clamp-2 text-sm font-semibold leading-snug text-foreground">
                          {course.fullname}
                        </h3>
                        <div className="mt-3.5 space-y-1.5">
                          <div className="flex items-center justify-between text-[11px] tabular-nums">
                            <span className="text-muted-foreground">Progress</span>
                            <span className="font-semibold text-foreground">
                              {course.progress}%
                            </span>
                          </div>
                          <Progress value={course.progress} className="h-1.5" />
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </Card>
          ) : (
            <Card className="p-6 sm:p-7">
              <h2 className="text-lg font-semibold tracking-tight text-foreground">
                Course categories
              </h2>
              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {categories.slice(0, 6).map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => onOpenCategory(cat.id)}
                    className="rounded-[20px] bg-white/25 p-4 text-left transition-colors hover:bg-white/45 dark:bg-white/[0.06] dark:hover:bg-white/[0.1] cursor-pointer"
                  >
                    <p className="text-sm font-semibold text-foreground">{cat.shortLabel}</p>
                    <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{cat.name}</p>
                  </button>
                ))}
              </div>
            </Card>
          )}

          {/* Upcoming Tasks with Clean Hairline Dividers */}
          <Card className="p-6 sm:p-7">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold tracking-tight text-foreground">
                  Upcoming tasks
                </h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Pending and upcoming assignments across your courses
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => onNavigate('assignments')}
              >
                All tasks
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>

            {upcomingFeed.length === 0 ? (
              <div className="mt-5 py-8 text-center">
                <p className="text-sm font-medium text-foreground">All caught up</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  No pending deadlines or upcoming quizzes right now.
                </p>
              </div>
            ) : (
              <div className="mt-4 divide-y divide-slate-900/7 dark:divide-white/8">
                {upcomingFeed.slice(0, 6).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => onNavigate('assignments')}
                    className="flex w-full items-center justify-between gap-4 py-3.5 text-left transition-opacity hover:opacity-75 cursor-pointer"
                  >
                    <div className="flex min-w-0 items-center gap-3.5">
                      {renderModIcon(item.kind)}
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-foreground">
                          {item.title}
                        </p>
                        <p className="truncate text-xs text-muted-foreground">
                          {item.courseCode} · {item.courseName}
                        </p>
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <span
                        className={`inline-flex items-center gap-1.5 text-xs font-medium tabular-nums ${item.tone}`}
                      >
                        <Clock className="h-3.5 w-3.5" />
                        {item.dueLabel}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </Card>
        </div>

        {/* Right Translucent Pane Column */}
        <div className="space-y-6 xl:col-span-4">
          <Card className="p-6">
            <h2 className="text-base font-semibold tracking-tight text-foreground">
              Recent activity
            </h2>
            {recentItems.length === 0 ? (
              <p className="mt-4 text-xs text-muted-foreground">No recent items yet.</p>
            ) : (
              <div className="mt-3 divide-y divide-slate-900/7 dark:divide-white/8">
                {recentItems.slice(0, 6).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onOpenRecentItem?.(item)}
                    className="flex w-full items-center gap-3 py-3 text-left transition-opacity hover:opacity-75 cursor-pointer"
                  >
                    {renderModIcon(item.modname)}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-foreground">{item.name}</p>
                      <p className="truncate text-xs text-muted-foreground">{item.courseName}</p>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground/60" />
                  </button>
                ))}
              </div>
            )}
          </Card>

          <Card className="p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold tracking-tight text-foreground">
                Upcoming events
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('calendar')}
                className="text-xs font-medium text-sky-700 hover:underline dark:text-sky-300 cursor-pointer"
              >
                Calendar
              </button>
            </div>
            {events.length === 0 ? (
              <p className="mt-4 text-xs text-muted-foreground">No upcoming events.</p>
            ) : (
              <div className="mt-3 divide-y divide-slate-900/7 dark:divide-white/8">
                {events.slice(0, 4).map((ev) => (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => (onOpenEvent ? onOpenEvent(ev) : onNavigate('calendar'))}
                    className="flex w-full items-center justify-between gap-3 py-3 text-left transition-opacity hover:opacity-75 cursor-pointer"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-foreground">{ev.title}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                        {ev.dateIso} · {ev.timeLabel} · {ev.courseCode}
                      </p>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground/60" />
                  </button>
                ))}
              </div>
            )}
          </Card>

          <Card className="p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold tracking-tight text-foreground">Notices</h2>
              <button
                type="button"
                onClick={() => onNavigate('announcements')}
                className="text-xs font-medium text-sky-700 hover:underline dark:text-sky-300 cursor-pointer"
              >
                View all
              </button>
            </div>
            {announcements.length === 0 ? (
              <p className="mt-4 text-xs text-muted-foreground">No notices loaded.</p>
            ) : (
              <div className="mt-3 divide-y divide-slate-900/7 dark:divide-white/8">
                {announcements.slice(0, 3).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onNavigate('announcements')}
                    className="flex w-full items-start gap-2.5 py-3 text-left transition-opacity hover:opacity-75 cursor-pointer"
                  >
                    <Megaphone className="mt-0.5 h-4 w-4 shrink-0 text-sky-600 dark:text-sky-300" />
                    <div className="min-w-0">
                      <p className="line-clamp-2 text-sm font-medium text-foreground">
                        {item.title}
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {item.author} · {item.date}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </Card>

          {badges.length > 0 ? (
            <Card className="p-6">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold tracking-tight text-foreground">
                  Latest badges
                </h2>
                <Award className="h-4 w-4 text-muted-foreground" />
              </div>
              <div className="mt-3 space-y-3">
                {badges.slice(0, 3).map((b) => (
                  <div key={b.id} className="flex items-center gap-3">
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] bg-gradient-to-br ${b.accent} text-white shadow-sm`}
                    >
                      <Award className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-foreground">{b.name}</p>
                      <p className="truncate text-xs text-muted-foreground">{b.dateEarned}</p>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  );
}
