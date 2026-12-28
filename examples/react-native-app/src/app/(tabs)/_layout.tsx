import { BriefcaseIcon } from '@editora/react-native-icons/icons/briefcase';
import { HomeIcon } from '@editora/react-native-icons/icons/home';
import { SettingsIcon } from '@editora/react-native-icons/icons/settings';
import { Tabs } from 'expo-router';

export default function TabsLayout() {
  return (
    <Tabs>
      <Tabs.Screen name="index" options={{ title: 'Today', tabBarIcon: ({ color, focused }) => <HomeIcon color={color} variant={focused ? 'solid' : 'outline'} /> }} />
      <Tabs.Screen name="jobs" options={{ title: 'Jobs', tabBarIcon: ({ color, focused }) => <BriefcaseIcon color={color} variant={focused ? 'solid' : 'outline'} /> }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings', tabBarIcon: ({ color, focused }) => <SettingsIcon color={color} variant={focused ? 'solid' : 'outline'} /> }} />
    </Tabs>
  );
}
