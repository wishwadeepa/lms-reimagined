import {MEDIA_ASSETS, getCategoryPresentation} from '../data/mockData';
import {extractCourseSemester, formatCourseDateRange} from '../lib/batch';
import type {
  Announcement,
  Assignment,
  AssignmentFileItem,
  AssignmentSubmissionDetails,
  BadgeItem,
  BlogEntryItem,
  CalendarEvent,
  Course,
  CourseCategory,
  CourseGradeSummary,
  CourseNote,
  CoursePageItem,
  CourseSection,
  CourseUrlItem,
  EnrolmentMethod,
  ForumDiscussionItem,
  ForumPostItem,
  GradeItem,
  LmsPublicConfig,
  LmsPublicHome,
  LmsStateSnapshot,
  LmsUser,
  UserProfileDetails,
  PublicCategoryDetail,
  MessageConversation,
  MessageEntry,
  NotificationItem,
  ParsedQuizQuestion,
  PrivateFileItem,
  QuizAccessInfo,
  QuizAttemptItem,
  QuizAttemptPageData,
  QuizChoiceOption,
  QuizItem,
  QuizSummaryRow,
  QuizTextField,
  RecentActivityItem,
} from '../types/lms';

const MOODLE_BASE = 'https://lms.tech.cmb.ac.lk';

// Automatically flips to true when /api/moodle/* is not available (e.g. static Vercel deploy).
// lms.tech.cmb.ac.lk sends Access-Control-Allow-Origin: * for simple form POST requests.
let useDirectMoodle = false;

function flattenMoodleParams(
  obj: Record<string, unknown>,
  prefix = '',
  out = new URLSearchParams(),
): URLSearchParams {
  for (const [key, value] of Object.entries(obj)) {
    if (value === undefined || value === null) continue;
    const fullKey = prefix ? `${prefix}[${key}]` : key;
    if (Array.isArray(value)) {
      value.forEach((item, index) => {
        const arrKey = `${fullKey}[${index}]`;
        if (item !== null && typeof item === 'object') {
          flattenMoodleParams(item as Record<string, unknown>, arrKey, out);
        } else if (item !== undefined && item !== null) {
          out.append(arrKey, String(item));
        }
      });
    } else if (typeof value === 'object') {
      flattenMoodleParams(value as Record<string, unknown>, fullKey, out);
    } else {
      out.append(fullKey, String(value));
    }
  }
  return out;
}

class ProxyUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ProxyUnavailableError';
  }
}

async function directCallMoodle<T>(
  token: string,
  wsfunction: string,
  args: Record<string, unknown> = {},
): Promise<T> {
  const params = flattenMoodleParams(args);
  params.set('wstoken', token);
  params.set('wsfunction', wsfunction);
  params.set('moodlewsrestformat', 'json');

  const res = await fetch(`${MOODLE_BASE}/webservice/rest/server.php`, {
    method: 'POST',
    body: params,
  });
  if (!res.ok) {
    throw new Error(`LMS returned HTTP ${res.status}`);
  }
  const data = (await res.json()) as unknown;
  if (data && typeof data === 'object' && 'exception' in data) {
    const errObj = data as {message?: string; errorcode?: string};
    throw new Error(errObj.message || `Failed to run ${wsfunction}`);
  }
  return data as T;
}

function plainText(input: unknown): string {
  if (typeof input !== 'string') return '';
  return input
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#039;|&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function inferDepartment(name: string): Course['department'] {
  const upper = name.toUpperCase();
  if (upper.includes('ICT') || upper.includes('INFORMATION') || upper.includes('SOFTWARE') || upper.includes('DATA')) {
    return 'ICT';
  }
  if (upper.includes('IAT') || upper.includes('INSTRUMENT') || upper.includes('AUTOMATION') || upper.includes('ROBOT')) {
    return 'IAT';
  }
  if (upper.includes('ET') || upper.includes('ENVIRONMENT') || upper.includes('WATER') || upper.includes('ENERGY')) {
    return 'ET';
  }
  if (upper.includes('AT') || upper.includes('AGRI')) {
    return 'AT';
  }
  return 'FOT';
}

function coverForDepartment(dept: Course['department']): string {
  switch (dept) {
    case 'ICT':
      return MEDIA_ASSETS.ictStudio;
    case 'IAT':
      return MEDIA_ASSETS.iatLab;
    case 'ET':
    case 'AT':
      return MEDIA_ASSETS.etAtLab;
    default:
      return MEDIA_ASSETS.campusHero;
  }
}

function letterFromPct(pct: number | null): string {
  if (pct === null || Number.isNaN(pct)) return '—';
  if (pct >= 85) return 'A';
  if (pct >= 75) return 'A-';
  if (pct >= 70) return 'B+';
  if (pct >= 65) return 'B';
  if (pct >= 60) return 'B-';
  if (pct >= 55) return 'C+';
  if (pct >= 50) return 'C';
  if (pct >= 40) return 'D';
  return 'E';
}

export function formatMoodleDate(tsSeconds: number): string {
  if (!tsSeconds) return 'No due date';
  return new Date(tsSeconds * 1000).toLocaleString('en-LK', {
    timeZone: 'Asia/Colombo',
    month: 'short',
    day: '2-digit',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export async function fetchPublicConfig(): Promise<LmsPublicConfig | null> {
  try {
    const res = await fetch('/api/moodle/public-config');
    if (!res.ok) return null;
    return (await res.json()) as LmsPublicConfig;
  } catch {
    return null;
  }
}

export async function fetchPublicCategories(): Promise<CourseCategory[] | null> {
  try {
    const res = await fetch('/api/moodle/public-categories');
    if (!res.ok) return null;
    const data = (await res.json()) as {
      categories?: Array<{id: number; name: string; url: string}>;
    };
    if (!data.categories || data.categories.length === 0) return [];
    return data.categories.map((cat) => {
      const style = getCategoryPresentation(cat.id, cat.name);
      return {
        id: cat.id,
        name: cat.name,
        shortLabel: style.shortLabel,
        description: '',
        courseCount: null,
        accentTint: style.accentTint,
        coverImage: style.coverImage,
        url: cat.url,
      };
    });
  } catch {
    return null;
  }
}

export async function fetchPublicCategoryDetail(
  categoryId: number,
): Promise<PublicCategoryDetail | null> {
  try {
    const res = await fetch(`/api/moodle/public-category?id=${encodeURIComponent(String(categoryId))}`);
    if (!res.ok) return null;
    return (await res.json()) as PublicCategoryDetail;
  } catch {
    return null;
  }
}

export async function fetchPublicHome(): Promise<LmsPublicHome | null> {
  try {
    const res = await fetch('/api/moodle/public-home');
    if (!res.ok) return null;
    const data = (await res.json()) as {
      sitename?: string;
      bannerUrl?: string | null;
      announcements?: Array<{
        id: string;
        title: string;
        author: string;
        authorAvatarUrl?: string;
        date: string;
        summary: string;
        url: string;
        attachments: Array<{name: string; url: string}>;
      }>;
    };
    return {
      sitename:
        data.sitename ||
        'Online Learning Management System, Faculty of Technology, University of Colombo',
      bannerUrl: data.bannerUrl || null,
      announcements: (data.announcements || []).map((item) => ({
        id: item.id,
        title: item.title,
        author: item.author,
        authorAvatarUrl: item.authorAvatarUrl,
        date: item.date,
        category: 'Site Announcement',
        summary: item.summary,
        url: item.url,
        attachments: item.attachments,
        source: 'live',
      })),
    };
  } catch {
    return null;
  }
}

export async function fetchLivePublicAnnouncements(): Promise<Announcement[] | null> {
  try {
    const res = await fetch('/api/moodle/announcements');
    if (!res.ok) return null;
    const data = (await res.json()) as {
      items?: Array<{
        id: string;
        title: string;
        author: string;
        authorAvatarUrl?: string;
        date: string;
        summary: string;
        url: string;
        attachments: Array<{name: string; url: string}>;
      }>;
    };
    if (!data.items) return null;
    return data.items.map((item) => ({
      id: item.id,
      title: item.title,
      author: item.author,
      authorAvatarUrl: item.authorAvatarUrl,
      date: item.date,
      category: 'Site Announcement',
      summary: item.summary,
      url: item.url,
      attachments: item.attachments,
      source: 'live',
    }));
  } catch {
    return null;
  }
}

export interface LoginResult {
  token: string;
  user: LmsUser;
  siteInfo: Record<string, unknown>;
}

function mapSiteInfoToUser(siteInfo: Record<string, unknown>): LmsUser {
  return {
    id: Number(siteInfo.userid || 0),
    fullname: String(siteInfo.fullname || siteInfo.username || 'Student'),
    username: String(siteInfo.username || ''),
    department: String(siteInfo.sitename || 'Faculty of Technology'),
    avatarUrl: typeof siteInfo.userpictureurl === 'string' ? siteInfo.userpictureurl : undefined,
    isLive: true,
  };
}

async function readApiJson<T>(res: Response, fallbackError: string): Promise<T> {
  const text = await res.text();
  if (!text) {
    if (res.status === 404 || res.status === 405) {
      throw new ProxyUnavailableError('Proxy endpoint missing');
    }
    if (!res.ok) {
      throw new Error(`${fallbackError} (HTTP ${res.status})`);
    }
    return {} as T;
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new ProxyUnavailableError(
      `Backend API returned non-JSON (HTTP ${res.status}).`,
    );
  }
}

async function directLoginWithCredentials(
  username: string,
  password: string,
): Promise<LoginResult> {
  const form = new URLSearchParams({
    username: username.trim(),
    password,
    service: 'moodle_mobile_app',
  });
  const tokenRes = await fetch(`${MOODLE_BASE}/login/token.php`, {
    method: 'POST',
    body: form,
  });
  const tokenJson = (await tokenRes.json()) as {
    token?: string;
    error?: string;
  };
  if (!tokenJson.token) {
    throw new Error(
      tokenJson.error ||
        'Sign-in failed. Check your LMS username and password, or use a Web Service token if your account uses Google SSO.',
    );
  }
  const siteInfo = await directCallMoodle<Record<string, unknown>>(
    tokenJson.token,
    'core_webservice_get_site_info',
  );
  return {
    token: tokenJson.token,
    user: mapSiteInfoToUser(siteInfo),
    siteInfo,
  };
}

async function directLoginWithToken(token: string): Promise<LoginResult> {
  const clean = token.trim();
  if (!clean || clean.length < 16 || clean.length > 256 || !/^[a-zA-Z0-9._-]+$/.test(clean)) {
    throw new Error('Please provide a valid Moodle web service token.');
  }
  const siteInfo = await directCallMoodle<Record<string, unknown>>(
    clean,
    'core_webservice_get_site_info',
  );
  return {
    token: clean,
    user: mapSiteInfoToUser(siteInfo),
    siteInfo,
  };
}

export async function loginWithCredentials(
  username: string,
  password: string,
): Promise<LoginResult> {
  const trimmedUsername = username.trim();
  if (!trimmedUsername || !password) {
    throw new Error('Please enter a valid username and password.');
  }

  if (useDirectMoodle) {
    return directLoginWithCredentials(trimmedUsername, password);
  }

  try {
    const res = await fetch('/api/moodle/login', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({username: trimmedUsername, password}),
    });
    const payload = await readApiJson<{
      token?: string;
      siteInfo?: Record<string, unknown>;
      error?: string;
    }>(res, 'Could not sign into lms.tech.cmb.ac.lk.');
    if (!res.ok || !payload.token || !payload.siteInfo) {
      throw new Error(payload.error || 'Could not sign into lms.tech.cmb.ac.lk.');
    }
    return {
      token: payload.token,
      user: mapSiteInfoToUser(payload.siteInfo),
      siteInfo: payload.siteInfo,
    };
  } catch (err) {
    if (err instanceof ProxyUnavailableError || err instanceof TypeError) {
      useDirectMoodle = true;
      return directLoginWithCredentials(trimmedUsername, password);
    }
    throw err;
  }
}

export async function loginWithToken(token: string): Promise<LoginResult> {
  const trimmedToken = token.trim();
  if (useDirectMoodle) {
    return directLoginWithToken(trimmedToken);
  }

  try {
    const res = await fetch('/api/moodle/token-verify', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({token: trimmedToken}),
    });
    const payload = await readApiJson<{
      token?: string;
      siteInfo?: Record<string, unknown>;
      error?: string;
    }>(res, 'Token could not be verified.');
    if (!res.ok || !payload.token || !payload.siteInfo) {
      throw new Error(payload.error || 'Token could not be verified.');
    }
    return {
      token: payload.token,
      user: mapSiteInfoToUser(payload.siteInfo),
      siteInfo: payload.siteInfo,
    };
  } catch (err) {
    if (err instanceof ProxyUnavailableError || err instanceof TypeError) {
      useDirectMoodle = true;
      return directLoginWithToken(trimmedToken);
    }
    throw err;
  }
}

export async function callMoodle<T>(
  token: string,
  wsfunction: string,
  args: Record<string, unknown> = {},
): Promise<T> {
  if (useDirectMoodle) {
    return directCallMoodle<T>(token, wsfunction, args);
  }

  try {
    const res = await fetch('/api/moodle/call', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({wsfunction, args}),
    });
    const payload = await readApiJson<{data?: T; error?: string}>(
      res,
      `Failed to run ${wsfunction}`,
    );
    if (!res.ok) {
      throw new Error(payload.error || `Failed to run ${wsfunction}`);
    }
    return payload.data as T;
  } catch (err) {
    if (err instanceof ProxyUnavailableError || err instanceof TypeError) {
      useDirectMoodle = true;
      return directCallMoodle<T>(token, wsfunction, args);
    }
    throw err;
  }
}

