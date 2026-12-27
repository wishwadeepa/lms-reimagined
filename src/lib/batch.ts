import type {Course} from '../types/lms';

const ACADEMIC_PAIR_RE = /\b(\d{2})\/(\d{2})\b/g;
const SEMESTER_YEAR_RE = /\b(20\d{2}\s*S[12])\b/i;
const YEAR_RE = /\b(20\d{2})\b/;

function isConsecutiveYearPair(a: string, b: string): boolean {
  const n1 = Number(a);
  const n2 = Number(b);
  return n1 >= 15 && n1 <= 40 && n2 === n1 + 1;
}

export function extractAcademicYearPair(course: Course): string | null {
  const haystacks = [course.fullname, course.code, course.categoryName, course.semester];
  for (const text of haystacks) {
    if (!text) continue;
    ACADEMIC_PAIR_RE.lastIndex = 0;
    let match: RegExpExecArray | null = ACADEMIC_PAIR_RE.exec(text);
    while (match) {
      if (isConsecutiveYearPair(match[1], match[2])) {
        return `${match[1]}/${match[2]}`;
      }
      match = ACADEMIC_PAIR_RE.exec(text);
    }
  }
  return null;
}

export function extractCoursePeriod(course: Course): string {
  const pair = extractAcademicYearPair(course);
  if (pair) return pair;

  const combined = `${course.fullname} ${course.code} ${course.semester || ''}`;
  const semMatch = combined.match(SEMESTER_YEAR_RE);
  if (semMatch) return semMatch[1].replace(/\s+/g, ' ').toUpperCase();

  const yearMatch = combined.match(YEAR_RE);
  if (yearMatch) return yearMatch[1];

  return 'Other';
}

export function extractCoursePrefix(course: Course): string {
  const codeMatch = course.code.match(/^([A-Z]{2,4})\s*\d/i);
  if (codeMatch) return codeMatch[1].toUpperCase();
  const nameMatch = course.fullname.match(/\b([A-Z]{2,4})\s*\d{3,4}\b/i);
  if (nameMatch) return nameMatch[1].toUpperCase();
  return 'General';
}

export interface CourseSemesterInfo {
  key: string;
  label: string;
  shortLabel: string;
  sortOrder: number;
}

/**
 * Dynamically detects a course's year & semester from standard 4-digit module codes
 * (e.g. EN 2101 -> Year 2 · Sem 1, IA 2205 -> Year 2 · Sem 2) or explicit S1/S2 labels.
 */
export function extractCourseSemester(course: Course): CourseSemesterInfo {
  const combined = `${course.code} ${course.fullname} ${course.categoryName || ''} ${course.semester || ''}`;
  const modMatch = combined.match(/\b[A-Z]{2,4}\s*([1-4])([12])\d{2}\b/i);
  if (modMatch) {
    const year = Number(modMatch[1]);
    const sem = Number(modMatch[2]);
    return {
      key: `Y${year}S${sem}`,
      label: `Year ${year} · Sem ${sem}`,
      shortLabel: `Y${year} S${sem}`,
      sortOrder: year * 10 + sem,
    };
  }

  const explicit = combined.match(/\b(?:semester|sem)\s*(1|2|II|I)\b|\b20\d{2}\s*S([12])\b|\(\s*S([12])\s*\)/i);
  if (explicit) {
    const raw = (explicit[1] || explicit[2] || explicit[3] || '').toUpperCase();
    const sem = raw === '2' || raw === 'II' ? 2 : 1;
    return {
      key: `S${sem}`,
      label: `Semester ${sem}`,
      shortLabel: `Sem ${sem}`,
      sortOrder: 80 + sem,
    };
  }

  return {
    key: 'other',
    label: 'General / Other',
    shortLabel: '',
    sortOrder: 99,
  };
}

export interface CourseYearInfo {
  key: string;
  label: string;
  shortLabel: string;
  sortOrder: number;
}

/**
 * Detects a course's academic year (Year 1..4) from module codes (e.g. EN 2101 -> Year 2)
 * or explicit "Year N" / "Level N" labels.
 */
