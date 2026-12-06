import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../context/AppContext';

export const ScreenHeader: React.FC<{ title: string; subtitle?: string }> = ({ title, subtitle }) => {
  const p = useTheme();
  return (
    <View style={styles.wrap}>
      <Text style={[styles.title, { color: p.textPrimary }]} accessibilityRole="header">{title}</Text>
      {subtitle ? <Text style={[styles.sub, { color: p.textSecondary }]}>{subtitle}</Text> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { gap: 4, marginBottom: 4 },
  title: { fontSize: 32, fontWeight: '800', letterSpacing: -0.5 },
  sub: { fontSize: 14, lineHeight: 20 },
});
