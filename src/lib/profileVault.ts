import {loadStudentProfile, type StudentProfile, EMPTY_STUDENT_PROFILE} from './studentProfile';
import {resolveGreetingName} from './greeting';

export type VaultStatus = 'locked' | 'unlocked' | 'key_mismatch';

export interface VaultGreetingSection {
  displayName: string;
}

export interface VaultIdentitySection {
  firstName: string;
  lastName: string;
}

export interface VaultBirthdaySection {
  birthday: string; // YYYY-MM-DD
}

export interface VaultAcademicSection {
  batchYear: string;
  degreeStream: string;
  registrationNumber: string;
}

export interface VaultSectionMap {
  greeting: VaultGreetingSection;
  identity: VaultIdentitySection;
  birthday: VaultBirthdaySection;
  academic: VaultAcademicSection;
}

export type VaultSectionName = keyof VaultSectionMap;

interface EncryptedBlob {
  iv: string; // base64 12-byte random IV
  ct: string; // base64 AES-GCM ciphertext
}

interface VaultEnvelope {
  v: 1;
  salt: string; // base64 16-byte random salt
  iterations: number;
  verifier: EncryptedBlob;
  sections: Partial<Record<VaultSectionName, EncryptedBlob>>;
}

const VAULT_PREFIX = 'lms_profile_vault_v1:';
const LEGACY_PROFILE_PREFIX = 'lms_student_profile_v1:';
const LEGACY_GREETING_PREFIX = 'lms_greeting_name_v1:';
const PBKDF2_ITERATIONS = 210_000;
const VERIFIER_PLAINTEXT = 'uoc-lms-vault-v1-ok';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

// Strictly in-memory session state. Never persisted to storage or React state.
let activeUsername: string | null = null;
let activeKey: CryptoKey | null = null; // non-extractable handle
let activeStatus: VaultStatus = 'locked';

function vaultKeyFor(username: string): string {
  return `${VAULT_PREFIX}${username.trim().toLowerCase()}`;
}

function legacyProfileKeyFor(username: string): string {
  return `${LEGACY_PROFILE_PREFIX}${username.trim().toLowerCase()}`;
}

function legacyGreetingKeyFor(username: string): string {
  return `${LEGACY_GREETING_PREFIX}${username.trim().toLowerCase()}`;
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window.btoa(binary);
}

function fromBase64(b64: string): Uint8Array<ArrayBuffer> {
  const binary = window.atob(b64);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function getSubtle(): SubtleCrypto | null {
  if (typeof window === 'undefined' || !window.crypto?.subtle) return null;
  return window.crypto.subtle;
}

async function deriveNonExtractableKey(
  secret: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number,
): Promise<CryptoKey> {
  const subtle = getSubtle();
  if (!subtle) {
    throw new Error('Web Crypto API is unavailable in this browser.');
  }
  const baseKey = await subtle.importKey('raw', encoder.encode(secret), 'PBKDF2', false, [
    'deriveKey',
  ]);
  return subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    {name: 'AES-GCM', length: 256},
    false, // non-extractable: JS cannot read or export raw key bytes
    ['encrypt', 'decrypt'],
  );
}

async function encryptPayload(
  key: CryptoKey,
  username: string,
  scope: string,
  value: unknown,
): Promise<EncryptedBlob> {
  const subtle = getSubtle();
  if (!subtle) throw new Error('Web Crypto API is unavailable.');
  const iv = new Uint8Array(new ArrayBuffer(12));
  window.crypto.getRandomValues(iv);
  const aad = encoder.encode(`${username.trim().toLowerCase()}:${scope}`);
  const plaintext = encoder.encode(JSON.stringify(value));
  const ciphertext = await subtle.encrypt({name: 'AES-GCM', iv, additionalData: aad}, key, plaintext);
  return {
    iv: toBase64(iv),
    ct: toBase64(new Uint8Array(ciphertext)),
  };
}

async function decryptPayload<T>(
  key: CryptoKey,
  username: string,
  scope: string,
  blob: EncryptedBlob,
): Promise<T> {
  const subtle = getSubtle();
  if (!subtle) throw new Error('Web Crypto API is unavailable.');
  const iv = fromBase64(blob.iv);
  const ct = fromBase64(blob.ct);
  const aad = encoder.encode(`${username.trim().toLowerCase()}:${scope}`);
  const decrypted = await subtle.decrypt({name: 'AES-GCM', iv, additionalData: aad}, key, ct);
  return JSON.parse(decoder.decode(decrypted)) as T;
}

function readEnvelope(username: string): VaultEnvelope | null {
  try {
    const raw = window.localStorage.getItem(vaultKeyFor(username));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<VaultEnvelope>;
    if (
      parsed?.v === 1 &&
      typeof parsed.salt === 'string' &&
      typeof parsed.iterations === 'number' &&
      parsed.verifier?.iv &&
      parsed.verifier?.ct &&
      parsed.sections &&
      typeof parsed.sections === 'object'
    ) {
      return parsed as VaultEnvelope;
    }
    return null;
  } catch {
    return null;
  }
}