interface ActivityCompletionStatusRow {
  cmid?: number;
  state?: number;
  tracking?: number;
  hascompletion?: boolean;
  isautomatic?: boolean;
  isoverallcomplete?: boolean;
}

function resolveCompletionMode(
  liveStatus?: ActivityCompletionStatusRow,
  modData?: {
    hascompletion?: boolean;
    isautomatic?: boolean;
    tracking?: number;
  },
  rawCompletion?: number,
): 'none' | 'manual' | 'auto' | 'unknown' {
  // Check explicit Moodle 4.x boolean flags first (most accurate)
  if (typeof modData?.hascompletion === 'boolean') {
    if (!modData.hascompletion) return 'none';
    return modData.isautomatic ? 'auto' : 'manual';
  }
  if (typeof liveStatus?.hascompletion === 'boolean') {
    if (!liveStatus.hascompletion) return 'none';
    return liveStatus.isautomatic ? 'auto' : 'manual';
  }
  // Check numeric tracking (1 = manual, 2 = automatic, 0 = none)
  if (liveStatus?.tracking !== undefined) {
    const num = Number(liveStatus.tracking);
    if (num === 1) return 'manual';
    if (num === 2) return 'auto';
    if (num === 0) return 'none';
  }
  if (modData?.tracking !== undefined) {
    const num = Number(modData.tracking);
    if (num === 1) return 'manual';
    if (num === 2) return 'auto';
    if (num === 0) return 'none';
  }
  if (rawCompletion !== undefined) {
    const num = Number(rawCompletion);
    if (num === 1) return 'manual';
    if (num === 2) return 'auto';
    if (num === 0) return 'none';
  }
  return 'unknown';
}

export async function fetchCourseSections(
  token: string,
  courseId: number,
  userId?: number,
): Promise<CourseSection[]> {
  const [raw, statusRes] = await Promise.all([
    callMoodle<
      Array<{
        id: number;
        name: string;
        summary?: string;
        modules?: Array<{
          id: number;
          instance?: number;
          name: string;
          modname: string;
          description?: string;
          url?: string;
          completion?: number;
          completiondata?: {
            state?: number;
            tracking?: number;
            hascompletion?: boolean;
            isautomatic?: boolean;
            isoverallcomplete?: boolean;
          };
          contents?: Array<{fileurl?: string}>;
        }>;
      }>
    >(token, 'core_course_get_contents', {courseid: courseId}),
    userId
      ? callMoodle<{statuses?: ActivityCompletionStatusRow[]}>(
          token,
          'core_completion_get_activities_completion_status',
          {courseid: courseId, userid: userId},
        ).catch(() => null)
      : Promise.resolve(null),
  ]);

  const statusByCmid = new Map<number, ActivityCompletionStatusRow>();
  for (const s of statusRes?.statuses || []) {
    if (typeof s.cmid === 'number') {
      statusByCmid.set(s.cmid, s);
    }
  }

  return (raw || []).map((section) => ({
    id: section.id,
    name: plainText(section.name) || 'Course Section',
    summary: plainText(section.summary),
    modules: (section.modules || []).map((m) => {
      const mod = m.modname;
      const mappedMod: CourseSection['modules'][number]['modname'] =
        mod === 'resource' ||
        mod === 'assign' ||
        mod === 'quiz' ||
        mod === 'forum' ||
        mod === 'url' ||
        mod === 'page' ||
        mod === 'folder' ||
        mod === 'label'
          ? mod
          : 'other';

      const liveStatus = statusByCmid.get(m.id);
      const mode = resolveCompletionMode(liveStatus, m.completiondata, m.completion);
      const completionMode: 'none' | 'manual' | 'auto' | undefined =
        mode === 'unknown' ? undefined : mode;
      const completed = liveStatus
        ? Boolean(liveStatus.isoverallcomplete) || Number(liveStatus.state || 0) > 0
        : Boolean(m.completiondata?.isoverallcomplete) || Number(m.completiondata?.state || 0) > 0;

      return {
        id: m.id,
        cmid: m.id,
        instance: typeof m.instance === 'number' ? m.instance : undefined,
        name: plainText(m.name),
        modname: mappedMod,
        description: plainText(m.description),
        url: m.url,
        fileUrl: m.contents?.[0]?.fileurl,
        completed,
        tracking: mode === 'manual' || mode === 'auto',
        completionMode,
      };
    }),
  }));
}

export async function updateActivityCompletion(
  token: string,
  cmid: number,
  completed: boolean,
): Promise<{ok: boolean; message?: string}> {
  try {
    const res = await callMoodle<{
      status?: boolean;
      warnings?: Array<{message?: string}>;
    }>(token, 'core_completion_update_activity_completion_status_manually', {
      cmid,
      completed: completed ? 1 : 0,
    });
    if (res && res.status === false) {
      return {
        ok: false,
        message:
          res.warnings?.[0]?.message ||
          'Moodle did not allow manual completion for this activity.',
      };
    }
    return {ok: true};
  } catch (err) {
    return {
      ok: false,
      message:
        err instanceof Error
          ? err.message
          : 'Could not update completion status on Moodle.',
    };
  }
}

/**
 * Fetches authoritative course completion percentage from Moodle based on tracked activities.
 */
export async function fetchAuthoritativeCourseProgress(
  token: string,
  courseId: number,
  userId: number,
): Promise<number | null> {
  try {
    const res = await callMoodle<{statuses?: ActivityCompletionStatusRow[]}>(
      token,
      'core_completion_get_activities_completion_status',
      {courseid: courseId, userid: userId},
    );
    const tracked = (res?.statuses || []).filter((s) => {
      if (s.hascompletion === false) return false;
      if (s.hascompletion === true) return true;
      return s.tracking !== undefined ? Number(s.tracking) > 0 : false;
    });
    if (tracked.length > 0) {
      const done = tracked.filter(
        (s) => Boolean(s.isoverallcomplete) || Number(s.state || 0) > 0,
      ).length;
      return Math.round((done / tracked.length) * 100);
    }
  } catch {
    // Fall through to enrolled courses lookup
  }

  try {
    const courses = await callMoodle<Array<{id?: number; progress?: number | null}>>(
      token,
      'core_enrol_get_users_courses',
      {userid: userId},
    );
    const match = (courses || []).find((c) => Number(c.id) === courseId);
    if (match && typeof match.progress === 'number' && Number.isFinite(match.progress)) {
      return Math.round(match.progress);
    }
  } catch {
    // Ignore fallback failure
  }
  return null;
}

const VIEW_FUNCTION_BY_MOD: Record<string, {fn: string; argKey: string}> = {
  resource: {fn: 'mod_resource_view_resource', argKey: 'resourceid'},
  page: {fn: 'mod_page_view_page', argKey: 'pageid'},
  url: {fn: 'mod_url_view_url', argKey: 'urlid'},
  folder: {fn: 'mod_folder_view_folder', argKey: 'folderid'},
  book: {fn: 'mod_book_view_book', argKey: 'bookid'},
  forum: {fn: 'mod_forum_view_forum', argKey: 'forumid'},
};

/**
 * Best-effort call to Moodle's mod_*_view_* endpoint when a student opens/downloads an item.
 * Also satisfies automatic "must view to complete" rules on courses where completion is enabled.
 */
export async function logModuleView(
  token: string,
  modname: string,
  instanceId?: number,
): Promise<boolean> {
  if (!token || !instanceId || instanceId <= 0) return false;
  const spec = VIEW_FUNCTION_BY_MOD[modname];
  if (!spec) return false;
  try {
    await callMoodle(token, spec.fn, {[spec.argKey]: instanceId});
    return true;
  } catch {
    return false;
  }
}

