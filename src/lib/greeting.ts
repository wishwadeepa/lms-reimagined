const STORAGE_PREFIX = 'lms_greeting_name_v1:';

const TITLE_TOKENS = new Set(['mr', 'mrs', 'ms', 'miss', 'dr', 'prof', 'rev', 'eng', 'ven']);

function isInitialOrTitle(token: string): boolean {
  const cleaned = token.replace(/[.,]/g, '').trim();
  if (!cleaned) return true;
  if (TITLE_TOKENS.has(cleaned.toLowerCase())) return true;
  // Single letter ("A", "A.")
  if (/^[A-Za-z]$/.test(cleaned)) return true;
  // Dotted initials like "K.A.S." or "A.B.C"
  if (/^([A-Za-z]\.){1,}[A-Za-z]?$/.test(token.trim())) return true;
  // Very short all-caps initial cluster like "KAS" or "AB" when followed by a real name
  if (/^[A-Z]{2,4}$/.test(cleaned)) return true;
  return false;
}

/**
 * Picks the first full non-initial name from a Moodle fullname.
 * Examples:
 * - "K.A.S. Wishwadeepa" -> "Wishwadeepa"
 * - "A B C Perera" -> "Perera"
 * - "K.A.S. Wishwadeepa Silva" -> "Wishwadeepa"
 * - "Kasun Perera" -> "Kasun"
 */
export function extractSmartGreetingName(fullname: string): string {
  const trimmed = (fullname || '').trim();
  if (!trimmed) return 'Student';

  const parts = trimmed.split(/\s+/).filter(Boolean);
  for (const part of parts) {
    if (!isInitialOrTitle(part)) {
      return part.replace(/^[,.\s]+|[,.\s]+$/g, '');
    }
  }

  // Fallback if every token looked like an initial
  return parts[parts.length - 1] || 'Student';
}

export function resolveGreetingName(fullname: string, customName?: string | null): string {
  const override = (customName || '').trim();
  if (override) return override;
  return extractSmartGreetingName(fullname);
}

export function loadGreetingName(username: string): string {
  const key = username.trim().toLowerCase();
  if (!key) return '';
  try {
    return (window.localStorage.getItem(`${STORAGE_PREFIX}${key}`) || '').trim();
  } catch {
    return '';
  }
}

export function saveGreetingName(username: string, value: string): void {
  const key = username.trim().toLowerCase();
  if (!key) return;
  try {
    const trimmed = value.trim();
    if (trimmed) {
      window.localStorage.setItem(`${STORAGE_PREFIX}${key}`, trimmed);
    } else {
      window.localStorage.removeItem(`${STORAGE_PREFIX}${key}`);
    }
  } catch {
    // Ignore storage access errors in restricted browsers
  }
}
