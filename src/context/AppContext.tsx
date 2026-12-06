import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, useColorScheme } from 'react-native';
import * as Notifications from 'expo-notifications';
import { getThemePalette, ThemePalette } from '../theme';
import {
  ActiveTab,
  AppSettings,
  CustomReminder,
  DEFAULT_SETTINGS,
  Lecture,
  NotificationSummaryPayload,
  RoutineTask,
} from '../types';
import { expireReminders } from '../logic/reminders';
import { lectureKey, LectureInput } from '../logic/timetable';
import { makeId } from '../logic/validate';
import { PlanResult } from '../logic/notificationPlan';
import {
  clearAllAppData,
  loadAppData,
  saveLectures,
  saveReminders,
  saveRoutine,
  saveSettings,
  setWriteErrorHandler,
} from '../services/storage';
import {
  ensureAndroidChannel,
  getPermissionState,
  openOsSettings,
  parsePayload,
  PermissionState,
  requestPermission,
  responseKey,
  sendTestNotification,
  syncAllNotifications,
} from '../services/notifications';
import { clearApiKey, getApiKey, KeySource, saveApiKey } from '../services/secureKey';

export type AppStatus = 'loading' | 'ready' | 'error';

export interface NotifInfo {
  scheduled: number;
  wanted: number;
  dropped: number;
  failed: number;
}

export interface AppContextValue {
  status: AppStatus;
  loadError: string | null;
  problems: string[];
  retryLoad: () => void;
  persistError: string | null;
  clearPersistError: () => void;

  lectures: Lecture[];
  routineTasks: RoutineTask[];
  reminders: CustomReminder[];
  settings: AppSettings;

  addLecture: (l: LectureInput) => void;
  addLectures: (items: LectureInput[]) => number;
  updateLecture: (l: Lecture) => void;
  deleteLecture: (id: string) => void;

  addRoutineTask: (t: Omit<RoutineTask, 'id'>) => void;
  addRoutineBatch: (items: Array<Omit<RoutineTask, 'id'>>) => number;
  updateRoutineTask: (t: RoutineTask) => void;
  deleteRoutineTask: (id: string) => void;
  toggleRoutineTask: (id: string) => void;

  addReminder: (r: Omit<CustomReminder, 'id'>) => void;
  updateReminder: (r: CustomReminder) => void;
  deleteReminder: (id: string) => void;
  toggleReminder: (id: string) => boolean;

  updateSettings: (patch: Partial<AppSettings>) => void;
  resetAllData: () => Promise<void>;

  notificationPermission: PermissionState;
  requestNotificationPermission: () => Promise<void>;
  notifInfo: NotifInfo | null;
  sendTest: () => Promise<void>;

  keyStatus: KeySource;
  saveGeminiKey: (key: string) => Promise<void>;
  removeGeminiKey: () => Promise<void>;

  activeSummary: NotificationSummaryPayload | null;
  setActiveSummary: (s: NotificationSummaryPayload | null) => void;
}

const AppCtx = createContext<AppContextValue | null>(null);
const ThemeCtx = createContext<ThemePalette>(getThemePalette('dark', 'glass'));
const NavCtx = createContext<{ activeTab: ActiveTab; setActiveTab: (t: ActiveTab) => void }>({
  activeTab: 'college',
  setActiveTab: () => undefined,
});

