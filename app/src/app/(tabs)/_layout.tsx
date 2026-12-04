import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';

import { createTabButton } from '../../components/TabButton';
import { theme } from '../../constants/theme';

type IconName = keyof typeof Ionicons.glyphMap;

const TABS: { name: string; title: string; icon: IconName }[] = [
  { name: 'my-teams', title: 'My Teams', icon: 'people' },
  { name: 'index', title: 'Play calendar', icon: 'calendar' },
  { name: 'my-replacements', title: 'My replacements', icon: 'swap-horizontal' },
  { name: 'my-profile', title: 'My profile', icon: 'person' },
];

export const unstable_settings = { anchor: 'index' };

export default function TabsLayout() {
  return (
    <Tabs
      backBehavior="initialRoute"
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: theme.yellow,
        tabBarInactiveTintColor: theme.inactiveTab,
        tabBarStyle: { backgroundColor: theme.blue },
      }}
    >
      {TABS.map((tab) => (
        <Tabs.Screen
          key={tab.name}
          name={tab.name}
          options={{
            title: tab.title,
            tabBarLabel: tab.title,
            tabBarButton: createTabButton(tab.title),
            tabBarIcon: ({ color, size }) => <Ionicons name={tab.icon} color={typeof color === 'string' ? color : undefined} size={size} />,
          }}
        />
      ))}
    </Tabs>
  );
}
