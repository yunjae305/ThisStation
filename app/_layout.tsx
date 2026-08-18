import { useEffect } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { SettingsProvider } from '../src/storage/SettingsContext';
import { prepareNotifications } from '../src/notifications/notifier';
import { theme } from '../src/ui/theme';
import '../src/notifications/backgroundTask';

export default function RootLayout() {
  useEffect(() => {
    void prepareNotifications();
  }, []);

  return (
    <SafeAreaProvider>
      <SettingsProvider>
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
