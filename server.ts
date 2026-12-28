import express from 'express';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const MOODLE_BASE = 'https://lms.tech.cmb.ac.lk';
const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

// Allowlisted Moodle Web Service functions that the glass shell may invoke
const ALLOWED_WS_FUNCTIONS = new Set<string>([
  'core_webservice_get_site_info',
  'core_enrol_get_users_courses',
  'core_course_get_categories',
  'core_course_get_contents',
  'core_course_get_courses_by_field',
  'core_course_get_recent_courses',
  'core_course_search_courses',
  'core_course_set_favourite_courses',
  'block_starredcourses_get_starred_courses',
  'block_recentlyaccesseditems_get_recent_items',
  'mod_assign_get_assignments',
  'mod_assign_get_submission_status',
  'mod_assign_save_submission',
  'mod_assign_submit_for_grading',
  'mod_quiz_get_quizzes_by_courses',
  'mod_quiz_get_user_attempts',
  'mod_quiz_get_user_best_grade',
  'mod_quiz_get_quiz_access_information',
  'mod_quiz_get_attempt_access_information',
  'mod_quiz_start_attempt',
  'mod_quiz_get_attempt_data',
  'mod_quiz_get_attempt_summary',
  'mod_quiz_save_attempt',
  'mod_quiz_process_attempt',
  'mod_quiz_get_attempt_review',
  'mod_quiz_view_quiz',
  'mod_quiz_view_attempt',
  'mod_quiz_view_attempt_summary',
  'mod_quiz_view_attempt_review',
  'mod_forum_get_forums_by_courses',
  'mod_forum_get_forum_discussions',
  'mod_forum_get_discussion_posts',
  'mod_forum_add_discussion_post',
  'mod_bigbluebuttonbn_get_bigbluebuttonbns_by_courses',
  'mod_bigbluebuttonbn_get_recordings',
  'mod_bigbluebuttonbn_get_join_url',
  'core_calendar_get_action_events_by_timesort',
  'core_calendar_get_calendar_events',
  'core_calendar_get_calendar_monthly_view',
  'core_calendar_create_calendar_events',
  'core_calendar_delete_calendar_events',
  'core_calendar_get_calendar_export_token',
  'core_enrol_get_enrolled_users',
  'gradereport_overview_get_course_grades',
  'gradereport_user_get_grade_items',
  'gradereport_user_get_grades_table',
  'core_badges_get_user_badges',
  'message_popup_get_popup_notifications',
  'message_popup_get_unread_popup_notification_count',
  'core_message_get_conversations',
  'core_message_get_conversation_messages',
  'core_message_send_messages_to_conversation',
  'core_message_mark_all_conversation_messages_as_read',
  'core_message_get_unread_conversations_count',
  'core_message_mark_notification_read',
  'core_message_mark_all_notifications_as_read',
  'core_notes_get_course_notes',
  'core_notes_create_notes',
  'core_notes_delete_notes',
  'core_user_get_private_files_info',
  'core_files_get_files',
  'core_files_get_unused_draft_itemid',
  'core_completion_get_activities_completion_status',
  'core_completion_update_activity_completion_status_manually',
  'core_course_view_course',
  'mod_assign_view_assign',
  'mod_assign_view_submission_status',
  'mod_resource_view_resource',
  'mod_page_view_page',
  'mod_url_view_url',
  'mod_folder_view_folder',
  'mod_book_view_book',
  'mod_forum_view_forum',
  'mod_forum_add_discussion',
  'mod_page_get_pages_by_courses',
  'mod_url_get_urls_by_courses',
  'mod_folder_get_folders_by_courses',
  'mod_resource_get_resources_by_courses',
  'mod_book_get_books_by_courses',
  'mod_lesson_get_lessons_by_courses',
  'mod_choice_get_choices_by_courses',
  'mod_choice_get_choice_options',
  'mod_choice_submit_choice_response',
  'core_user_get_users_by_field',
  'core_user_update_users',
  'core_user_update_picture',
  'core_enrol_get_course_enrolment_methods',
  'enrol_self_enrol_user',
  'core_blog_get_entries',
  'mod_forum_get_discussion_posts_by_userid',
]);

