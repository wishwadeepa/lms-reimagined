import {useEffect, useRef, useState, type ChangeEvent, type FormEvent} from 'react';
import {
  Award,
  BookOpen,
  Cake,
  Camera,
  Check,
  ChevronRight,
  Clock,
  FileText,
  Globe,
  GraduationCap,
  Image as ImageIcon,
  Loader2,
  Lock,
  LogOut,
  Mail,
  MessageSquare,
  Monitor,
  Moon,
  Pencil,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Smartphone,
  Sun,
  User as UserIcon,
} from 'lucide-react';
import {toast} from 'sonner';
import type {
  Assignment,
  BadgeItem,
  BlogEntryItem,
  Course,
  ForumPostItem,
  LmsUser,
  NavSection,
  QuizItem,
  UserProfileDetails,
} from '../../types/lms';
import {
  fetchUserBlogEntries,
  fetchUserForumActivity,
  fetchUserProfile,
  updateUserProfile,
  updateUserProfilePicture,
} from '../../services/moodleApi';
import {
  BACKDROP_OPTIONS,
  DEFAULT_BACKDROP_ID,
  getBackdropById,
} from '../../lib/backdrop';
import {extractSmartGreetingName} from '../../lib/greeting';
import {
  DEGREE_STREAMS,
  EMPTY_STUDENT_PROFILE,
  formatBirthdayDisplay,
  hasCustomStudentProfile,
  inferStreamFromRegNo,
  isBirthdayToday,
  resolveStudentGreetingName,
  type StudentProfile,
} from '../../lib/studentProfile';
import {
  clearVaultProfileData,
  readVaultProfileForEdit,
  writeVaultProfile,
  type VaultStatus,
} from '../../lib/profileVault';
import {Card} from '../ui/card';
import {Button} from '../ui/button';
import {Input} from '../ui/input';
import {UserAvatar} from '../ui/avatar';
import {Separator} from '../ui/separator';
import {MobileLoginQr} from '../MobileLoginQr';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog';

interface ProfileViewProps {
  user: LmsUser;
  token: string | null;
  courses: Course[];
  assignments: Assignment[];
  quizzes: QuizItem[];
  badges: BadgeItem[];
  dark: boolean;
  backdropId: string;
  accentHex?: string;
  vaultStatus?: VaultStatus;
  vaultVersion?: number;
  syncing: boolean;
  onToggleDark: () => void;
  onChangeBackdrop: (id: string) => void;
  onVaultUpdated?: () => void;
  onResetVault?: () => void;
  onAvatarUpdated?: (nextAvatarUrl: string) => void;
  onSync: () => void;
  onSignOut: () => void;
  onOpenCourse: (course: Course) => void;
  onNavigate?: (section: NavSection) => void;
}

type InfoDialogKind =
  | null
  | 'edit'
  | 'retention'
  | 'blogs'
  | 'forum_posts'
  | 'forum_discussions'
  | 'learning_plans'
  | 'browser_sessions';

const INITIAL_VISIBLE_COURSES = 10;

