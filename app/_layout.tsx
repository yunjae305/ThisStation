import { useEffect } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { SettingsProvider, useSettings } from '../src/storage/SettingsContext';
import { syncWidget } from '../src/widget/sync';
import { prepareNotifications } from '../src/notifications/notifier';
import { theme } from '../src/ui/theme';
import '../src/notifications/backgroundTask';

/** 기본 역이나 API 키가 바뀌면 홈 화면 위젯도 따라 갱신한다. */
function WidgetSync() {
  const { settings, ready } = useSettings();
  useEffect(() => {
    if (!ready) return;
    void syncWidget(settings.home, settings.apiKey).catch(() => undefined);
  }, [ready, settings.home?.lineId, settings.home?.station, settings.apiKey]);
  return null;
}

export default function RootLayout() {
  useEffect(() => {
    void prepareNotifications();
  }, []);

  return (
    <SafeAreaProvider>
      <SettingsProvider>
        <WidgetSync />
        <StatusBar style="light" />
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: theme.color.background },
            headerTintColor: theme.color.text,
            headerTitleStyle: { fontWeight: '700' },
            contentStyle: { backgroundColor: theme.color.background },
          }}
        >
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen
            name="select-station"
            options={{ presentation: 'modal', title: '역 선택' }}
          />
        </Stack>
      </SettingsProvider>
    </SafeAreaProvider>
  );
}