// Flatten nested objects/arrays into Moodle's PHP query/form syntax (e.g. courseids[0]=5)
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

function extractBearerToken(req: express.Request): string | null {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) return null;
  const token = auth.slice(7).trim();
  if (!token || token.length > 256 || !/^[a-zA-Z0-9._-]+$/.test(token)) {
    return null;
  }
  return token;
}

function stripTags(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#039;|&#39;/gi, "'")
    .replace(/&#x2014;|&mdash;/gi, '—')
    .replace(/&#x2013;|&ndash;/gi, '–')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n/g, '\n')
    .trim();
}

function validateSafeMoodleUrl(raw: string): URL | null {
  try {
    const parsed = new URL(raw);
    if (parsed.origin !== MOODLE_BASE) return null;
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    if (parsed.pathname.includes('..')) return null;
    return parsed;
  } catch {
    return null;
  }
}

async function callMoodleRest(
  token: string,
  wsfunction: string,
  args: Record<string, unknown> = {},
): Promise<unknown> {
  const params = flattenMoodleParams(args);
  params.set('wstoken', token);
  params.set('wsfunction', wsfunction);
  params.set('moodlewsrestformat', 'json');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(`${MOODLE_BASE}/webservice/rest/server.php`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: params.toString(),
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`LMS returned HTTP ${res.status}`);
    }
    const data = await res.json();
    if (data && typeof data === 'object' && 'exception' in data) {
      const errObj = data as {message?: string; errorcode?: string};
      const err = new Error(errObj.message || 'Moodle web service error') as Error & {
        errorcode?: string;
      };
      err.errorcode = errObj.errorcode;
      throw err;
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

// Short-lived in-memory caches for public non-sensitive endpoints
let publicConfigCache: {at: number; data: unknown} | null = null;
let publicAnnouncementsCache: {at: number; data: unknown} | null = null;
let publicCategoriesCache: {at: number; data: unknown} | null = null;
const publicCategoryDetailCache = new Map<number, {at: number; data: unknown}>();
const CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_CATEGORY_CACHE = 80;

function parsePublicCategories(html: string): Array<{id: number; name: string; url: string}> {
  const seen = new Set<number>();
  const out: Array<{id: number; name: string; url: string}> = [];
  const matches = html.matchAll(
    /class="category\b[^"]*"[^>]*data-categoryid="(\d+)"[^>]*>[\s\S]{0,800}?<a[^>]*href="(?:https:\/\/lms\.tech\.cmb\.ac\.lk)?\/course\/index\.php\?categoryid=\1"[^>]*>([\s\S]*?)<\/a>/gi,
  );
  for (const m of matches) {
    const id = Number(m[1]);
    if (!Number.isInteger(id) || id <= 0 || seen.has(id)) continue;
    const name = stripTags(m[2]);
    if (!name) continue;
    seen.add(id);
    out.push({
      id,
      name,
      url: `${MOODLE_BASE}/course/index.php?categoryid=${id}`,
    });
  }
  return out;
}

function parsePublicCourses(
  html: string,
): Array<{id: number; fullname: string; summary: string; teachers: string[]; url: string}> {
  const seen = new Set<number>();
  const out: Array<{id: number; fullname: string; summary: string; teachers: string[]; url: string}> =
    [];
  const parts = html.split(/<div class="coursebox\b/i).slice(1);
  for (const part of parts) {
    const idMatch = part.match(/data-courseid="(\d+)"/i);
    const nameMatch = part.match(
      /<h3[^>]*class="[^"]*coursename[^"]*"[^>]*>\s*<a[^>]*href="(?:https:\/\/lms\.tech\.cmb\.ac\.lk)?\/course\/view\.php\?id=(\d+)"[^>]*>([\s\S]*?)<\/a>/i,
    );
    const id = Number(nameMatch?.[1] || idMatch?.[1] || 0);
    if (!Number.isInteger(id) || id <= 0 || seen.has(id)) continue;
    const fullname = nameMatch ? stripTags(nameMatch[2]) : '';
    if (!fullname) continue;
    seen.add(id);

    // Slice to avoid bleeding into unrelated markup after the coursebox
    const block = part.slice(0, 4500);
    const teachers: string[] = [];
    const teacherMatches = block.matchAll(
      /<li>\s*<span[^>]*>\s*Teacher:\s*<\/span>\s*<a[^>]*>([\s\S]*?)<\/a>/gi,
    );
    for (const tm of teacherMatches) {
      const tName = stripTags(tm[1]);
      if (tName && !teachers.includes(tName)) {
        teachers.push(tName);
      }
    }
    const summaryMatch = block.match(/<div class="summary"[^>]*>([\s\S]*?)<\/div>/i);
    const summary = summaryMatch ? stripTags(summaryMatch[1]).slice(0, 320) : '';

    out.push({
      id,
      fullname,
      summary,
      teachers: teachers.slice(0, 6),
      url: `${MOODLE_BASE}/course/view.php?id=${id}`,
    });
  }
  return out;
}

function parseBreadcrumbs(html: string): Array<{id: number | null; name: string}> {
  const navMatch = html.match(/<nav[^>]*aria-label="Navigation bar"[^>]*>([\s\S]*?)<\/nav>/i);
  if (!navMatch) return [];
  const out: Array<{id: number | null; name: string}> = [];
  const items = navMatch[1].matchAll(/<li[^>]*class="[^"]*breadcrumb-item[^"]*"[^>]*>([\s\S]*?)<\/li>/gi);
  for (const m of items) {
    const raw = m[1];
    const catMatch = raw.match(/course\/index\.php\?categoryid=(\d+)/i);
    const name = stripTags(raw);
    if (!name) continue;
    if (name.toLowerCase() === 'home' || name.toLowerCase() === 'courses') continue;
    out.push({id: catMatch ? Number(catMatch[1]) : null, name});
  }
  return out;
}

export const app = express();
app.disable('x-powered-by');
app.use(express.json({limit: '256kb'}));

// Security headers on API responses
app.use('/api', (_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
  next();
});

// 1. Public site metadata (no auth required)
app.get('/api/moodle/public-config', async (_req, res) => {
  try {
    if (publicConfigCache && Date.now() - publicConfigCache.at < CACHE_TTL_MS) {
      res.json(publicConfigCache.data);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const upstream = await fetch(
      `${MOODLE_BASE}/lib/ajax/service-nologin.php?info=tool_mobile_get_public_config`,
      {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify([
          {index: 0, methodname: 'tool_mobile_get_public_config', args: {}},
        ]),
        signal: controller.signal,
      },
    );
    clearTimeout(timer);
    if (!upstream.ok) {
      res.status(502).json({error: 'Unable to reach LMS public configuration.'});
      return;
    }
    const payload = (await upstream.json()) as Array<{error?: boolean; data?: Record<string, unknown>}>;
    const raw = payload?.[0]?.data;
    if (!raw) {
      res.status(502).json({error: 'Unexpected response from LMS.'});
      return;
    }
    const clean = {
      wwwroot: MOODLE_BASE,
      sitename: String(raw.sitename || 'Online Learning Management System, Faculty of Technology'),
      guestlogin: Boolean(raw.guestlogin),
      showloginform: Boolean(raw.showloginform),
      enablewebservices: Boolean(raw.enablewebservices),
      enablemobilewebservice: Boolean(raw.enablemobilewebservice),
      maintenanceenabled: Boolean(raw.maintenanceenabled),
      launchurl: `${MOODLE_BASE}/admin/tool/mobile/launch.php`,
      hasGoogleSso:
        Array.isArray(raw.identityproviders) &&
        raw.identityproviders.some((p) => String((p as {name?: string}).name || '').toLowerCase().includes('google')),
      googleSsoUrl: `${MOODLE_BASE}/login/index.php`,
    };
    publicConfigCache = {at: Date.now(), data: clean};
    res.json(clean);
  } catch {
    res.status(502).json({error: 'LMS is currently unreachable.'});
  }
});

// 1b. Public top-level course categories (read-only live fetch from /course/index.php)
app.get('/api/moodle/public-categories', async (_req, res) => {
  try {
    if (publicCategoriesCache && Date.now() - publicCategoriesCache.at < CACHE_TTL_MS) {
      res.json(publicCategoriesCache.data);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    const upstream = await fetch(`${MOODLE_BASE}/course/index.php`, {signal: controller.signal});
    clearTimeout(timer);
    if (!upstream.ok) {
      res.status(502).json({error: 'Unable to fetch public course categories.'});
      return;
    }
    const html = await upstream.text();
    const categories = parsePublicCategories(html);
    const payload = {categories};
    if (categories.length > 0) {
      publicCategoriesCache = {at: Date.now(), data: payload};
    }
    res.json(payload);
  } catch {
    res.status(502).json({error: 'Unable to fetch public course categories.'});
  }
});

// 1c. Public category drill-down: subcategories & visible courses (numeric ID strictly validated)
app.get('/api/moodle/public-category', async (req, res) => {
  const rawId = typeof req.query.id === 'string' ? req.query.id.trim() : '';
  if (!/^\d{1,8}$/.test(rawId)) {
    res.status(400).json({error: 'A valid numeric category ID is required.'});
    return;
  }
  const categoryId = Number(rawId);
  if (!Number.isInteger(categoryId) || categoryId <= 0) {
    res.status(400).json({error: 'A valid numeric category ID is required.'});
    return;
  }

  try {
    const cached = publicCategoryDetailCache.get(categoryId);
    if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
      res.json(cached.data);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    const upstream = await fetch(`${MOODLE_BASE}/course/index.php?categoryid=${categoryId}`, {
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!upstream.ok) {
      res.status(upstream.status === 404 ? 404 : 502).json({
        error: 'Unable to fetch category contents from LMS.',
      });
      return;
    }

    const html = await upstream.text();
    const h1Match = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
    const title = h1Match ? stripTags(h1Match[1]) : `Category ${categoryId}`;
    const descMatch = html.match(/<div class="box py-3 generalbox category-description[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
    const description = descMatch ? stripTags(descMatch[1]).slice(0, 400) : '';
    const subcategories = parsePublicCategories(html).filter((c) => c.id !== categoryId);
    const courses = parsePublicCourses(html);
    const breadcrumbs = parseBreadcrumbs(html);

    const payload = {
      categoryId,
      title,
      description,
      breadcrumbs,
      subcategories,
      courses,
      url: `${MOODLE_BASE}/course/index.php?categoryid=${categoryId}`,
    };

    if (publicCategoryDetailCache.size >= MAX_CATEGORY_CACHE) {
      const oldestKey = publicCategoryDetailCache.keys().next().value;
      if (oldestKey !== undefined) publicCategoryDetailCache.delete(oldestKey);
    }
    publicCategoryDetailCache.set(categoryId, {at: Date.now(), data: payload});
    res.json(payload);
  } catch {
    res.status(502).json({error: 'Unable to fetch category contents from LMS.'});
  }
});

let publicHomeCache: {at: number; data: unknown} | null = null;

function parseLiveAnnouncements(html: string) {
  const articles = html.match(/<article[^>]*data-region="post"[\s\S]*?<\/article>/gi) || [];
  return articles
    .slice(0, 10)
    .map((block, idx) => {
      const titleMatch = block.match(/<h3[^>]*class="[^"]*font-weight-bold[^"]*"[^>]*>([\s\S]*?)<\/h3>/i);
      const authorMatch = block.match(/href="https:\/\/lms\.tech\.cmb\.ac\.lk\/user\/view\.php[^"]*"[^>]*>([\s\S]*?)<\/a>/i);
      const avatarMatch = block.match(/<img[^>]*class="[^"]*rounded-circle[^"]*"[^>]*src="([^"]+)"/i);
      const timeMatch = block.match(/<time[^>]*>([\s\S]*?)<\/time>/i);
      const bodyMatch = block.match(/<div[^>]*class="[^"]*post-content-container[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
      const discussMatch = block.match(/href="(https:\/\/lms\.tech\.cmb\.ac\.lk\/mod\/forum\/discuss\.php\?d=\d+)"/i);
      const attachments: Array<{name: string; url: string}> = [];
      const attachMatches = block.matchAll(
        /href="(https:\/\/lms\.tech\.cmb\.ac\.lk\/pluginfile\.php\?[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi,
      );
      for (const m of attachMatches) {
        const cleanUrl = m[1].replace(/&amp;/g, '&');
        if (validateSafeMoodleUrl(cleanUrl)) {
          const name = stripTags(m[2]);
          if (name && !attachments.some((a) => a.url === cleanUrl)) {
            attachments.push({name, url: cleanUrl});
          }
        }
      }
      const rawAvatar = avatarMatch ? avatarMatch[1].replace(/&amp;/g, '&') : '';
      const safeAvatar = rawAvatar && validateSafeMoodleUrl(rawAvatar) ? rawAvatar : undefined;
      const discussUrl = discussMatch
        ? discussMatch[1].replace(/&amp;/g, '&')
        : `${MOODLE_BASE}/mod/forum/view.php?id=3`;
      return {
        id: `live-ann-${idx}`,
        title: titleMatch ? stripTags(titleMatch[1]) : 'Faculty Announcement',
        author: authorMatch ? stripTags(authorMatch[1]) : 'Faculty Administration',
        authorAvatarUrl: safeAvatar,
        date: timeMatch ? stripTags(timeMatch[1]) : 'Recent',
        summary: bodyMatch ? stripTags(bodyMatch[1]).slice(0, 1200) : '',
        url: validateSafeMoodleUrl(discussUrl)?.toString() || `${MOODLE_BASE}/mod/forum/view.php?id=3`,
        attachments,
        source: 'live' as const,
      };
    })
    .filter((item) => item.title && item.title.length > 1);
}

// 1d. Live public homepage snapshot (heading + banner image + site announcements)
app.get('/api/moodle/public-home', async (_req, res) => {
  try {
    if (publicHomeCache && Date.now() - publicHomeCache.at < CACHE_TTL_MS) {
      res.json(publicHomeCache.data);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    const upstream = await fetch(`${MOODLE_BASE}/`, {signal: controller.signal});
    clearTimeout(timer);
    if (!upstream.ok) {
      res.status(502).json({error: 'Unable to fetch LMS homepage.'});
      return;
    }
    const html = await upstream.text();
    const headingMatch =
      html.match(/<h1[^>]*class="[^"]*h2[^"]*"[^>]*>([\s\S]*?)<\/h1>/i) ||
      html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
    const sitename = headingMatch
      ? stripTags(headingMatch[1])
      : 'Online Learning Management System, Faculty of Technology, University of Colombo';

    // Extract banner image inside sitetopic before site-news-forum
    let bannerUrl: string | null = null;
    const topicIdx = html.indexOf('sitetopic');
    if (topicIdx > -1) {
      const forumIdx = html.indexOf('site-news-forum', topicIdx);
      const slice = html.slice(topicIdx, forumIdx > topicIdx ? forumIdx : topicIdx + 14000);
      const imgMatch = slice.match(/<img[^>]+src="([^"]+)"/i);
      if (imgMatch) {
        const candidate = imgMatch[1].replace(/&amp;/g, '&');
        if (validateSafeMoodleUrl(candidate)) {
          bannerUrl = candidate;
        }
      }
    }

    const announcements = parseLiveAnnouncements(html);
    const payload = {sitename, bannerUrl, announcements};
    publicHomeCache = {at: Date.now(), data: payload};
    if (announcements.length > 0) {
      publicAnnouncementsCache = {at: Date.now(), data: {items: announcements}};
    }
    res.json(payload);
  } catch {
    res.status(502).json({error: 'Unable to fetch LMS homepage.'});
  }
});

// 2. Public site announcements from homepage forum (plain-text parsed, safe URLs only)
app.get('/api/moodle/announcements', async (_req, res) => {
  try {
    if (publicAnnouncementsCache && Date.now() - publicAnnouncementsCache.at < CACHE_TTL_MS) {
      res.json(publicAnnouncementsCache.data);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const upstream = await fetch(`${MOODLE_BASE}/`, {signal: controller.signal});
    clearTimeout(timer);
    if (!upstream.ok) {
      res.status(502).json({error: 'Unable to fetch live announcements.'});
      return;
    }
    const html = await upstream.text();
    const items = parseLiveAnnouncements(html);
    const payload = {items};
    if (items.length > 0) {
      publicAnnouncementsCache = {at: Date.now(), data: payload};
    }
    res.json(payload);
  } catch {
    res.status(502).json({error: 'Unable to fetch live announcements.'});
  }
});

// 3. Username & password token exchange (never persists password or token)
app.post('/api/moodle/login', async (req, res) => {
  const {username, password} = req.body ?? {};
  if (
    typeof username !== 'string' ||
    typeof password !== 'string' ||
    username.trim().length === 0 ||
    password.length === 0 ||
    username.length > 128 ||
    password.length > 256
  ) {
    res.status(400).json({error: 'Please enter a valid username and password.'});
    return;
  }

  try {
    const form = new URLSearchParams({
      username: username.trim(),
      password,
      service: 'moodle_mobile_app',
    });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    const tokenRes = await fetch(`${MOODLE_BASE}/login/token.php`, {
      method: 'POST',
      headers: {'Content-Type': 'application/x-www-form-urlencoded'},
      body: form.toString(),
      signal: controller.signal,
    });
    clearTimeout(timer);

    const tokenJson = (await tokenRes.json()) as {
      token?: string;
      error?: string;
      errorcode?: string;
    };

    if (!tokenJson.token) {
      res.status(401).json({
        error:
          tokenJson.error ||
          'Sign-in failed. Check your LMS username and password, or use a Web Service token if your account uses Google SSO.',
      });
      return;
    }

    const siteInfo = await callMoodleRest(tokenJson.token, 'core_webservice_get_site_info');
    res.json({token: tokenJson.token, siteInfo});
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to sign in right now.';
    res.status(502).json({error: message});
  }
});

// 4. Verify an existing token (e.g. from Google OAuth2 / Security keys)
app.post('/api/moodle/token-verify', async (req, res) => {
  const headerToken = extractBearerToken(req);
  const bodyToken = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
  const token = headerToken || bodyToken;

  if (!token || token.length < 16 || token.length > 256 || !/^[a-zA-Z0-9._-]+$/.test(token)) {
    res.status(400).json({error: 'Please provide a valid Moodle web service token.'});
    return;
  }

  try {
    const siteInfo = await callMoodleRest(token, 'core_webservice_get_site_info');
    res.json({token, siteInfo});
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Token could not be verified.';
    res.status(401).json({error: message});
  }
});

// 5. Authenticated allowlisted Moodle REST RPC proxy
app.post('/api/moodle/call', async (req, res) => {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({error: 'Authentication required.'});
    return;
  }
  const {wsfunction, args} = req.body ?? {};
  if (typeof wsfunction !== 'string' || !ALLOWED_WS_FUNCTIONS.has(wsfunction)) {
    res.status(403).json({error: 'Requested LMS function is not allowed.'});
    return;
  }
  if (args !== undefined && (args === null || typeof args !== 'object' || Array.isArray(args))) {
    res.status(400).json({error: 'Invalid function arguments.'});
    return;
  }

  try {
    const data = await callMoodleRest(
      token,
      wsfunction,
      (args as Record<string, unknown>) || {},
    );
    res.json({data});
  } catch (err) {
    const e = err as Error & {errorcode?: string};
    const status = e.errorcode === 'invalidtoken' || e.errorcode === 'accessexception' ? 401 : 502;
    res.status(status).json({error: e.message || 'LMS request failed.', errorcode: e.errorcode});
  }
});

// 6. Safe file download proxy restricted strictly to lms.tech.cmb.ac.lk pluginfile routes
app.get('/api/moodle/file', async (req, res) => {
  const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
  const safeUrl = validateSafeMoodleUrl(rawUrl);
  if (
    !safeUrl ||
    (!safeUrl.pathname.endsWith('/pluginfile.php') &&
      !safeUrl.pathname.startsWith('/pluginfile.php') &&
      !safeUrl.pathname.startsWith('/webservice/pluginfile.php'))
  ) {
    res.status(400).json({error: 'Invalid LMS file URL.'});
    return;
  }

  const token = extractBearerToken(req);
  if (token) {
    safeUrl.searchParams.set('token', token);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const upstream = await fetch(safeUrl.toString(), {signal: controller.signal});
    clearTimeout(timer);
    if (!upstream.ok) {
      res.status(upstream.status).json({error: 'File could not be retrieved.'});
      return;
    }
    const MAX_BYTES = 25 * 1024 * 1024;
    const declaredSize = Number(upstream.headers.get('content-length') || 0);
    if (declaredSize > MAX_BYTES) {
      res.status(413).json({error: 'File exceeds the 25 MB download limit.'});
      return;
    }
    const arrayBuffer = await upstream.arrayBuffer();
    if (arrayBuffer.byteLength > MAX_BYTES) {
      res.status(413).json({error: 'File exceeds the 25 MB download limit.'});
      return;
    }
    const contentType = upstream.headers.get('content-type') || 'application/octet-stream';
    const disposition = upstream.headers.get('content-disposition');
    res.setHeader('Content-Type', contentType);
    if (disposition) {
      res.setHeader('Content-Disposition', disposition);
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(Buffer.from(arrayBuffer));
  } catch {
    clearTimeout(timer);
    res.status(502).json({error: 'Unable to download file from LMS.'});
  }
});

// 7. Authenticated draft file upload proxy to Moodle webservice/upload.php
const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {fileSize: 25 * 1024 * 1024, files: 10},
});

function sanitizeFilename(raw: string): string {
  const base = raw.replace(/[\\/]+/g, '_').replace(/\.\./g, '_').replace(/[\x00-\x1f\x7f]/g, '').trim();
  return (base || 'submission_file').slice(0, 180);
}

app.post('/api/moodle/upload', (req, res) => {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({error: 'Authentication required.'});
    return;
  }

  uploadMiddleware.array('files', 10)(req, res, async (err) => {
    if (err) {
      const code = (err as {code?: string}).code;
      res.status(code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({
        error:
          code === 'LIMIT_FILE_SIZE'
            ? 'One or more files exceed the 25 MB upload limit.'
            : 'Invalid file upload request.',
      });
      return;
    }

    const files = (req.files as Express.Multer.File[] | undefined) || [];
    if (files.length === 0) {
      res.status(400).json({error: 'Please select at least one file to upload.'});
      return;
    }

    const rawItemId = typeof req.body?.itemid === 'string' ? req.body.itemid.trim() : '0';
    const itemId = /^\d{1,12}$/.test(rawItemId) ? rawItemId : '0';

    const form = new FormData();
    form.append('token', token);
    form.append('filearea', 'draft');
    form.append('itemid', itemId);
    files.forEach((f, idx) => {
      const safeName = sanitizeFilename(f.originalname || `file_${idx + 1}`);
      const uint8 = new Uint8Array(f.buffer);
      const blob = new Blob([uint8], {type: f.mimetype || 'application/octet-stream'});
      form.append(`file_${idx}`, blob, safeName);
    });

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30000);
    try {
      const upstream = await fetch(`${MOODLE_BASE}/webservice/upload.php`, {
        method: 'POST',
        body: form,
        signal: controller.signal,
      });
      clearTimeout(timer);
      const json = await upstream.json();
      if (!upstream.ok) {
        res.status(upstream.status).json({error: 'Upload failed on LMS.'});
        return;
      }
      if (json && typeof json === 'object' && 'error' in json) {
        res.status(400).json({error: String((json as {error?: string}).error || 'Upload rejected by LMS.')});
        return;
      }
      const list = Array.isArray(json) ? (json as Array<Record<string, unknown>>) : [];
      const draftItemId = Number(list[0]?.itemid || itemId || 0);
      res.json({
        itemid: draftItemId,
        files: list.map((entry) => ({
          filename: String(entry.filename || ''),
          filepath: String(entry.filepath || '/'),
          itemid: Number(entry.itemid || draftItemId),
        })),
      });
    } catch {
      clearTimeout(timer);
      res.status(502).json({error: 'Unable to upload files to LMS right now.'});
    }
  });
});

async function startServer() {
  if (!IS_PROD) {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get(/.*/, (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`LMS Technology shell running on http://0.0.0.0:${PORT}`);
  });
}

if (!process.env.VERCEL) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}

export default app;
