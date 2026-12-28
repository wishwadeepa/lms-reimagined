import {useEffect, useState} from 'react';
import {
  Bell,
  BookOpen,
  CalendarDays,
  FileCheck2,
  FolderOpen,
  GraduationCap,
  LayoutDashboard,
  LogIn,
  LogOut,
  Megaphone,
  Menu,
  MessageCircle,
  Moon,
  RefreshCw,
  Sun,
  UserCircle2,
} from 'lucide-react';
import {Toaster, toast} from 'sonner';
import {EMPTY_SNAPSHOT, GUEST_USER} from './data/mockData';
import type {
  Assignment,
  CalendarEvent,
  Course,
  LmsPublicConfig,
  LmsStateSnapshot,
  LmsUser,
  MessageConversation,
  NavSection,
  NotificationItem,
  QuizItem,
  RecentActivityItem,
} from './types/lms';
import {
  createPersonalCalendarEvent,
  deletePersonalCalendarEvent,
  fetchCalendarExportUrl,
  fetchLivePublicAnnouncements,
  fetchPublicCategories,
  fetchPublicConfig,
  fetchPublicHome,
  hydrateLiveLmsData,
  markAllNotificationsReadLive,
  markNotificationReadLive,
  toggleCourseFavourite,
} from './services/moodleApi';
import {LoginModal} from './components/LoginModal';
import {PublicHomeView} from './components/PublicHomeView';
import {CourseDetailModal} from './components/CourseDetailModal';
import {NotificationsDrawer} from './components/NotificationsDrawer';
import {AssignmentSubmitModal} from './components/AssignmentSubmitModal';
import {QuizRunnerModal} from './components/QuizRunnerModal';
import {OverviewView} from './components/views/OverviewView';
import {CoursesView} from './components/views/CoursesView';
import {AssignmentsView} from './components/views/AssignmentsView';
import {CalendarView} from './components/views/CalendarView';
import {AnnouncementsView} from './components/views/AnnouncementsView';
import {GradesView} from './components/views/GradesView';
import {MessagesView} from './components/views/MessagesView';
import {FilesView} from './components/views/FilesView';
import {ProfileView} from './components/views/ProfileView';
import {Button} from './components/ui/button';
import {UserAvatar} from './components/ui/avatar';
import {Separator} from './components/ui/separator';
import {Sheet, SheetContent, SheetDescription, SheetTitle} from './components/ui/sheet';
import {loadBatchPreference, saveBatchPreference} from './lib/batch';
import {getBackdropById, loadBackdropPreference, saveBackdropPreference} from './lib/backdrop';
import {
  applyWallpaperAccent,
  extractWallpaperAccent,
  getDefaultAccentPalette,
  type WallpaperAccentPalette,
} from './lib/accentTheme';
import {
  clearStoredProfileVault,
  lockProfileVault,
  type VaultStatus,
} from './lib/profileVault';
import {BackdropLayer} from './components/BackdropLayer';

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  {id: 'overview', label: 'Overview', icon: LayoutDashboard},
  {id: 'courses', label: 'Courses', icon: BookOpen},
  {id: 'assignments', label: 'Tasks', icon: FileCheck2},
  {id: 'messages', label: 'Messages', icon: MessageCircle},
  {id: 'files', label: 'Files', icon: FolderOpen},
  {id: 'calendar', label: 'Calendar', icon: CalendarDays},
  {id: 'announcements', label: 'Notices', icon: Megaphone},
  {id: 'grades', label: 'Grades', icon: GraduationCap},
  {id: 'profile', label: 'Profile', icon: UserCircle2},
];

const MOBILE_PRIMARY_IDS: NavSection[] = ['overview', 'courses', 'assignments', 'calendar'];
const MOBILE_PRIMARY_ITEMS = MOBILE_PRIMARY_IDS.map(
  (id) => NAV_ITEMS.find((item) => item.id === id)!,
);
const MOBILE_PANEL_ITEMS = NAV_ITEMS.filter((item) => !MOBILE_PRIMARY_IDS.includes(item.id));

const THEME_STORAGE_KEY = 'lms_theme_preference_v1';

function loadThemePreference(): boolean {
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === 'light') return false;
    if (stored === 'dark') return true;
  } catch {
    // Ignore storage access errors
  }
  return true;
}