function writeEnvelope(username: string, envelope: VaultEnvelope): void {
  try {
    window.localStorage.setItem(vaultKeyFor(username), JSON.stringify(envelope));
  } catch {
    // Ignore storage quota or privacy mode errors
  }
}

function clearLegacyPlaintext(username: string): void {
  try {
    window.localStorage.removeItem(legacyProfileKeyFor(username));
    window.localStorage.removeItem(legacyGreetingKeyFor(username));
  } catch {
    // Ignore storage access errors
  }
}

function hasLegacyPlaintext(username: string): boolean {
  try {
    return Boolean(
      window.localStorage.getItem(legacyProfileKeyFor(username)) ||
        window.localStorage.getItem(legacyGreetingKeyFor(username)),
    );
  } catch {
    return false;
  }
}

function isVaultSessionOpen(): boolean {
  return activeStatus === 'unlocked' && activeKey !== null && activeUsername !== null;
}

export function getVaultStatus(): VaultStatus {
  return activeStatus;
}

export function hasVaultSections(): boolean {
  if (!activeUsername) return false;
  const env = readEnvelope(activeUsername);
  if (!env) return false;
  return Object.keys(env.sections).length > 0;
}

/**
 * Unlocks (or initializes) the encrypted per-account vault using the sign-in secret.
 * The secret is only used momentarily to derive a non-extractable AES-GCM CryptoKey in memory
 * and is never stored anywhere.
 */
export async function unlockProfileVault(username: string, secret: string): Promise<VaultStatus> {
  const normalizedUser = username.trim().toLowerCase();
  if (!normalizedUser || !secret || !getSubtle()) {
    lockProfileVault();
    return 'locked';
  }

  const existing = readEnvelope(normalizedUser);
  if (existing) {
    try {
      const salt = fromBase64(existing.salt);
      const candidateKey = await deriveNonExtractableKey(secret, salt, existing.iterations);
      const check = await decryptPayload<string>(
        candidateKey,
        normalizedUser,
        'verifier',
        existing.verifier,
      );
      if (check !== VERIFIER_PLAINTEXT) {
        activeUsername = normalizedUser;
        activeKey = null;
        activeStatus = 'key_mismatch';
        return activeStatus;
      }

      activeUsername = normalizedUser;
      activeKey = candidateKey;
      activeStatus = 'unlocked';

      // Migrate any leftover legacy plaintext entries into encrypted blobs and delete them
      if (hasLegacyPlaintext(normalizedUser)) {
        const legacy = loadStudentProfile(normalizedUser);
        await writeVaultProfile(legacy);
        clearLegacyPlaintext(normalizedUser);
      }

      return activeStatus;
    } catch {
      activeUsername = normalizedUser;
      activeKey = null;
      activeStatus = 'key_mismatch';
      return activeStatus;
    }
  }

  // First-time vault creation for this account
  try {
    const salt = new Uint8Array(new ArrayBuffer(16));
    window.crypto.getRandomValues(salt);
    const key = await deriveNonExtractableKey(secret, salt, PBKDF2_ITERATIONS);
    const verifier = await encryptPayload(key, normalizedUser, 'verifier', VERIFIER_PLAINTEXT);
    const envelope: VaultEnvelope = {
      v: 1,
      salt: toBase64(salt),
      iterations: PBKDF2_ITERATIONS,
      verifier,
      sections: {},
    };
    writeEnvelope(normalizedUser, envelope);

    activeUsername = normalizedUser;
    activeKey = key;
    activeStatus = 'unlocked';

    // Immediately migrate existing plaintext profile into encrypted storage and wipe plaintext
    if (hasLegacyPlaintext(normalizedUser)) {
      const legacy = loadStudentProfile(normalizedUser);
      await writeVaultProfile(legacy);
      clearLegacyPlaintext(normalizedUser);
    }

    return activeStatus;
  } catch {
    lockProfileVault();
    return 'locked';
  }
}

/**
 * Destroys the in-memory CryptoKey handle immediately on sign-out or session reset.
 */
export function lockProfileVault(): void {
  activeUsername = null;
  activeKey = null;
  activeStatus = 'locked';
}

/**
 * Deletes the stored encrypted vault for the given user (used when resetting after a password change).
 */
export function clearStoredProfileVault(username: string): void {
  if (!username) return;
  try {
    window.localStorage.removeItem(vaultKeyFor(username));
  } catch {
    // Ignore storage access errors
  }
  clearLegacyPlaintext(username);
  if (activeUsername === username.trim().toLowerCase()) {
    lockProfileVault();
  }
}

/**
 * Session-gated, just-in-time decryption for a single section.
 * Never caches plaintext in memory — callers receive a fresh copy and discard it after use.
 */