export async function hydrateLiveLmsData(
  token: string,
  user: LmsUser,
): Promise<Partial<LmsStateSnapshot>> {
  const [
    rawCourses,
    rawCategories,
    rawStarred,
    rawEvents,
    rawNotifications,
    rawBadges,
    rawConversations,
    rawOverviewGrades,
    rawRecentItems,
    rawPrivateFiles,
    liveAnnouncements,
  ] = await Promise.all([
    callMoodle<Array<Record<string, unknown>>>(token, 'core_enrol_get_users_courses', {
      userid: user.id,
    }).catch(() => []),
    callMoodle<Array<Record<string, unknown>>>(token, 'core_course_get_categories', {
      addsubcategories: 0,
    }).catch(() => []),
    callMoodle<Array<{id?: number}>>(token, 'block_starredcourses_get_starred_courses', {
      limit: 50,
      offset: 0,
    }).catch(() => []),
    callMoodle<{events?: Array<Record<string, unknown>>}>(
      token,
      'core_calendar_get_action_events_by_timesort',
      {limitnum: 50},
    ).catch(() => ({events: []})),
    callMoodle<{notifications?: Array<Record<string, unknown>>}>(
      token,
      'message_popup_get_popup_notifications',
      {useridto: user.id, limit: 15, offset: 0},
    ).catch(() => ({notifications: []})),
    callMoodle<{badges?: Array<Record<string, unknown>>}>(token, 'core_badges_get_user_badges', {
      userid: user.id,
    }).catch(() => ({badges: []})),
    callMoodle<{conversations?: Array<Record<string, unknown>>}>(
      token,
      'core_message_get_conversations',
      {userid: user.id, limitfrom: 0, limitnum: 15, mergeself: 1},
    ).catch(() => ({conversations: []})),
    callMoodle<{grades?: Array<{courseid?: number; grade?: string; rawgrade?: number | null}>}>(
      token,
      'gradereport_overview_get_course_grades',
      {userid: user.id},
    ).catch(() => ({grades: []})),
    callMoodle<Array<Record<string, unknown>>>(
      token,
      'block_recentlyaccesseditems_get_recent_items',
      {limit: 8},
    ).catch(() => []),
    callMoodle<{files?: Array<Record<string, unknown>>}>(token, 'core_files_get_files', {
      contextid: 0,
      component: 'user',
      filearea: 'private',
      itemid: 0,
      filepath: '/',
      filename: '',
      contextlevel: 'user',
      instanceid: user.id,
    }).catch(() => ({files: []})),
    fetchLivePublicAnnouncements(),
  ]);

  const starredIds = new Set<number>(rawStarred.map((s) => Number(s.id || 0)).filter(Boolean));

  const categories: CourseCategory[] = rawCategories.map((c) => {
    const id = Number(c.id);
    const name = plainText(c.name) || 'Category';
    const style = getCategoryPresentation(id, name);
    return {
      id,
      name,
      shortLabel: style.shortLabel,
      description: plainText(c.description),
      courseCount: c.coursecount !== undefined ? Number(c.coursecount) : null,
      accentTint: style.accentTint,
      coverImage: style.coverImage,
      url: `https://lms.tech.cmb.ac.lk/course/index.php?categoryid=${id}`,
    };
  });

  const nowSecHydrate = Math.floor(Date.now() / 1000);
  const courses: Course[] = rawCourses.map((c) => {
    const id = Number(c.id);
    const fullname = plainText(c.fullname || c.displayname) || 'Course';
    const shortname = plainText(c.shortname) || `CRS ${id}`;
    const dept = inferDepartment(`${shortname} ${fullname}`);
    const catId = Number(c.category || 0);
    const catName = categories.find((cat) => cat.id === catId)?.name || 'Faculty of Technology';
    const startDateSec = c.startdate ? Number(c.startdate) : undefined;
    const endDateSec = c.enddate ? Number(c.enddate) : undefined;
    const lastAccessSec = c.lastaccess ? Number(c.lastaccess) : undefined;
    const overviewFiles = Array.isArray(c.overviewfiles)
      ? (c.overviewfiles as Array<{fileurl?: string; mimetype?: string}>)
      : [];
    const imageFile = overviewFiles.find(
      (f) => f.fileurl && (!f.mimetype || f.mimetype.startsWith('image/')),
    );
    const dateRangeLabel = formatCourseDateRange(startDateSec, endDateSec);
    const isActiveNow =
      startDateSec && startDateSec > 0
        ? endDateSec && endDateSec > 0
          ? startDateSec <= nowSecHydrate && endDateSec >= nowSecHydrate
          : startDateSec <= nowSecHydrate && nowSecHydrate - startDateSec <= 210 * 86400
        : undefined;

    const draft: Course = {
      id,
      code: shortname,
      fullname,
      categoryId: catId,
      categoryName: catName,
      department: dept,
      semester: dateRangeLabel || 'Enrolled Course',
      instructor: 'Faculty Lecturer',
      credits: 3,
      progress: Math.round(Number(c.progress || 0)),
      enrolled: true,
      starred: starredIds.has(id) || Boolean(c.isfavourite),
      summary: plainText(c.summary) || 'Open this module to view lecture materials, activities, and deadlines.',
      coverImage: imageFile?.fileurl
        ? buildSafeProxyFileUrl(imageFile.fileurl)
        : coverForDepartment(dept),
      startDateSec,
      endDateSec,
      lastAccessSec,
      dateRangeLabel,
      isActiveNow,
    };
    const semInfo = extractCourseSemester(draft);
    if (semInfo.key !== 'other') {
      draft.semester = semInfo.label;
    }
    return draft;
  });

  // Build lookup of Moodle's own actionable assignment & quiz instance IDs from timeline events
  const actionableAssignIds = new Set<number>();
  const actionableQuizIds = new Set<number>();
  for (const ev of rawEvents?.events || []) {
    const modname = String(ev.modulename || '');
    if (modname === 'assign' && ev.instance) {
      actionableAssignIds.add(Number(ev.instance));
    } else if (modname === 'quiz' && ev.instance) {
      actionableQuizIds.add(Number(ev.instance));
    }
  }

  // Helper: chunk course IDs so EVERY enrolled course the account can access is queried (not just first 20!)
  const allCourseIds = courses.map((c) => c.id);
  const chunkSize = 20;
  const courseIdChunks: number[][] = [];
  for (let i = 0; i < allCourseIds.length; i += chunkSize) {
    courseIdChunks.push(allCourseIds.slice(i, i + chunkSize));
  }

  // Bounded concurrency helper to avoid overloading Moodle while checking real statuses
  async function runWithConcurrency<T>(
    items: T[],
    limit: number,
    worker: (item: T) => Promise<void>,
  ): Promise<void> {
    let index = 0;
    const runners = Array.from({length: Math.min(limit, items.length)}, async () => {
      while (index < items.length) {
        const current = items[index++];
        await worker(current);
      }
    });
    await Promise.all(runners);
  }

  const assignments: Assignment[] = [];
  const quizzes: QuizItem[] = [];
  const grades: GradeItem[] = [];
  const seenAssignIds = new Set<number>();
  const seenQuizIds = new Set<number>();

  if (courseIdChunks.length > 0) {
    const [courseMetaChunks, assignChunkResults, quizChunkResults] = await Promise.all([
      Promise.all(
        courseIdChunks.map((ids) =>
          callMoodle<{courses?: Array<Record<string, unknown>>}>(
            token,
            'core_course_get_courses_by_field',
            {field: 'ids', value: ids.join(',')},
          ).catch(() => ({courses: []})),
        ),
      ),
      Promise.all(
        courseIdChunks.map((ids) =>
          callMoodle<{
            courses?: Array<{
              id: number;
              fullname: string;
              shortname: string;
              assignments?: Array<Record<string, unknown>>;
            }>;
          }>(token, 'mod_assign_get_assignments', {
            courseids: ids,
            includenotenrolledcourses: 0,
          }).catch(() => ({courses: []})),
        ),
      ),
      Promise.all(
        courseIdChunks.map((ids) =>
          callMoodle<{quizzes?: Array<Record<string, unknown>>}>(
            token,
            'mod_quiz_get_quizzes_by_courses',
            {courseids: ids},
          ).catch(() => ({quizzes: []})),
        ),
      ),
    ]);

    // Merge real lecturers (contacts), overview images, category names, and start/end dates from Moodle
    const courseById = new Map<number, Course>(courses.map((c) => [c.id, c]));
    for (const metaRes of courseMetaChunks) {
      for (const raw of metaRes?.courses || []) {
        const cid = Number(raw.id || 0);
        const target = courseById.get(cid);
        if (!target) continue;

        const contacts = Array.isArray(raw.contacts)
          ? (raw.contacts as Array<{fullname?: string}>)
              .map((ct) => plainText(ct.fullname))
              .filter(Boolean)
          : [];
        if (contacts.length > 0) {
          target.instructor = contacts.slice(0, 3).join(', ');
        }

        const catName = plainText(raw.categoryname);
        if (catName) {
          target.categoryName = catName;
        }

        const startSec = raw.startdate ? Number(raw.startdate) : undefined;
        const endSec = raw.enddate ? Number(raw.enddate) : undefined;
        if (startSec && !target.startDateSec) target.startDateSec = startSec;
        if (endSec && !target.endDateSec) target.endDateSec = endSec;
        const range = formatCourseDateRange(target.startDateSec, target.endDateSec);
        if (range) {
          target.dateRangeLabel = range;
          if (target.semester === 'Enrolled Course') {
            target.semester = range;
          }
        }
        if (target.startDateSec && target.startDateSec > 0) {
          target.isActiveNow =
            target.endDateSec && target.endDateSec > 0
              ? target.startDateSec <= nowSecHydrate && target.endDateSec >= nowSecHydrate
              : target.startDateSec <= nowSecHydrate &&
                nowSecHydrate - target.startDateSec <= 210 * 86400;
        }

        const overviewFiles = Array.isArray(raw.overviewfiles)
          ? (raw.overviewfiles as Array<{fileurl?: string; mimetype?: string}>)
          : [];
        const img = overviewFiles.find(
          (f) => f.fileurl && (!f.mimetype || f.mimetype.startsWith('image/')),
        );
        if (img?.fileurl && target.coverImage.startsWith('/src/assets/')) {
          target.coverImage = buildSafeProxyFileUrl(img.fileurl);
        }
      }
    }

    const nowSec = Math.floor(Date.now() / 1000);
    for (const assignRes of assignChunkResults) {
      for (const c of assignRes?.courses || []) {
        for (const a of c.assignments || []) {
          const assignId = Number(a.id || 0);
          if (!assignId || seenAssignIds.has(assignId)) continue;
          seenAssignIds.add(assignId);

          const due = Number(a.duedate || 0);
          const cutoff = Number(a.cutoffdate || 0);
          const openFrom = Number(a.allowsubmissionsfromdate || 0);
          const noSubmissions = Number(a.nosubmissions || 0) === 1;
          const diffDays = due ? (due - nowSec) / 86400 : 999;

          let status: Assignment['status'] = 'upcoming';
          if (due && due < nowSec) status = 'overdue';
          else if (due && diffDays <= 7) status = 'due_soon';

          const rawIntroFiles = Array.isArray(a.introattachments)
            ? (a.introattachments as Array<Record<string, unknown>>)
            : [];
          const introAttachments: AssignmentFileItem[] = rawIntroFiles
            .map((f) => ({
              filename: String(f.filename || 'attachment'),
              fileurl: String(f.fileurl || ''),
              filesize: f.filesize !== undefined ? Number(f.filesize) : undefined,
              mimetype: typeof f.mimetype === 'string' ? f.mimetype : undefined,
            }))
            .filter((f) => f.fileurl.length > 0);

          const dueMs = due > 0 ? due * 1000 : 0;
          const cutoffMs = cutoff > 0 ? cutoff * 1000 : undefined;
          const openMs = openFrom > 0 ? openFrom * 1000 : undefined;

          assignments.push({
            id: assignId,
            cmid: Number(a.cmid || 0),
            courseId: Number(c.id),
            courseCode: plainText(c.shortname),
            courseName: plainText(c.fullname),
            title: plainText(a.name),
            dueTimestamp: dueMs,
            dueLabel: due > 0 ? formatMoodleDate(due) : 'No due date',
            status,
            maxGrade: Number(a.grade || 100),
            weight: 'Coursework',
            brief: plainText(a.intro) || 'Open to view instructions or submit your work.',
            submissionState: noSubmissions ? 'nosubmission' : 'unknown',
            isActionable:
              actionableAssignIds.has(assignId) ||
              (!noSubmissions && (!cutoff || cutoff > nowSec) && (!openFrom || openFrom <= nowSec)),
            cutoffTimestamp: cutoffMs,
            openTimestamp: openMs,
            statusChecked: false,
            introAttachments,
            url: `https://lms.tech.cmb.ac.lk/mod/assign/view.php?id=${a.cmid || assignId}`,
          });
        }
      }
    }

    // Check real submission & grading status — prioritize actionable / nearest-to-now assignments first
    const nowMs = Date.now();
    const prioritizedForStatus = [...assignments].sort((a, b) => {
      const aAct = actionableAssignIds.has(a.id) ? 0 : 1;
      const bAct = actionableAssignIds.has(b.id) ? 0 : 1;
      if (aAct !== bAct) return aAct - bAct;
      const aDist = a.dueTimestamp > 0 ? Math.abs(a.dueTimestamp - nowMs) : Number.MAX_SAFE_INTEGER;
      const bDist = b.dueTimestamp > 0 ? Math.abs(b.dueTimestamp - nowMs) : Number.MAX_SAFE_INTEGER;
      return aDist - bDist;
    });

    await runWithConcurrency(prioritizedForStatus.slice(0, 120), 6, async (item) => {
      try {
        const st = await callMoodle<{
          lastattempt?: {
            submission?: {status?: string};
            gradingstatus?: string;
            canedit?: boolean;
            cansubmit?: boolean;
          };
          feedback?: {gradefordisplay?: string};
        }>(token, 'mod_assign_get_submission_status', {assignid: item.id, userid: user.id});

        item.statusChecked = true;
        const subStatus = st?.lastattempt?.submission?.status;
        const gradeStatus = st?.lastattempt?.gradingstatus;
        const hasFeedbackGrade = Boolean(st?.feedback?.gradefordisplay);

        if (st?.lastattempt?.canedit !== undefined || st?.lastattempt?.cansubmit !== undefined) {
          item.isActionable = Boolean(
            st.lastattempt.canedit || st.lastattempt.cansubmit || actionableAssignIds.has(item.id),
          );
        }

        if (gradeStatus === 'graded' || hasFeedbackGrade) {
          item.status = 'graded';
          item.submissionState = subStatus === 'submitted' ? 'submitted' : item.submissionState;
          if (st?.feedback?.gradefordisplay) {
            item.grade = plainText(st.feedback.gradefordisplay);
          }
        } else if (subStatus === 'submitted') {
          item.status = 'submitted';
          item.submissionState = 'submitted';
          item.submissionNote = 'Submitted for grading.';
        } else if (subStatus === 'draft') {
          item.submissionState = 'draft';
          item.submissionNote = 'Draft saved — not yet submitted for grading.';
        } else if (item.submissionState !== 'nosubmission') {
          item.submissionState = 'new';
        }
      } catch {
        // Leave API status unchecked if server restricts access for this item
      }
    });

    // Sort: upcoming/due-soon dated first, then undated, then overdue/completed handled cleanly in view
    assignments.sort((a, b) => {
      if (a.dueTimestamp > 0 && b.dueTimestamp > 0) return a.dueTimestamp - b.dueTimestamp;
      if (a.dueTimestamp > 0) return -1;
      if (b.dueTimestamp > 0) return 1;
      return a.title.localeCompare(b.title);
    });

    // Map quizzes across ALL enrolled courses with accurate open/close status
    for (const quizRes of quizChunkResults) {
      for (const q of quizRes?.quizzes || []) {
        const quizId = Number(q.id || 0);
        if (!quizId || seenQuizIds.has(quizId)) continue;
        seenQuizIds.add(quizId);

        const courseId = Number(q.course || 0);
        const course = courses.find((c) => c.id === courseId);
        const openSec = Number(q.timeopen || 0);
        const closeSec = Number(q.timeclose || 0);

        let status: QuizItem['status'] = 'open';
        let dueLabel = 'No close date';
        let openLabel: string | undefined;

        if (openSec > nowSec) {
          status = 'upcoming';
          dueLabel = `Opens ${formatMoodleDate(openSec)}`;
          if (closeSec > openSec) {
            openLabel = `Closes ${formatMoodleDate(closeSec)}`;
          }
        } else if (closeSec > nowSec) {
          status = 'open';
          dueLabel = `Closes ${formatMoodleDate(closeSec)}`;
          if (openSec > 0) {
            openLabel = `Opened ${formatMoodleDate(openSec)}`;
          }
        } else if (closeSec > 0 && closeSec <= nowSec) {
          status = 'closed';
          dueLabel = `Closed ${formatMoodleDate(closeSec)}`;
        } else if (openSec > 0) {
          status = 'open';
          dueLabel = `Opened ${formatMoodleDate(openSec)}`;
        }

        quizzes.push({
          id: quizId,
          cmid: Number(q.coursemodule || 0),
          courseId,
          courseCode: course?.code || `CRS ${courseId}`,
          courseName: course?.fullname || 'Course',
          title: plainText(q.name) || 'Quiz',
          timeOpen: openSec || undefined,
          timeClose: closeSec || undefined,
          dueLabel,
          openLabel,
          status,
          isActionable: actionableQuizIds.has(quizId),
          maxGrade: Number(q.grade || 100),
          url: `https://lms.tech.cmb.ac.lk/mod/quiz/view.php?id=${q.coursemodule || quizId}`,
        });
      }
    }

    // Load grade items across enrolled courses (capped gently for responsiveness)
    await runWithConcurrency(courses.slice(0, 30), 6, async (c) => {
      try {
        const res = await callMoodle<{usergrades?: Array<{gradeitems?: Array<Record<string, unknown>>}>}>(
          token,
          'gradereport_user_get_grade_items',
          {courseid: c.id, userid: user.id},
        );
        const items = res?.usergrades?.[0]?.gradeitems || [];
        for (const g of items) {
          if (!g.itemname) continue;
          const max = Number(g.grademax || 100);
          const rawScore = g.graderaw !== null && g.graderaw !== undefined ? Number(g.graderaw) : null;
          const pct = rawScore !== null && max > 0 ? Math.round((rawScore / max) * 100) : null;
          grades.push({
            id: Number(g.id),
            courseId: c.id,
            courseCode: c.code,
            courseName: c.fullname,
            itemName: plainText(g.itemname),
            category: String(g.itemmodule || 'Coursework'),
            score: rawScore,
            maxScore: max,
            percentage: pct,
            letter: letterFromPct(pct),
            feedback: plainText(g.feedback) || undefined,
          });

          // If this grade item corresponds to an assignment with a real grade, reflect it on the assignment
          if (rawScore !== null && String(g.itemmodule || '') === 'assign' && g.iteminstance) {
            const matched = assignments.find((a) => a.id === Number(g.iteminstance));
            if (matched && !matched.grade) {
              matched.grade = `${rawScore}/${max}`;
              if (
                matched.submissionState !== 'draft' &&
                matched.submissionState !== 'new' &&
                matched.submissionState !== 'nosubmission'
              ) {
                matched.status = 'graded';
              }
            }
          }

          // Reflect real quiz grades on matching QuizItem
          if (rawScore !== null && String(g.itemmodule || '') === 'quiz' && g.iteminstance) {
            const matchedQuiz = quizzes.find((q) => q.id === Number(g.iteminstance));
            if (matchedQuiz && !matchedQuiz.bestGrade) {
              matchedQuiz.bestGrade = `${rawScore}/${max}`;
              if (matchedQuiz.status !== 'upcoming') {
                matchedQuiz.status = 'attempted';
              }
            }
          }
        }
      } catch {
        // Skip restricted gradebooks
      }
    });

    // Sort quizzes so actionable/open-closing-soon & upcoming ALWAYS appear ahead of older closed quizzes
    const quizPriority = (q: QuizItem): number => {
      if (q.status === 'open' && q.timeClose && q.timeClose > nowSec) return 0;
      if (q.status === 'upcoming') return 1;
      if (q.isActionable && q.status !== 'closed' && q.status !== 'attempted') return 2;
      if (q.status === 'open') return 3;
      if (q.status === 'attempted') return 4;
      return 5;
    };
    quizzes.sort((a, b) => {
      const pa = quizPriority(a);
      const pb = quizPriority(b);
      if (pa !== pb) return pa - pb;
      if (pa === 0) return (a.timeClose || Infinity) - (b.timeClose || Infinity);
      if (pa === 1) return (a.timeOpen || Infinity) - (b.timeOpen || Infinity);
      if (pa === 4 || pa === 5) {
        return (b.timeClose || b.timeOpen || 0) - (a.timeClose || a.timeOpen || 0);
      }
      return a.title.localeCompare(b.title);
    });
  }

  const courseGrades: CourseGradeSummary[] = (rawOverviewGrades?.grades || [])
    .map((g) => {
      const courseId = Number(g.courseid || 0);
      const course = courses.find((c) => c.id === courseId);
      const cleanGrade = plainText(g.grade || '');
      if (!course || !cleanGrade || cleanGrade === '-') return null;
      return {
        courseId,
        courseCode: course.code,
        courseName: course.fullname,
        grade: cleanGrade,
        rawGrade: g.rawgrade ?? null,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  const conversations: MessageConversation[] = (rawConversations?.conversations || []).map((conv) => {
    const members = Array.isArray(conv.members) ? (conv.members as Array<Record<string, unknown>>) : [];
    const other = members.find((m) => Number(m.id || 0) !== user.id) || members[0];
    const isGroup = Number(conv.type || 1) === 2;
    const rawMessages = Array.isArray(conv.messages)
      ? (conv.messages as Array<Record<string, unknown>>)
      : [];
    const last = rawMessages[0];
    const lastTs = last?.timecreated ? Number(last.timecreated) * 1000 : Date.now();
    return {
      id: Number(conv.id),
      title: isGroup
        ? plainText(conv.name) || 'Course Group'
        : plainText(other?.fullname || conv.name) || 'Conversation',
      subtitle: isGroup
        ? `${Number(conv.membercount || members.length || 2)} members`
        : plainText(other?.iscontact ? 'Contact' : 'Faculty member or student'),
      unreadCount: Number(conv.unreadcount || 0),
      isGroup,
      lastMessage: last ? plainText(last.text) : 'No messages yet',
      lastTimeLabel: last
        ? new Date(lastTs).toLocaleDateString('en-LK', {
            month: 'short',
            day: 'numeric',
          })
        : '',
      avatarUrl: typeof other?.profileimageurlsmall === 'string' ? other.profileimageurlsmall : undefined,
      messages: [],
    };
  });

  const events: CalendarEvent[] = (rawEvents?.events || []).map((ev, idx) => {
    const startSec = Number(ev.timestart || 0);
    const dt = startSec ? new Date(startSec * 1000) : new Date();
    const dateIso = dt.toISOString().slice(0, 10);
    const courseObj = ev.course as {shortname?: string} | undefined;
    return {
      id: Number(ev.id || idx + 1),
      title: plainText(ev.name),
      courseCode: plainText(courseObj?.shortname || 'LMS'),
      type: String(ev.modulename || '') === 'assign' ? 'deadline' : 'notice',
      dateIso,
      timeLabel: dt.toLocaleTimeString('en-LK', {
        timeZone: 'Asia/Colombo',
        hour: 'numeric',
        minute: '2-digit',
      }),
      location: 'LMS Technology',
      description: plainText(ev.description) || 'Scheduled course event.',
      url: typeof ev.url === 'string' ? ev.url : undefined,
    };
  });

  const notifications: NotificationItem[] = (rawNotifications?.notifications || []).map((n) => ({
    id: Number(n.id),
    title: plainText(n.subject || n.shortenedsubject || 'Notification'),
    context: plainText(n.contexturlname || 'LMS Technology'),
    timeAgo: n.timecreated
      ? new Date(Number(n.timecreated) * 1000).toLocaleDateString('en-LK', {
          month: 'short',
          day: 'numeric',
        })
      : 'Recent',
    read: Boolean(n.read),
    kind: String(n.component || '').includes('assign')
      ? 'assignment'
      : String(n.component || '').includes('forum')
        ? 'forum'
        : 'system',
    url: typeof n.contexturl === 'string' ? n.contexturl : undefined,
  }));

  const badges: BadgeItem[] = (rawBadges?.badges || []).map((b, idx) => ({
    id: Number(b.id || idx + 1),
    name: plainText(b.name || 'Achievement Badge'),
    issuer: plainText(b.issuername || 'Faculty of Technology'),
    description: plainText(b.description || 'Awarded on LMS Technology.'),
    dateEarned: b.dateissued
      ? new Date(Number(b.dateissued) * 1000).toLocaleDateString('en-LK', {
          month: 'short',
          year: 'numeric',
        })
      : 'Earned',
    accent: idx % 2 === 0 ? 'from-sky-400 to-indigo-500' : 'from-teal-400 to-emerald-500',
  }));

  const recentItems: RecentActivityItem[] = (rawRecentItems || []).slice(0, 6).map((item, idx) => ({
    id: Number(item.id || idx + 1),
    name: plainText(item.name) || 'Course activity',
    courseCode: plainText(item.shortname || '') || 'Course',
    courseName: plainText(item.fullname || ''),
    modname: plainText(item.modname || 'resource'),
    url: typeof item.viewurl === 'string' ? item.viewurl : undefined,
  }));

  const privateFiles: PrivateFileItem[] = (rawPrivateFiles?.files || [])
    .filter((f) => !f.isdir && f.filename)
    .map((f, idx) => ({
      id: `${idx}-${String(f.filename)}`,
      filename: String(f.filename),
      filepath: String(f.filepath || '/'),
      filesize: Number(f.filesize || 0),
      mimetype: String(f.mimetype || 'application/octet-stream'),
      timeModified: f.timemodified
        ? new Date(Number(f.timemodified) * 1000).toLocaleDateString('en-LK', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
          })
        : 'Saved',
      url: typeof f.url === 'string' ? f.url : undefined,
    }));

  return {
    courses,
    categories,
    assignments,
    quizzes,
    grades,
    courseGrades,
    events,
    notifications,
    badges,
    conversations,
    recentItems,
    privateFiles,
    ...(liveAnnouncements ? {announcements: liveAnnouncements} : {}),
  };
}

export function safeExternalHref(rawUrl: string | undefined): string | undefined {
  if (!rawUrl) return undefined;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return undefined;
    return parsed.toString();
  } catch {
    return undefined;
  }
}

export function buildSafeProxyFileUrl(rawUrl: string): string {
  return `/api/moodle/file?url=${encodeURIComponent(rawUrl)}`;
}

function buildDirectMoodleFileUrl(rawUrl: string, token: string | null): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.origin !== MOODLE_BASE || parsed.protocol !== 'https:') return null;
    if (token && !parsed.searchParams.has('token')) {
      parsed.searchParams.set('token', token);
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export async function downloadMoodleFile(
  rawUrl: string,
  filename: string,
  token: string | null,
): Promise<boolean> {
  try {
    const targetUrl = useDirectMoodle
      ? buildDirectMoodleFileUrl(rawUrl, token)
      : buildSafeProxyFileUrl(rawUrl);
    if (!targetUrl) return false;
    const res = await fetch(targetUrl, {
      headers: !useDirectMoodle && token ? {Authorization: `Bearer ${token}`} : undefined,
    });
    if (!res.ok) return false;
    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = filename || 'lms-file';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    return true;
  } catch {
    return false;
  }
}

export interface LmsCapabilities {
  release: string;
  version: string;
  downloadFiles: boolean;
  uploadFiles: boolean;
  maxUploadBytes: number;
  functions: string[];
  advancedFeatures: Array<{name: string; enabled: boolean}>;
}

export async function fetchSystemCapabilities(token: string): Promise<LmsCapabilities> {
  const info = await callMoodle<{
    release?: string;
    version?: string;
    downloadfiles?: number;
    uploadfiles?: number;
    usermaxuploadfilesize?: number;
    functions?: Array<{name?: string}>;
    advancedfeatures?: Array<{name?: string; value?: number}>;
  }>(token, 'core_webservice_get_site_info');

  const functions = (info.functions || [])
    .map((f) => String(f.name || '').trim())
    .filter(Boolean)
    .sort();

  const advancedFeatures = (info.advancedfeatures || [])
    .map((f) => ({
      name: String(f.name || '').trim(),
      enabled: Number(f.value || 0) === 1,
    }))
    .filter((f) => f.name.length > 0)
    .sort((a, b) => a.name.localeCompare(b.name));

  return {
    release: String(info.release || 'Unknown'),
    version: String(info.version || 'Unknown'),
    downloadFiles: Number(info.downloadfiles || 0) === 1,
    uploadFiles: Number(info.uploadfiles || 0) === 1,
    maxUploadBytes: Number(info.usermaxuploadfilesize || 0),
    functions,
    advancedFeatures,
  };
}

export async function scanCourseModuleTypes(
  token: string,
  courseIds: number[],
): Promise<Array<{modname: string; count: number}>> {
  const counts = new Map<string, number>();
  const target = courseIds.slice(0, 8);
  await Promise.all(
    target.map((courseId) =>
      callMoodle<Array<{modules?: Array<{modname?: string}>}>>(
        token,
        'core_course_get_contents',
        {courseid: courseId},
      )
        .then((sections) => {
          for (const sec of sections || []) {
            for (const mod of sec.modules || []) {
              const name = String(mod.modname || '').trim();
              if (!name) continue;
              counts.set(name, (counts.get(name) || 0) + 1);
            }
          }
        })
        .catch(() => {}),
    ),
  );
  return [...counts.entries()]
    .map(([modname, count]) => ({modname, count}))
    .sort((a, b) => b.count - a.count);
}

export async function toggleCourseFavourite(
  token: string,
  courseId: number,
  favourite: boolean,
): Promise<boolean> {
  try {
    await callMoodle(token, 'core_course_set_favourite_courses', {
      courses: [{id: courseId, favourite: favourite ? 1 : 0}],
    });
    return true;
  } catch {
    return false;
  }
}

export async function searchLiveCourses(token: string, query: string): Promise<Course[]> {
  if (query.trim().length < 2) return [];
  const res = await callMoodle<{courses?: Array<Record<string, unknown>>}>(
    token,
    'core_course_search_courses',
    {criterianame: 'search', criteriavalue: query.trim(), page: 0, perpage: 24},
  );
  return (res?.courses || []).map((c) => {
    const id = Number(c.id);
    const fullname = plainText(c.fullname) || 'Course';
    const shortname = plainText(c.shortname) || `CRS ${id}`;
    const dept = inferDepartment(`${shortname} ${fullname}`);
    const contacts = Array.isArray(c.contacts)
      ? (c.contacts as Array<{fullname?: string}>)
          .map((ct) => plainText(ct.fullname))
          .filter(Boolean)
      : [];
    const overviewFiles = Array.isArray(c.overviewfiles)
      ? (c.overviewfiles as Array<{fileurl?: string; mimetype?: string}>)
      : [];
    const imageFile = overviewFiles.find((f) => f.fileurl && (f.mimetype || '').startsWith('image/'));
    return {
      id,
      code: shortname,
      fullname,
      categoryId: Number(c.categoryid || 0),
      categoryName: plainText(c.categoryname) || 'Faculty of Technology',
      department: dept,
      semester: 'Catalog Course',
      instructor: contacts.length > 0 ? contacts.slice(0, 2).join(', ') : 'Faculty Lecturer',
      credits: 3,
      progress: 0,
      enrolled: false,
      summary: plainText(c.summary) || 'Open this course to review details and enrolment options.',
      coverImage: imageFile?.fileurl
        ? buildSafeProxyFileUrl(imageFile.fileurl)
        : coverForDepartment(dept),
    };
  });
}

export async function fetchCoursesByCategory(
  token: string,
  categoryId: number,
): Promise<Course[]> {
  try {
    const res = await callMoodle<{courses?: Array<Record<string, unknown>>}>(
      token,
      'core_course_get_courses_by_field',
      {field: 'category', value: String(categoryId)},
    );
    return (res?.courses || []).map((c) => {
      const id = Number(c.id);
      const fullname = plainText(c.fullname) || 'Course';
      const shortname = plainText(c.shortname) || `CRS ${id}`;
      const dept = inferDepartment(`${shortname} ${fullname}`);
      const contacts = Array.isArray(c.contacts)
        ? (c.contacts as Array<{fullname?: string}>)
            .map((ct) => plainText(ct.fullname))
            .filter(Boolean)
        : [];
      return {
        id,
        code: shortname,
        fullname,
        categoryId: Number(c.categoryid || categoryId),
        categoryName: plainText(c.categoryname) || 'Faculty of Technology',
        department: dept,
        semester: 'Catalog Course',
        instructor: contacts.length > 0 ? contacts.slice(0, 2).join(', ') : 'Faculty Lecturer',
        credits: 3,
        progress: 0,
        enrolled: false,
        summary: plainText(c.summary) || 'Faculty catalog module.',
        coverImage: coverForDepartment(dept),
      };
    });
  } catch {
    return [];
  }
}

export async function fetchCourseEnrolmentMethods(
  token: string,
  courseId: number,
): Promise<EnrolmentMethod[]> {
  try {
    const res = await callMoodle<Array<Record<string, unknown>>>(
      token,
      'core_enrol_get_course_enrolment_methods',
      {courseid: courseId},
    );
    return (Array.isArray(res) ? res : []).map((m) => ({
      id: Number(m.id || 0),
      type: String(m.type || ''),
      name: plainText(m.name || m.type || 'Enrolment'),
      status: m.status === true || m.status === 'true' || m.status === 0 || m.status === '0',
      passwordRequired: Boolean(m.wsfunction && String(m.wsfunction).includes('self')),
    }));
  } catch {
    return [];
  }
}

export async function selfEnrolInCourse(
  token: string,
  courseId: number,
  password?: string,
  instanceId?: number,
): Promise<{ok: boolean; message: string}> {
  try {
    const res = await callMoodle<{
      status?: boolean;
      warnings?: Array<{message?: string}>;
    }>(token, 'enrol_self_enrol_user', {
      courseid: courseId,
      ...(password ? {password} : {}),
      ...(instanceId ? {instanceid: instanceId} : {}),
    });
    if (res?.status) {
      return {ok: true, message: 'Successfully enrolled in this course.'};
    }
    const warning = res?.warnings?.[0]?.message;
    return {
      ok: false,
      message: warning ? plainText(warning) : 'Could not enrol. Check the enrolment key or course access.',
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Self-enrolment is not available for this course.',
    };
  }
}

function formatMoodleLongDateWithElapsed(unixSec: number): string {
  if (!unixSec || unixSec <= 0) return 'Never';
  const d = new Date(unixSec * 1000);
  const formatted = d.toLocaleString('en-GB', {
    timeZone: 'Asia/Colombo',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
  const diffSec = Math.max(0, Math.floor(Date.now() / 1000) - unixSec);
  if (diffSec < 60) return `${formatted} (now)`;
  const days = Math.floor(diffSec / 86400);
  if (days >= 365) {
    const years = Math.floor(days / 365);
    const remDays = days % 365;
    return `${formatted} (${years} ${years === 1 ? 'year' : 'years'} ${remDays} ${remDays === 1 ? 'day' : 'days'})`;
  }
  if (days > 0) {
    return `${formatted} (${days} ${days === 1 ? 'day' : 'days'})`;
  }
  const hrs = Math.floor(diffSec / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  if (hrs > 0) return `${formatted} (${hrs} ${hrs === 1 ? 'hr' : 'hrs'} ${mins} mins)`;
  return `${formatted} (${mins} ${mins === 1 ? 'min' : 'mins'})`;
}

export async function fetchUserProfile(
  token: string,
  userId: number,
): Promise<UserProfileDetails | null> {
  try {
    const res = await callMoodle<Array<Record<string, unknown>>>(
      token,
      'core_user_get_users_by_field',
      {field: 'id', values: [String(userId)]},
    );
    const raw = Array.isArray(res) ? res[0] : null;
    if (!raw) return null;
    const avatarRaw = typeof raw.profileimageurl === 'string' ? raw.profileimageurl : undefined;
    const mailDisplay = raw.maildisplay !== undefined ? Number(raw.maildisplay) : 2;
    const mailDisplayNote =
      mailDisplay === 0
        ? 'Hidden from non-privileged users'
        : mailDisplay === 1
          ? 'Visible to everyone'
          : 'Visible to other course participants';
    const firstSec = raw.firstaccess ? Number(raw.firstaccess) : undefined;
    const lastSec = raw.lastaccess ? Number(raw.lastaccess) : undefined;
    return {
      id: Number(raw.id || userId),
      username: plainText(raw.username || ''),
      fullname: plainText(raw.fullname || `${raw.firstname || ''} ${raw.lastname || ''}`.trim()),
      firstname: raw.firstname ? plainText(raw.firstname) : undefined,
      lastname: raw.lastname ? plainText(raw.lastname) : undefined,
      email: raw.email ? plainText(raw.email) : undefined,
      department: raw.department ? plainText(raw.department) : undefined,
      institution: raw.institution ? plainText(raw.institution) : undefined,
      city: raw.city ? plainText(raw.city) : undefined,
      country: raw.country ? plainText(raw.country) : undefined,
      timezone: raw.timezone ? plainText(raw.timezone) : 'Asia/Colombo',
      description: raw.description ? plainText(raw.description) : undefined,
      avatarUrl: avatarRaw ? buildSafeProxyFileUrl(avatarRaw) : undefined,
      mailDisplayNote,
      firstAccessSec: firstSec,
      lastAccessSec: lastSec,
      firstAccessLabel: firstSec ? formatMoodleLongDateWithElapsed(firstSec) : undefined,
      lastAccessLabel: lastSec ? formatMoodleLongDateWithElapsed(lastSec) : undefined,
    };
  } catch {
    return null;
  }
}

export async function fetchUserBlogEntries(
  token: string,
  userId: number,
): Promise<BlogEntryItem[]> {
  try {
    const res = await callMoodle<{entries?: Array<Record<string, unknown>>}>(
      token,
      'core_blog_get_entries',
      {filters: [{name: 'userid', value: String(userId)}], page: 0, perpage: 20},
    );
    return (res?.entries || []).map((e) => ({
      id: Number(e.id || 0),
      subject: plainText(e.subject || 'Blog entry'),
      summary: plainText(e.summary || ''),
      createdLabel: e.created ? formatMoodleDate(Number(e.created)) : 'Saved',
    }));
  } catch {
    return [];
  }
}

export async function fetchUserForumActivity(
  token: string,
  userId: number,
  mode: 'posts' | 'discussions',
): Promise<ForumPostItem[]> {
  try {
    const res = await callMoodle<{posts?: Array<Record<string, unknown>>}>(
      token,
      'mod_forum_get_discussion_posts_by_userid',
      {
        userid: userId,
        sortby: 'created',
        sortdirection: 'DESC',
        ...(mode === 'discussions' ? {includeinlineattachments: 0} : {}),
      },
    );
    const all = res?.posts || [];
    const filtered =
      mode === 'discussions' ? all.filter((p) => Number(p.parentid || 0) === 0) : all;
    return filtered.slice(0, 25).map((p) => ({
      id: Number(p.id || 0),
      parentId: Number(p.parentid || 0),
      subject: plainText(p.subject || 'Forum post'),
      message: plainText(p.message || ''),
      author: plainText(
        ((p.author as {fullname?: string} | undefined)?.fullname) || p.userfullname || 'You',
      ),
      dateLabel: p.timecreated ? formatMoodleDate(Number(p.timecreated)) : 'Recent',
      canReply: false,
    }));
  } catch {
    return [];
  }
}

export async function updateUserProfile(
  token: string,
  userId: number,
  updates: {city?: string; country?: string; timezone?: string; description?: string},
): Promise<{ok: boolean; message: string}> {
  try {
    await callMoodle(token, 'core_user_update_users', {
      users: [
        {
          id: userId,
          ...(updates.city !== undefined ? {city: updates.city.trim()} : {}),
          ...(updates.country !== undefined ? {country: updates.country.trim().toUpperCase()} : {}),
          ...(updates.timezone !== undefined ? {timezone: updates.timezone.trim()} : {}),
          ...(updates.description !== undefined
            ? {description: updates.description.trim()}
            : {}),
        },
      ],
    });
    return {ok: true, message: 'Profile updated on Moodle.'};
  } catch (err) {
    return {
      ok: false,
      message:
        err instanceof Error
          ? err.message
          : 'Profile editing may be restricted for this account role.',
    };
  }
}

const ALLOWED_AVATAR_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
]);
const MAX_AVATAR_BYTES = 10 * 1024 * 1024;

function normalizeAvatarUrl(raw: string): string | undefined {
  try {
    const parsed = new URL(raw);
    if (parsed.origin !== 'https://lms.tech.cmb.ac.lk' || parsed.protocol !== 'https:') {
      return undefined;
    }
    if (!parsed.searchParams.has('rev')) {
      parsed.searchParams.set('rev', String(Date.now()));
    }
    return parsed.toString();
  } catch {
    return undefined;
  }
}

export async function updateUserProfilePicture(
  token: string,
  userId: number,
  file: File,
): Promise<{ok: boolean; avatarUrl?: string; message: string}> {
  if (!ALLOWED_AVATAR_TYPES.has((file.type || '').toLowerCase())) {
    return {
      ok: false,
      message: 'Please choose a JPG, PNG, WebP, or GIF image.',
    };
  }
  if (file.size > MAX_AVATAR_BYTES) {
    return {
      ok: false,
      message: 'Image must be 10 MB or smaller.',
    };
  }

  try {
    const uploaded = await uploadDraftFiles(token, [file], 0);
    const res = await callMoodle<{
      success?: boolean;
      profileimageurl?: string;
      warnings?: Array<{message?: string}>;
    }>(token, 'core_user_update_picture', {
      draftitemid: uploaded.itemid,
      userid: userId,
      delete: 0,
    });

    if (res && res.success === false) {
      const warningText = res.warnings?.[0]?.message;
      return {
        ok: false,
        message: warningText || 'Moodle could not update your profile picture.',
      };
    }

    let avatarUrl =
      typeof res?.profileimageurl === 'string'
        ? normalizeAvatarUrl(res.profileimageurl)
        : undefined;

    if (!avatarUrl) {
      try {
        const siteInfo = await callMoodle<{userpictureurl?: string}>(
          token,
          'core_webservice_get_site_info',
          {},
        );
        if (typeof siteInfo?.userpictureurl === 'string') {
          avatarUrl = normalizeAvatarUrl(siteInfo.userpictureurl);
        }
      } catch {
        // Ignore fallback refresh failure
      }
    }

    return {
      ok: true,
      avatarUrl,
      message: 'Profile picture updated on Moodle.',
    };
  } catch (err) {
    return {
      ok: false,
      message:
        err instanceof Error
          ? err.message
          : 'Could not upload profile picture to Moodle.',
    };
  }
}

export async function fetchConversationMessages(
  token: string,
  conversationId: number,
  currentUserId: number,
): Promise<MessageEntry[]> {
  const res = await callMoodle<{
    messages?: Array<{id?: number; useridfrom?: number; text?: string; timecreated?: number}>;
    members?: Array<{id?: number; fullname?: string}>;
  }>(token, 'core_message_get_conversation_messages', {
    currentuserid: currentUserId,
    convid: conversationId,
    limitfrom: 0,
    limitnum: 40,
    newest: 1,
  });
  const memberMap = new Map<number, string>();
  for (const m of res?.members || []) {
    memberMap.set(Number(m.id || 0), plainText(m.fullname || 'Member'));
  }
  return (res?.messages || [])
    .map((m) => {
      const fromId = Number(m.useridfrom || 0);
      const ts = Number(m.timecreated || 0) * 1000;
      return {
        id: Number(m.id || 0),
        userIdFrom: fromId,
        senderName: memberMap.get(fromId) || 'Member',
        text: plainText(m.text),
        timeCreated: ts,
        timeLabel: ts
          ? new Date(ts).toLocaleTimeString('en-LK', {
              timeZone: 'Asia/Colombo',
              hour: 'numeric',
              minute: '2-digit',
            })
          : '',
        mine: fromId === currentUserId,
      };
    })
    .reverse();
}

export async function sendConversationMessage(
  token: string,
  conversationId: number,
  text: string,
): Promise<boolean> {
  try {
    await callMoodle(token, 'core_message_send_messages_to_conversation', {
      conversationid: conversationId,
      messages: [{text, textformat: 1}],
    });
    return true;
  } catch {
    return false;
  }
}

export async function markConversationRead(
  token: string,
  userId: number,
  conversationId: number,
): Promise<void> {
  await callMoodle(token, 'core_message_mark_all_conversation_messages_as_read', {
    userid: userId,
    conversationid: conversationId,
  }).catch(() => {});
}

export async function markNotificationReadLive(
  token: string,
  notificationId: number,
): Promise<void> {
  await callMoodle(token, 'core_message_mark_notification_read', {
    notificationid: notificationId,
  }).catch(() => {});
}

export async function markAllNotificationsReadLive(
  token: string,
  userId: number,
): Promise<void> {
  await callMoodle(token, 'core_message_mark_all_notifications_as_read', {
    useridto: userId,
  }).catch(() => {});
}

export async function createPersonalCalendarEvent(
  token: string,
  input: {name: string; description: string; dateIso: string},
): Promise<number | null> {
  const startSec = Math.floor(new Date(`${input.dateIso}T09:00:00+05:30`).getTime() / 1000);
  try {
    const res = await callMoodle<{events?: Array<{id?: number}>}>(
      token,
      'core_calendar_create_calendar_events',
      {
        events: [
          {
            name: input.name,
            description: input.description,
            eventtype: 'user',
            timestart: startSec,
          },
        ],
      },
    );
    return Number(res?.events?.[0]?.id || 0) || null;
  } catch {
    return null;
  }
}

export async function deletePersonalCalendarEvent(
  token: string,
  eventId: number,
): Promise<boolean> {
  try {
    await callMoodle(token, 'core_calendar_delete_calendar_events', {
      events: [{eventid: eventId, repeat: 0}],
    });
    return true;
  } catch {
    return false;
  }
}

export async function fetchCalendarExportUrl(token: string, userId: number): Promise<string | null> {
  try {
    const res = await callMoodle<{token?: string}>(
      token,
      'core_calendar_get_calendar_export_token',
      {},
    );
    if (!res?.token) return null;
    return `https://lms.tech.cmb.ac.lk/calendar/export_execute.php?userid=${userId}&authtoken=${encodeURIComponent(res.token)}&preset_what=all&preset_time=recentupcoming`;
  } catch {
    return null;
  }
}

export async function fetchCourseNotes(
  token: string,
  courseId: number,
  userId: number,
): Promise<CourseNote[]> {
  try {
    const res = await callMoodle<{
      personalnotes?: Array<Record<string, unknown>>;
      coursenotes?: Array<Record<string, unknown>>;
    }>(token, 'core_notes_get_course_notes', {courseid: courseId, userid: userId});
    const combined = [...(res?.personalnotes || []), ...(res?.coursenotes || [])];
    return combined.map((n) => ({
      id: Number(n.id),
      courseId,
      content: plainText(n.content),
      publishState: n.publishstate === 'course' ? 'course' : n.publishstate === 'site' ? 'site' : 'personal',
      createdLabel: n.created
        ? new Date(Number(n.created) * 1000).toLocaleDateString('en-LK', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
          })
        : 'Saved',
    }));
  } catch {
    return [];
  }
}

export async function createCourseNote(
  token: string,
  courseId: number,
  userId: number,
  text: string,
): Promise<number | null> {
  try {
    const res = await callMoodle<Array<{noteid?: number}>>(token, 'core_notes_create_notes', {
      notes: [
        {
          userid: userId,
          publishstate: 'personal',
          courseid: courseId,
          text,
          format: 1,
        },
      ],
    });
    return Number(res?.[0]?.noteid || 0) || null;
  } catch {
    return null;
  }
}

export async function deleteCourseNote(token: string, noteId: number): Promise<boolean> {
  try {
    await callMoodle(token, 'core_notes_delete_notes', {notes: [noteId]});
    return true;
  } catch {
    return false;
  }
}

export async function fetchCourseForumDiscussions(
  token: string,
  courseId: number,
): Promise<{forumId: number | null; forumName: string; discussions: ForumDiscussionItem[]}> {
  try {
    const forums = await callMoodle<Array<{id: number; name: string}>>(
      token,
      'mod_forum_get_forums_by_courses',
      {courseids: [courseId]},
    );
    const primary = forums?.[0];
    if (!primary) return {forumId: null, forumName: 'Course forum', discussions: []};
    const res = await callMoodle<{discussions?: Array<Record<string, unknown>>}>(
      token,
      'mod_forum_get_forum_discussions',
      {forumid: primary.id, perpage: 12},
    );
    const discussions = (res?.discussions || []).map((d) => ({
      id: Number(d.discussion || d.id),
      forumId: primary.id,
      name: plainText(d.name || d.subject || 'Discussion'),
      author: plainText(d.userfullname || 'Member'),
      message: plainText(d.message || ''),
      dateLabel: d.timemodified
        ? new Date(Number(d.timemodified) * 1000).toLocaleDateString('en-LK', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
          })
        : 'Recent',
      replyCount: Number(d.numreplies || 0),
    }));
    return {forumId: primary.id, forumName: plainText(primary.name), discussions};
  } catch {
    return {forumId: null, forumName: 'Course forum', discussions: []};
  }
}

