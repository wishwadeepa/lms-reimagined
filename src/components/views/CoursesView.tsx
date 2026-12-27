import {useEffect, useMemo, useState} from 'react';
import {
  Check,
  ChevronRight,
  FolderOpen,
  LayoutGrid,
  List,
  Loader2,
  LogIn,
  RotateCcw,
  Search,
  Star,
  X,
} from 'lucide-react';
import type {Course, CourseCategory, PublicCategoryDetail} from '../../types/lms';
import {
  detectPrimaryBatch,
  extractCoursePeriod,
  extractCoursePrefix,
  extractCourseSemester,
  extractCourseYear,
  sortCoursesCurrentFirst,
} from '../../lib/batch';
import {
  readVaultAcademicContext,
  type VaultStatus,
} from '../../lib/profileVault';
import {fetchPublicCategoryDetail} from '../../services/moodleApi';
import {CourseImage} from '../CourseImage';
import {Card} from '../ui/card';
import {Button} from '../ui/button';
import {Input} from '../ui/input';
import {Progress} from '../ui/progress';
import {Switch} from '../ui/switch';
import {Tabs, TabsList, TabsTrigger} from '../ui/tabs';

interface CoursesViewProps {
  courses: Course[];
  categories: CourseCategory[];
  loadingPublic: boolean;
  initialPublicCategoryId?: number | null;
  token: string | null;
  vaultStatus?: VaultStatus;
  vaultVersion?: number;
  myBatchOnly?: boolean;
  onMyBatchOnlyChange?: (next: boolean) => void;
  batchOverride?: string | null;
  onBatchOverrideChange?: (batch: string | null) => void;
  onOpenCourse: (course: Course) => void;
  onToggleStar: (courseId: number, starred: boolean) => void;
  onOpenSignIn: () => void;
}