export async function withVaultSection<K extends VaultSectionName, R>(
  section: K,
  consumer: (data: VaultSectionMap[K] | null) => R | Promise<R>,
): Promise<R> {
  if (!isVaultSessionOpen() || !activeKey || !activeUsername) {
    return consumer(null);
  }
  const env = readEnvelope(activeUsername);
  const blob = env?.sections[section];
  if (!blob) {
    return consumer(null);
  }
  try {
    const data = await decryptPayload<VaultSectionMap[K]>(
      activeKey,
      activeUsername,
      section,
      blob,
    );
    return await consumer(data);
  } catch {
    return consumer(null);
  }
}

/**
 * Session-gated birthday check: decrypts the birthday strictly inside the vault,
 * compares only month and day against today, discards the date, and returns a boolean.
 */
export async function checkVaultBirthdayToday(now = new Date()): Promise<boolean> {
  return withVaultSection('birthday', (data) => {
    const iso = data?.birthday;
    if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
    const [, monthStr, dayStr] = iso.split('-');
    const month = Number(monthStr);
    const day = Number(dayStr);
    if (!Number.isInteger(month) || !Number.isInteger(day)) return false;
    return now.getMonth() + 1 === month && now.getDate() === day;
  });
}

/**
 * Resolves the greeting name just-in-time without exposing other profile sections.
 */
export async function readVaultGreetingName(moodleFullname: string): Promise<string> {
  if (!isVaultSessionOpen()) {
    return resolveGreetingName(moodleFullname, '');
  }
  const displayName = await withVaultSection('greeting', (g) => g?.displayName?.trim() || '');
  if (displayName) {
    return resolveGreetingName(moodleFullname, displayName);
  }
  const firstName = await withVaultSection('identity', (id) => id?.firstName?.trim() || '');
  return resolveGreetingName(moodleFullname, firstName);
}

/**
 * Reads only the academic context needed for course filtering.
 */
export async function readVaultAcademicContext(): Promise<VaultAcademicSection | null> {
  return withVaultSection('academic', (data) => (data ? {...data} : null));
}

/**
 * Re-encrypts one or more sections using fresh random IVs and stores them at rest.
 * Sections whose fields are empty are removed from the vault envelope.
 */
export async function writeVaultSections(
  updates: Partial<{[K in VaultSectionName]: VaultSectionMap[K] | null}>,
): Promise<boolean> {
  if (!isVaultSessionOpen() || !activeKey || !activeUsername) return false;
  const env = readEnvelope(activeUsername);
  if (!env) return false;

  const nextSections: VaultEnvelope['sections'] = {...env.sections};

  const keys = Object.keys(updates) as VaultSectionName[];
  for (const section of keys) {
    const value = updates[section];
    if (value === undefined) continue;
    if (value === null) {
      delete nextSections[section];
      continue;
    }
    nextSections[section] = await encryptPayload(activeKey, activeUsername, section, value);
  }

  writeEnvelope(activeUsername, {
    ...env,
    sections: nextSections,
  });
  return true;
}

/**
 * Convenience helper used by the Profile editor form when saving all fields together.
 * Each logical section is stored as its own independently encrypted AES-GCM blob.
 */
export async function writeVaultProfile(profile: StudentProfile): Promise<boolean> {
  const firstName = profile.firstName.trim().slice(0, 40);
  const lastName = profile.lastName.trim().slice(0, 40);
  const displayName = profile.displayName.trim().slice(0, 40);
  const birthday = /^\d{4}-\d{2}-\d{2}$/.test(profile.birthday.trim())
    ? profile.birthday.trim()
    : '';
  const batchYear = profile.batchYear.trim().slice(0, 20);
  const degreeStream = profile.degreeStream.trim().slice(0, 20);
  const registrationNumber = profile.registrationNumber.trim().slice(0, 32);

  return writeVaultSections({
    greeting: displayName ? {displayName} : null,
    identity: firstName || lastName ? {firstName, lastName} : null,
    birthday: birthday ? {birthday} : null,
    academic:
      batchYear || degreeStream || registrationNumber
        ? {batchYear, degreeStream, registrationNumber}
        : null,
  });
}

/**
 * Reads all sections briefly for the Profile editor form only.
 */
export async function readVaultProfileForEdit(): Promise<StudentProfile> {
  if (!isVaultSessionOpen()) {
    return {...EMPTY_STUDENT_PROFILE};
  }
  const [greeting, identity, birthday, academic] = await Promise.all([
    withVaultSection('greeting', (d) => d),
    withVaultSection('identity', (d) => d),
    withVaultSection('birthday', (d) => d),
    withVaultSection('academic', (d) => d),
  ]);
  return {
    firstName: identity?.firstName || '',
    lastName: identity?.lastName || '',
    displayName: greeting?.displayName || '',
    birthday: birthday?.birthday || '',
    batchYear: academic?.batchYear || '',
    degreeStream: academic?.degreeStream || '',
    registrationNumber: academic?.registrationNumber || '',
  };
}

export async function clearVaultProfileData(): Promise<boolean> {
  return writeVaultSections({
    greeting: null,
    identity: null,
    birthday: null,
    academic: null,
  });
}