export function isLegacyLmsUrl(rawUrl: string | undefined): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl);
    return parsed.origin === 'https://lms.tech.cmb.ac.lk';
  } catch {
    return false;
  }
}

export function safeThirdPartyHref(rawUrl: string | undefined): string | undefined {
  if (!rawUrl) return undefined;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return undefined;
    if (parsed.origin === 'https://lms.tech.cmb.ac.lk') return undefined;
    return parsed.toString();
  } catch {
    return undefined;
  }
}

export async function fetchForumDiscussionPosts(
  token: string,
  discussionId: number,
): Promise<ForumPostItem[]> {
  try {
    const res = await callMoodle<{posts?: Array<Record<string, unknown>>}>(
      token,
      'mod_forum_get_discussion_posts',
      {discussionid: discussionId, sortby: 'created', sortdirection: 'ASC'},
    );
    return (res?.posts || []).map((p) => {
      const author = (p.author as {fullname?: string; urls?: {profileimage?: string}} | undefined) || {};
      const capabilities = (p.capabilities as {reply?: boolean} | undefined) || {};
      const created = Number(p.timecreated || 0);
      return {
        id: Number(p.id || 0),
        parentId: Number(p.parentid || 0),
        subject: plainText(p.subject || ''),
        message: plainText(p.message || ''),
        author: plainText(author.fullname || p.userfullname || 'Member'),
        authorAvatarUrl: author.urls?.profileimage || undefined,
        dateLabel: created
          ? new Date(created * 1000).toLocaleString('en-LK', {
              timeZone: 'Asia/Colombo',
              month: 'short',
              day: 'numeric',
              year: 'numeric',
              hour: 'numeric',
              minute: '2-digit',
            })
          : 'Recent',
        canReply: capabilities.reply !== false,
      };
    });
  } catch {
    return [];
  }
}

