import type {Assignment, CourseModule, QuizItem} from '../types/lms';

const STORAGE_PREFIX = 'lms_study_progress_v1:';
const NOTE_MODNAMES = new Set<CourseModule['modname']>(['resource', 'page', 'url', 'folder']);

type StudyProgressStore = Record<string, number[]>; // courseId string -> checked cmid[]

function storageKey(username: string): string {
  return `${STORAGE_PREFIX}${username.trim().toLowerCase()}`;
}

function readStore(username: string): StudyProgressStore {
  if (!username) return {};
  try {
    const raw = window.localStorage.getItem(storageKey(username));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as StudyProgressStore;
  } catch {
    return {};
  }
}

function writeStore(username: string, store: StudyProgressStore): void {
  if (!username) return;
  try {
    window.localStorage.setItem(storageKey(username), JSON.stringify(store));
  } catch {
    // Ignore storage quota or privacy errors
  }
}

export function loadCourseStudyChecks(username: string, courseId: number): Set<number> {
  if (!username || !courseId) return new Set();
  const store = readStore(username);
  const list = store[String(courseId)];
  return new Set(Array.isArray(list) ? list.filter((n) => typeof n === 'number') : []);
}

export function setCourseStudyCheck(
  username: string,
  courseId: number,
  moduleId: number,
  checked: boolean,
): Set<number> {
  const store = readStore(username);
  const key = String(courseId);
  const set = new Set<number>(Array.isArray(store[key]) ? store[key] : []);
  if (checked) {
    set.add(moduleId);
  } else {
    set.delete(moduleId);
  }
  if (set.size > 0) {
    store[key] = Array.from(set);
  } else {
    delete store[key];
  }
  writeStore(username, store);
  return set;
}

export function clearCourseStudyChecks(username: string, courseId: number): void {
  if (!username) return;
  const store = readStore(username);
  delete store[String(courseId)];
  writeStore(username, store);
}

export function isTrackableStudyModule(mod: CourseModule): boolean {
  return mod.modname !== 'label';
}

export function isLectureNoteModule(mod: CourseModule): boolean {
  return NOTE_MODNAMES.has(mod.modname);
}

export interface ModuleCompletionInfo {
  trackable: boolean;
  done: boolean;
  source: 'moodle' | 'submitted' | 'attempted' | 'local' | 'none';
  moodleTracked: boolean;
  moodleDone: boolean;
  localChecked: boolean;
}

export function getModuleCompletionInfo(
  mod: CourseModule,
  courseId: number,
  localChecks: Set<number>,
  assignments: Assignment[],
  quizzes: QuizItem[],
  finishedQuizIds?: Set<number>,
): ModuleCompletionInfo {
  const trackable = isTrackableStudyModule(mod);
  const moodleTracked = Boolean(mod.tracking);
  const localChecked = localChecks.has(mod.id);

  if (mod.completed) {
    return {
      trackable,
      done: true,
      source: 'moodle',
      moodleTracked,
      moodleDone: true,
      localChecked,
    };
  }

  if (mod.modname === 'assign') {
    const matched = assignments.find(
      (a) =>
        (mod.cmid && a.cmid === mod.cmid) ||
        (a.courseId === courseId &&
          ((mod.url && a.url === mod.url) || a.title.toLowerCase() === mod.name.toLowerCase())),
    );
    const isSubmittedForGrading =
      matched &&
      (matched.submissionState === 'submitted' ||
        (matched.status === 'submitted' &&
          matched.submissionState !== 'draft' &&
          matched.submissionState !== 'new' &&
          matched.submissionState !== 'nosubmission'));
    if (isSubmittedForGrading) {
      return {
        trackable,
        done: true,
        source: 'submitted',
        moodleTracked,
        moodleDone: true,
        localChecked,
      };
    }
  }

  if (mod.modname === 'quiz') {
    const matched = quizzes.find(
      (q) =>
        (mod.cmid && q.cmid === mod.cmid) ||
        (q.courseId === courseId &&
          ((mod.url && q.url === mod.url) || q.title.toLowerCase() === mod.name.toLowerCase())),
    );
    const hasFinishedAttempt =
      (mod.instance !== undefined && finishedQuizIds?.has(mod.instance)) ||
      (matched &&
        (Boolean(matched.bestGrade) ||
          matched.status === 'attempted' ||
          finishedQuizIds?.has(matched.id)));
    if (hasFinishedAttempt) {
      return {
        trackable,
        done: true,
        source: 'attempted',
        moodleTracked,
        moodleDone: true,
        localChecked,
      };
    }
  }

  if (localChecked) {
    return {
      trackable,
      done: true,
      source: 'local',
      moodleTracked,
      moodleDone: false,
      localChecked: true,
    };
  }

  return {
    trackable,
    done: false,
    source: 'none',
    moodleTracked,
    moodleDone: false,
    localChecked: false,
  };
}

export interface HybridCourseProgress {
  total: number;
  done: number;
  pct: number;
  moodleTotal: number;
  moodleDone: number;
  notesTotal: number;
  notesDone: number;
  localCount: number;
}

export function computeHybridCourseProgress(
  modules: CourseModule[],
  courseId: number,
  localChecks: Set<number>,
  assignments: Assignment[],
  quizzes: QuizItem[],
  finishedQuizIds?: Set<number>,
): HybridCourseProgress {
  let total = 0;
  let done = 0;
  let moodleTotal = 0;
  let moodleDone = 0;
  let notesTotal = 0;
  let notesDone = 0;
  let localCount = 0;

  for (const mod of modules) {
    if (!isTrackableStudyModule(mod)) continue;
    const info = getModuleCompletionInfo(
      mod,
      courseId,
      localChecks,
      assignments,
      quizzes,
      finishedQuizIds,
    );
    total += 1;
    if (info.done) done += 1;
    if (info.moodleTracked) {
      moodleTotal += 1;
      if (info.moodleDone) moodleDone += 1;
    }
    if (info.localChecked) localCount += 1;
    if (isLectureNoteModule(mod)) {
      notesTotal += 1;
      if (info.done) notesDone += 1;
    }
  }

  return {
    total,
    done,
    pct: total > 0 ? Math.round((done / total) * 100) : 0,
    moodleTotal,
    moodleDone,
    notesTotal,
    notesDone,
    localCount,
  };
}
