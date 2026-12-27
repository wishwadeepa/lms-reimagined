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