export function extractCourseYear(course: Course): CourseYearInfo {
  const combined = `${course.code} ${course.fullname} ${course.categoryName || ''} ${course.semester || ''}`;
  const modMatch = combined.match(/\b[A-Z]{2,4}\s*([1-4])[12]\d{2}\b/i);
  if (modMatch) {
    const year = Number(modMatch[1]);
    return {
      key: `Y${year}`,
      label: `Year ${year}`,
      shortLabel: `Y${year}`,
      sortOrder: year,
    };
  }

  const explicit = combined.match(/\b(?:year|level|yr)\s*([1-4])\b/i);
  if (explicit) {
    const year = Number(explicit[1]);
    return {
      key: `Y${year}`,
      label: `Year ${year}`,
      shortLabel: `Y${year}`,
      sortOrder: year,
    };
  }

  return {
    key: 'other',
    label: 'General / Other',
    shortLabel: '',
    sortOrder: -1,
  };
}

/**
 * Dynamically detects a student's primary academic batch/year from their enrolled courses.
 * Prefers the most frequent consecutive academic-year pair (e.g. 22/23, 21/22, 23/24);
 * falls back to the most frequent semester/year label when no pair exists.
 */
export function detectPrimaryBatch(courses: Course[]): string | null {
  const enrolled = courses.filter((c) => c.enrolled);
  if (enrolled.length === 0) return null;

  const pairCounts = new Map<string, number>();
  const otherCounts = new Map<string, number>();

  for (const c of enrolled) {
    const pair = extractAcademicYearPair(c);
    if (pair) {
      pairCounts.set(pair, (pairCounts.get(pair) || 0) + 1);
    } else {
      const period = extractCoursePeriod(c);
      if (period !== 'Other') {
        otherCounts.set(period, (otherCounts.get(period) || 0) + 1);
      }
    }
  }

  const pickWinner = (counts: Map<string, number>): string | null => {
    let best: string | null = null;
    let bestCount = 0;
    for (const [label, count] of counts.entries()) {
      if (count > bestCount || (count === bestCount && best !== null && label > best)) {
        best = label;
        bestCount = count;
      }
    }
    return best;
  };

  return pickWinner(pairCounts) || pickWinner(otherCounts);
}

export interface BatchPreference {
  myBatchOnly: boolean;
  batchOverride: string | null;
}

const STORAGE_PREFIX = 'uoc_lms_batch_pref:';

