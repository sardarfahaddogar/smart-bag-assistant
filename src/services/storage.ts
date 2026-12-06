import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppSettings, CustomReminder, DEFAULT_SETTINGS, Lecture, RoutineTask } from '../types';
import { normalizeSettings, sanitizeLectures, sanitizeReminders, sanitizeRoutine } from '../logic/validate';

// Keys are unchanged from earlier versions so existing saved data keeps loading (backward compatible).
export const STORAGE_KEYS = {
  LECTURES: '@bagassist_lectures_v1',
  ROUTINE: '@bagassist_routine_v1',
  REMINDERS: '@bagassist_reminders_v1',
  SETTINGS: '@bagassist_settings_v1',
} as const;

export interface LoadedAppData {
  lectures: Lecture[];
  routineTasks: RoutineTask[];
  reminders: CustomReminder[];
  settings: AppSettings;
  /** An API key found in old plaintext settings; the provider moves it into the secure keychain. */
  legacyApiKey: string;
  /** Human-readable notes about repaired / backed-up data. */
  problems: string[];
}

async function backupRaw(key: string, raw: string): Promise<void> {
  try {
    await AsyncStorage.setItem(`${key}.backup.${Date.now()}`, raw);
  } catch { /* best effort */ }
}

function parseJson(raw: string | null): { ok: true; value: unknown } | { ok: false } {
  if (raw === null || raw === undefined) return { ok: true, value: undefined };
  try {
    return { ok: true, value: JSON.parse(raw) };
  } catch {
    return { ok: false };
  }
}

/**
 * Loads everything. THROWS if AsyncStorage itself cannot be read — the caller must then NOT write defaults
 * over the stored data. Corrupt values are copied to a ".backup.<time>" key before defaults are used.
 */
export async function loadAppData(): Promise<LoadedAppData> {
  const entries = await AsyncStorage.multiGet([
    STORAGE_KEYS.LECTURES,
    STORAGE_KEYS.ROUTINE,
    STORAGE_KEYS.REMINDERS,
    STORAGE_KEYS.SETTINGS,
  ]);
  const map = new Map<string, string | null>(entries.map(([k, v]) => [k, v]));
  const problems: string[] = [];

  const readList = async <T,>(
    key: string,
    label: string,
    sanitize: (raw: unknown) => { items: T[]; dropped: number }
  ): Promise<T[]> => {
    const raw = map.get(key) ?? null;
    const parsed = parseJson(raw);
    if (!parsed.ok) {
      await backupRaw(key, raw as string);
      problems.push(`${label} data was unreadable; a backup copy was kept.`);
      return [];
    }
    if (parsed.value === undefined) return [];
    const { items, dropped } = sanitize(parsed.value);
    if (dropped > 0) {
      await backupRaw(key, raw as string);
      problems.push(`${dropped} invalid ${label.toLowerCase()} entr${dropped === 1 ? 'y was' : 'ies were'} skipped; a backup copy was kept.`);
    }
    return items;
  };

  const lectures = await readList(STORAGE_KEYS.LECTURES, 'Timetable', sanitizeLectures);
  const routineTasks = await readList(STORAGE_KEYS.ROUTINE, 'Routine', sanitizeRoutine);
  const reminders = await readList(STORAGE_KEYS.REMINDERS, 'Reminder', sanitizeReminders);

  let settings: AppSettings = DEFAULT_SETTINGS;
  let legacyApiKey = '';
  const rawSettings = map.get(STORAGE_KEYS.SETTINGS) ?? null;
  const ps = parseJson(rawSettings);
  if (!ps.ok) {
    await backupRaw(STORAGE_KEYS.SETTINGS, rawSettings as string);
    problems.push('Settings were unreadable; defaults were used and a backup copy was kept.');
  } else if (ps.value !== undefined) {
    const n = normalizeSettings(ps.value);
    settings = n.settings;
    legacyApiKey = n.legacyApiKey;
  }
  return { lectures, routineTasks, reminders, settings, legacyApiKey, problems };
}

// ---- serialized writes (keeps order, never overlaps) ----
let chain: Promise<void> = Promise.resolve();
let onWriteError: ((e: unknown) => void) | null = null;

export function setWriteErrorHandler(fn: ((e: unknown) => void) | null): void {
  onWriteError = fn;
}

function write(key: string, value: unknown): Promise<void> {
  const json = JSON.stringify(value);
  chain = chain
    .then(() => AsyncStorage.setItem(key, json))
    .catch((e) => {
      if (onWriteError) onWriteError(e);
    });
  return chain;
}

export const saveLectures = (v: Lecture[]) => write(STORAGE_KEYS.LECTURES, v);
export const saveRoutine = (v: RoutineTask[]) => write(STORAGE_KEYS.ROUTINE, v);
export const saveReminders = (v: CustomReminder[]) => write(STORAGE_KEYS.REMINDERS, v);
export const saveSettings = (v: AppSettings) => write(STORAGE_KEYS.SETTINGS, v);

export async function clearAllAppData(): Promise<void> {
  await chain;
  await AsyncStorage.multiRemove(Object.values(STORAGE_KEYS));
}
