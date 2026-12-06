import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Plus, Sparkles } from 'lucide-react-native';
import { useApp, useNav, useTheme } from '../context/AppContext';
import { AnimatedPressable } from '../components/AnimatedPressable';
import { CustomReminderModal } from '../components/CustomReminderModal';
import { Button, InlineMessage } from '../components/FormBits';
import { GlassCard } from '../components/GlassCard';
import { RoutineTaskModal } from '../components/RoutineTaskModal';
import { ScreenHeader } from '../components/ScreenHeader';
import { SwipeToDeleteRow } from '../components/SwipeToDeleteRow';
import { TAB_BAR_SPACE } from '../components/FloatingTabBar';
import { CustomReminder, RoutineTask } from '../types';
import { describeSkipped, normalizeAiRoutine, parseRoutineLocally, RoutineParseResult } from '../logic/routine';
import { isExpired } from '../logic/reminders';
import { timeToMinutes, to12Hour } from '../logic/time';
import { RADII } from '../theme';
import { GeminiError, parseRoutineText } from '../services/gemini';

interface SmartError {
  message: string;
  canRetry: boolean;
  needsKey: boolean;
}

export const DailyFocusScreen: React.FC = () => {
  const p = useTheme();
  const insets = useSafeAreaInsets();
  const { setActiveTab } = useNav();
  const {
    routineTasks, reminders, settings, keyStatus,
    addRoutineTask, addRoutineBatch, updateRoutineTask, deleteRoutineTask, toggleRoutineTask,
    addReminder, updateReminder, deleteReminder, toggleReminder,
  } = useApp();

  const [smartText, setSmartText] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [smartError, setSmartError] = useState<SmartError | null>(null);

  const [taskOpen, setTaskOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<RoutineTask | null>(null);
  const [reminderOpen, setReminderOpen] = useState(false);
  const [editingReminder, setEditingReminder] = useState<CustomReminder | null>(null);

  const hasKey = keyStatus !== 'none';
  const sortedTasks = useMemo(() => [...routineTasks].sort((a, b) => timeToMinutes(a.time) - timeToMinutes(b.time)), [routineTasks]);
  const sortedReminders = useMemo(() => [...reminders].sort((a, b) => new Date(a.dateISO).getTime() - new Date(b.dateISO).getTime()), [reminders]);

  const applyParsed = (parsed: RoutineParseResult, via: string) => {
    const added = addRoutineBatch(parsed.tasks.map((t) => ({ title: t.title, time: t.time, category: t.category, enabled: true })));
    const dupes = parsed.tasks.length - added;
    const parts = [`${added} task${added === 1 ? '' : 's'} added (${via}).`];
    if (dupes > 0) parts.push(`${dupes} already existed.`);
    const skipped = describeSkipped(parsed.skipped);
    if (skipped) parts.push(skipped);
    setResult(parts.join(' '));
    // keep only the lines that still need attention so they can be fixed and re-submitted
    setSmartText(parsed.skipped.map((s) => s.line).join('\n'));
  };

  const run = async (useAi: boolean) => {
    const text = smartText.trim();
    if (!text || busy) return;
    setBusy(true);
    setSmartError(null);
    setResult(null);
    try {
      if (useAi) {
        const rows = await parseRoutineText(text, settings.geminiModel);
        applyParsed(normalizeAiRoutine(rows), 'Gemini');
      } else {
        applyParsed(parseRoutineLocally(text), 'basic parser');
      }
    } catch (e) {
      if (e instanceof GeminiError) {
        setSmartError({ message: e.message, canRetry: e.retryable, needsKey: e.kind === 'no_key' || e.kind === 'auth' || e.kind === 'model' });
      } else {
        setSmartError({ message: 'Something went wrong while adding those tasks.', canRetry: false, needsKey: false });
      }
    } finally {
      setBusy(false);
    }
  };

  const switchProps = {
    trackColor: { false: p.borderStrong, true: p.accent },
    thumbColor: '#FFFFFF',
    ios_backgroundColor: p.borderStrong,
  } as const;

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 8 }]}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: TAB_BAR_SPACE + insets.bottom + 24 }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
      >
        <ScreenHeader title="Daily Focus" subtitle="Routine tasks repeat every day. Reminders fire once." />

        <GlassCard style={styles.gap}>
          <View style={styles.titleRow}>
            <Sparkles size={18} color={p.accent} />
            <Text style={[styles.cardTitle, { color: p.textPrimary }]}>Quick add</Text>
          </View>
          <Text style={[styles.cardText, { color: p.textSecondary }]}>
            One task per line, with a time — e.g. “Pack lab manual 7:30 am” or “Study chemistry at 6pm”.
          </Text>
          <TextInput
            value={smartText}
            onChangeText={setSmartText}
            multiline
            placeholder={'Pack laptop and charger 07:30\n10 pushups at 6pm'}
            placeholderTextColor={p.placeholder}
            selectionColor={p.accent}
            keyboardAppearance={p.isDark ? 'dark' : 'light'}
            style={[styles.input, { backgroundColor: p.inputBackground, color: p.textPrimary, borderColor: p.border }]}
          />
          <View style={styles.row}>
            <Button
              label={hasKey ? 'Add with Gemini' : 'Add tasks'}
              loading={busy}
              disabled={!smartText.trim()}
              onPress={() => run(hasKey)}
              style={styles.flex}
            />
            {hasKey ? <Button label="Basic parser" variant="secondary" disabled={busy || !smartText.trim()} onPress={() => run(false)} style={styles.flex} /> : null}
          </View>
          {!hasKey ? <Text style={[styles.hint, { color: p.textMuted }]}>Using the built-in parser. Add a Gemini key in Settings for smarter parsing.</Text> : null}
          {smartError ? (
            <View style={styles.gap}>
              <InlineMessage tone="error">{smartError.message}</InlineMessage>
              <View style={styles.row}>
                {smartError.canRetry ? <Button label="Retry" onPress={() => run(true)} style={styles.flex} /> : null}
                {smartError.needsKey ? <Button label="Open Gemini settings" onPress={() => setActiveTab('settings')} style={styles.flex} /> : null}
                <Button label="Use basic parser" variant="secondary" onPress={() => run(false)} style={styles.flex} />
              </View>
            </View>
          ) : null}
          {result ? <InlineMessage tone="success">{result}</InlineMessage> : null}
        </GlassCard>

        <View style={styles.sectionHead}>
          <Text style={[styles.sectionTitle, { color: p.textPrimary }]}>Daily routine</Text>
          <Button label="Add" icon={<Plus size={16} color={p.textPrimary} />} variant="secondary" onPress={() => { setEditingTask(null); setTaskOpen(true); }} style={styles.smallBtn} />
        </View>
        {sortedTasks.length === 0 ? (
          <GlassCard><Text style={[styles.empty, { color: p.textSecondary }]}>No routine tasks yet.</Text></GlassCard>
        ) : (
          sortedTasks.map((t) => (
            <SwipeToDeleteRow key={t.id} itemName={t.title} onDelete={() => deleteRoutineTask(t.id)}>
              <AnimatedPressable onPress={() => { setEditingTask(t); setTaskOpen(true); }} haptic={false} accessibilityLabel={`${t.title} at ${to12Hour(t.time)}. Tap to edit`}>
                <GlassCard style={styles.itemCard} padding={14}>
                  <View style={styles.flex}>
                    <Text style={[styles.itemTitle, { color: t.enabled ? p.textPrimary : p.textMuted }]} numberOfLines={2}>{t.title}</Text>
                    <Text style={[styles.itemMeta, { color: p.textSecondary }]}>{to12Hour(t.time)} · {t.category ?? 'personal'}</Text>
                  </View>
                  <Switch {...switchProps} value={t.enabled} onValueChange={() => toggleRoutineTask(t.id)} accessibilityLabel={`${t.title} enabled`} />
                </GlassCard>
              </AnimatedPressable>
            </SwipeToDeleteRow>
          ))
        )}

        <View style={styles.sectionHead}>
          <Text style={[styles.sectionTitle, { color: p.textPrimary }]}>Reminders</Text>
          <Button label="Add" icon={<Plus size={16} color={p.textPrimary} />} variant="secondary" onPress={() => { setEditingReminder(null); setReminderOpen(true); }} style={styles.smallBtn} />
        </View>
        {sortedReminders.length === 0 ? (
          <GlassCard><Text style={[styles.empty, { color: p.textSecondary }]}>No reminders yet.</Text></GlassCard>
        ) : (
          sortedReminders.map((r) => {
            const expired = isExpired(r, new Date());
            return (
              <SwipeToDeleteRow key={r.id} itemName={r.title} onDelete={() => deleteReminder(r.id)}>
                <AnimatedPressable onPress={() => { setEditingReminder(r); setReminderOpen(true); }} haptic={false} accessibilityLabel={`${r.title}, ${new Date(r.dateISO).toLocaleString()}. Tap to edit`}>
                  <GlassCard style={styles.itemCard} padding={14}>
                    <View style={styles.flex}>
                      <Text style={[styles.itemTitle, { color: r.enabled ? p.textPrimary : p.textMuted }]} numberOfLines={2}>{r.title}</Text>
                      <Text style={[styles.itemMeta, { color: p.textSecondary }]}>{new Date(r.dateISO).toLocaleString()}</Text>
                      {expired ? (
                        <View style={[styles.badge, { backgroundColor: p.warningSoft }]}>
                          <Text style={[styles.badgeText, { color: p.warning }]}>Expired · tap to set a new time</Text>
                        </View>
                      ) : null}
                    </View>
                    <Switch
                      {...switchProps}
                      value={r.enabled}
                      onValueChange={() => {
                        if (!toggleReminder(r.id)) { setEditingReminder(r); setReminderOpen(true); }
                      }}
                      accessibilityLabel={`${r.title} enabled`}
                    />
                  </GlassCard>
                </AnimatedPressable>
              </SwipeToDeleteRow>
            );
          })
        )}
      </ScrollView>

      <RoutineTaskModal
        visible={taskOpen}
        onClose={() => setTaskOpen(false)}
        task={editingTask}
        onSave={(t, id) => (id ? updateRoutineTask({ ...t, id }) : addRoutineTask(t))}
      />
      <CustomReminderModal
        visible={reminderOpen}
        onClose={() => setReminderOpen(false)}
        reminder={editingReminder}
        onSave={(r, id) => (id ? updateReminder({ ...r, id }) : addReminder(r))}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: 18, gap: 14 },
  flex: { flex: 1 },
  gap: { gap: 12 },
  row: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { fontSize: 18, fontWeight: '800' },
  cardText: { fontSize: 14, lineHeight: 20 },
  hint: { fontSize: 12, lineHeight: 17 },
  input: { borderWidth: 1, borderRadius: RADII.md, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, minHeight: 92, textAlignVertical: 'top' },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6 },
  sectionTitle: { fontSize: 20, fontWeight: '800' },
  smallBtn: { minHeight: 40, paddingHorizontal: 14 },
  empty: { fontSize: 15 },
  itemCard: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  itemTitle: { fontSize: 16, fontWeight: '800' },
  itemMeta: { fontSize: 13, marginTop: 3 },
  badge: { alignSelf: 'flex-start', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3, marginTop: 6 },
  badgeText: { fontSize: 11, fontWeight: '800' },
});