export function loadBatchPreference(username: string): BatchPreference {
  if (!username) return {myBatchOnly: true, batchOverride: null};
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${username.toLowerCase()}`);
    if (!raw) return {myBatchOnly: true, batchOverride: null};
    const parsed = JSON.parse(raw) as Partial<BatchPreference>;
    return {
      myBatchOnly: typeof parsed.myBatchOnly === 'boolean' ? parsed.myBatchOnly : true,
      batchOverride:
        typeof parsed.batchOverride === 'string' && parsed.batchOverride.trim()
          ? parsed.batchOverride.trim()
          : null,
    };
  } catch {
    return {myBatchOnly: true, batchOverride: null};
  }
}

export function saveBatchPreference(username: string, pref: BatchPreference): void {
  if (!username) return;
  try {
    window.localStorage.setItem(
      `${STORAGE_PREFIX}${username.toLowerCase()}`,
      JSON.stringify(pref),
    );
  } catch {
    // Ignore storage quota or privacy mode errors
  }
}

export function formatCourseDateRange(
  startDateSec?: number,
  endDateSec?: number,
): string | undefined {
  const fmt = (sec: number) =>
    new Date(sec * 1000).toLocaleDateString('en-LK', {
      timeZone: 'Asia/Colombo',
      month: 'short',
      year: 'numeric',
    });

  const hasStart = Boolean(startDateSec && startDateSec > 0);
  const hasEnd = Boolean(endDateSec && endDateSec > 0);
  if (hasStart && hasEnd) {
    return `${fmt(startDateSec!)} – ${fmt(endDateSec!)}`;
  }
  if (hasStart) {
    return `Starts ${fmt(startDateSec!)}`;
  }
  if (hasEnd) {
    return `Ends ${fmt(endDateSec!)}`;
  }
  return undefined;
}

export function isCourseInCurrentWindow(course: Course, nowSec = Math.floor(Date.now() / 1000)): boolean {
  if (course.isActiveNow !== undefined) return course.isActiveNow;
  const start = course.startDateSec || 0;
  const end = course.endDateSec || 0;
  if (start > 0 && end > 0) {
    return start <= nowSec && end >= nowSec;
  }
  if (start > 0 && !end) {
    // Moodle often leaves enddate empty on active semester courses; treat courses started within ~7 months as active
    const sevenMonthsSec = 210 * 86400;
    return start <= nowSec && nowSec - start <= sevenMonthsSec;
  }
  return false;
}

/**
 * Determines the most likely current semester key (e.g. Y3S2) from the given courses,
 * prioritizing real Moodle start/end dates first, then the highest Year/Semester code.
 */
export function detectCurrentSemesterKey(courses: Course[]): string | null {
  if (courses.length === 0) return null;
  const nowSec = Math.floor(Date.now() / 1000);

  const buckets = new Map<
    string,
    {key: string; sortOrder: number; activeCount: number; maxStart: number; maxAccess: number; count: number}
  >();

  for (const c of courses) {
    const sem = extractCourseSemester(c);
    if (sem.key === 'other') continue;
    const isActive = isCourseInCurrentWindow(c, nowSec) ? 1 : 0;
    const rawStart = c.startDateSec || 0;
    const start = rawStart > 0 && rawStart <= nowSec ? rawStart : 0;
    const access = c.lastAccessSec || 0;
    const existing = buckets.get(sem.key);
    if (existing) {
      existing.activeCount += isActive;
      existing.maxStart = Math.max(existing.maxStart, start);
      existing.maxAccess = Math.max(existing.maxAccess, access);
      existing.count += 1;
    } else {
      buckets.set(sem.key, {
        key: sem.key,
        sortOrder: sem.sortOrder,
        activeCount: isActive,
        maxStart: start,
        maxAccess: access,
        count: 1,
      });
    }
  }

  const list = Array.from(buckets.values());
  if (list.length === 0) return null;

  list.sort((a, b) => {
    // 1. Active date-window courses (started and not ended yet) beat inactive/future ones
    if (b.activeCount !== a.activeCount) {
      return b.activeCount - a.activeCount;
    }
    // 2. If one started substantially more recently (> 45 days newer, not in future), trust the Moodle date
    const startDiffDays = (b.maxStart - a.maxStart) / 86400;
    if (a.maxStart > 0 && b.maxStart > 0 && Math.abs(startDiffDays) > 45) {
      return b.maxStart - a.maxStart;
    }
    // 3. Higher Year & Semester (e.g. Y3S2 = 32 > Y3S1 = 31)
    if (b.sortOrder !== a.sortOrder) {
      return b.sortOrder - a.sortOrder;
    }
    // 4. More recently started or accessed
    if (b.maxStart !== a.maxStart) return b.maxStart - a.maxStart;
    return b.maxAccess - a.maxAccess;
  });

  return list[0].key;
}

/**
 * Sorts courses so the current semester always appears first (e.g. Year 3 · Sem 2 before Year 3 · Sem 1),
 * combining real Moodle start/end dates, academic year/semester code order, and recent access.
 */
export function sortCoursesCurrentFirst(courses: Course[]): Course[] {
  const nowSec = Math.floor(Date.now() / 1000);
  const currentSemKey = detectCurrentSemesterKey(courses);

  return [...courses].sort((a, b) => {
    const semA = extractCourseSemester(a);
    const semB = extractCourseSemester(b);

    // 1. Detected current semester ALWAYS floats to the very top
    const aIsCurr = currentSemKey !== null && semA.key === currentSemKey ? 1 : 0;
    const bIsCurr = currentSemKey !== null && semB.key === currentSemKey ? 1 : 0;
    if (aIsCurr !== bIsCurr) return bIsCurr - aIsCurr;

    // 2. Courses currently within their Moodle start/end date window
    const aWin = isCourseInCurrentWindow(a, nowSec) ? 1 : 0;
    const bWin = isCourseInCurrentWindow(b, nowSec) ? 1 : 0;
    if (aWin !== bWin) return bWin - aWin;

    // 3. Higher Year/Semester (e.g. Y3S2=32 before Y3S1=31 before Y2S2=22); 'other' goes after coded semesters
    const orderA = semA.key === 'other' ? -1 : semA.sortOrder;
    const orderB = semB.key === 'other' ? -1 : semB.sortOrder;
    if (orderA !== orderB) return orderB - orderA;

    // 4. Newer real Moodle start date
    const startA = a.startDateSec || 0;
    const startB = b.startDateSec || 0;
    if (startA !== startB) return startB - startA;

    // 5. Most recently accessed
    const accA = a.lastAccessSec || 0;
    const accB = b.lastAccessSec || 0;
    if (accA !== accB) return accB - accA;

    return a.fullname.localeCompare(b.fullname);
  });
}

