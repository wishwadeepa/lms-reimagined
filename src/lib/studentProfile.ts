import {loadGreetingName, resolveGreetingName} from './greeting';

export const DEGREE_STREAMS = ['ICT', 'BST', 'ET', 'IAT', 'Other'] as const;

export interface StudentProfile {
  firstName: string;
  lastName: string;
  displayName: string;
  birthday: string; // YYYY-MM-DD
  batchYear: string; // e.g., "22/23" or "2022"
  degreeStream: string; // e.g., "ICT", "BST", "ET", "IAT", "Other", or ""
  registrationNumber: string; // e.g., "2022/ICT/001"
}

export const EMPTY_STUDENT_PROFILE: StudentProfile = {
  firstName: '',
  lastName: '',
  displayName: '',
  birthday: '',
  batchYear: '',
  degreeStream: '',
  registrationNumber: '',
};

const STORAGE_PREFIX = 'lms_student_profile_v1:';

function storageKeyFor(username: string): string {
  return `${STORAGE_PREFIX}${username.trim().toLowerCase()}`;
}

function cleanText(value: unknown, maxLen: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLen) : '';
}

function cleanBirthday(value: unknown): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : '';
}

export function loadStudentProfile(username: string): StudentProfile {
  if (!username) return {...EMPTY_STUDENT_PROFILE};
  try {
    const raw = window.localStorage.getItem(storageKeyFor(username));
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StudentProfile>;
      const legacyDisplay = loadGreetingName(username);
      return {
        firstName: cleanText(parsed.firstName, 40),
        lastName: cleanText(parsed.lastName, 40),
        displayName: cleanText(parsed.displayName, 40) || legacyDisplay,
        birthday: cleanBirthday(parsed.birthday),
        batchYear: cleanText(parsed.batchYear, 20),
        degreeStream: cleanText(parsed.degreeStream, 20),
        registrationNumber: cleanText(parsed.registrationNumber, 32),
      };
    }
  } catch {
    // Ignore storage access or JSON parse errors
  }

  // Migrate legacy greeting name if present
  const legacyDisplay = loadGreetingName(username);
  return {
    ...EMPTY_STUDENT_PROFILE,
    displayName: legacyDisplay,
  };
}

export function saveStudentProfile(username: string, profile: StudentProfile): StudentProfile {
  const sanitized: StudentProfile = {
    firstName: cleanText(profile.firstName, 40),
    lastName: cleanText(profile.lastName, 40),
    displayName: cleanText(profile.displayName, 40),
    birthday: cleanBirthday(profile.birthday),
    batchYear: cleanText(profile.batchYear, 20),
    degreeStream: cleanText(profile.degreeStream, 20),
    registrationNumber: cleanText(profile.registrationNumber, 32),
  };

  if (!username) return sanitized;
  try {
    window.localStorage.setItem(storageKeyFor(username), JSON.stringify(sanitized));
  } catch {
    // Ignore storage quota or privacy mode errors
  }
  return sanitized;
}

export function hasCustomStudentProfile(profile?: StudentProfile | null): boolean {
  if (!profile) return false;
  return Boolean(
    profile.firstName ||
      profile.lastName ||
      profile.displayName ||
      profile.birthday ||
      profile.batchYear ||
      profile.degreeStream ||
      profile.registrationNumber,
  );
}

/**
 * Returns true if the student's saved birthday (YYYY-MM-DD) falls on today's month and day.
 */
export function isBirthdayToday(birthdayIso?: string | null, now = new Date()): boolean {
  if (!birthdayIso || !/^\d{4}-\d{2}-\d{2}$/.test(birthdayIso)) return false;
  const [, monthStr, dayStr] = birthdayIso.split('-');
  const month = Number(monthStr);
  const day = Number(dayStr);
  if (!Number.isInteger(month) || !Number.isInteger(day)) return false;
  return now.getMonth() + 1 === month && now.getDate() === day;
}

export function formatBirthdayDisplay(birthdayIso?: string | null): string | null {
  if (!birthdayIso || !/^\d{4}-\d{2}-\d{2}$/.test(birthdayIso)) return null;
  const [yearStr, monthStr, dayStr] = birthdayIso.split('-');
  const date = new Date(Number(yearStr), Number(monthStr) - 1, Number(dayStr));
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString('en-US', {month: 'long', day: 'numeric'});
}

/**
 * Resolves the greeting name preferring Display name, then First name, then legacy greetingName,
 * falling back to smart initial-skipping detection from the official Moodle fullname.
 */
export function resolveStudentGreetingName(
  moodleFullname: string,
  profile?: StudentProfile | null,
  legacyGreetingName?: string,
): string {
  const preferred =
    profile?.displayName?.trim() ||
    profile?.firstName?.trim() ||
    legacyGreetingName?.trim() ||
    '';
  return resolveGreetingName(moodleFullname, preferred);
}

/**
 * Tries to infer a degree stream (ICT, BST, ET, IAT) from a registration number like "2022/ICT/001".
 */
export function inferStreamFromRegNo(regNo?: string | null): string | null {
  if (!regNo) return null;
  const upper = regNo.toUpperCase();
  const match = upper.match(/\b(ICT|BST|ET|IAT)\b/);
  return match ? match[1] : null;
}
