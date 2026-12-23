import React, { useMemo, useState } from 'react';
import { Pressable, SafeAreaView, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { AppProvider, Nav, ScreenName, useApp } from './src/context';
import { COLORS, Loading } from './src/components/ui';
import { t } from './src/labels';
import LoginScreen from './src/screens/LoginScreen';
import HomeScreen from './src/screens/HomeScreen';
import ParcelsScreen from './src/screens/ParcelsScreen';
import ParcelDetailScreen from './src/screens/ParcelDetailScreen';
import ScanScreen from './src/screens/ScanScreen';
import CashScreen from './src/screens/CashScreen';
import QueueScreen from './src/screens/QueueScreen';
import ConfirmScreen from './src/screens/ConfirmScreen';
import SettingsScreen from './src/screens/SettingsScreen';

/**
 * Navigation: deliberately simple state stack (no @react-navigation).
 * The app has 8 screens, one stack, no deep links yet — a state stack
 * keeps the bundle and the offline logic simple and reliable on low-end
 * Android phones. Revisit if deep links / nested tabs appear (Phase 5).
 */
interface Route { screen: ScreenName; params?: any }

function Shell() {
  const app = useApp();
  const [stack, setStack] = useState<Route[]>([{ screen: 'home' }]);
  const route = stack[stack.length - 1];

  const nav: Nav = useMemo(() => ({
    go: (screen, params) => setStack((s) => [...s, { screen, params }]),
    back: () => setStack((s) => (s.length > 1 ? s.slice(0, -1) : s)),
    reset: (screen) => setStack([{ screen }]),
  }), []);

  if (!app.ready) return <Loading text="Wassel COD…" />;
  if (!app.session) {
    return (
      <SafeAreaView style={{ flex: 1 }}>
        <StatusBar style="dark" />
        <LoginScreen />
      </SafeAreaView>
    );
  }

  const pending = app.queue.pendingCount();
  const attention = app.queue.attentionCount();
  const tabs: Array<{ screen: ScreenName; icon: string; label: string; badge?: number }> = [
    { screen: 'home', icon: '🏠', label: t(app.lang, 'home') },
    { screen: 'parcels', icon: '📦', label: t(app.lang, 'parcels') },
    { screen: 'scan', icon: '📷', label: t(app.lang, 'scan') },
    { screen: 'cash', icon: '💵', label: t(app.lang, 'cash') },
    {
      screen: 'queue', icon: '🔄', label: t(app.lang, 'queue'),
      badge: pending + attention,
    },
    { screen: 'settings', icon: '⚙️', label: t(app.lang, 'settings') },
  ];

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: COLORS.bg }}>
      <StatusBar style="dark" />
      {!app.online && (
        <View style={styles.offline}>
          <Text style={styles.offlineText}>
            📴 {t(app.lang, 'offline')}
            {pending ? ` (${pending})` : ''}
          </Text>
        </View>
      )}
      <View style={{ flex: 1 }}>
        {route.screen === 'home' && <HomeScreen nav={nav} />}
        {route.screen === 'parcels' && <ParcelsScreen nav={nav} />}
        {route.screen === 'parcel' && <ParcelDetailScreen nav={nav} params={route.params} />}
        {route.screen === 'scan' && <ScanScreen nav={nav} />}
        {route.screen === 'cash' && <CashScreen nav={nav} />}
        {route.screen === 'queue' && <QueueScreen nav={nav} />}
        {route.screen === 'confirm' && <ConfirmScreen nav={nav} />}
        {route.screen === 'settings' && <SettingsScreen nav={nav} />}
      </View>
      <View style={styles.tabBar}>
        {tabs.map((tab) => {
          const active = route.screen === tab.screen;
          return (
            <Pressable key={tab.screen} style={styles.tab}
              onPress={() => nav.reset(tab.screen)}>
              <Text style={{ fontSize: 22 }}>{tab.icon}</Text>
              <Text style={[styles.tabLabel, active && { color: COLORS.green }]}>
                {tab.label}
              </Text>
              {!!tab.badge && (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{tab.badge}</Text>
                </View>
              )}
            </Pressable>
          );
        })}
      </View>
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <AppProvider>
      <Shell />
    </AppProvider>
  );
}

const styles = StyleSheet.create({
  offline: { backgroundColor: COLORS.amber, paddingVertical: 8, paddingHorizontal: 14 },
  offlineText: { color: '#fff', fontWeight: '700', textAlign: 'center' },
  tabBar: {
    flexDirection: 'row', backgroundColor: '#fff',
    borderTopWidth: 1, borderTopColor: COLORS.line, paddingBottom: 6,
  },
  tab: { flex: 1, alignItems: 'center', paddingTop: 8, minHeight: 58 },
  tabLabel: { fontSize: 11, color: COLORS.muted, fontWeight: '700' },
  badge: {
    position: 'absolute', top: 2, right: '22%', minWidth: 20, height: 20,
    borderRadius: 10, backgroundColor: COLORS.red,
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5,
  },
  badgeText: { color: '#fff', fontSize: 12, fontWeight: '800' },
});
