import {
  AppSettings,
  CustomReminder,
  DEFAULT_SETTINGS,
  Lecture,
  RoutineCategory,
  RoutineTask,
} from '../types';
import { normalizeDayToken } from './days';
import { isValidHHMM, parseTimeText } from './time';

export function makeId(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const optStr = (v: unknown): string | undefined => {
  const s = str(v).trim();
  return s ? s : undefined;
};

function uniqueId(raw: unknown, used: Set<string>): string {
  let id = typeof raw === 'string' && raw.trim() ? raw.trim() : makeId();
  while (used.has(id)) id = makeId();
  used.add(id);
  return id;
}

export function sanitizeLectures(raw: unknown): { items: Lecture[]; dropped: number } {
  if (!Array.isArray(raw)) return { items: [], dropped: 0 };
  const used = new Set<string>();
  const items: Lecture[] = [];
  let dropped = 0;
  for (const r of raw) {
    if (!r || typeof r !== 'object') { dropped++; continue; }
    const o = r as Record<string, unknown>;
    const day = normalizeDayToken(o.day);
    const start = parseTimeText(o.startTime);
    const end = parseTimeText(o.endTime);
    const subject = str(o.subject).trim();
    if (!day || !start || !end || !subject) { dropped++; continue; }
    items.push({
      id: uniqueId(o.id, used), day, subject, startTime: start, endTime: end,
      room: optStr(o.room), instructor: optStr(o.instructor), notes: optStr(o.notes),
    });
  }
  return { items, dropped };
}

const CATS: RoutineCategory[] = ['bag', 'study', 'health', 'personal'];

export function sanitizeRoutine(raw: unknown): { items: RoutineTask[]; dropped: number } {
  if (!Array.isArray(raw)) return { items: [], dropped: 0 };
  const used = new Set<string>();
  const items: RoutineTask[] = [];
  let dropped = 0;
  for (const r of raw) {
    if (!r || typeof r !== 'object') { dropped++; continue; }
    const o = r as Record<string, unknown>;
    const time = parseTimeText(o.time);
    const title = str(o.title).trim();
    if (!time || !title) { dropped++; continue; }
    items.push({
      id: uniqueId(o.id, used), title, time,
      enabled: typeof o.enabled === 'boolean' ? o.enabled : true,
      category: CATS.includes(o.category as RoutineCategory) ? (o.category as RoutineCategory) : undefined,
      notes: optStr(o.notes),
    });
  }
  return { items, dropped };
}

export function sanitizeReminders(raw: unknown): { items: CustomReminder[]; dropped: number } {
  if (!Array.isArray(raw)) return { items: [], dropped: 0 };
  const used = new Set<string>();
  const items: CustomReminder[] = [];
  let dropped = 0;
  for (const r of raw) {
    if (!r || typeof r !== 'object') { dropped++; continue; }
    const o = r as Record<string, unknown>;
    const title = str(o.title).trim();
    const t = new Date(str(o.dateISO)).getTime();
    if (!title || Number.isNaN(t)) { dropped++; continue; }
    items.push({
      id: uniqueId(o.id, used), title, dateISO: new Date(t).toISOString(),
      enabled: typeof o.enabled === 'boolean' ? o.enabled : true, notes: optStr(o.notes),
    });
  }
  return { items, dropped };
}

export function normalizeSettings(raw: unknown): { settings: AppSettings; legacyApiKey: string } {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const d = DEFAULT_SETTINGS;
  const mins = typeof o.lectureReminderMinutesBefore === 'number' ? Math.round(o.lectureReminderMinutesBefore) : d.lectureReminderMinutesBefore;
  const settings: AppSettings = {
    theme: o.theme === 'light' || o.theme === 'dark' || o.theme === 'system' ? o.theme : d.theme,
    surfaceAppearance: o.surfaceAppearance === 'glass' || o.surfaceAppearance === 'solid' ? o.surfaceAppearance : d.surfaceAppearance,
    morningBagAlertEnabled: typeof o.morningBagAlertEnabled === 'boolean' ? o.morningBagAlertEnabled : d.morningBagAlertEnabled,
    morningBagTime: isValidHHMM(o.morningBagTime) ? o.morningBagTime : d.morningBagTime,
    eveningPrepEnabled: typeof o.eveningPrepEnabled === 'boolean' ? o.eveningPrepEnabled : d.eveningPrepEnabled,
    eveningPrepTime: isValidHHMM(o.eveningPrepTime) ? o.eveningPrepTime : d.eveningPrepTime,
    lectureReminderEnabled: typeof o.lectureReminderEnabled === 'boolean' ? o.lectureReminderEnabled : d.lectureReminderEnabled,
    lectureReminderMinutesBefore: Math.max(1, Math.min(180, mins)),
    geminiModel: str(o.geminiModel).trim().slice(0, 80),
  };
  return { settings, legacyApiKey: str(o.geminiApiKey).trim() };
}
