import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StatusBar, StyleSheet, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import * as SplashScreen from 'expo-splash-screen';
import { AppProvider, useApp, useNav, useTheme } from './src/context/AppContext';
import { FloatingTabBar } from './src/components/FloatingTabBar';
import { NeonBackground } from './src/components/NeonBackground';
import { StartupError } from './src/components/StartupError';
import { SummaryCardModal } from './src/components/SummaryCardModal';
import { InlineMessage } from './src/components/FormBits';
import { CollegeScreen } from './src/screens/CollegeScreen';
import { DailyFocusScreen } from './src/screens/DailyFocusScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { ActiveTab } from './src/types';

// Keep the NATIVE splash screen (configured in app.json) up until storage has been read.
SplashScreen.preventAutoHideAsync().catch(() => undefined);

/** Screens stay mounted once visited (state is preserved); only the opacity of the newly shown one animates. */
const TabPane: React.FC<{ active: boolean; children: React.ReactNode }> = ({ active, children }) => {
  const opacity = useSharedValue(1);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (active) {
      opacity.value = 0.35;
      opacity.value = withTiming(1, { duration: 160 });
    }
  }, [active, opacity]);
  const style = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return (
    <Animated.View style={[StyleSheet.absoluteFill, style, { display: active ? 'flex' : 'none' }]} pointerEvents={active ? 'auto' : 'none'}>
      {children}
    </Animated.View>
  );
};

const Shell: React.FC = () => {
  const p = useTheme();
  const { status, loadError, retryLoad, persistError, clearPersistError } = useApp();
  const { activeTab } = useNav();
  const [visited, setVisited] = useState<Record<ActiveTab, boolean>>({ college: true, focus: false, settings: false });

  useEffect(() => {
    setVisited((v) => (v[activeTab] ? v : { ...v, [activeTab]: true }));
  }, [activeTab]);

  const hideSplash = useCallback(() => {
    if (status !== 'loading') SplashScreen.hideAsync().catch(() => undefined);
  }, [status]);
  useEffect(hideSplash, [hideSplash]);

  return (
    <View style={[styles.root, { backgroundColor: p.background }]} onLayout={hideSplash}>
      <StatusBar barStyle={p.statusBarStyle} animated />
      <NeonBackground />
      {status === 'ready' ? (
        <>
          <View style={styles.stage}>
            <TabPane active={activeTab === 'college'}>{visited.college ? <CollegeScreen /> : null}</TabPane>
            <TabPane active={activeTab === 'focus'}>{visited.focus ? <DailyFocusScreen /> : null}</TabPane>
            <TabPane active={activeTab === 'settings'}>{visited.settings ? <SettingsScreen /> : null}</TabPane>
          </View>
          {persistError ? (
            <View style={styles.toast} pointerEvents="box-none">
              <InlineMessage tone="error">{persistError} Tap here to dismiss.</InlineMessage>
              <Text accessibilityRole="button" onPress={clearPersistError} style={StyleSheet.absoluteFill} />
            </View>
          ) : null}
          <FloatingTabBar />
          <SummaryCardModal />
        </>
      ) : status === 'error' ? (
        <StartupError message={loadError ?? 'Unknown error.'} onRetry={retryLoad} />
      ) : null}
    </View>
  );
};

export default function App() {
  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <AppProvider>
          <Shell />
        </AppProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  stage: { flex: 1 },
  toast: { position: 'absolute', left: 16, right: 16, top: 54 },
});