export async function replyToForumPost(
  token: string,
  postId: number,
  subject: string,
  message: string,
): Promise<{postId: number} | null> {
  try {
    const res = await callMoodle<{postid?: number}>(token, 'mod_forum_add_discussion_post', {
      postid: postId,
      subject: subject.trim() || 'Re:',
      message: message.trim(),
      messageformat: 1,
    });
    return res?.postid ? {postId: Number(res.postid)} : null;
  } catch {
    return null;
  }
}

export async function createForumDiscussion(
  token: string,
  forumId: number,
  subject: string,
  message: string,
): Promise<{discussionId: number} | null> {
  try {
    const res = await callMoodle<{discussionid?: number}>(token, 'mod_forum_add_discussion', {
      forumid: forumId,
      subject: subject.trim(),
      message: message.trim(),
    });
    return res?.discussionid ? {discussionId: Number(res.discussionid)} : null;
  } catch {
    return null;
  }
}

export async function fetchCoursePages(
  token: string,
  courseId: number,
): Promise<CoursePageItem[]> {
  try {
    const res = await callMoodle<{pages?: Array<Record<string, unknown>>}>(
      token,
      'mod_page_get_pages_by_courses',
      {courseids: [courseId]},
    );
    const parser = new DOMParser();
    return (res?.pages || []).map((p) => {
      const rawHtml = String(p.content || '');
      const doc = parser.parseFromString(rawHtml, 'text/html');
      doc.querySelectorAll('script, style').forEach((el) => el.remove());
      const images: string[] = [];
      doc.querySelectorAll('img').forEach((img) => {
        const src = isSafeMoodleImg(img.getAttribute('src'));
        if (src) images.push(src);
      });
      return {
        id: Number(p.id || 0),
        cmid: Number(p.coursemodule || 0),
        courseId,
        name: plainText(p.name || 'Page'),
        intro: plainText(p.intro || ''),
        content: plainText(doc.body.innerHTML || rawHtml),
        images,
      };
    });
  } catch {
    return [];
  }
}