export function CoursesView({
  courses,
  categories,
  loadingPublic,
  initialPublicCategoryId = null,
  token,
  vaultStatus = 'locked',
  vaultVersion = 0,
  myBatchOnly: controlledMyBatchOnly,
  onMyBatchOnlyChange,
  batchOverride: controlledBatchOverride,
  onBatchOverrideChange,
  onOpenCourse,
  onToggleStar,
  onOpenSignIn,
}: CoursesViewProps) {
  const [savedStream, setSavedStream] = useState<string>('');

  // Just-in-time session-gated read of ONLY the academic context section
  useEffect(() => {
    let cancelled = false;
    if (vaultStatus !== 'unlocked') {
      setSavedStream('');
      return;
    }
    void readVaultAcademicContext().then((academic) => {
      if (cancelled) return;
      setSavedStream(academic?.degreeStream?.trim().toUpperCase() || '');
    });
    return () => {
      cancelled = true;
    };
  }, [vaultStatus, vaultVersion]);
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<'all' | 'in_progress' | 'completed' | 'starred'>('all');
  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [activeYear, setActiveYear] = useState<string>('all');
  const [activePrefix, setActivePrefix] = useState<string>('all');
  const [activePeriod, setActivePeriod] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'default' | 'name' | 'progress_desc' | 'progress_asc'>(
    'default',
  );
  const [layout, setLayout] = useState<'grid' | 'list'>('grid');

  // Local fallback state if parent doesn't control batch toggle
  const [localMyBatchOnly, setLocalMyBatchOnly] = useState(true);
  const [localBatchOverride, setLocalBatchOverride] = useState<string | null>(null);

  const myBatchOnly = controlledMyBatchOnly ?? localMyBatchOnly;
  const setMyBatchOnly = onMyBatchOnlyChange ?? setLocalMyBatchOnly;
  const batchOverride = controlledBatchOverride !== undefined ? controlledBatchOverride : localBatchOverride;
  const setBatchOverride = onBatchOverrideChange ?? setLocalBatchOverride;

  // Public category drill-down state (signed-out mode)
  const [browseCatId, setBrowseCatId] = useState<number | null>(initialPublicCategoryId);
  const [publicDetail, setPublicDetail] = useState<PublicCategoryDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  useEffect(() => {
    if (!token && initialPublicCategoryId) {
      setBrowseCatId(initialPublicCategoryId);
    }
  }, [initialPublicCategoryId, token]);

  useEffect(() => {
    if (token || !browseCatId) {
      setPublicDetail(null);
      setDetailError(null);
      return;
    }
    let cancelled = false;
    setLoadingDetail(true);
    setDetailError(null);
    fetchPublicCategoryDetail(browseCatId)
      .then((detail) => {
        if (cancelled) return;
        if (!detail) {
          setDetailError('Could not load this category from lms.tech.cmb.ac.lk.');
          setPublicDetail(null);
        } else {
          setPublicDetail(detail);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingDetail(false);
      });
    return () => {
      cancelled = true;
    };
  }, [browseCatId, token]);

  // Signed-in account only sees courses it is enrolled in
  const enrolledCourses = useMemo(
    () => courses.filter((c) => c.enrolled),
    [courses],
  );

  // Dynamically detect the student's academic batch/year from their own enrolled courses
  const detectedBatch = useMemo(
    () => detectPrimaryBatch(enrolledCourses),
    [enrolledCourses],
  );

  // All period options across the student's enrolled courses (for toggling off or overriding batch)
  const periodOptions = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of enrolledCourses) {
      const period = extractCoursePeriod(c);
      map.set(period, (map.get(period) || 0) + 1);
    }
    return Array.from(map.entries())
      .map(([label, count]) => ({label, count}))
      .sort((a, b) => {
        if (a.label === 'Other') return 1;
        if (b.label === 'Other') return -1;
        return b.label.localeCompare(a.label);
      });
  }, [enrolledCourses]);

  // Keep override valid if the signed-in account changes
  const activeBatch = useMemo(() => {
    if (batchOverride && periodOptions.some((p) => p.label === batchOverride)) {
      return batchOverride;
    }
    return detectedBatch;
  }, [batchOverride, detectedBatch, periodOptions]);

  const batchFilterActive = Boolean(myBatchOnly && activeBatch);

  // Base pool of courses: either strictly the student's active batch, or all enrolled courses
  const baseCourses = useMemo(() => {
    if (!batchFilterActive || !activeBatch) return enrolledCourses;
    return enrolledCourses.filter((c) => extractCoursePeriod(c) === activeBatch);
  }, [enrolledCourses, batchFilterActive, activeBatch]);

  const hiddenOtherYearsCount = enrolledCourses.length - baseCourses.length;

  // Accurate counts derived strictly from the active base pool (my batch or all enrolled)
  const counts = useMemo(() => {
    let inProgress = 0;
    let completed = 0;
    let starred = 0;
    for (const c of baseCourses) {
      if (c.progress >= 100) completed += 1;
      else inProgress += 1;
      if (c.starred) starred += 1;
    }
    return {all: baseCourses.length, inProgress, completed, starred};
  }, [baseCourses]);

  const categoryOptions = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of baseCourses) {
      const label = (c.categoryName || '').trim() || 'General';
      map.set(label, (map.get(label) || 0) + 1);
    }
    return Array.from(map.entries())
      .map(([name, count]) => ({name, count}))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, [baseCourses]);

  const prefixOptions = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of baseCourses) {
      const prefix = extractCoursePrefix(c);
      map.set(prefix, (map.get(prefix) || 0) + 1);
    }
    return Array.from(map.entries())
      .map(([label, count]) => ({label, count}))
      .sort((a, b) => {
        if (a.label === 'General') return 1;
        if (b.label === 'General') return -1;
        return b.count - a.count || a.label.localeCompare(b.label);
      });
  }, [baseCourses]);

  const yearOptions = useMemo(() => {
    const map = new Map<string, {key: string; label: string; sortOrder: number; count: number}>();
    for (const c of baseCourses) {
      const info = extractCourseYear(c);
      const existing = map.get(info.key);
      if (existing) existing.count += 1;
      else map.set(info.key, {key: info.key, label: info.label, sortOrder: info.sortOrder, count: 1});
    }
    // Highest year first (Year 4 -> Year 3 -> Year 2 -> Year 1 -> General / Other)
    return Array.from(map.values()).sort((a, b) => {
      if (b.sortOrder !== a.sortOrder) return b.sortOrder - a.sortOrder;
      return a.label.localeCompare(b.label);
    });
  }, [baseCourses]);

  const hasStreamMatch = useMemo(() => {
    if (!savedStream || savedStream === 'OTHER') return false;
    return baseCourses.some(
      (c) =>
        extractCoursePrefix(c) === savedStream ||
        c.department.toUpperCase() === savedStream,
    );
  }, [baseCourses, savedStream]);

  // Clear stale secondary filters whenever the base pool shifts
  useEffect(() => {
    if (
      activeCategory !== 'all' &&
      !categoryOptions.some((opt) => opt.name === activeCategory)
    ) {
      setActiveCategory('all');
    }
  }, [activeCategory, categoryOptions]);

  useEffect(() => {
    if (activeYear !== 'all' && !yearOptions.some((opt) => opt.key === activeYear)) {
      setActiveYear('all');
    }
  }, [activeYear, yearOptions]);

  useEffect(() => {
    if (batchFilterActive && activePeriod !== 'all') {
      setActivePeriod('all');
    } else if (
      activePeriod !== 'all' &&
      !periodOptions.some((opt) => opt.label === activePeriod)
    ) {
      setActivePeriod('all');
    }
  }, [batchFilterActive, activePeriod, periodOptions]);

  useEffect(() => {
    if (
      activePrefix !== 'all' &&
      !prefixOptions.some((opt) => opt.label === activePrefix)
    ) {
      setActivePrefix('all');
    }
  }, [activePrefix, prefixOptions]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = baseCourses.filter((c) => {
      if (scope === 'in_progress' && c.progress >= 100) return false;
      if (scope === 'completed' && c.progress < 100) return false;
      if (scope === 'starred' && !c.starred) return false;
      if (activeCategory !== 'all') {
        const label = (c.categoryName || '').trim() || 'General';
        if (label !== activeCategory) return false;
      }
      if (activeYear !== 'all' && extractCourseYear(c).key !== activeYear) {
        return false;
      }
      if (!batchFilterActive && activePeriod !== 'all' && extractCoursePeriod(c) !== activePeriod) {
        return false;
      }
      if (activePrefix !== 'all' && extractCoursePrefix(c) !== activePrefix) {
        return false;
      }
      if (!q) return true;
      return (
        c.fullname.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q) ||
        c.instructor.toLowerCase().includes(q) ||
        c.categoryName.toLowerCase().includes(q) ||
        c.department.toLowerCase().includes(q) ||
        c.summary.toLowerCase().includes(q)
      );
    });
    if (sortBy === 'name') {
      return [...list].sort((a, b) => a.fullname.localeCompare(b.fullname));
    }
    if (sortBy === 'progress_desc') {
      return [...list].sort((a, b) => b.progress - a.progress);
    }
    if (sortBy === 'progress_asc') {
      return [...list].sort((a, b) => a.progress - b.progress);
    }
    return sortCoursesCurrentFirst(list);
  }, [
    baseCourses,
    query,
    scope,
    activeCategory,
    activeYear,
    batchFilterActive,
    activePeriod,
    activePrefix,
    sortBy,
  ]);

  const hasActiveFilters =
    query.trim().length > 0 ||
    scope !== 'all' ||
    activeCategory !== 'all' ||
    activeYear !== 'all' ||
    (!batchFilterActive && activePeriod !== 'all') ||
    activePrefix !== 'all' ||
    sortBy !== 'default';

  function resetAllFilters() {
    setQuery('');
    setScope('all');
    setActiveCategory('all');
    setActiveYear('all');
    setActivePeriod('all');
    setActivePrefix('all');
    setSortBy('default');
  }

  function handleSetAsMyYear(periodLabel: string) {
    setBatchOverride(periodLabel === detectedBatch ? null : periodLabel);
    setActivePeriod('all');
    setMyBatchOnly(true);
  }

  const filteredPublicCategories = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return categories;
    return categories.filter(
      (cat) => cat.name.toLowerCase().includes(q) || cat.shortLabel.toLowerCase().includes(q),
    );
  }, [categories, query]);

  // Signed-out view: live Moodle public category browser
  if (!token) {
    return (
      <div className="space-y-6">
        <Card className="p-6">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h1 className="text-2xl font-semibold tracking-tight">Course Categories</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Live public directory from lms.tech.cmb.ac.lk/course/index.php
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              {!browseCatId ? (
                <div className="relative w-56 sm:w-64">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <Input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Filter categories…"
                    className="h-10 pl-10"
                  />
                </div>
              ) : null}
              <Button type="button" size="sm" onClick={onOpenSignIn} className="h-10">
                <LogIn className="h-3.5 w-3.5" />
                Sign in for enrolled courses
              </Button>
            </div>
          </div>

          {browseCatId ? (
            <div className="mt-4 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
              <button
                type="button"
                onClick={() => setBrowseCatId(null)}
                className="font-medium text-sky-700 hover:underline dark:text-sky-300 cursor-pointer"
              >
                All categories
              </button>
              {publicDetail?.breadcrumbs.map((bc, idx) => (
                <span key={`${bc.name}-${idx}`} className="inline-flex items-center gap-1.5">
                  <ChevronRight className="h-3.5 w-3.5 opacity-60" />
                  {bc.id && bc.id !== browseCatId ? (
                    <button
                      type="button"
                      onClick={() => setBrowseCatId(bc.id)}
                      className="hover:text-foreground hover:underline cursor-pointer"
                    >
                      {bc.name}
                    </button>
                  ) : (
                    <span className="font-medium text-foreground">{bc.name}</span>
                  )}
                </span>
              ))}
            </div>
          ) : null}
        </Card>

        {!browseCatId ? (
          loadingPublic && categories.length === 0 ? (
            <Card className="flex items-center justify-center gap-2 p-12 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading live course categories…
            </Card>
          ) : filteredPublicCategories.length === 0 ? (
            <Card className="p-12 text-center text-sm text-muted-foreground">
              No categories matched your filter.
            </Card>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filteredPublicCategories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setBrowseCatId(cat.id)}
                  className="surface-solid glass-interactive group flex flex-col justify-between overflow-hidden rounded-[26px] text-left cursor-pointer"
                >
                  {cat.coverImage ? (
                    <div className="relative h-32 overflow-hidden">
                      <CourseImage
                        src={cat.coverImage}
                        alt={cat.name}
                        label={cat.shortLabel}
                        className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-slate-950/20 to-transparent" />
                      <span className="absolute bottom-3 left-4 text-xs font-medium text-white/90">
                        {cat.shortLabel}
                      </span>
                    </div>
                  ) : null}
                  <div className="flex flex-1 items-center justify-between gap-3 p-5">
                    <div className="min-w-0">
                      <h2 className="text-[15px] font-semibold leading-snug text-foreground">
                        {cat.name}
                      </h2>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Open live subcategories & courses
                      </p>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                  </div>
                </button>
              ))}
            </div>
          )
        ) : loadingDetail ? (
          <Card className="flex items-center justify-center gap-2 p-12 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Fetching live contents from lms.tech.cmb.ac.lk…
          </Card>
        ) : detailError || !publicDetail ? (
          <Card className="p-12 text-center">
            <p className="text-sm text-muted-foreground">
              {detailError || 'Category could not be loaded.'}
            </p>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="mt-4"
              onClick={() => setBrowseCatId(null)}
            >
              Back to all categories
            </Button>
          </Card>
        ) : (
          <div className="space-y-6">
            <Card className="flex flex-wrap items-center justify-between gap-4 p-6">
              <div>
                <h2 className="text-xl font-semibold tracking-tight">{publicDetail.title}</h2>
                <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                  {publicDetail.subcategories.length} subcategories · {publicDetail.courses.length}{' '}
                  visible courses
                </p>
                {publicDetail.description ? (
                  <p className="mt-2 max-w-3xl text-sm text-slate-600 dark:text-slate-300">
                    {publicDetail.description}
                  </p>
                ) : null}
              </div>
            </Card>

            {publicDetail.subcategories.length > 0 ? (
              <section className="space-y-3">
                <h3 className="px-1 text-base font-semibold tracking-tight">Subcategories</h3>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {publicDetail.subcategories.map((sub) => (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => setBrowseCatId(sub.id)}
                      className="surface-solid glass-interactive flex items-center justify-between gap-3 rounded-[20px] p-4 text-left cursor-pointer"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] bg-sky-500/12 text-sky-700 dark:bg-sky-400/15 dark:text-sky-300">
                          <FolderOpen className="h-4 w-4" />
                        </div>
                        <span className="truncate text-sm font-semibold text-foreground">
                          {sub.name}
                        </span>
                      </div>
                      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                    </button>
                  ))}
                </div>
              </section>
            ) : null}

            {publicDetail.courses.length > 0 ? (
              <section className="space-y-3">
                <h3 className="px-1 text-base font-semibold tracking-tight">Courses</h3>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {publicDetail.courses.map((course) => (
                    <Card key={course.id} className="flex flex-col justify-between p-5">
                      <div>
                        <p className="font-mono text-[11px] text-muted-foreground">
                          Course ID {course.id}
                        </p>
                        <h4 className="mt-1 text-[15px] font-semibold leading-snug text-foreground">
                          {course.fullname}
                        </h4>
                        {course.summary ? (
                          <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                            {course.summary}
                          </p>
                        ) : null}
                        {course.teachers.length > 0 ? (
                          <p className="mt-2.5 text-xs text-muted-foreground">
                            {course.teachers.slice(0, 3).join(', ')}
                            {course.teachers.length > 3
                              ? ` +${course.teachers.length - 3} more`
                              : ''}
                          </p>
                        ) : null}
                      </div>

                      <div className="mt-4">
                        <Button type="button" variant="secondary" size="sm" onClick={onOpenSignIn}>
                          Sign in to open
                        </Button>
                      </div>
                    </Card>
                  ))}
                </div>
              </section>
            ) : publicDetail.subcategories.length === 0 ? (
              <Card className="p-10 text-center text-sm text-muted-foreground">
                No publicly listed courses or subcategories are visible here without signing in.
              </Card>
            ) : null}
          </div>
        )}
      </div>
    );
  }

  // Signed-in view: strictly enrolled courses with dynamic batch-year toggle & year filter
  const showPeriodChips = !batchFilterActive && periodOptions.length > 1;
  const showYearSelect = yearOptions.length > 1;
  const showCategorySelect = categoryOptions.length > 1;
  const showPrefixSelect = prefixOptions.length > 1;
  const canSetSelectedAsMyYear =
    showPeriodChips &&
    activePeriod !== 'all' &&
    activePeriod !== 'Other' &&
    activePeriod !== activeBatch;

  return (
    <div className="space-y-6">
      <Card className="p-6">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl font-semibold tracking-tight">My Courses</h1>
              {activeBatch && periodOptions.length > 1 ? (
                <label
                  htmlFor="my-batch-toggle"
                  className="inline-flex cursor-pointer select-none items-center gap-2.5 rounded-[16px] bg-slate-900/5 px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:bg-slate-900/8 dark:bg-white/8 dark:hover:bg-white/12 whitespace-nowrap"
                >
                  <Switch
                    id="my-batch-toggle"
                    checked={myBatchOnly}
                    onCheckedChange={(checked) => {
                      setMyBatchOnly(checked);
                      if (checked) setActivePeriod('all');
                    }}
                    aria-label={`Show only ${activeBatch} courses`}
                  />
                  <span>
                    Only {activeBatch}
                  </span>
                </label>
              ) : null}
            </div>
            <p className="text-sm text-muted-foreground tabular-nums">
              {batchFilterActive && activeBatch ? (
                <>
                  Showing {filtered.length} of {baseCourses.length} courses in {activeBatch}
                  {hiddenOtherYearsCount > 0 ? (
                    <span className="opacity-75">
                      {' '}· {hiddenOtherYearsCount} from other years hidden
                    </span>
                  ) : null}
                </>
              ) : (
                <>
                  Showing {filtered.length} of {enrolledCourses.length} enrolled{' '}
                  {enrolledCourses.length === 1 ? 'course' : 'courses'} across all years
                </>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Tabs
              value={scope}
              onValueChange={(v) =>
                setScope(
                  v === 'in_progress'
                    ? 'in_progress'
                    : v === 'completed'
                      ? 'completed'
                      : v === 'starred'
                        ? 'starred'
                        : 'all',
                )
              }
            >
              <TabsList>
                <TabsTrigger value="all">
                  All <span className="ml-1.5 opacity-65 tabular-nums">{counts.all}</span>
                </TabsTrigger>
                <TabsTrigger value="in_progress">
                  In progress{' '}
                  <span className="ml-1.5 opacity-65 tabular-nums">{counts.inProgress}</span>
                </TabsTrigger>
                <TabsTrigger value="completed">
                  Completed{' '}
                  <span className="ml-1.5 opacity-65 tabular-nums">{counts.completed}</span>
                </TabsTrigger>
                <TabsTrigger value="starred">
                  Starred <span className="ml-1.5 opacity-65 tabular-nums">{counts.starred}</span>
                </TabsTrigger>
              </TabsList>
            </Tabs>

            <div className="flex items-center gap-1.5 rounded-[14px] bg-slate-900/5 p-1 dark:bg-white/8">
              <button
                type="button"
                aria-label="Grid view"
                onClick={() => setLayout('grid')}
                className={`rounded-[10px] p-1.5 transition-colors cursor-pointer ${
                  layout === 'grid'
                    ? 'bg-white text-foreground shadow-sm dark:bg-white/15'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <LayoutGrid className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="List view"
                onClick={() => setLayout('list')}
                className={`rounded-[10px] p-1.5 transition-colors cursor-pointer ${
                  layout === 'list'
                    ? 'bg-white text-foreground shadow-sm dark:bg-white/15'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <List className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Search + Dynamic Filter Dropdowns + Sort */}
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                batchFilterActive && activeBatch
                  ? `Search ${activeBatch} courses by code, title, or lecturer…`
                  : 'Search your courses by code, title, or lecturer…'
              }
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

          {showYearSelect ? (
            <select
              aria-label="Filter by year"
              value={activeYear}
              onChange={(e) => setActiveYear(e.target.value)}
              className="h-10 rounded-full border border-slate-900/12 bg-white px-3.5 text-xs font-medium text-foreground focus-visible:border-[var(--primary)] focus-visible:outline-none dark:border-white/12 dark:bg-[#141d2b]"
            >
              <option value="all">All years ({baseCourses.length})</option>
              {yearOptions.map((yr) => (
                <option key={yr.key} value={yr.key}>
                  {yr.label} ({yr.count})
                </option>
              ))}
            </select>
          ) : null}

          {hasStreamMatch && prefixOptions.some((opt) => opt.label === savedStream) ? (
            <Button
              type="button"
              variant={activePrefix === savedStream ? 'default' : 'secondary'}
              size="sm"
              className="h-10"
              onClick={() =>
                setActivePrefix((prev) => (prev === savedStream ? 'all' : savedStream))
              }
            >
              {savedStream} stream
            </Button>
          ) : null}

          {showCategorySelect ? (
            <select
              aria-label="Filter by category"
              value={activeCategory}
              onChange={(e) => setActiveCategory(e.target.value)}
              className="h-10 rounded-full border border-slate-900/12 bg-white px-3.5 text-xs font-medium text-foreground focus-visible:border-[var(--primary)] focus-visible:outline-none dark:border-white/12 dark:bg-[#141d2b]"
            >
              <option value="all">All categories ({baseCourses.length})</option>
              {categoryOptions.map((cat) => (
                <option key={cat.name} value={cat.name}>
                  {cat.name} ({cat.count})
                </option>
              ))}
            </select>
          ) : null}

          {showPrefixSelect ? (
            <select
              aria-label="Filter by subject code"
              value={activePrefix}
              onChange={(e) => setActivePrefix(e.target.value)}
              className="h-10 rounded-full border border-slate-900/12 bg-white px-3.5 text-xs font-medium text-foreground focus-visible:border-[var(--primary)] focus-visible:outline-none dark:border-white/12 dark:bg-[#141d2b]"
            >
              <option value="all">All subjects ({baseCourses.length})</option>
              {prefixOptions.map((opt) => (
                <option key={opt.label} value={opt.label}>
                  {opt.label} ({opt.count})
                </option>
              ))}
            </select>
          ) : null}

          <select
            aria-label="Sort courses"
            value={sortBy}
            onChange={(e) =>
              setSortBy(e.target.value as 'default' | 'name' | 'progress_desc' | 'progress_asc')
            }
            className="h-10 rounded-full border border-slate-900/12 bg-white px-3.5 text-xs font-medium text-foreground focus-visible:border-[var(--primary)] focus-visible:outline-none dark:border-white/12 dark:bg-[#141d2b]"
          >
            <option value="default">Sort: Current sem first</option>
            <option value="name">Sort: Name (A–Z)</option>
            <option value="progress_desc">Sort: Highest progress</option>
            <option value="progress_asc">Sort: Lowest progress</option>
          </select>

          {hasActiveFilters ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={resetAllFilters}
              className="h-10"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </Button>
          ) : null}
        </div>

        {/* All-years period chips (shown when the "Only {batch}" toggle is turned off) */}
        {showPeriodChips ? (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setActivePeriod('all')}
              className={`rounded-[14px] px-3.5 py-2 text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                activePeriod === 'all'
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'bg-slate-900/5 text-slate-700 hover:bg-slate-900/10 dark:bg-white/8 dark:text-slate-200 dark:hover:bg-white/14'
              }`}
            >
              All periods
              <span className="ml-1.5 opacity-65 tabular-nums">{enrolledCourses.length}</span>
            </button>
            {periodOptions.map((opt) => {
              const isDetected = opt.label === activeBatch;
              return (
                <button
                  key={opt.label}
                  type="button"
                  onClick={() => setActivePeriod(opt.label)}
                  className={`rounded-[14px] px-3.5 py-2 text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                    activePeriod === opt.label
                      ? 'bg-primary text-primary-foreground shadow-sm'
                      : 'bg-slate-900/5 text-slate-700 hover:bg-slate-900/10 dark:bg-white/8 dark:text-slate-200 dark:hover:bg-white/14'
                  }`}
                >
                  {opt.label}
                  <span className="ml-1.5 opacity-65 tabular-nums">{opt.count}</span>
                  {isDetected ? (
                    <span className="ml-1.5 opacity-70">· My year</span>
                  ) : null}
                </button>
              );
            })}

            {canSetSelectedAsMyYear ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="ml-auto h-8 text-xs"
                onClick={() => handleSetAsMyYear(activePeriod)}
              >
                <Check className="h-3.5 w-3.5" />
                Set {activePeriod} as my year
              </Button>
            ) : null}
          </div>
        ) : null}
      </Card>

      {/* Enrolled Courses List / Grid */}
      {enrolledCourses.length === 0 ? (
        <Card className="p-12 text-center">
          <p className="text-sm font-medium text-foreground">
            No enrolled courses were returned for this account yet.
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Use the sync button in the top bar to refresh your enrolments from Moodle.
          </p>
        </Card>
      ) : filtered.length === 0 ? (
        <Card className="p-12 text-center">
          <p className="text-sm font-medium text-foreground">
            {batchFilterActive && activeBatch
              ? `No ${activeBatch} courses match your current filters.`
              : 'No enrolled courses match your current filters.'}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {batchFilterActive && hiddenOtherYearsCount > 0
              ? `Try resetting your filters or showing all ${enrolledCourses.length} enrolled courses across other years.`
              : 'Try resetting one or more filters to view your courses.'}
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={resetAllFilters}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset filters
            </Button>
            {batchFilterActive && hiddenOtherYearsCount > 0 ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setMyBatchOnly(false);
                  setActivePeriod('all');
                }}
              >
                Show all {enrolledCourses.length} courses
              </Button>
            ) : null}
          </div>
        </Card>
      ) : layout === 'list' ? (
        <Card className="divide-y divide-slate-900/6 p-0 dark:divide-white/8">
          {filtered.map((course) => (
            <div
              key={course.id}
              className="flex flex-col gap-3 p-4 transition-colors first:rounded-t-[26px] last:rounded-b-[26px] hover:bg-white/45 sm:flex-row sm:items-center sm:justify-between dark:hover:bg-white/[0.04]"
            >
              <button
                type="button"
                onClick={() => onOpenCourse(course)}
                className="flex min-w-0 flex-1 items-center gap-4 text-left cursor-pointer"
              >
                <div className="h-14 w-20 shrink-0 overflow-hidden rounded-[12px]">
                  <CourseImage
                    src={course.coverImage}
                    alt={course.fullname}
                    label={course.code}
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">
                    <span className="font-semibold text-foreground/85">{course.code}</span>
                    {extractCourseSemester(course).shortLabel
                      ? ` · ${extractCourseSemester(course).shortLabel}`
                      : ''}
                    {course.dateRangeLabel ? ` · ${course.dateRangeLabel}` : ''} ·{' '}
                    {course.categoryName}
                  </p>
                  <h3 className="mt-0.5 truncate text-[15px] font-semibold text-foreground">
                    {course.fullname}
                  </h3>
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">
                    {course.instructor}
                  </p>
                </div>
              </button>
              <div className="flex items-center gap-3 shrink-0">
                <div className="w-28 space-y-1">
                  <div className="flex items-center justify-between text-[11px] tabular-nums">
                    <span className="text-muted-foreground">Progress</span>
                    <span className="font-semibold text-foreground">{course.progress}%</span>
                  </div>
                  <Progress value={course.progress} className="h-1.5" />
                </div>
                <button
                  type="button"
                  aria-label={course.starred ? 'Remove from starred courses' : 'Star course'}
                  onClick={() => onToggleStar(course.id, !course.starred)}
                  className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors cursor-pointer ${
                    course.starred
                      ? 'bg-amber-400/90 text-slate-950'
                      : 'bg-slate-900/6 text-slate-500 hover:text-foreground dark:bg-white/10 dark:text-slate-300'
                  }`}
                >
                  <Star className={`h-4 w-4 ${course.starred ? 'fill-current' : ''}`} />
                </button>
              </div>
            </div>
          ))}
        </Card>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((course) => (
            <div
              key={course.id}
              className="surface-solid glass-interactive group relative flex flex-col overflow-hidden rounded-[26px] text-left"
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleStar(course.id, !course.starred);
                }}
                aria-label={course.starred ? 'Remove from starred courses' : 'Star course'}
                className={`absolute right-3 top-3 z-10 flex h-8 w-8 items-center justify-center rounded-full backdrop-blur-md transition-colors cursor-pointer ${
                  course.starred
                    ? 'bg-amber-400/90 text-slate-950'
                    : 'bg-slate-950/35 text-white/90 hover:bg-slate-950/55'
                }`}
              >
                <Star className={`h-4 w-4 ${course.starred ? 'fill-current' : ''}`} />
              </button>

              <button
                type="button"
                onClick={() => onOpenCourse(course)}
                className="flex flex-1 flex-col text-left cursor-pointer"
              >
                <div className="relative h-40 overflow-hidden">
                  <CourseImage
                    src={course.coverImage}
                    alt={course.fullname}
                    label={course.code}
                    className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/78 via-slate-950/22 to-transparent" />
                  <div className="bottom-3 left-4 right-4 absolute flex items-center justify-between text-xs font-medium text-white/95">
                    <span>{course.code}</span>
                    <span>
                      {extractCourseYear(course).label !== 'General / Other'
                        ? extractCourseYear(course).label
                        : extractCoursePeriod(course) !== 'Other'
                          ? extractCoursePeriod(course)
                          : course.department}
                    </span>
                  </div>
                </div>

                <div className="flex flex-1 flex-col justify-between p-5">
                  <div>
                    <p className="text-xs text-muted-foreground">
                      {course.categoryName}
                      {course.dateRangeLabel ? ` · ${course.dateRangeLabel}` : ''}
                    </p>
                    <h3 className="mt-1 line-clamp-2 text-base font-semibold leading-snug text-foreground">
                      {course.fullname}
                    </h3>
                    <p className="mt-1 text-xs text-muted-foreground truncate">
                      {course.instructor}
                    </p>
                    <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                      {course.summary}
                    </p>
                  </div>

                  <div className="mt-5 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-muted-foreground truncate pr-2">Progress</span>
                      <span className="font-semibold text-foreground tabular-nums">
                        {course.progress}%
                      </span>
                    </div>
                    <Progress value={course.progress} className="h-1.5" />
                  </div>
                </div>
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