export default function App() {
  const [dark, setDark] = useState<boolean>(() => loadThemePreference());
  const [backdropId, setBackdropId] = useState<string>(() => loadBackdropPreference());
  const [accentPalette, setAccentPalette] = useState<WallpaperAccentPalette>(() =>
    getDefaultAccentPalette(),
  );
  const [section, setSection] = useState<NavSection>('overview');
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<LmsUser>(GUEST_USER);
  const [snapshot, setSnapshot] = useState<LmsStateSnapshot>(EMPTY_SNAPSHOT);
  const [publicConfig, setPublicConfig] = useState<LmsPublicConfig | null>(null);
  const [publicSitename, setPublicSitename] = useState(
    'Online Learning Management System, Faculty of Technology, University of Colombo',
  );
  const [publicBannerUrl, setPublicBannerUrl] = useState<string | null>(null);
  const [loadingPublic, setLoadingPublic] = useState(true);
  const [selectedPublicCategoryId, setSelectedPublicCategoryId] = useState<number | null>(null);

  const [loginOpen, setLoginOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeCourse, setActiveCourse] = useState<Course | null>(null);
  const [courseModalAssignment, setCourseModalAssignment] = useState<Assignment | null>(null);
  const [courseModalQuiz, setCourseModalQuiz] = useState<QuizItem | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [myBatchOnly, setMyBatchOnly] = useState(true);
  const [batchOverride, setBatchOverride] = useState<string | null>(null);
  const [loadedPrefFor, setLoadedPrefFor] = useState<string | null>(null);
  const [vaultStatus, setVaultStatus] = useState<VaultStatus>('locked');
  const [vaultVersion, setVaultVersion] = useState(0);

  // Restore dynamic per-account batch preferences whenever a student signs in
  useEffect(() => {
    if (!user.isLive || !user.username) {
      setMyBatchOnly(true);
      setBatchOverride(null);
      setLoadedPrefFor(null);
      lockProfileVault();
      setVaultStatus('locked');
      return;
    }
    const pref = loadBatchPreference(user.username);
    setMyBatchOnly(pref.myBatchOnly);
    setBatchOverride(pref.batchOverride);
    setLoadedPrefFor(user.username);
  }, [user.isLive, user.username]);

  useEffect(() => {
    if (!user.isLive || !user.username || loadedPrefFor !== user.username) return;
    saveBatchPreference(user.username, {myBatchOnly, batchOverride});
  }, [user.isLive, user.username, loadedPrefFor, myBatchOnly, batchOverride]);

  // Sync Tailwind v4 dark class on <html> and persist preference
  useEffect(() => {
    const root = document.documentElement;
    if (dark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, dark ? 'dark' : 'light');
    } catch {
      // Ignore storage access errors
    }
  }, [dark]);

  // Persist selected backdrop across reloads and extract matching accent palette
  useEffect(() => {
    saveBackdropPreference(backdropId);
    let cancelled = false;
    const backdrop = getBackdropById(backdropId);

    void extractWallpaperAccent(backdrop.imageUrl).then((palette) => {
      if (!cancelled) {
        setAccentPalette(palette);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [backdropId]);

  // Apply extracted wallpaper accent variables for the active light/dark mode
  useEffect(() => {
    applyWallpaperAccent(accentPalette, dark);
  }, [accentPalette, dark]);

  function handleChangeBackdrop(nextId: string) {
    saveBackdropPreference(nextId);
    setBackdropId(nextId);
  }

  function handleVaultUpdated() {
    setVaultVersion((v) => v + 1);
  }

  function handleResetVault() {
    if (user.username) {
      clearStoredProfileVault(user.username);
    } else {
      lockProfileVault();
    }
    setVaultStatus('locked');
    setVaultVersion((v) => v + 1);
    toast.message('Encrypted vault cleared. Sign in again to create a fresh vault.');
  }

  function handleAvatarUpdated(nextAvatarUrl: string) {
    setUser((prev) => ({...prev, avatarUrl: nextAvatarUrl}));
  }

  async function refreshPublicPortalData() {
    setLoadingPublic(true);
    try {
      const [cfg, home, liveCategories] = await Promise.all([
        fetchPublicConfig(),
        fetchPublicHome(),
        fetchPublicCategories(),
      ]);
      if (cfg) setPublicConfig(cfg);
      if (home) {
        if (home.sitename) setPublicSitename(home.sitename);
        setPublicBannerUrl(home.bannerUrl);
      }
      setSnapshot((prev) => ({
        ...prev,
        ...(home?.announcements ? {announcements: home.announcements} : {}),
        ...(liveCategories ? {categories: liveCategories} : {}),
      }));
    } finally {
      setLoadingPublic(false);
    }
  }

  // Live hydration of real public LMS config, categories, and announcements before login
  useEffect(() => {
    void refreshPublicPortalData();
  }, []);

  const unreadCount = snapshot.notifications.filter((n) => !n.read).length;
  const unreadMessages = snapshot.conversations.reduce((sum, c) => sum + (c.unreadCount || 0), 0);

  async function syncAccountData(activeToken: string, activeUser: LmsUser) {
    setSyncing(true);
    try {
      const livePatch = await hydrateLiveLmsData(activeToken, activeUser);
      setSnapshot((prev) => ({
        ...prev,
        ...livePatch,
      }));
      toast.success(`Synced live data for ${activeUser.fullname}.`);
    } catch {
      toast.error('Connected, but some LMS modules could not be loaded.');
    } finally {
      setSyncing(false);
    }
  }

  async function handleSignedIn(
    nextToken: string,
    nextUser: LmsUser,
    nextVaultStatus: VaultStatus,
  ) {
    setToken(nextToken);
    setUser(nextUser);
    setVaultStatus(nextVaultStatus);
    setVaultVersion((v) => v + 1);
    if (nextVaultStatus === 'key_mismatch') {
      toast.message('Your encrypted profile could not be unlocked with this sign-in.');
    }
    await syncAccountData(nextToken, nextUser);
  }

  function handleSignOut() {
    lockProfileVault();
    setVaultStatus('locked');
    setVaultVersion((v) => v + 1);
    setToken(null);
    setUser(GUEST_USER);
    setSnapshot((prev) => ({
      ...EMPTY_SNAPSHOT,
      announcements: prev.announcements,
      categories: prev.categories,
    }));
    setActiveCourse(null);
    toast.message('Signed out. Vault locked and showing public portal data.');
    void refreshPublicPortalData();
  }

  function handleOpenPublicCategory(categoryId: number) {
    setSelectedPublicCategoryId(categoryId);
    setSection('courses');
  }

  async function handleRefreshAnnouncements() {
    setSyncing(true);
    const liveItems = await fetchLivePublicAnnouncements();
    setSyncing(false);
    if (liveItems) {
      setSnapshot((prev) => ({...prev, announcements: liveItems}));
      toast.success('Announcements updated from lms.tech.cmb.ac.lk.');
    } else {
      toast.error('Unable to reach lms.tech.cmb.ac.lk right now.');
    }
  }

  function handleToggleModuleLocal(courseId: number, moduleId: number, completed: boolean) {
    setSnapshot((prev) => ({
      ...prev,
      courses: prev.courses.map((c) => {
        if (c.id !== courseId || !c.sections) return c;
        const nextSections = c.sections.map((sec) => ({
          ...sec,
          modules: sec.modules.map((m) => (m.id === moduleId ? {...m, completed} : m)),
        }));
        const all = nextSections.flatMap((s) => s.modules);
        const tracked = all.filter((m) => m.tracking);
        const pool = tracked.length > 0 ? tracked : all;
        const done = pool.filter((m) => m.completed).length;
        return {
          ...c,
          sections: nextSections,
          progress: pool.length > 0 ? Math.round((done / pool.length) * 100) : c.progress,
        };
      }),
    }));
  }

  function handleCourseProgressUpdated(courseId: number, progress: number) {
    const clamped = Math.max(0, Math.min(100, Math.round(progress)));
    setSnapshot((prev) => ({
      ...prev,
      courses: prev.courses.map((c) => (c.id === courseId ? {...c, progress: clamped} : c)),
    }));
    setActiveCourse((prev) => (prev && prev.id === courseId ? {...prev, progress: clamped} : prev));
  }

  async function handleToggleStar(courseId: number, starred: boolean) {
    setSnapshot((prev) => ({
      ...prev,
      courses: prev.courses.map((c) => (c.id === courseId ? {...c, starred} : c)),
    }));
    if (token) {
      const ok = await toggleCourseFavourite(token, courseId, starred);
      if (ok) {
        toast.success(starred ? 'Added to starred courses.' : 'Removed from starred courses.');
      } else {
        toast.error('Updated locally; could not sync star to LMS.');
      }
    }
  }

  function handleAssignmentStatusUpdated(
    assignmentId: number,
    nextStatus: Assignment['status'],
    note?: string,
    grade?: string,
    submissionState?: Assignment['submissionState'],
  ) {
    setSnapshot((prev) => ({
      ...prev,
      assignments: prev.assignments.map((a) =>
        a.id === assignmentId
          ? {
              ...a,
              status: nextStatus,
              ...(note !== undefined ? {submissionNote: note} : {}),
              ...(grade !== undefined ? {grade} : {}),
              ...(submissionState !== undefined ? {submissionState} : {}),
            }
          : a,
      ),
    }));
  }

  function handleQuizAttempted(quizId: number, bestGrade?: string | null) {
    setSnapshot((prev) => ({
      ...prev,
      quizzes: prev.quizzes.map((q) => {
        if (q.id !== quizId) return q;
        const nextGrade = bestGrade ?? q.bestGrade;
        if (q.status === 'attempted' && nextGrade === q.bestGrade) return q;
        return {
          ...q,
          status: 'attempted',
          ...(nextGrade ? {bestGrade: nextGrade} : {}),
        };
      }),
    }));
  }

  function handleUpdateConversations(
    updater: (prev: MessageConversation[]) => MessageConversation[],
  ) {
    setSnapshot((prev) => ({...prev, conversations: updater(prev.conversations)}));
  }

  async function handleAddCalendarEvent(input: {
    name: string;
    description: string;
    dateIso: string;
  }) {
    let createdId = Date.now();
    if (token) {
      const liveId = await createPersonalCalendarEvent(token, input);
      if (liveId) {
        createdId = liveId;
        toast.success('Event added to your Moodle calendar.');
      } else {
        toast.message('Saved locally; Moodle calendar creation was unavailable.');
      }
    } else {
      toast.success('Local reminder added for this session.');
    }
    setSnapshot((prev) => ({
      ...prev,
      events: [
        ...prev.events,
        {
          id: createdId,
          title: input.name,
          courseCode: 'Personal',
          type: 'notice',
          dateIso: input.dateIso,
          timeLabel: '9:00 AM',
          location: 'My Calendar',
          description: input.description,
        },
      ],
    }));
  }

  async function handleDeleteCalendarEvent(eventId: number) {
    setSnapshot((prev) => ({
      ...prev,
      events: prev.events.filter((e) => e.id !== eventId),
    }));
    if (token) {
      const ok = await deletePersonalCalendarEvent(token, eventId);
      if (ok) toast.success('Removed event from your Moodle calendar.');
    } else {
      toast.success('Reminder removed.');
    }
  }

  async function handleExportCalendar() {
    if (!token || !user.id) {
      toast.message('Sign in to export your live Moodle iCal calendar URL.');
      return;
    }
    const url = await fetchCalendarExportUrl(token, user.id);
    if (!url) {
      toast.error('Calendar export token is unavailable.');
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      toast.success('Copied your Moodle iCal subscription link.');
    } catch {
      toast.message('Calendar export ready on lms.tech.cmb.ac.lk.');
    }
  }

  function handleMarkAllRead() {
    setSnapshot((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => ({...n, read: true})),
    }));
    if (token && user.id) {
      markAllNotificationsReadLive(token, user.id);
    }
  }

  function handleMarkOneRead(id: number) {
    setSnapshot((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => (n.id === id ? {...n, read: true} : n)),
    }));
    if (token) {
      markNotificationReadLive(token, id);
    }
  }

  function handleOpenNotification(item: NotificationItem) {
    if (item.kind === 'assignment') {
      const matched = snapshot.assignments.find(
        (a) =>
          item.title.toLowerCase().includes(a.title.toLowerCase()) ||
          item.context.toLowerCase().includes(a.courseCode.toLowerCase()),
      );
      if (matched) {
        setCourseModalAssignment(matched);
        return;
      }
      setSection('assignments');
      return;
    }
    if (item.kind === 'grade') {
      setSection('grades');
      return;
    }
    if (item.kind === 'forum') {
      setSection('announcements');
      return;
    }
    setSection('overview');
  }

  function handleOpenCalendarEvent(ev: CalendarEvent) {
    if (ev.courseCode === 'Personal') {
      toast.message(ev.title, {
        description: ev.description || `${ev.dateIso} · ${ev.timeLabel}`,
      });
      return;
    }

    const normalizeTitle = (value: string) =>
      value
        .toLowerCase()
        .replace(/\s+(is due|should be completed by|opens|closes|starts|ends|due)\s*$/i, '')
        .replace(/\s+/g, ' ')
        .trim();

    const evTitle = normalizeTitle(ev.title);
    const evCourse = ev.courseCode.trim().toLowerCase();

    const matchesTitle = (itemTitle: string) => {
      const target = normalizeTitle(itemTitle);
      if (!target || !evTitle) return false;
      if (target === evTitle) return true;
      if (target.length >= 4 && evTitle.includes(target)) return true;
      if (evTitle.length >= 4 && target.includes(evTitle)) return true;
      return false;
    };

    const matchedAssignment =
      snapshot.assignments.find((a) => ev.url && a.url && a.url === ev.url) ||
      snapshot.assignments.find(
        (a) =>
          matchesTitle(a.title) &&
          (!evCourse || a.courseCode.toLowerCase() === evCourse),
      ) ||
      snapshot.assignments.find((a) => matchesTitle(a.title));

    if (matchedAssignment) {
      setCourseModalAssignment(matchedAssignment);
      return;
    }

    const matchedQuiz =
      snapshot.quizzes.find((q) => ev.url && q.url && q.url === ev.url) ||
      snapshot.quizzes.find(
        (q) =>
          matchesTitle(q.title) &&
          (!evCourse || q.courseCode.toLowerCase() === evCourse),
      ) ||
      snapshot.quizzes.find((q) => matchesTitle(q.title));

    if (matchedQuiz) {
      setCourseModalQuiz(matchedQuiz);
      return;
    }

    const matchedCourse = snapshot.courses.find(
      (c) =>
        (evCourse && c.code.toLowerCase() === evCourse) ||
        (evCourse && c.fullname.toLowerCase().includes(evCourse)) ||
        (evTitle.length >= 4 && c.fullname.toLowerCase().includes(evTitle)),
    );
    if (matchedCourse) {
      setActiveCourse(matchedCourse);
      return;
    }

    if (ev.type === 'deadline' || ev.type === 'exam') {
      setSection('assignments');
      return;
    }
    setSection('courses');
  }

  function handleOpenRecentItem(item: RecentActivityItem) {
    const matchedAssignment = snapshot.assignments.find(
      (a) =>
        (item.url && a.url === item.url) ||
        (item.modname === 'assign' && a.title.toLowerCase() === item.name.toLowerCase()),
    );
    if (matchedAssignment) {
      setCourseModalAssignment(matchedAssignment);
      return;
    }
    const matchedQuiz = snapshot.quizzes.find(
      (q) =>
        (item.url && q.url === item.url) ||
        (item.modname === 'quiz' && q.title.toLowerCase() === item.name.toLowerCase()),
    );
    if (matchedQuiz) {
      setCourseModalQuiz(matchedQuiz);
      return;
    }
    const matchedCourse = snapshot.courses.find(
      (c) => c.code.toLowerCase() === item.courseCode.toLowerCase(),
    );
    if (matchedCourse) {
      setActiveCourse(matchedCourse);
      return;
    }
    setSection('courses');
  }

  if (!user.isLive) {
    return (
      <>
        <PublicHomeView
          sitename={publicSitename}
          bannerUrl={publicBannerUrl}
          announcements={snapshot.announcements}
          loading={loadingPublic}
          dark={dark}
          backdropId={backdropId}
          onToggleDark={() => setDark((prev) => !prev)}
          onOpenSignIn={() => setLoginOpen(true)}
        />

        <LoginModal
          open={loginOpen}
          onClose={() => setLoginOpen(false)}
          publicConfig={publicConfig}
          onSignedIn={handleSignedIn}
          onSignOut={handleSignOut}
          currentIsLive={false}
        />

        <Toaster
          position="top-right"
          theme={dark ? 'dark' : 'light'}
          toastOptions={{
            className:
              '!rounded-[20px] !border !border-white/50 !bg-white/80 !backdrop-blur-2xl !text-slate-900 dark:!border-white/15 dark:!bg-slate-900/80 dark:!text-slate-100',
          }}
        />
      </>
    );
  }

  return (
    <div
      className={`relative min-h-screen transition-colors duration-300 ${
        dark ? 'ambient-canvas-dark text-white' : 'ambient-canvas-light text-slate-900'
      }`}
    >
      <BackdropLayer backdropId={backdropId} dark={dark} />

      <div className="relative z-10 flex min-h-screen w-full gap-5 px-3 pb-28 pt-3 sm:px-5 sm:pt-4 lg:gap-6 lg:px-6 lg:pb-8">
        {/* Desktop Floating Translucent Sidebar */}
        <aside className="hidden w-[256px] shrink-0 lg:block">
          <div className="glass-surface sticky top-4 flex h-[calc(100vh-2rem)] max-h-[calc(100vh-2rem)] flex-col overflow-hidden rounded-[34px] p-4">
            <button
              type="button"
              onClick={() => setSection('overview')}
              className="shrink-0 px-1.5 pt-1 text-left focus-visible:outline-none cursor-pointer"
            >
              <span className="block text-[21px] font-bold leading-none tracking-tight text-foreground">
                LMS Technology
              </span>
              <span className="mt-2 block text-[11px] font-medium text-muted-foreground">
                Faculty of Technology · UoC
              </span>
            </button>

            <Separator className="my-4 shrink-0" />

            <nav
              aria-label="Primary navigation"
              className="glass-scroll min-h-0 flex-1 space-y-1 overflow-y-auto pr-0.5"
            >
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSection(item.id)}
                    className={`flex w-full items-center gap-3 rounded-full px-3.5 py-2.5 text-sm font-medium transition-all duration-150 active:scale-[0.97] cursor-pointer whitespace-nowrap ${
                      active
                        ? 'liquid-active-pill font-semibold'
                        : 'text-slate-800/90 hover:bg-white/45 hover:text-slate-950 dark:text-white/85 dark:hover:bg-white/12 dark:hover:text-white'
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 shrink-0 ${active ? 'text-[var(--accent-foreground)]' : ''}`}
                    />
                    <span className="flex-1 text-left">{item.label}</span>
                    {item.id === 'messages' && unreadMessages > 0 ? (
                      <span className="text-[11px] font-semibold tabular-nums text-[var(--accent-foreground)]">
                        {unreadMessages}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </nav>

            <Separator className="my-3.5 shrink-0" />

            {/* Account summary glass card */}
            <div className="shrink-0 rounded-[20px] bg-white/25 p-3 dark:bg-white/[0.10]">
              <button
                type="button"
                onClick={() => setSection('profile')}
                className="flex w-full items-center gap-3 rounded-[12px] text-left transition-opacity hover:opacity-85 cursor-pointer"
              >
                <UserAvatar src={user.avatarUrl} name={user.fullname} size="md" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-foreground">{user.fullname}</p>
                  <p className="truncate font-mono text-[11px] text-muted-foreground">
                    {user.isLive ? user.username : 'Not signed in'}
                  </p>
                </div>
              </button>

              <div className="mt-2.5 flex flex-col gap-2">
                {user.isLive ? (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    className="w-full"
                    onClick={handleSignOut}
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Sign out
                  </Button>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    className="w-full"
                    onClick={() => setLoginOpen(true)}
                  >
                    <LogIn className="h-3.5 w-3.5" />
                    Sign in
                  </Button>
                )}
              </div>
            </div>
          </div>
        </aside>

        {/* Main Viewport Column */}
        <div className="flex min-w-0 flex-1 flex-col gap-5">
          {/* Floating iOS 27 Liquid Glass Capsule Header */}
          <header className="glass-surface sticky top-3 z-30 flex items-center justify-between gap-2 rounded-full px-4 py-2 sm:top-4 sm:gap-4 sm:px-6 sm:py-2.5">
            <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
              <span className="truncate text-[16px] font-bold leading-none tracking-tight text-foreground sm:text-[19px] lg:hidden">
                {section === 'overview'
                  ? 'LMS Technology'
                  : NAV_ITEMS.find((n) => n.id === section)?.label}
              </span>
              <span className="hidden text-sm font-semibold text-foreground lg:inline whitespace-nowrap">
                {NAV_ITEMS.find((n) => n.id === section)?.label}
              </span>
              <span className="hidden text-xs text-muted-foreground lg:inline whitespace-nowrap">
                / {user.isLive ? 'Live account' : 'Public portal'}
              </span>
            </div>

            <div className="flex items-center gap-1 sm:gap-2 shrink-0">
              {user.isLive && token ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  disabled={syncing}
                  aria-label="Sync live LMS data"
                  onClick={() => syncAccountData(token, user)}
                >
                  <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
                </Button>
              ) : null}

              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Open notifications"
                onClick={() => setNotificationsOpen(true)}
                className="relative"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 ? (
                  <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-[var(--primary)]" />
                ) : null}
              </Button>

              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
                onClick={() => setDark((prev) => !prev)}
              >
                {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </Button>

              {user.isLive ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={handleSignOut}
                  className="hidden sm:inline-flex"
                >
                  Sign out
                </Button>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setLoginOpen(true)}
                >
                  <LogIn className="h-3.5 w-3.5" />
                  Sign in
                </Button>
              )}
            </div>
          </header>

          {/* Active Route View */}
          <main className="flex-1 animate-page-fade" key={section}>
            {section === 'overview' ? (
              <OverviewView
                user={user}
                vaultStatus={vaultStatus}
                vaultVersion={vaultVersion}
                token={token}
                publicConfig={publicConfig}
                loadingPublic={loadingPublic}
                courses={snapshot.courses}
                categories={snapshot.categories}
                assignments={snapshot.assignments}
                quizzes={snapshot.quizzes}
                announcements={snapshot.announcements}
                events={snapshot.events}
                badges={snapshot.badges}
                recentItems={snapshot.recentItems}
                onNavigate={setSection}
                onOpenCourse={setActiveCourse}
                onOpenCategory={handleOpenPublicCategory}
                onOpenRecentItem={handleOpenRecentItem}
                onOpenEvent={handleOpenCalendarEvent}
                onOpenSignIn={() => setLoginOpen(true)}
              />
            ) : null}

            {section === 'courses' ? (
              <CoursesView
                courses={snapshot.courses}
                categories={snapshot.categories}
                loadingPublic={loadingPublic}
                initialPublicCategoryId={selectedPublicCategoryId}
                token={token}
                vaultStatus={vaultStatus}
                vaultVersion={vaultVersion}
                myBatchOnly={myBatchOnly}
                onMyBatchOnlyChange={setMyBatchOnly}
                batchOverride={batchOverride}
                onBatchOverrideChange={setBatchOverride}
                onOpenCourse={setActiveCourse}
                onToggleStar={handleToggleStar}
                onOpenSignIn={() => setLoginOpen(true)}
              />
            ) : null}

            {section === 'assignments' ? (
              <AssignmentsView
                assignments={snapshot.assignments}
                quizzes={snapshot.quizzes}
                courses={snapshot.courses}
                token={token}
                userId={user.id}
                syncing={syncing}
                onRefresh={token ? () => void syncAccountData(token, user) : undefined}
                onAssignmentStatusUpdated={handleAssignmentStatusUpdated}
                onQuizAttempted={handleQuizAttempted}
                onOpenSignIn={() => setLoginOpen(true)}
              />
            ) : null}

            {section === 'messages' ? (
              <MessagesView
                conversations={snapshot.conversations}
                user={user}
                token={token}
                onUpdateConversations={handleUpdateConversations}
                onOpenSignIn={() => setLoginOpen(true)}
              />
            ) : null}

            {section === 'files' ? (
              <FilesView
                files={snapshot.privateFiles}
                token={token}
                onOpenSignIn={() => setLoginOpen(true)}
              />
            ) : null}

            {section === 'calendar' ? (
              <CalendarView
                events={snapshot.events}
                isLive={user.isLive}
                onAddEvent={handleAddCalendarEvent}
                onDeleteEvent={handleDeleteCalendarEvent}
                onExportIcal={token ? handleExportCalendar : undefined}
                onOpenEvent={handleOpenCalendarEvent}
                onOpenSignIn={() => setLoginOpen(true)}
              />
            ) : null}

            {section === 'announcements' ? (
              <AnnouncementsView
                announcements={snapshot.announcements}
                token={token}
                loading={loadingPublic}
                refreshing={syncing}
                onRefresh={handleRefreshAnnouncements}
              />
            ) : null}

            {section === 'grades' ? (
              <GradesView
                grades={snapshot.grades}
                courseGrades={snapshot.courseGrades}
                badges={snapshot.badges}
                isLive={user.isLive}
                onOpenSignIn={() => setLoginOpen(true)}
              />
            ) : null}

            {section === 'profile' ? (
              <ProfileView
                user={user}
                token={token}
                courses={snapshot.courses}
                assignments={snapshot.assignments}
                quizzes={snapshot.quizzes}
                badges={snapshot.badges}
                dark={dark}
                backdropId={backdropId}
                accentHex={dark ? accentPalette.darkPrimary : accentPalette.lightPrimary}
                vaultStatus={vaultStatus}
                vaultVersion={vaultVersion}
                syncing={syncing}
                onToggleDark={() => setDark((prev) => !prev)}
                onChangeBackdrop={handleChangeBackdrop}
                onVaultUpdated={handleVaultUpdated}
                onResetVault={handleResetVault}
                onAvatarUpdated={handleAvatarUpdated}
                onSync={() => {
                  if (token) void syncAccountData(token, user);
                }}
                onSignOut={handleSignOut}
                onOpenCourse={setActiveCourse}
                onNavigate={setSection}
              />
            ) : null}
          </main>

          <footer className="flex flex-wrap items-center justify-between gap-2 px-2 pb-2 text-xs text-muted-foreground">
            <span>Faculty of Technology · University of Colombo</span>
            <span>Direct Moodle API</span>
          </footer>
        </div>
      </div>

      {/* Floating iOS 27 Liquid Glass Bottom Tab Dock (5 controls) */}
      <nav
        aria-label="Mobile navigation"
        className="glass-surface-strong fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-40 grid grid-cols-5 items-center gap-1 rounded-full p-1.5 lg:hidden"
      >
        {MOBILE_PRIMARY_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = section === item.id;
          return (
            <button
              key={`mob-${item.id}`}
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setSection(item.id);
              }}
              className={`flex flex-col items-center justify-center gap-0.5 rounded-full px-1 py-2 text-[10px] font-medium transition-all duration-150 active:scale-[0.95] cursor-pointer ${
                active
                  ? 'liquid-active-pill font-semibold'
                  : 'text-slate-700 hover:text-slate-950 dark:text-white/75 dark:hover:text-white'
              }`}
            >
              <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[var(--accent-foreground)]' : ''}`} />
              <span className="truncate max-w-full">{item.label}</span>
            </button>
          );
        })}

        <button
          type="button"
          aria-label="Open more navigation options"
          aria-expanded={mobileMenuOpen}
          onClick={() => setMobileMenuOpen(true)}
          className={`relative flex flex-col items-center justify-center gap-0.5 rounded-full px-1 py-2 text-[10px] font-medium transition-all duration-150 active:scale-[0.95] cursor-pointer ${
            mobileMenuOpen || MOBILE_PANEL_ITEMS.some((i) => i.id === section)
              ? 'liquid-active-pill font-semibold'
              : 'text-slate-700 hover:text-slate-950 dark:text-white/75 dark:hover:text-white'
          }`}
        >
          <Menu
            className={`h-4 w-4 shrink-0 ${
              mobileMenuOpen || MOBILE_PANEL_ITEMS.some((i) => i.id === section)
                ? 'text-[var(--accent-foreground)]'
                : ''
            }`}
          />
          <span className="truncate max-w-full">More</span>
          {unreadMessages > 0 ? (
            <span
              className="absolute right-3 top-1.5 h-2 w-2 rounded-full bg-[var(--primary)]"
              aria-label={`${unreadMessages} unread messages`}
            />
          ) : null}
        </button>
      </nav>

      {/* Mobile Slide-Out Side Panel */}
      <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
        <SheetContent className="w-[calc(100%-2.5rem)] max-w-[330px] p-5 lg:hidden">
          <div className="pr-9">
            <SheetTitle className="text-xl font-bold tracking-tight">LMS Technology</SheetTitle>
            <SheetDescription className="mt-0.5">
              Faculty of Technology · UoC
            </SheetDescription>
          </div>

          <Separator className="my-4" />

          <button
            type="button"
            onClick={() => {
              setSection('profile');
              setMobileMenuOpen(false);
            }}
            className="flex w-full items-center gap-3 rounded-[20px] bg-slate-900/[0.04] p-3 text-left transition-colors hover:bg-slate-900/[0.07] dark:bg-white/[0.06] dark:hover:bg-white/[0.1] cursor-pointer"
          >
            <UserAvatar src={user.avatarUrl} name={user.fullname} size="md" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-foreground">{user.fullname}</p>
              <p className="truncate font-mono text-[11px] text-muted-foreground">
                {user.isLive ? user.username : 'Not signed in'}
              </p>
            </div>
          </button>

          <nav aria-label="More navigation" className="glass-scroll mt-4 min-h-0 flex-1 space-y-1 overflow-y-auto">
            {MOBILE_PANEL_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={`panel-${item.id}`}
                  type="button"
                  onClick={() => {
                    setSection(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`flex w-full items-center gap-3 rounded-full px-4 py-3 text-sm font-medium transition-all duration-150 active:scale-[0.98] cursor-pointer ${
                    active
                      ? 'liquid-active-pill font-semibold'
                      : 'text-slate-800 hover:bg-slate-900/[0.05] dark:text-white/85 dark:hover:bg-white/[0.08]'
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${active ? 'text-[var(--accent-foreground)]' : ''}`}
                  />
                  <span className="flex-1 text-left">{item.label}</span>
                  {item.id === 'messages' && unreadMessages > 0 ? (
                    <span className="text-xs font-semibold tabular-nums text-[var(--accent-foreground)]">
                      {unreadMessages}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>

          <Separator className="my-4" />

          <div className="space-y-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="w-full justify-start"
              onClick={() => setDark((prev) => !prev)}
            >
              {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              {dark ? 'Switch to light mode' : 'Switch to dark mode'}
            </Button>

            {user.isLive && token ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="w-full justify-start"
                disabled={syncing}
                onClick={() => {
                  void syncAccountData(token, user);
                  setMobileMenuOpen(false);
                }}
              >
                <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
                Sync live LMS data
              </Button>
            ) : null}

            {user.isLive ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="w-full justify-start"
                onClick={() => {
                  setMobileMenuOpen(false);
                  handleSignOut();
                }}
              >
                <LogOut className="h-4 w-4" />
                Sign out
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                className="w-full"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setLoginOpen(true);
                }}
              >
                <LogIn className="h-4 w-4" />
                Sign in
              </Button>
            )}
          </div>
        </SheetContent>
      </Sheet>

      {/* Modals & Drawers backed by shadcn Radix primitives */}
      <LoginModal
        open={loginOpen}
        onClose={() => setLoginOpen(false)}
        publicConfig={publicConfig}
        onSignedIn={handleSignedIn}
        onSignOut={handleSignOut}
        currentIsLive={user.isLive}
      />

      <CourseDetailModal
        course={activeCourse}
        onClose={() => setActiveCourse(null)}
        token={token}
        userId={user.id}
        username={user.username}
        assignments={snapshot.assignments}
        quizzes={snapshot.quizzes}
        onToggleModuleLocal={handleToggleModuleLocal}
        onCourseProgressUpdated={handleCourseProgressUpdated}
        onOpenAssignment={(a) => setCourseModalAssignment(a)}
        onOpenQuiz={(q) => setCourseModalQuiz(q)}
        onQuizAttempted={handleQuizAttempted}
      />

      <NotificationsDrawer
        open={notificationsOpen}
        onClose={() => setNotificationsOpen(false)}
        notifications={snapshot.notifications}
        onMarkAllRead={handleMarkAllRead}
        onMarkOneRead={handleMarkOneRead}
        onOpenNotification={handleOpenNotification}
      />

      <AssignmentSubmitModal
        assignment={courseModalAssignment}
        token={token}
        userId={user.id}
        onClose={() => setCourseModalAssignment(null)}
        onStatusUpdated={handleAssignmentStatusUpdated}
      />

      <QuizRunnerModal
        quiz={courseModalQuiz}
        token={token}
        userId={user.id}
        onClose={() => setCourseModalQuiz(null)}
        onQuizAttempted={handleQuizAttempted}
      />

      <Toaster
        position="top-right"
        theme={dark ? 'dark' : 'light'}
        toastOptions={{
          className:
            '!rounded-[20px] !border !border-white/50 !bg-white/80 !backdrop-blur-2xl !text-slate-900 dark:!border-white/15 dark:!bg-slate-900/80 dark:!text-slate-100',
        }}
      />
    </div>
  );
}