export async function fetchCourseUrls(
  token: string,
  courseId: number,
): Promise<CourseUrlItem[]> {
  try {
    const res = await callMoodle<{urls?: Array<Record<string, unknown>>}>(
      token,
      'mod_url_get_urls_by_courses',
      {courseids: [courseId]},
    );
    return (res?.urls || []).map((u) => ({
      id: Number(u.id || 0),
      cmid: Number(u.coursemodule || 0),
      courseId,
      name: plainText(u.name || 'Link'),
      externalUrl: String(u.externalurl || ''),
      intro: plainText(u.intro || ''),
    }));
  } catch {
    return [];
  }
}

export async function fetchQuizDetails(
  token: string,
  quizId: number,
  userId: number,
): Promise<{bestGrade: string | null; attempts: QuizAttemptItem[]}> {
  const [gradeRes, attemptRes] = await Promise.all([
    callMoodle<{hasgrade?: boolean; grade?: number}>(token, 'mod_quiz_get_user_best_grade', {
      quizid: quizId,
      userid: userId,
    }).catch(() => null),
    callMoodle<{attempts?: Array<Record<string, unknown>>}>(token, 'mod_quiz_get_user_attempts', {
      quizid: quizId,
      userid: userId,
      status: 'all',
    }).catch(() => ({attempts: []})),
  ]);

  const attempts: QuizAttemptItem[] = (attemptRes?.attempts || []).map((a) => ({
    id: Number(a.id),
    attempt: Number(a.attempt || 1),
    state: plainText(a.state || 'finished'),
    sumGrades: typeof a.sumgrades === 'number' ? Number(a.sumgrades.toFixed(1)) : null,
    timeFinishLabel: a.timefinish
      ? formatMoodleDate(Number(a.timefinish))
      : 'In progress',
  }));

  const bestGrade =
    gradeRes && gradeRes.hasgrade && typeof gradeRes.grade === 'number'
      ? `${gradeRes.grade.toFixed(1)}`
      : null;

  return {bestGrade, attempts};
}

