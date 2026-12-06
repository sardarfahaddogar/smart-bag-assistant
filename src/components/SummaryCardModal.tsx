import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Bell, BookOpen } from 'lucide-react-native';
import { useApp, useTheme } from '../context/AppContext';
import { RADII } from '../theme';
import { Button } from './FormBits';
import { GlassModal } from './GlassModal';

export const SummaryCardModal: React.FC = () => {
  const { activeSummary, setActiveSummary } = useApp();
  const p = useTheme();
  const close = () => setActiveSummary(null);
  return (
    <GlassModal
      visible={activeSummary !== null}
      onClose={close}
      title={activeSummary?.title ?? 'Summary'}
      subtitle={activeSummary?.subtitle}
      footer={<Button label="Got it" onPress={close} style={styles.flex} />}
    >
      <View style={[styles.badge, { backgroundColor: p.accentSoft, borderColor: p.border }]}>
        {activeSummary?.targetTab === 'college' ? <BookOpen size={18} color={p.accent} /> : <Bell size={18} color={p.accent} />}
        <Text style={[styles.badgeText, { color: p.accent }]}>Smart Bag Assistant alert</Text>
      </View>
      {(activeSummary?.items ?? []).map((item, i) => (
        <View key={`${i}_${item}`} style={[styles.item, { backgroundColor: p.surfaceElevated, borderColor: p.border }]}>
          <View style={[styles.dot, { backgroundColor: p.accent }]} />
          <Text style={[styles.itemText, { color: p.textPrimary }]}>{item}</Text>
        </View>
      ))}
    </GlassModal>
  );
};

const styles = StyleSheet.create({
  flex: { flex: 1 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: RADII.md, borderWidth: 1 },
  badgeText: { fontSize: 13, fontWeight: '800' },
  item: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: RADII.md, borderWidth: 1 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  itemText: { flex: 1, fontSize: 15, fontWeight: '600', lineHeight: 20 },
});
