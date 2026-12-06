export type DayOfWeek =
  | 'Monday'
  | 'Tuesday'
  | 'Wednesday'
  | 'Thursday'
  | 'Friday'
  | 'Saturday'
  | 'Sunday';

export const DAYS_OF_WEEK: readonly DayOfWeek[] = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
] as const;

export const DAY_SHORT: Record<DayOfWeek, string> = {
  Monday: 'Mon',
  Tuesday: 'Tue',
  Wednesday: 'Wed',
  Thursday: 'Thu',
  Friday: 'Fri',
  Saturday: 'Sat',
  Sunday: 'Sun',
};

export type ThemeMode = 'light' | 'dark' | 'system';
export type SurfaceAppearance = 'glass' | 'solid';
export type ActiveTab = 'college' | 'focus' | 'settings';

export interface Lecture {
  id: string;
  day: DayOfWeek;
  subject: string;
  startTime: string; // HH:MM (24h)
  endTime: string; // HH:MM (24h)
  room?: string;
  instructor?: string;
  notes?: string;
}

export type RoutineCategory = 'study' | 'health' | 'personal' | 'bag';
export const ROUTINE_CATEGORIES: readonly RoutineCategory[] = ['bag', 'study', 'health', 'personal'];

export interface RoutineTask {
  id: string;
  title: string;
  time: string; // HH:MM (24h)
  enabled: boolean;
  category?: RoutineCategory;
  notes?: string;
}

export interface CustomReminder {
  id: string;
  title: string;
  dateISO: string;
  enabled: boolean;
  notes?: string;
}

export interface AppSettings {
  theme: ThemeMode;
  surfaceAppearance: SurfaceAppearance;
  morningBagAlertEnabled: boolean;
  morningBagTime: string;
  eveningPrepEnabled: boolean;
  eveningPrepTime: string;
  lectureReminderEnabled: boolean;
  lectureReminderMinutesBefore: number;
  /** Optional Gemini model override. Empty string = use default. (The API key is NOT stored here.) */
  geminiModel: string;
}

export interface NotificationSummaryPayload {
  kind: 'morning_bag' | 'evening_prep' | 'lecture' | 'routine' | 'custom';
  title: string;
  subtitle: string;
  items: string[];
  targetTab: 'college' | 'focus';
}

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  surfaceAppearance: 'glass',
  morningBagAlertEnabled: true,
  morningBagTime: '07:00',
  eveningPrepEnabled: true,
  eveningPrepTime: '21:00',
  lectureReminderEnabled: true,
  lectureReminderMinutesBefore: 10,
  geminiModel: '',
};