export function ProfileView({
  user,
  token,
  courses,
  assignments,
  quizzes,
  badges,
  dark,
  backdropId,
  accentHex,
  vaultStatus = 'locked',
  vaultVersion = 0,
  syncing,
  onToggleDark,
  onChangeBackdrop,
  onVaultUpdated,
  onResetVault,
  onAvatarUpdated,
  onSync,
  onSignOut,
  onOpenCourse,
  onNavigate,
}: ProfileViewProps) {
  const [profile, setProfile] = useState<UserProfileDetails | null>(null);
  const [loading, setLoading] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [savingVault, setSavingVault] = useState(false);
  const [showAllCourses, setShowAllCourses] = useState(false);
  const [draft, setDraft] = useState<StudentProfile>({...EMPTY_STUDENT_PROFILE});
  const [hasSavedVault, setHasSavedVault] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  // Just-in-time decryption: loads sections only while Profile view is mounted and vault is unlocked
  useEffect(() => {
    let cancelled = false;
    if (vaultStatus !== 'unlocked') {
      setDraft({...EMPTY_STUDENT_PROFILE});
      setHasSavedVault(false);
      return;
    }
    void readVaultProfileForEdit().then((loaded) => {
      if (cancelled) return;
      setDraft(loaded);
      setHasSavedVault(hasCustomStudentProfile(loaded));
    });
    return () => {
      cancelled = true;
    };
  }, [vaultStatus, vaultVersion]);

  const [dialog, setDialog] = useState<InfoDialogKind>(null);
  const [dialogLoading, setDialogLoading] = useState(false);
  const [blogEntries, setBlogEntries] = useState<BlogEntryItem[]>([]);
  const [forumItems, setForumItems] = useState<ForumPostItem[]>([]);

  // Edit profile form state
  const [city, setCity] = useState('');
  const [country, setCountry] = useState('');
  const [timezone, setTimezone] = useState('Asia/Colombo');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!token || !user.id) return;
    let active = true;
    setLoading(true);
    fetchUserProfile(token, user.id)
      .then((data) => {
        if (!active || !data) return;
        setProfile(data);
        setCity(data.city || '');
        setCountry(data.country || '');
        setTimezone(data.timezone || 'Asia/Colombo');
        setDescription(data.description || '');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token, user.id]);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (!token || !user.id) return;
    setSaving(true);
    try {
      const result = await updateUserProfile(token, user.id, {
        city,
        country,
        timezone,
        description,
      });
      if (result.ok) {
        toast.success(result.message);
        const refreshed = await fetchUserProfile(token, user.id);
        if (refreshed) {
          setProfile(refreshed);
          setCity(refreshed.city || '');
          setCountry(refreshed.country || '');
          setTimezone(refreshed.timezone || 'Asia/Colombo');
          setDescription(refreshed.description || '');
        }
        setDialog(null);
      } else {
        toast.error(result.message);
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleAvatarFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !token || !user.id) return;

    setUploadingAvatar(true);
    try {
      const result = await updateUserProfilePicture(token, user.id, file);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      if (result.avatarUrl) {
        onAvatarUpdated?.(result.avatarUrl);
        setProfile((prev) => (prev ? {...prev, avatarUrl: result.avatarUrl} : prev));
      } else {
        const refreshed = await fetchUserProfile(token, user.id);
        if (refreshed?.avatarUrl) {
          setProfile(refreshed);
          onAvatarUpdated?.(refreshed.avatarUrl);
        }
      }
      toast.success(result.message);
    } finally {
      setUploadingAvatar(false);
    }
  }

  async function openActivityDialog(kind: 'blogs' | 'forum_posts' | 'forum_discussions') {
    setDialog(kind);
    if (!token || !user.id) return;
    setDialogLoading(true);
    try {
      if (kind === 'blogs') {
        const entries = await fetchUserBlogEntries(token, user.id);
        setBlogEntries(entries);
      } else if (kind === 'forum_posts') {
        const posts = await fetchUserForumActivity(token, user.id, 'posts');
        setForumItems(posts);
      } else {
        const discussions = await fetchUserForumActivity(token, user.id, 'discussions');
        setForumItems(discussions);
      }
    } finally {
      setDialogLoading(false);
    }
  }

  const enrolledCourses = courses.filter((c) => c.enrolled);
  const visibleCourses = showAllCourses
    ? enrolledCourses
    : enrolledCourses.slice(0, INITIAL_VISIBLE_COURSES);

  const doneAssignments = assignments.filter(
    (a) => a.status === 'submitted' || a.status === 'graded',
  ).length;
  const pendingAssignments = assignments.filter(
    (a) => a.status === 'due_soon' || a.status === 'overdue' || a.status === 'upcoming',
  ).length;
  const avgProgress =
    enrolledCourses.length > 0
      ? Math.round(
          enrolledCourses.reduce((sum, c) => sum + c.progress, 0) / enrolledCourses.length,
        )
      : 0;

  const displayAvatar = profile?.avatarUrl || user.avatarUrl;
  const displayName = profile?.fullname || user.fullname;
  const displayEmail = profile?.email || user.email || '';
  const mailDisplayNote = profile?.mailDisplayNote || 'Visible to other course participants';
  const displayTimezone = profile?.timezone || 'Asia/Colombo';
  const displayDept = profile?.department || user.department || 'Faculty of Technology';
  const firstAccessText = profile?.firstAccessLabel || 'Not available';
  const lastAccessText = profile?.lastAccessLabel || 'Active now';

  return (
    <div className="space-y-6">
      {/* Identity Header */}
      <Card className="p-6 sm:p-8">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
            <div className="relative h-20 w-20 shrink-0">
              <UserAvatar
                src={displayAvatar}
                name={displayName}
                size="lg"
                className="h-20 w-20 text-xl shadow-md ring-2 ring-white/60 dark:ring-white/15"
              />
              {token && user.id ? (
                <>
                  <input
                    ref={avatarInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    className="hidden"
                    onChange={(e) => void handleAvatarFileChange(e)}
                  />
                  <button
                    type="button"
                    disabled={uploadingAvatar}
                    onClick={() => avatarInputRef.current?.click()}
                    aria-label="Upload profile picture to Moodle"
                    title="Upload profile picture to Moodle"
                    className="absolute -bottom-1 -right-1 flex h-8 w-8 items-center justify-center rounded-full border border-white/70 bg-[var(--primary)] text-[var(--primary-foreground)] shadow-md transition-transform hover:scale-105 active:scale-95 disabled:opacity-70 cursor-pointer dark:border-slate-900"
                  >
                    {uploadingAvatar ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Camera className="h-3.5 w-3.5" />
                    )}
                  </button>
                </>
              ) : null}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-medium text-muted-foreground">
                {profile?.institution || 'University of Colombo'} · {displayDept}
              </p>
              <h1 className="mt-1 text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                {displayName}
              </h1>
              <div className="mt-2.5 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1.5 font-mono">
                  <UserIcon className="h-3.5 w-3.5" />
                  {profile?.username || user.username}
                </span>
                {displayEmail ? (
                  <span className="inline-flex items-center gap-1.5">
                    <Mail className="h-3.5 w-3.5" />
                    {displayEmail}
                  </span>
                ) : null}
                {loading ? (
                  <span className="inline-flex items-center gap-1.5">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    Refreshing…
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button type="button" variant="secondary" size="sm" onClick={onToggleDark}>
              {dark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              {dark ? 'Light' : 'Dark'}
            </Button>
            <Button type="button" variant="secondary" size="sm" onClick={onSync} disabled={syncing}>
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
              Sync
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={onSignOut}>
              <LogOut className="h-3.5 w-3.5" />
              Log out
            </Button>
          </div>
        </div>

        <Separator className="my-6" />

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-[20px] surface-inset p-4">
            <p className="text-xs text-muted-foreground">Enrolled courses</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-foreground tabular-nums">
              {enrolledCourses.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
              {avgProgress}% avg progress
            </p>
          </div>
          <div className="rounded-[20px] surface-inset p-4">
            <p className="text-xs text-muted-foreground">Completed tasks</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
              {doneAssignments}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
              {pendingAssignments} pending
            </p>
          </div>
          <div className="rounded-[20px] surface-inset p-4">
            <p className="text-xs text-muted-foreground">Available quizzes</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-foreground tabular-nums">
              {quizzes.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">Direct API attempts</p>
          </div>
          <div className="rounded-[20px] surface-inset p-4">
            <p className="text-xs text-muted-foreground">Earned badges</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-foreground tabular-nums">
              {badges.length}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
              User ID {user.id}
            </p>
          </div>
        </div>
      </Card>

      {/* Personal Details & Academic Context (Encrypted Local Vault) */}
      <Card className="p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--accent-surface)] text-[var(--accent-foreground)]">
              {vaultStatus !== 'unlocked' ? (
                <Lock className="h-4 w-4" />
              ) : isBirthdayToday(draft.birthday) ? (
                <Cake className="h-4 w-4" />
              ) : (
                <UserIcon className="h-4 w-4" />
              )}
            </div>
            <div>
              <h2 className="text-xl font-medium tracking-tight text-foreground">
                Personal details & academic context
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {vaultStatus === 'unlocked' ? (
                  <>
                    Encrypted at rest (AES-GCM, unlocked in memory) · Preview:{' '}
                    <span className="font-medium text-foreground">
                      {isBirthdayToday(draft.birthday)
                        ? `Happy Birthday, ${resolveStudentGreetingName(displayName, draft)}!`
                        : `Welcome back, ${resolveStudentGreetingName(displayName, draft)}`}
                    </span>
                  </>
                ) : vaultStatus === 'key_mismatch' ? (
                  'Saved vault could not be unlocked with this sign-in (your Moodle password may have changed).'
                ) : (
                  'Vault is locked. Sign in with your Moodle credentials to unlock or save encrypted details.'
                )}
              </p>
            </div>
          </div>

          {vaultStatus === 'unlocked' && hasSavedVault ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={savingVault}
              onClick={async () => {
                setSavingVault(true);
                try {
                  await clearVaultProfileData();
                  setDraft({...EMPTY_STUDENT_PROFILE});
                  setHasSavedVault(false);
                  onVaultUpdated?.();
                  toast.success('Cleared encrypted personal details');
                } finally {
                  setSavingVault(false);
                }
              }}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </Button>
          ) : null}

          {vaultStatus === 'key_mismatch' && onResetVault ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onResetVault}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset vault
            </Button>
          ) : null}
        </div>

        {vaultStatus === 'unlocked' ? (
          <form
            className="mt-5 space-y-5"
            onSubmit={async (e) => {
              e.preventDefault();
              setSavingVault(true);
              try {
                const ok = await writeVaultProfile(draft);
                if (ok) {
                  setHasSavedVault(hasCustomStudentProfile(draft));
                  onVaultUpdated?.();
                  toast.success('Encrypted & saved to your local vault.');
                } else {
                  toast.error('Vault is locked. Please sign in again.');
                }
              } finally {
                setSavingVault(false);
              }
            }}
          >
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label
                htmlFor="sp-first"
                className="mb-1.5 block text-xs font-medium text-muted-foreground"
              >
                First name
              </label>
              <Input
                id="sp-first"
                value={draft.firstName}
                onChange={(e) => setDraft((prev) => ({...prev, firstName: e.target.value}))}
                placeholder="e.g. Wishwa"
                maxLength={40}
              />
            </div>

            <div>
              <label
                htmlFor="sp-last"
                className="mb-1.5 block text-xs font-medium text-muted-foreground"
              >
                Last name
              </label>
              <Input
                id="sp-last"
                value={draft.lastName}
                onChange={(e) => setDraft((prev) => ({...prev, lastName: e.target.value}))}
                placeholder="e.g. Perera"
                maxLength={40}
              />
            </div>

            <div>
              <label
                htmlFor="sp-display"
                className="mb-1.5 block text-xs font-medium text-muted-foreground"
              >
                Display name (greeting)
              </label>
              <Input
                id="sp-display"
                value={draft.displayName}
                onChange={(e) => setDraft((prev) => ({...prev, displayName: e.target.value}))}
                placeholder={`Auto: ${extractSmartGreetingName(displayName)}`}
                maxLength={40}
              />
            </div>

            <div>
              <label
                htmlFor="sp-birthday"
                className="mb-1.5 block text-xs font-medium text-muted-foreground"
              >
                Birthday
              </label>
              <Input
                id="sp-birthday"
                type="date"
                value={draft.birthday}
                onChange={(e) => setDraft((prev) => ({...prev, birthday: e.target.value}))}
              />
              {draft.birthday && formatBirthdayDisplay(draft.birthday) ? (
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {isBirthdayToday(draft.birthday)
                    ? 'Today! Birthday greeting active.'
                    : `Celebrated ${formatBirthdayDisplay(draft.birthday)}`}
                </p>
              ) : null}
            </div>
          </div>

          <Separator />

          <div>
            <p className="mb-3 text-xs font-semibold tracking-wide text-muted-foreground">
              Academic context
            </p>
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label
                  htmlFor="sp-batch"
                  className="mb-1.5 block text-xs font-medium text-muted-foreground"
                >
                  Batch / intake year
                </label>
                <Input
                  id="sp-batch"
                  value={draft.batchYear}
                  onChange={(e) => setDraft((prev) => ({...prev, batchYear: e.target.value}))}
                  placeholder="e.g. 22/23 or 2022"
                  maxLength={20}
                />
              </div>

              <div>
                <label
                  htmlFor="sp-stream"
                  className="mb-1.5 block text-xs font-medium text-muted-foreground"
                >
                  Degree stream
                </label>
                <select
                  id="sp-stream"
                  value={draft.degreeStream}
                  onChange={(e) => setDraft((prev) => ({...prev, degreeStream: e.target.value}))}
                  className="h-10 w-full rounded-full border border-slate-900/12 bg-white px-4 text-sm text-foreground focus-visible:border-[var(--primary)] focus-visible:outline-none dark:border-white/15 dark:bg-slate-900/90"
                >
                  <option value="">Not set</option>
                  {DEGREE_STREAMS.map((stream) => (
                    <option key={stream} value={stream}>
                      {stream}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="sp-reg"
                  className="mb-1.5 block text-xs font-medium text-muted-foreground"
                >
                  Registration number (optional)
                </label>
                <Input
                  id="sp-reg"
                  value={draft.registrationNumber}
                  onChange={(e) => {
                    const nextReg = e.target.value;
                    const detectedStream = inferStreamFromRegNo(nextReg);
                    setDraft((prev) => ({
                      ...prev,
                      registrationNumber: nextReg,
                      degreeStream: prev.degreeStream || detectedStream || '',
                    }));
                  }}
                  placeholder="e.g. 2022/ICT/001"
                  maxLength={32}
                  className="font-mono"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <p className="text-[11px] text-muted-foreground">
              Each section is encrypted separately with AES-GCM; your password is discarded right
              after sign-in. Profile photo uploads directly to Moodle.
            </p>
            <Button type="submit" size="sm" disabled={savingVault}>
              {savingVault ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              Encrypt & save
            </Button>
          </div>
          </form>
        ) : (
          <div className="mt-4 rounded-[18px] surface-inset p-4 text-xs leading-relaxed text-muted-foreground">
            {vaultStatus === 'key_mismatch'
              ? 'Resetting the vault removes the unreadable encrypted record so you can create a new one on your next sign-in.'
              : 'Your personal details stay encrypted in browser storage and are only decrypted in memory while you are signed in.'}
          </div>
        )}
      </Card>

      {/* Appearance & Backdrop Selector */}
      <Card className="p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--accent-surface)] text-[var(--accent-foreground)]">
              <ImageIcon className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-xl font-medium tracking-tight text-foreground">Backdrop</h2>
              <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                <span>
                  Active: <span className="font-medium text-foreground">{getBackdropById(backdropId).label}</span>
                </span>
                {accentHex ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        className="inline-block h-2.5 w-2.5 rounded-full border border-white/50 shadow-sm"
                        style={{backgroundColor: accentHex}}
                        aria-hidden="true"
                      />
                      <span>Adaptive accent</span>
                    </span>
                  </>
                ) : null}
              </p>
            </div>
          </div>

          {backdropId !== DEFAULT_BACKDROP_ID ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => onChangeBackdrop(DEFAULT_BACKDROP_ID)}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset default
            </Button>
          ) : null}
        </div>

        <div
          role="radiogroup"
          aria-label="Choose workspace backdrop"
          className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6"
        >
          {BACKDROP_OPTIONS.map((option) => {
            const selected = option.id === backdropId;
            return (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => onChangeBackdrop(option.id)}
                className={`group relative overflow-hidden rounded-[16px] border text-left transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  selected
                    ? 'border-sky-500 ring-2 ring-sky-500/45 shadow-md dark:border-sky-400 dark:ring-sky-400/40'
                    : 'border-slate-900/10 hover:border-slate-900/25 dark:border-white/12 dark:hover:border-white/28'
                }`}
              >
                <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-200 dark:bg-slate-900">
                  {option.imageUrl ? (
                    <img
                      src={option.imageUrl}
                      alt={option.label}
                      loading="lazy"
                      className="h-full w-full object-cover object-center transition-transform duration-300 group-hover:scale-105"
                    />
                  ) : (
                    <div
                      className={`h-full w-full ${
                        dark ? 'ambient-canvas-dark' : 'ambient-canvas-light'
                      }`}
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/65 via-transparent to-transparent" />

                  {selected ? (
                    <span className="absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full bg-sky-500 text-white shadow-sm">
                      <Check className="h-3 w-3 stroke-[2.5]" />
                    </span>
                  ) : null}

                  <span className="absolute inset-x-2.5 bottom-2 truncate text-xs font-medium text-white drop-shadow-sm">
                    {option.label}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </Card>

      {/* Original 7 Moodle Profile Sections in a balanced 2-column glass grid */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* LEFT COLUMN */}
        <div className="space-y-6">
          {/* 1. User details */}
          <Card className="p-6">
            <div className="flex items-start justify-between gap-4">
              <h2 className="text-xl font-medium tracking-tight text-foreground">User details</h2>
              <button
                type="button"
                onClick={() => setDialog('edit')}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-sky-700 transition-colors hover:text-sky-800 hover:underline dark:text-sky-300 dark:hover:text-sky-200 cursor-pointer"
              >
                <Pencil className="h-3.5 w-3.5" />
                Edit profile
              </button>
            </div>

            <dl className="mt-5 space-y-4 text-sm">
              <div>
                <dt className="font-semibold text-foreground">Email address</dt>
                <dd className="mt-0.5 text-slate-600 dark:text-slate-300">
                  {displayEmail ? (
                    <>
                      <a
                        href={`mailto:${displayEmail}`}
                        className="text-sky-700 hover:underline dark:text-sky-300"
                      >
                        {displayEmail}
                      </a>{' '}
                      <span className="text-muted-foreground">({mailDisplayNote})</span>
                    </>
                  ) : (
                    <span className="text-muted-foreground">Not provided</span>
                  )}
                </dd>
              </div>

              <div>
                <dt className="font-semibold text-foreground">Timezone</dt>
                <dd className="mt-0.5 text-slate-700 dark:text-slate-300">{displayTimezone}</dd>
              </div>

              {profile?.city || profile?.country ? (
                <div>
                  <dt className="font-semibold text-foreground">Location</dt>
                  <dd className="mt-0.5 text-slate-700 dark:text-slate-300">
                    {[profile.city, profile.country].filter(Boolean).join(', ')}
                  </dd>
                </div>
              ) : null}

              {profile?.description ? (
                <div>
                  <dt className="font-semibold text-foreground">Description</dt>
                  <dd className="mt-0.5 leading-relaxed text-slate-700 dark:text-slate-300">
                    {profile.description}
                  </dd>
                </div>
              ) : null}
            </dl>
          </Card>

          {/* 2. Privacy and policies */}
          <Card className="p-6">
            <h2 className="text-xl font-medium tracking-tight text-foreground">
              Privacy and policies
            </h2>
            <div className="mt-4">
              <button
                type="button"
                onClick={() => setDialog('retention')}
                className="inline-flex items-center gap-2 text-sm font-medium text-sky-700 transition-colors hover:text-sky-800 hover:underline dark:text-sky-300 dark:hover:text-sky-200 cursor-pointer"
              >
                <ShieldCheck className="h-4 w-4 shrink-0" />
                Data retention summary
              </button>
            </div>
          </Card>

          {/* 3. Course details -> Course profiles */}
          <Card className="p-6">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xl font-medium tracking-tight text-foreground">Course details</h2>
              <BookOpen className="h-4 w-4 text-muted-foreground" />
            </div>
            <h3 className="mt-4 text-sm font-semibold text-foreground">Course profiles</h3>

            {enrolledCourses.length === 0 ? (
              <p className="mt-3 text-sm text-muted-foreground">No enrolled courses yet.</p>
            ) : (
              <>
                <ul className="mt-3 space-y-2">
                  {visibleCourses.map((course) => (
                    <li key={course.id}>
                      <button
                        type="button"
                        onClick={() => onOpenCourse(course)}
                        className="group flex w-full items-center justify-between gap-3 rounded-[12px] py-1 text-left transition-colors hover:bg-slate-900/[0.03] dark:hover:bg-white/[0.05] cursor-pointer"
                      >
                        <span className="text-sm font-medium text-sky-700 group-hover:underline dark:text-sky-300">
                          {course.fullname}
                        </span>
                        <span className="shrink-0 font-mono text-xs text-muted-foreground tabular-nums">
                          {course.progress}%
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>

                {enrolledCourses.length > INITIAL_VISIBLE_COURSES ? (
                  <div className="mt-4 flex justify-end">
                    <button
                      type="button"
                      onClick={() => setShowAllCourses((prev) => !prev)}
                      className="text-sm font-medium text-sky-700 hover:underline dark:text-sky-300 cursor-pointer"
                    >
                      {showAllCourses
                        ? 'Show less'
                        : `View more (${enrolledCourses.length - INITIAL_VISIBLE_COURSES})`}
                    </button>
                  </div>
                ) : null}
              </>
            )}
          </Card>

          {/* Badges (shown when account has badges) */}
          {badges.length > 0 ? (
            <Card className="p-6">
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-medium tracking-tight text-foreground">Badges</h2>
                <Award className="h-4 w-4 text-muted-foreground" />
              </div>
              <div className="mt-4 space-y-3">
                {badges.map((badge) => (
                  <div key={badge.id} className="flex items-center gap-3">
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] bg-gradient-to-br ${badge.accent} text-white shadow-sm`}
                    >
                      <Award className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-foreground">{badge.name}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {badge.issuer} · {badge.dateEarned}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          ) : null}
        </div>

        {/* RIGHT COLUMN */}
        <div className="space-y-6">
          {/* 4. Miscellaneous */}
          <Card className="p-6">
            <h2 className="text-xl font-medium tracking-tight text-foreground">Miscellaneous</h2>
            <ul className="mt-4 space-y-1">
              <li>
                <button
                  type="button"
                  onClick={() => void openActivityDialog('blogs')}
                  className="flex w-full items-center justify-between rounded-[12px] px-2 py-2 text-left text-sm font-medium text-sky-700 transition-colors hover:bg-slate-900/[0.03] hover:underline dark:text-sky-300 dark:hover:bg-white/[0.05] cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <FileText className="h-4 w-4 opacity-75" />
                    Blog entries
                  </span>
                  <ChevronRight className="h-4 w-4 opacity-50" />
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => void openActivityDialog('forum_posts')}
                  className="flex w-full items-center justify-between rounded-[12px] px-2 py-2 text-left text-sm font-medium text-sky-700 transition-colors hover:bg-slate-900/[0.03] hover:underline dark:text-sky-300 dark:hover:bg-white/[0.05] cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <MessageSquare className="h-4 w-4 opacity-75" />
                    Forum posts
                  </span>
                  <ChevronRight className="h-4 w-4 opacity-50" />
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => void openActivityDialog('forum_discussions')}
                  className="flex w-full items-center justify-between rounded-[12px] px-2 py-2 text-left text-sm font-medium text-sky-700 transition-colors hover:bg-slate-900/[0.03] hover:underline dark:text-sky-300 dark:hover:bg-white/[0.05] cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <MessageSquare className="h-4 w-4 opacity-75" />
                    Forum discussions
                  </span>
                  <ChevronRight className="h-4 w-4 opacity-50" />
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => setDialog('learning_plans')}
                  className="flex w-full items-center justify-between rounded-[12px] px-2 py-2 text-left text-sm font-medium text-sky-700 transition-colors hover:bg-slate-900/[0.03] hover:underline dark:text-sky-300 dark:hover:bg-white/[0.05] cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Award className="h-4 w-4 opacity-75" />
                    Learning plans
                  </span>
                  <ChevronRight className="h-4 w-4 opacity-50" />
                </button>
              </li>
            </ul>
          </Card>

          {/* 5. Reports */}
          <Card className="p-6">
            <h2 className="text-xl font-medium tracking-tight text-foreground">Reports</h2>
            <ul className="mt-4 space-y-1">
              <li>
                <button
                  type="button"
                  onClick={() => setDialog('browser_sessions')}
                  className="flex w-full items-center justify-between rounded-[12px] px-2 py-2 text-left text-sm font-medium text-sky-700 transition-colors hover:bg-slate-900/[0.03] hover:underline dark:text-sky-300 dark:hover:bg-white/[0.05] cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Monitor className="h-4 w-4 opacity-75" />
                    Browser sessions
                  </span>
                  <ChevronRight className="h-4 w-4 opacity-50" />
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate?.('grades')}
                  className="flex w-full items-center justify-between rounded-[12px] px-2 py-2 text-left text-sm font-medium text-sky-700 transition-colors hover:bg-slate-900/[0.03] hover:underline dark:text-sky-300 dark:hover:bg-white/[0.05] cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <GraduationCap className="h-4 w-4 opacity-75" />
                    Grades overview
                  </span>
                  <ChevronRight className="h-4 w-4 opacity-50" />
                </button>
              </li>
            </ul>
          </Card>

          {/* 6. Login activity */}
          <Card className="p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-medium tracking-tight text-foreground">Login activity</h2>
              <Clock className="h-4 w-4 text-muted-foreground" />
            </div>
            <dl className="mt-4 space-y-4 text-sm">
              <div>
                <dt className="font-semibold text-foreground">First access to site</dt>
                <dd className="mt-0.5 text-slate-700 dark:text-slate-300 tabular-nums">
                  {firstAccessText}
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-foreground">Last access to site</dt>
                <dd className="mt-0.5 text-slate-700 dark:text-slate-300 tabular-nums">
                  {lastAccessText}
                </dd>
              </div>
            </dl>
          </Card>

          {/* 7. Mobile app */}
          <Card className="p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-medium tracking-tight text-foreground">Mobile app</h2>
              <Smartphone className="h-4 w-4 text-muted-foreground" />
            </div>
            <div className="mt-4 space-y-4 text-sm">
              <div>
                <p className="font-semibold text-foreground">Mobile login QR code</p>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  Generated locally in your browser using your in-memory session token—nothing is
                  sent to any external QR service or saved to disk.
                </p>
                <div className="mt-3">
                  <MobileLoginQr token={token} />
                </div>
              </div>

              <Separator />

              <div>
                <p className="font-semibold text-foreground">Last access to site</p>
                <p className="mt-0.5 text-slate-700 dark:text-slate-300 tabular-nums">
                  {lastAccessText}{' '}
                  <button
                    type="button"
                    onClick={onSignOut}
                    className="ml-1 font-medium text-sky-700 hover:underline dark:text-sky-300 cursor-pointer"
                  >
                    (Log out)
                  </button>
                </p>
              </div>
            </div>
          </Card>
        </div>
      </div>

      {/* Edit Profile Dialog */}
      <Dialog open={dialog === 'edit'} onOpenChange={(open) => (!open ? setDialog(null) : undefined)}>
        <DialogContent className="max-w-[520px]">
          <DialogHeader>
            <DialogTitle>Edit profile</DialogTitle>
            <DialogDescription>Changes are saved directly to your Moodle account.</DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSave} className="mt-3 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="prof-city"
                  className="mb-1.5 block text-xs font-medium text-muted-foreground"
                >
                  City / Town
                </label>
                <Input
                  id="prof-city"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="e.g. Colombo"
                />
              </div>
              <div>
                <label
                  htmlFor="prof-country"
                  className="mb-1.5 block text-xs font-medium text-muted-foreground"
                >
                  Country code
                </label>
                <Input
                  id="prof-country"
                  maxLength={2}
                  value={country}
                  onChange={(e) => setCountry(e.target.value.toUpperCase())}
                  placeholder="LK"
                  className="font-mono uppercase"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="prof-tz"
                className="mb-1.5 block text-xs font-medium text-muted-foreground"
              >
                Timezone
              </label>
              <div className="relative">
                <Globe className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input
                  id="prof-tz"
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  placeholder="Asia/Colombo"
                  className="pl-10"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="prof-bio"
                className="mb-1.5 block text-xs font-medium text-muted-foreground"
              >
                Bio / Description
              </label>
              <textarea
                id="prof-bio"
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Share your study interests or contact notes…"
                className="w-full rounded-[16px] border border-slate-900/12 bg-white p-3.5 text-sm text-foreground placeholder:text-slate-500 focus-visible:border-sky-500 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-sky-500/20 dark:border-white/15 dark:bg-slate-900/90 dark:placeholder:text-slate-400"
              />
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => setDialog(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                Save profile
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Data Retention Summary Dialog */}
      <Dialog
        open={dialog === 'retention'}
        onOpenChange={(open) => (!open ? setDialog(null) : undefined)}
      >
        <DialogContent className="max-w-[500px]">
          <DialogHeader>
            <DialogTitle>Data retention summary</DialogTitle>
            <DialogDescription>Privacy and session handling for your account</DialogDescription>
          </DialogHeader>
          <div className="mt-3 space-y-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            <p>
              Academic records—including enrolments, submissions, grades, and forum posts—are
              retained on the University of Colombo Moodle server according to institutional data
              policies.
            </p>
            <p>
              In this web client, your authentication token is held strictly in memory for your
              active tab and is cleared immediately when you log out or reload.
            </p>
            <div className="rounded-[16px] bg-slate-900/[0.035] p-4 text-xs dark:bg-white/[0.05]">
              <p className="font-semibold text-foreground">Account scope</p>
              <p className="mt-1 text-muted-foreground">
                Username: <span className="font-mono">{profile?.username || user.username}</span> ·
                User ID: <span className="font-mono">{user.id}</span>
              </p>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Blog Entries Dialog */}
      <Dialog
        open={dialog === 'blogs'}
        onOpenChange={(open) => (!open ? setDialog(null) : undefined)}
      >
        <DialogContent className="max-h-[80vh] max-w-[560px] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Blog entries</DialogTitle>
            <DialogDescription>Personal blog posts recorded on Moodle</DialogDescription>
          </DialogHeader>
          {dialogLoading ? (
            <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading blog entries…
            </div>
          ) : blogEntries.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No blog entries found for this account.
            </p>
          ) : (
            <div className="mt-3 space-y-3">
              {blogEntries.map((entry) => (
                <div
                  key={entry.id}
                  className="rounded-[18px] bg-slate-900/[0.035] p-4 dark:bg-white/[0.05]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-semibold text-foreground">{entry.subject}</h4>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {entry.createdLabel}
                    </span>
                  </div>
                  {entry.summary ? (
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                      {entry.summary}
                    </p>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Forum Posts / Discussions Dialog */}
      <Dialog
        open={dialog === 'forum_posts' || dialog === 'forum_discussions'}
        onOpenChange={(open) => (!open ? setDialog(null) : undefined)}
      >
        <DialogContent className="max-h-[80vh] max-w-[600px] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {dialog === 'forum_discussions' ? 'Forum discussions' : 'Forum posts'}
            </DialogTitle>
            <DialogDescription>
              {dialog === 'forum_discussions'
                ? 'Discussions started by your account'
                : 'Recent posts authored by your account'}
            </DialogDescription>
          </DialogHeader>
          {dialogLoading ? (
            <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading forum activity…
            </div>
          ) : forumItems.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              {dialog === 'forum_discussions'
                ? 'You have not started any forum discussions yet.'
                : 'No forum posts found for this account.'}
            </p>
          ) : (
            <div className="mt-3 space-y-3">
              {forumItems.map((post) => (
                <div
                  key={post.id}
                  className="rounded-[18px] bg-slate-900/[0.035] p-4 dark:bg-white/[0.05]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-semibold text-foreground">{post.subject}</h4>
                    <span className="shrink-0 text-xs text-muted-foreground">{post.dateLabel}</span>
                  </div>
                  {post.message ? (
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                      {post.message}
                    </p>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Learning Plans Dialog */}
      <Dialog
        open={dialog === 'learning_plans'}
        onOpenChange={(open) => (!open ? setDialog(null) : undefined)}
      >
        <DialogContent className="max-w-[460px]">
          <DialogHeader>
            <DialogTitle>Learning plans</DialogTitle>
            <DialogDescription>Competencies and study plans</DialogDescription>
          </DialogHeader>
          <p className="mt-2 py-4 text-sm text-muted-foreground">
            No learning plans are currently assigned to this account.
          </p>
        </DialogContent>
      </Dialog>

      {/* Browser Sessions Dialog */}
      <Dialog
        open={dialog === 'browser_sessions'}
        onOpenChange={(open) => (!open ? setDialog(null) : undefined)}
      >
        <DialogContent className="max-w-[480px]">
          <DialogHeader>
            <DialogTitle>Browser sessions</DialogTitle>
            <DialogDescription>Current active web session</DialogDescription>
          </DialogHeader>
          <div className="mt-3 space-y-3 text-sm">
            <div className="space-y-2 rounded-[18px] bg-slate-900/[0.035] p-4 text-xs dark:bg-white/[0.05]">
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">Status</span>
                <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                  Active (current tab)
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">Moodle User ID</span>
                <span className="font-mono text-foreground tabular-nums">{user.id}</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">Timezone</span>
                <span className="text-foreground">{displayTimezone}</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">Last access</span>
                <span className="text-right text-foreground tabular-nums">{lastAccessText}</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">Token storage</span>
                <span className="text-foreground">In-memory only</span>
              </div>
            </div>
            <div className="flex justify-end pt-1">
              <Button type="button" variant="outline" size="sm" onClick={onSignOut}>
                <LogOut className="h-3.5 w-3.5" />
                Log out of this session
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
