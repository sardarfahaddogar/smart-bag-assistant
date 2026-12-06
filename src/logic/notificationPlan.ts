import {
  AppSettings,
  CustomReminder,
  DAYS_OF_WEEK,
  DayOfWeek,
  Lecture,
  NotificationSummaryPayload,
  RoutineTask,
} from '../types';
import { dayFromDate, dayIndex, expoWeekday, nextDay } from './days';
import { minutesToHHMM, timeToMinutes, to12Hour } from './time';

/** iOS keeps at most 64 pending local notifications. Stay below it. */
export const MAX_NOTIFICATIONS = 60;

export type PlannedTrigger =
  | { type: 'weekly'; weekday: number; hour: number; minute: number }
  | { type: 'daily'; hour: number; minute: number }
  | { type: 'date'; epochMs: number };

export type PlanGroup = 'reminder' | 'summary' | 'routine' | 'lecture';

export interface PlannedNotification {
  id: string;
  group: PlanGroup;
  title: string;
  body: string;
  data: NotificationSummaryPayload;
  trigger: PlannedTrigger;
  sortKey: number;
}

export interface PlanInput {
  lectures: Lecture[];
  routineTasks: RoutineTask[];
  reminders: CustomReminder[];
  settings: AppSettings;
}

export interface PlanResult {
  planned: PlannedNotification[];
  dropped: Record<PlanGroup, number>;
  droppedTotal: number;
  totalWanted: number;
}

const byStart = (a: Lecture, b: Lecture) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime);

function lectureLine(l: Lecture): string {
  return `${to12Hour(l.startTime)} — ${l.subject}${l.room ? ` (${l.room})` : ''}`;
}

function nameList(ls: Lecture[]): string {
  const names = ls.map((l) => l.subject);
  return names.length <= 3 ? names.join(', ') : `${names.slice(0, 3).join(', ')} +${names.length - 3} more`;
}

function minutesUntilNext(weekdayMonday0: number, minuteOfDay: number, now: Date): number {
  const nowDay = (now.getDay() + 6) % 7;
  const nowMin = now.getHours() * 60 + now.getMinutes();
  let diff = (weekdayMonday0 - nowDay) * 1440 + (minuteOfDay - nowMin);
  if (diff <= 0) diff += 7 * 1440;
  return diff;
}

export function planNotifications(input: PlanInput, now: Date): PlanResult {
  const { lectures, routineTasks, reminders, settings } = input;
  const all: PlannedNotification[] = [];

  // 1. One-time custom reminders (cannot be recreated, highest priority)
  for (const r of reminders) {
    if (!r.enabled) continue;
    const t = new Date(r.dateISO).getTime();
    if (Number.isNaN(t) || t <= now.getTime() + 5000) continue;
    all.push({
      id: `reminder-${r.id}`,
      group: 'reminder',
      title: r.title,
      body: r.notes?.trim() || 'Reminder',
      data: { kind: 'custom', title: r.title, subtitle: new Date(t).toLocaleString(), items: [r.notes?.trim() || r.title], targetTab: 'focus' },
      trigger: { type: 'date', epochMs: t },
      sortKey: t,
    });
  }

  // 2. Morning / evening summaries — one WEEKLY trigger per weekday so each has that day's own text.
  const classesOn = (d: DayOfWeek) => lectures.filter((l) => l.day === d).sort(byStart);
  const [mh, mm] = settings.morningBagTime.split(':').map(Number);
  const [eh, em] = settings.eveningPrepTime.split(':').map(Number);
  for (const day of DAYS_OF_WEEK) {
    if (settings.morningBagAlertEnabled) {
      const ls = classesOn(day);
      if (ls.length) {
        all.push({
          id: `morning-${day}`,
          group: 'summary',
          title: 'Morning bag check',
          body: `Pack for ${ls.length} class${ls.length === 1 ? '' : 'es'}: ${nameList(ls)}`,
          data: { kind: 'morning_bag', title: 'Morning bag check', subtitle: `${day}'s classes`, items: ls.map(lectureLine), targetTab: 'college' },
          trigger: { type: 'weekly', weekday: expoWeekday(day), hour: mh, minute: mm },
          sortKey: minutesUntilNext(dayIndex(day), mh * 60 + mm, now),
        });
      }
    }
    if (settings.eveningPrepEnabled) {
      const tomorrow = nextDay(day);
      const ls = classesOn(tomorrow);
      if (ls.length) {
        all.push({
          id: `evening-${day}`,
          group: 'summary',
          title: 'Evening prep',
          body: `Prepare for ${tomorrow}: ${nameList(ls)}`,
          data: { kind: 'evening_prep', title: 'Evening prep', subtitle: `${tomorrow}'s classes`, items: ls.map(lectureLine), targetTab: 'college' },
          trigger: { type: 'weekly', weekday: expoWeekday(day), hour: eh, minute: em },
          sortKey: minutesUntilNext(dayIndex(day), eh * 60 + em, now),
        });
      }
    }
  }

  // 3. Routine tasks — DAILY
  for (const t of routineTasks) {
    if (!t.enabled) continue;
    const [h, m] = t.time.split(':').map(Number);
    all.push({
      id: `routine-${t.id}`,
      group: 'routine',
      title: t.title,
      body: t.notes?.trim() || `Time for: ${t.title}`,
      data: { kind: 'routine', title: t.title, subtitle: `Daily at ${to12Hour(t.time)}`, items: [t.notes?.trim() || t.title], targetTab: 'focus' },
      trigger: { type: 'daily', hour: h, minute: m },
      sortKey: h * 60 + m,
    });
  }

  // 4. Lecture reminders — WEEKLY
  if (settings.lectureReminderEnabled) {
    const before = Math.max(1, Math.min(180, settings.lectureReminderMinutesBefore));
    for (const l of lectures) {
      let total = timeToMinutes(l.startTime) - before;
      let idx = dayIndex(l.day);
      if (total < 0) {
        total += 1440;
        idx = (idx + 6) % 7;
      }
      const hhmm = minutesToHHMM(total);
      const [h, m] = hhmm.split(':').map(Number);
      all.push({
        id: `lecture-${l.id}`,
        group: 'lecture',
        title: `${l.subject} in ${before} min`,
        body: `${l.subject} starts at ${to12Hour(l.startTime)}${l.room ? ` in ${l.room}` : ''}`,
        data: { kind: 'lecture', title: l.subject, subtitle: `${l.day} · ${to12Hour(l.startTime)}–${to12Hour(l.endTime)}`, items: [lectureLine(l)], targetTab: 'college' },
        trigger: { type: 'weekly', weekday: expoWeekday(DAYS_OF_WEEK[idx]), hour: h, minute: m },
        sortKey: minutesUntilNext(idx, total, now),
      });
    }
  }

  const order: PlanGroup[] = ['reminder', 'summary', 'routine', 'lecture'];
  const planned: PlannedNotification[] = [];
  const dropped: Record<PlanGroup, number> = { reminder: 0, summary: 0, routine: 0, lecture: 0 };
  for (const g of order) {
    const items = all.filter((n) => n.group === g).sort((a, b) => a.sortKey - b.sortKey);
    for (const n of items) {
      if (planned.length < MAX_NOTIFICATIONS) planned.push(n);
      else dropped[g] += 1;
    }
  }
  const droppedTotal = dropped.reminder + dropped.summary + dropped.routine + dropped.lecture;
  return { planned, dropped, droppedTotal, totalWanted: all.length };
}

export { dayFromDate };