export function useApp(): AppContextValue {
  const v = useContext(AppCtx);
  if (!v) throw new Error('useApp must be used inside <AppProvider>');
  return v;
}
export const useTheme = (): ThemePalette => useContext(ThemeCtx);
export const useNav = () => useContext(NavCtx);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const systemScheme = useColorScheme();

  const [status, setStatus] = useState<AppStatus>('loading');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [persistError, setPersistError] = useState<string | null>(null);

  const [lectures, setLectures] = useState<Lecture[]>([]);
  const [routineTasks, setRoutineTasks] = useState<RoutineTask[]>([]);
  const [reminders, setReminders] = useState<CustomReminder[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);

  const [notificationPermission, setPermission] = useState<PermissionState>('undetermined');
  const [notifInfo, setNotifInfo] = useState<NotifInfo | null>(null);
  const [keyStatus, setKeyStatus] = useState<KeySource>('none');
  const [activeSummary, setActiveSummary] = useState<NotificationSummaryPayload | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('college');
  const [resyncTick, setResyncTick] = useState(0);
  const [loadTick, setLoadTick] = useState(0);

  const writesEnabled = useRef(false);
  const settingsBlocked = useRef(false);
  const handled = useRef<Set<string>>(new Set());
  const lecturesRef = useRef(lectures);
  const routineRef = useRef(routineTasks);
  const remindersRef = useRef(reminders);
  lecturesRef.current = lectures;
  routineRef.current = routineTasks;
  remindersRef.current = reminders;

  const palette = useMemo(
    () => getThemePalette(settings.theme, settings.surfaceAppearance, systemScheme),
    [settings.theme, settings.surfaceAppearance, systemScheme]
  );

  // ---------- hydration (never overwrites stored data when loading fails) ----------
  useEffect(() => {
    let cancelled = false;
    (async () => {
      setStatus('loading');
      setLoadError(null);
      writesEnabled.current = false;
      try {
        const data = await loadAppData();
        if (cancelled) return;
        const notes = [...data.problems];
        settingsBlocked.current = false;
        if (data.legacyApiKey) {
          try {
            await saveApiKey(data.legacyApiKey);
          } catch {
            settingsBlocked.current = true; // keep the old plaintext copy until the user re-enters the key
            notes.push('Your saved API key could not be moved to secure storage. Please re-enter it in Settings.');
          }
        }
        const ex = expireReminders(data.reminders, new Date());
        setLectures(data.lectures);
        setRoutineTasks(data.routineTasks);
        setReminders(ex.list);
        setSettings(data.settings);
        setProblems(notes);
        try {
          setKeyStatus((await getApiKey()).source);
        } catch { /* keep default */ }
        writesEnabled.current = true;
        setStatus('ready');
      } catch (e) {
        if (cancelled) return;
        writesEnabled.current = false;
        setLoadError('Your saved data could not be read from this device. Nothing has been changed or deleted.');
        setStatus('error');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadTick]);

  const retryLoad = useCallback(() => setLoadTick((t) => t + 1), []);

  useEffect(() => {
    setWriteErrorHandler(() => setPersistError('Your latest changes could not be saved to this device.'));
    return () => setWriteErrorHandler(null);
  }, []);

  // ---------- persistence ----------
  useEffect(() => { if (status === 'ready' && writesEnabled.current) void saveLectures(lectures); }, [lectures, status]);
  useEffect(() => { if (status === 'ready' && writesEnabled.current) void saveRoutine(routineTasks); }, [routineTasks, status]);
  useEffect(() => { if (status === 'ready' && writesEnabled.current) void saveReminders(reminders); }, [reminders, status]);
  useEffect(() => {
    if (status === 'ready' && writesEnabled.current && !settingsBlocked.current) void saveSettings(settings);
  }, [settings, status]);

  // ---------- notification permission (does NOT block startup) ----------
  useEffect(() => {
    if (status !== 'ready') return;
    let cancelled = false;
    (async () => {
      await ensureAndroidChannel();
      let s = await getPermissionState();
      if (s === 'undetermined') s = await requestPermission();
      if (!cancelled) setPermission(s);
    })();
    return () => { cancelled = true; };
  }, [status]);

  // ---------- foreground refresh + reminder expiry ----------
  useEffect(() => {
    if (status !== 'ready') return;
    const refresh = async () => {
      setPermission(await getPermissionState());
      try { setKeyStatus((await getApiKey()).source); } catch { /* ignore */ }
      setResyncTick((t) => t + 1);
    };
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') void refresh(); });
    const timer = setInterval(() => {
      setReminders((prev) => {
        const r = expireReminders(prev, new Date());
        return r.changed ? r.list : prev;
      });
    }, 30_000);
    return () => { sub.remove(); clearInterval(timer); };
  }, [status]);

  useEffect(() => {
    if (status !== 'ready') return;
    setReminders((prev) => {
      const r = expireReminders(prev, new Date());
      return r.changed ? r.list : prev;
    });
  }, [resyncTick, status]);

  // ---------- notification scheduling ----------
  const planKey = useMemo(
    () =>
      JSON.stringify({
        l: lectures,
        r: routineTasks,
        c: reminders.filter((x) => x.enabled),
        s: [settings.morningBagAlertEnabled, settings.morningBagTime, settings.eveningPrepEnabled, settings.eveningPrepTime, settings.lectureReminderEnabled, settings.lectureReminderMinutesBefore],
      }),
    [lectures, routineTasks, reminders, settings]
  );

  useEffect(() => {
    if (status !== 'ready') return;
    const timer = setTimeout(() => {
      syncAllNotifications({ lectures, routineTasks, reminders, settings }, notificationPermission)
        .then((res) => {
          if (res.skipped === 'superseded') return;
          if (res.plan) setNotifInfo({ scheduled: res.scheduled, wanted: res.plan.totalWanted, dropped: res.plan.droppedTotal, failed: res.failed });
          else setNotifInfo(null);
        })
        .catch(() => setNotifInfo(null));
    }, 350);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, notificationPermission, planKey, resyncTick]);

  // ---------- notification taps ----------
  useEffect(() => {
    if (status !== 'ready') return;
    const handle = (r: Notifications.NotificationResponse) => {
      const key = responseKey(r);
      if (handled.current.has(key)) return;
      handled.current.add(key);
      const payload = parsePayload(r.notification.request.content.data);
      if (!payload) return;
      setActiveTab(payload.targetTab);
      setActiveSummary(payload);
    };
    try {
      const last = Notifications.getLastNotificationResponse();
      if (last) {
        handle(last);
        Notifications.clearLastNotificationResponse();
      }
    } catch { /* unavailable on some platforms */ }
    const sub = Notifications.addNotificationResponseReceivedListener(handle);
    return () => sub.remove();
  }, [status]);

  // ---------- actions (pure updaters — no side effects inside setState) ----------
  const addLecture = useCallback((l: LectureInput) => setLectures((p) => [...p, { ...l, id: makeId() }]), []);
  const addLectures = useCallback((items: LectureInput[]) => {
    const seen = new Set(lecturesRef.current.map((l) => lectureKey(l.day, l.startTime, l.subject)));
    const fresh: Lecture[] = [];
    for (const it of items) {
      const k = lectureKey(it.day, it.startTime, it.subject);
      if (seen.has(k)) continue;
      seen.add(k);
      fresh.push({ ...it, id: makeId() });
    }
    if (fresh.length) setLectures((p) => [...p, ...fresh]);
    return fresh.length;
  }, []);
  const updateLecture = useCallback((l: Lecture) => setLectures((p) => p.map((x) => (x.id === l.id ? l : x))), []);
  const deleteLecture = useCallback((id: string) => setLectures((p) => p.filter((x) => x.id !== id)), []);

  const addRoutineTask = useCallback((t: Omit<RoutineTask, 'id'>) => setRoutineTasks((p) => [...p, { ...t, id: makeId() }]), []);
  const addRoutineBatch = useCallback((items: Array<Omit<RoutineTask, 'id'>>) => {
    const seen = new Set(routineRef.current.map((t) => `${t.title.toLowerCase()}|${t.time}`));
    const fresh: RoutineTask[] = [];
    for (const it of items) {
      const k = `${it.title.toLowerCase()}|${it.time}`;
      if (seen.has(k)) continue;
      seen.add(k);
      fresh.push({ ...it, id: makeId() });
    }
    if (fresh.length) setRoutineTasks((p) => [...p, ...fresh]);
    return fresh.length;
  }, []);
  const updateRoutineTask = useCallback((t: RoutineTask) => setRoutineTasks((p) => p.map((x) => (x.id === t.id ? t : x))), []);
  const deleteRoutineTask = useCallback((id: string) => setRoutineTasks((p) => p.filter((x) => x.id !== id)), []);
  const toggleRoutineTask = useCallback((id: string) => setRoutineTasks((p) => p.map((x) => (x.id === id ? { ...x, enabled: !x.enabled } : x))), []);

  const addReminder = useCallback((r: Omit<CustomReminder, 'id'>) => setReminders((p) => [...p, { ...r, id: makeId() }]), []);
  const updateReminder = useCallback((r: CustomReminder) => setReminders((p) => p.map((x) => (x.id === r.id ? r : x))), []);
  const deleteReminder = useCallback((id: string) => setReminders((p) => p.filter((x) => x.id !== id)), []);
  /** Returns false when the reminder is expired and cannot be switched on without choosing a new time. */
  const toggleReminder = useCallback((id: string): boolean => {
    const r = remindersRef.current.find((x) => x.id === id);
    if (!r) return true;
    if (!r.enabled && new Date(r.dateISO).getTime() <= Date.now()) return false;
    setReminders((p) => p.map((x) => (x.id === id ? { ...x, enabled: !x.enabled } : x)));
    return true;
  }, []);

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    settingsBlocked.current = false;
    setSettings((p) => ({ ...p, ...patch }));
  }, []);

  const resetAllData = useCallback(async () => {
    await clearAllAppData();
    setLectures([]);
    setRoutineTasks([]);
    setReminders([]);
    setSettings(DEFAULT_SETTINGS);
    settingsBlocked.current = false;
  }, []);

  const requestNotificationPermission = useCallback(async () => {
    const current = await getPermissionState();
    if (current === 'denied') {
      await openOsSettings();
      return;
    }
    setPermission(await requestPermission());
  }, []);

  const sendTest = useCallback(async () => {
    await sendTestNotification();
  }, []);

  const saveGeminiKey = useCallback(async (key: string) => {
    try {
      await saveApiKey(key);
    } finally {
      try { setKeyStatus((await getApiKey()).source); } catch { /* ignore */ }
    }
  }, []);
  const removeGeminiKey = useCallback(async () => {
    await clearApiKey();
    try { setKeyStatus((await getApiKey()).source); } catch { setKeyStatus('none'); }
  }, []);

  const clearPersistError = useCallback(() => setPersistError(null), []);

  const value = useMemo<AppContextValue>(
    () => ({
      status, loadError, problems, retryLoad, persistError, clearPersistError,
      lectures, routineTasks, reminders, settings,
      addLecture, addLectures, updateLecture, deleteLecture,
      addRoutineTask, addRoutineBatch, updateRoutineTask, deleteRoutineTask, toggleRoutineTask,
      addReminder, updateReminder, deleteReminder, toggleReminder,
      updateSettings, resetAllData,
      notificationPermission, requestNotificationPermission, notifInfo, sendTest,
      keyStatus, saveGeminiKey, removeGeminiKey,
      activeSummary, setActiveSummary,
    }),
    [
      status, loadError, problems, retryLoad, persistError, clearPersistError,
      lectures, routineTasks, reminders, settings,
      addLecture, addLectures, updateLecture, deleteLecture,
      addRoutineTask, addRoutineBatch, updateRoutineTask, deleteRoutineTask, toggleRoutineTask,
      addReminder, updateReminder, deleteReminder, toggleReminder,
      updateSettings, resetAllData,
      notificationPermission, requestNotificationPermission, notifInfo, sendTest,
      keyStatus, saveGeminiKey, removeGeminiKey, activeSummary,
    ]
  );

  const nav = useMemo(() => ({ activeTab, setActiveTab }), [activeTab]);

  return (
    <ThemeCtx.Provider value={palette}>
      <NavCtx.Provider value={nav}>
        <AppCtx.Provider value={value}>{children}</AppCtx.Provider>
      </NavCtx.Provider>
    </ThemeCtx.Provider>
  );
};

export type { PlanResult };