/**
 * Checks whether the student has at least one finished (submitted) quiz attempt.
 * Deliberately excludes 'inprogress' or 'abandoned' attempts so peeking never ticks the quiz.
 */
export async function fetchQuizHasFinishedAttempt(
  token: string,
  quizId: number,
  userId: number,
): Promise<boolean> {
  if (!token || !quizId || !userId) return false;
  try {
    const attemptRes = await callMoodle<{attempts?: Array<{state?: string}>}>(
      token,
      'mod_quiz_get_user_attempts',
      {
        quizid: quizId,
        userid: userId,
        status: 'finished',
      },
    );
    return (attemptRes?.attempts || []).some(
      (a) => String(a.state || '').toLowerCase() === 'finished',
    );
  } catch {
    return false;
  }
}

// ---------- REAL ASSIGNMENT FILE DOWNLOAD / UPLOAD / SUBMISSION ----------

export async function fetchAssignmentSubmissionDetails(
  token: string,
  assignId: number,
  userId: number,
): Promise<AssignmentSubmissionDetails> {
  const res = await callMoodle<{
    lastattempt?: {
      canedit?: boolean;
      cansubmit?: boolean;
      gradingstatus?: string;
      submission?: {
        status?: string;
        attemptnumber?: number;
        timemodified?: number;
        plugins?: Array<{
          type?: string;
          editorfields?: Array<{text?: string}>;
          fileareas?: Array<{
            area?: string;
            files?: Array<{
              filename?: string;
              fileurl?: string;
              filesize?: number;
              mimetype?: string;
            }>;
          }>;
        }>;
      };
    };
    assignmentdata?: {
      plugins?: Array<{type?: string; enabled?: number}>;
    };
    feedback?: {
      gradefordisplay?: string;
      plugins?: Array<{
        type?: string;
        editorfields?: Array<{text?: string}>;
      }>;
    };
  }>(token, 'mod_assign_get_submission_status', {assignid: assignId, userid: userId});

  const sub = res?.lastattempt?.submission;
  const plugins = sub?.plugins || [];
  let onlineText = '';
  const submittedFiles: AssignmentFileItem[] = [];

  for (const p of plugins) {
    if (p.type === 'onlinetext') {
      onlineText = plainText(p.editorfields?.[0]?.text || '');
    }
    if (p.type === 'file') {
      for (const area of p.fileareas || []) {
        for (const f of area.files || []) {
          if (f.fileurl && f.filename) {
            submittedFiles.push({
              filename: String(f.filename),
              fileurl: String(f.fileurl),
              filesize: f.filesize !== undefined ? Number(f.filesize) : undefined,
              mimetype: typeof f.mimetype === 'string' ? f.mimetype : undefined,
            });
          }
        }
      }
    }
  }

  // Determine which plugins are enabled (defaulting sensibly if metadata omitted)
  const hasFilePlugin = plugins.some((p) => p.type === 'file');
  const hasOnlineTextPlugin = plugins.some((p) => p.type === 'onlinetext');
  const assignPlugins = res?.assignmentdata?.plugins || [];
  const allowFileSubmissions =
    assignPlugins.length > 0
      ? assignPlugins.some((p) => p.type === 'file' && p.enabled !== 0)
      : hasFilePlugin || true;
  const allowOnlineText =
    assignPlugins.length > 0
      ? assignPlugins.some((p) => p.type === 'onlinetext' && p.enabled !== 0)
      : hasOnlineTextPlugin;

  const feedbackComments = res?.feedback?.plugins
    ?.find((p) => p.type === 'comments')
    ?.editorfields?.[0]?.text;

  return {
    submissionStatus: String(sub?.status || 'new'),
    gradingStatus: String(res?.lastattempt?.gradingstatus || 'notgraded'),
    canEdit: res?.lastattempt?.canedit !== false,
    canSubmit: Boolean(res?.lastattempt?.cansubmit),
    allowOnlineText,
    allowFileSubmissions,
    onlineText,
    submittedFiles,
    gradeForDisplay: res?.feedback?.gradefordisplay
      ? plainText(res.feedback.gradefordisplay)
      : undefined,
    feedbackText: feedbackComments ? plainText(feedbackComments) : undefined,
    attemptNumber: sub?.attemptnumber !== undefined ? Number(sub.attemptnumber) + 1 : 1,
    lastModifiedLabel: sub?.timemodified ? formatMoodleDate(Number(sub.timemodified)) : undefined,
  };
}

async function directUploadDraftFiles(
  token: string,
  files: File[],
  existingItemId = 0,
): Promise<{itemid: number; files: Array<{filename: string; filepath: string; itemid: number}>}> {
  const form = new FormData();
  form.append('token', token);
  form.append('filearea', 'draft');
  form.append('itemid', String(existingItemId));
  files.forEach((file, idx) => {
    form.append(`file_${idx}`, file, file.name);
  });
  const res = await fetch(`${MOODLE_BASE}/webservice/upload.php`, {
    method: 'POST',
    body: form,
  });
  const raw = (await res.json()) as unknown;
  if (!res.ok || !Array.isArray(raw) || raw.length === 0) {
    const msg =
      raw && typeof raw === 'object' && 'error' in raw
        ? String((raw as {error?: string}).error || 'Could not upload file(s) to LMS.')
        : 'Could not upload file(s) to LMS.';
    throw new Error(msg);
  }
  const entries = raw as Array<{filename?: string; filepath?: string; itemid?: number}>;
  const itemid = Number(entries[0]?.itemid || existingItemId);
  return {
    itemid,
    files: entries.map((e) => ({
      filename: String(e.filename || ''),
      filepath: String(e.filepath || '/'),
      itemid: Number(e.itemid || itemid),
    })),
  };
}

export async function uploadDraftFiles(
  token: string,
  files: File[],
  existingItemId = 0,
): Promise<{itemid: number; files: Array<{filename: string; filepath: string; itemid: number}>}> {
  if (useDirectMoodle) {
    return directUploadDraftFiles(token, files, existingItemId);
  }

  const form = new FormData();
  form.append('itemid', String(existingItemId));
  for (const file of files) {
    form.append('files', file, file.name);
  }
  try {
    const res = await fetch('/api/moodle/upload', {
      method: 'POST',
      headers: {Authorization: `Bearer ${token}`},
      body: form,
    });
    const payload = await readApiJson<{
      itemid?: number;
      files?: Array<{filename: string; filepath: string; itemid: number}>;
      error?: string;
    }>(res, 'Could not upload file(s) to LMS.');
    if (!res.ok || !payload.itemid) {
      throw new Error(payload.error || 'Could not upload file(s) to LMS.');
    }
    return {
      itemid: payload.itemid,
      files: payload.files || [],
    };
  } catch (err) {
    if (err instanceof ProxyUnavailableError || err instanceof TypeError) {
      useDirectMoodle = true;
      return directUploadDraftFiles(token, files, existingItemId);
    }
    throw err;
  }
}

