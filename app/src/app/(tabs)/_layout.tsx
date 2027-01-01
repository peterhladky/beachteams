import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';

import { createTabButton } from '../../components/TabButton';
import { theme } from '../../constants/theme';
import { useTexts } from '../../hooks/useLanguage';
import { usePushRegistration } from '../../hooks/usePushRegistration';
import type { Texts } from '../../i18n/texts';

type IconName = keyof typeof Ionicons.glyphMap;

const TABS: { name: string; title: keyof Texts['tabs']; icon: IconName }[] = [
  { name: 'my-teams', title: 'myTeams', icon: 'people' },
  { name: 'index', title: 'playCalendar', icon: 'calendar' },
  { name: 'my-replacements', title: 'myReplacements', icon: 'swap-horizontal' },
  { name: 'my-profile', title: 'myProfile', icon: 'person' },
];

export const unstable_settings = { anchor: 'index' };

export default function TabsLayout() {
  const tabTexts = useTexts().tabs;
  usePushRegistration();
  return (
    <Tabs
      backBehavior="initialRoute"
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: theme.tabActive,
        tabBarInactiveTintColor: theme.tabInactive,
        tabBarStyle: {
          backgroundColor: theme.tabBarBackground,
          borderTopWidth: 1,
          borderTopColor: theme.tabBarBorder,
        },
      }}
    >
      {TABS.map((tab) => {
        const title = tabTexts[tab.title];
        return (
          <Tabs.Screen
            key={tab.name}
            name={tab.name}
            options={{
              title,
              tabBarLabel: title,
              tabBarButton: createTabButton(title),
              tabBarIcon: ({ color, size }) => <Ionicons name={tab.icon} color={typeof color === 'string' ? color : undefined} size={size} />,
            }}
          />
        );
      })}
    </Tabs>
  );
}
