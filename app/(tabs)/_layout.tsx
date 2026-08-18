import { Tabs } from 'expo-router';
import { Text, type ColorValue } from 'react-native';
import { theme } from '../../src/ui/theme';

function TabIcon({ label, color }: { label: string; color: ColorValue }) {
  return <Text style={{ color, fontSize: 18 }}>{label}</Text>;
}

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: theme.color.background },
        headerTintColor: theme.color.text,
        tabBarStyle: {
          backgroundColor: theme.color.panel,
          borderTopColor: theme.color.panelEdge,
        },
        tabBarActiveTintColor: theme.color.led,
        tabBarInactiveTintColor: theme.color.textDim,
        sceneStyle: { backgroundColor: theme.color.background },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: '전광판',
          tabBarIcon: ({ color }) => <TabIcon label="◧" color={color} />,
        }}
      />
      <Tabs.Screen
        name="trip"
        options={{
          title: '하차 알림',
          tabBarIcon: ({ color }) => <TabIcon label="◎" color={color} />,
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: '설정',
          tabBarIcon: ({ color }) => <TabIcon label="⚙" color={color} />,
        }}
      />
    </Tabs>
  );
}