export async function saveAssignmentSubmission(
  token: string,
  assignId: number,
  options: {draftItemId?: number; onlineText?: string},
): Promise<Array<{item?: string; message?: string}>> {
  const plugindata: Record<string, unknown> = {};
  if (options.draftItemId && options.draftItemId > 0) {
    plugindata.files_filemanager = options.draftItemId;
  }
  if (options.onlineText !== undefined) {
    plugindata.onlinetext_editor = {
      text: options.onlineText,
      format: 1,
      itemid: 0,
    };
  }
  const warnings = await callMoodle<Array<{item?: string; message?: string}>>(
    token,
    'mod_assign_save_submission',
    {
      assignmentid: assignId,
      plugindata,
    },
  );
  return Array.isArray(warnings) ? warnings : [];
}

export async function submitAssignmentForGrading(
  token: string,
  assignId: number,
): Promise<Array<{item?: string; message?: string}>> {
  const warnings = await callMoodle<Array<{item?: string; message?: string}>>(
    token,
    'mod_assign_submit_for_grading',
    {
      assignmentid: assignId,
      acceptsubmissionstatement: 1,
    },
  );
  return Array.isArray(warnings) ? warnings : [];
}

// ---------- REAL INTERACTIVE QUIZ ENGINE (XSS-safe DOMParser) ----------

function isSafeMoodleImg(rawUrl: string | null): string | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.origin === 'https://lms.tech.cmb.ac.lk' && parsed.protocol === 'https:') {
      return buildSafeProxyFileUrl(parsed.toString());
    }
    return null;
  } catch {
    return null;
  }
}

export function parseQuizQuestionHtml(raw: {
  slot: number;
  number?: string | number;
  type?: string;
  status?: string;
  mark?: string;
  html?: string;
  sequencecheck?: number;
  flagged?: boolean;
}): ParsedQuizQuestion {
  const parser = new DOMParser();
  const doc = parser.parseFromString(raw.html || '', 'text/html');

  // Remove script/style defensively
  doc.querySelectorAll('script, style').forEach((el) => el.remove());

  const numberLabel = raw.number ? `Question ${raw.number}` : `Question ${raw.slot}`;
  const stateEl = doc.querySelector('.info .state');
  const markEl = doc.querySelector('.info .grade');
  const statusText = plainText(raw.status || stateEl?.textContent || '');
  const markText = plainText(raw.mark || markEl?.textContent || '');

  // Sequence check input (required by Moodle on save/process)
  const seqInput = doc.querySelector('input[type="hidden"][name*="sequencecheck"]');
  const sequenceCheckName = seqInput?.getAttribute('name') || undefined;
  const sequenceCheckValue =
    seqInput?.getAttribute('value') ||
    (raw.sequencecheck !== undefined ? String(raw.sequencecheck) : undefined);

  // Extract question prompt & safe images
  const qtextEl = doc.querySelector('.qtext');
  const images: string[] = [];
  if (qtextEl) {
    qtextEl.querySelectorAll('img').forEach((img) => {
      const safe = isSafeMoodleImg(img.getAttribute('src'));
      if (safe) images.push(safe);
    });
  }
  const prompt = plainText(qtextEl?.textContent || '');

  // Choices (radio / checkbox)
  const choices: QuizChoiceOption[] = [];
  const fields: QuizTextField[] = [];
  const answerEl = doc.querySelector('.answer') || doc.body;

  answerEl.querySelectorAll('input[type="radio"], input[type="checkbox"]').forEach((input) => {
    const name = input.getAttribute('name');
    const value = input.getAttribute('value');
    const id = input.getAttribute('id');
    const type = input.getAttribute('type') === 'checkbox' ? 'checkbox' : 'radio';
    if (!name || value === null || value === '-1') return;

    // Look for matching label text
    let labelText = '';
    if (id) {
      const lbl = doc.querySelector(`label[for="${id.replace(/"/g, '\\"')}"]`) ||
        doc.querySelector(`[aria-labelledby="${id.replace(/"/g, '\\"')}"]`);
      if (lbl) labelText = plainText(lbl.textContent || '');
    }
    const ariaLabelledBy = input.getAttribute('aria-labelledby');
    if (!labelText && ariaLabelledBy) {
      const refEl = doc.getElementById(ariaLabelledBy.split(/\s+/)[0]);
      if (refEl) labelText = plainText(refEl.textContent || '');
    }
    if (!labelText && input.parentElement) {
      labelText = plainText(input.parentElement.textContent || '');
    }
    if (labelText === 'Clear my choice') return;

    choices.push({
      name,
      inputType: type,
      value,
      label: labelText || `Option ${value}`,
      checked: input.hasAttribute('checked'),
    });
  });

  // Text inputs, textareas, selects
  answerEl.querySelectorAll('input[type="text"], input[type="number"]').forEach((input) => {
    const name = input.getAttribute('name');
    if (!name || name.includes('sequencecheck') || name.includes('flagged')) return;
    fields.push({
      name,
      kind: 'text',
      value: input.getAttribute('value') || '',
    });
  });

  answerEl.querySelectorAll('textarea').forEach((ta) => {
    const name = ta.getAttribute('name');
    if (!name) return;
    fields.push({
      name,
      kind: 'textarea',
      value: ta.textContent || '',
    });
  });

  answerEl.querySelectorAll('select').forEach((sel) => {
    const name = sel.getAttribute('name');
    if (!name) return;
    const opts: Array<{value: string; label: string; selected: boolean}> = [];
    sel.querySelectorAll('option').forEach((o) => {
      opts.push({
        value: o.getAttribute('value') ?? '',
        label: plainText(o.textContent || ''),
        selected: o.hasAttribute('selected'),
      });
    });
    fields.push({
      name,
      kind: 'select',
      value: opts.find((o) => o.selected)?.value ?? opts[0]?.value ?? '',
      options: opts,
    });
  });

  const feedbackEl = doc.querySelector('.feedback .rightanswer, .outcome .feedback, .generalfeedback');
  const feedbackText = feedbackEl ? plainText(feedbackEl.textContent || '') : undefined;

  const rootClasses = doc.querySelector('.que')?.className || '';
  let correctness: ParsedQuizQuestion['correctness'] = 'unknown';
  if (rootClasses.includes('partiallycorrect')) correctness = 'partial';
  else if (rootClasses.includes('incorrect')) correctness = 'incorrect';
  else if (rootClasses.includes('correct')) correctness = 'correct';

  const qType = String(raw.type || 'unknown');
  const unsupportedInteractive =
    choices.length === 0 &&
    fields.length === 0 &&
    !['description', 'informationitem'].includes(qType);

  return {
    slot: Number(raw.slot),
    numberLabel,
    type: qType,
    statusText,
    markText,
    prompt,
    images,
    sequenceCheckName,
    sequenceCheckValue,
    choices,
    fields,
    feedbackText: feedbackText || undefined,
    correctness,
    unsupportedInteractive,
  };
}

export async function fetchQuizAccessInfo(
  token: string,
  quizId: number,
): Promise<QuizAccessInfo> {
  const res = await callMoodle<{
    canattempt?: boolean;
    isfinished?: boolean;
    ispreflightcheckrequired?: boolean;
    accessrules?: string[];
    preventaccessreasons?: string[];
  }>(token, 'mod_quiz_get_quiz_access_information', {quizid: quizId});
  return {
    canAttempt: Boolean(res?.canattempt),
    isFinished: Boolean(res?.isfinished),
    isPreflightCheckRequired: Boolean(res?.ispreflightcheckrequired),
    accessRules: (res?.accessrules || []).map((r) => plainText(r)).filter(Boolean),
    preventAccessReasons: (res?.preventaccessreasons || []).map((r) => plainText(r)).filter(Boolean),
  };
}

export async function startQuizAttempt(
  token: string,
  quizId: number,
  password?: string,
): Promise<{attemptId: number; attemptNumber: number; currentPage: number}> {
  const args: Record<string, unknown> = {quizid: quizId};
  if (password && password.trim()) {
    args.preflightdata = [{name: 'quizpassword', value: password.trim()}];
  }
  const res = await callMoodle<{
    attempt?: {id?: number; attempt?: number; currentpage?: number};
  }>(token, 'mod_quiz_start_attempt', args);
  const id = Number(res?.attempt?.id || 0);
  if (!id) throw new Error('Could not start quiz attempt on LMS.');
  return {
    attemptId: id,
    attemptNumber: Number(res?.attempt?.attempt || 1),
    currentPage: Number(res?.attempt?.currentpage || 0),
  };
}

export async function fetchQuizAttemptPage(
  token: string,
  attemptId: number,
  page = 0,
): Promise<QuizAttemptPageData> {
  const res = await callMoodle<{
    attempt?: {
      id?: number;
      attempt?: number;
      state?: string;
      currentpage?: number;
      layout?: string;
      sumgrades?: number | null;
      timestart?: number;
    };
    nextpage?: number;
    questions?: Array<{
      slot: number;
      number?: string | number;
      type?: string;
      status?: string;
      mark?: string;
      html?: string;
      sequencecheck?: number;
      flagged?: boolean;
    }>;
  }>(token, 'mod_quiz_get_attempt_data', {attemptid: attemptId, page});

  const layout = String(res?.attempt?.layout || '');
  const totalPages = layout
    ? Math.max(1, layout.split(',').filter((seg) => seg === '0').length)
    : page + 1;

  return {
    attemptId: Number(res?.attempt?.id || attemptId),
    attemptNumber: Number(res?.attempt?.attempt || 1),
    state: String(res?.attempt?.state || 'inprogress'),
    currentPage: page,
    nextPage: res?.nextpage !== undefined ? Number(res.nextpage) : -1,
    totalPages,
    questions: (res?.questions || []).map(parseQuizQuestionHtml),
    grade: typeof res?.attempt?.sumgrades === 'number' ? res.attempt.sumgrades : null,
  };
}

export async function saveQuizAttemptAnswers(
  token: string,
  attemptId: number,
  data: Array<{name: string; value: string}>,
): Promise<void> {
  await callMoodle(token, 'mod_quiz_save_attempt', {
    attemptid: attemptId,
    data,
  });
}

export async function processQuizAttemptAnswers(
  token: string,
  attemptId: number,
  data: Array<{name: string; value: string}>,
  finishAttempt: boolean,
): Promise<{state: string}> {
  const res = await callMoodle<{state?: string}>(token, 'mod_quiz_process_attempt', {
    attemptid: attemptId,
    data,
    finishattempt: finishAttempt ? 1 : 0,
    timeup: 0,
  });
  return {state: String(res?.state || (finishAttempt ? 'finished' : 'inprogress'))};
}

export async function fetchQuizAttemptSummary(
  token: string,
  attemptId: number,
): Promise<QuizSummaryRow[]> {
  const res = await callMoodle<{
    questions?: Array<{
      slot?: number;
      number?: string | number;
      status?: string;
      mark?: string;
      page?: number;
    }>;
  }>(token, 'mod_quiz_get_attempt_summary', {attemptid: attemptId});
  return (res?.questions || []).map((q, idx) => ({
    slot: Number(q.slot || idx + 1),
    numberLabel: q.number ? `Question ${q.number}` : `Question ${q.slot || idx + 1}`,
    status: plainText(q.status || 'Unknown'),
    mark: plainText(q.mark || '—'),
    page: Number(q.page || 0),
  }));
}

export async function fetchQuizAttemptReview(
  token: string,
  attemptId: number,
): Promise<{grade: number | null; state: string; questions: ParsedQuizQuestion[]}> {
  const res = await callMoodle<{
    grade?: string | number | null;
    attempt?: {state?: string; sumgrades?: number | null};
    questions?: Array<{
      slot: number;
      number?: string | number;
      type?: string;
      status?: string;
      mark?: string;
      html?: string;
    }>;
  }>(token, 'mod_quiz_get_attempt_review', {attemptid: attemptId});

  const rawGrade = res?.grade ?? res?.attempt?.sumgrades;
  const numericGrade =
    typeof rawGrade === 'number'
      ? rawGrade
      : typeof rawGrade === 'string' && !Number.isNaN(Number(rawGrade))
        ? Number(rawGrade)
        : null;

  return {
    grade: numericGrade,
    state: String(res?.attempt?.state || 'finished'),
    questions: (res?.questions || []).map(parseQuizQuestionHtml),
  };
}





