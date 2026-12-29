import { BriefcaseIcon } from '@editora/react-native-icons/icons/briefcase';
import { BuildingIcon } from '@editora/react-native-icons/icons/building';
import { HomeIcon } from '@editora/react-native-icons/icons/home';
import { SparklesIcon } from '@editora/react-native-icons/icons/sparkles';
import { SettingsIcon } from '@editora/react-native-icons/icons/settings';
import { useToastOffset } from '@editora/react-native-ui';
import { Tabs } from 'expo-router';

export default function TabsLayout() {
  // The height of the tabs.
  useToastOffset(49);
  return (
    // The header and the tabs keep their height with large text, so their words keep their size.
    <Tabs screenOptions={{ tabBarHideOnKeyboard: true, headerTitleAllowFontScaling: false, tabBarAllowFontScaling: false }}>
      <Tabs.Screen name="index" options={{ title: 'Today', tabBarIcon: ({ color, focused }) => <HomeIcon color={color} variant={focused ? 'solid' : 'outline'} /> }} />
      <Tabs.Screen name="jobs" options={{ title: 'Jobs', tabBarIcon: ({ color, focused }) => <BriefcaseIcon color={color} variant={focused ? 'solid' : 'outline'} /> }} />
      <Tabs.Screen name="assistant" options={{ title: 'Assistant', tabBarIcon: ({ color, focused }) => <SparklesIcon color={color} variant={focused ? 'solid' : 'outline'} /> }} />
      <Tabs.Screen name="office" options={{ title: 'Office', tabBarIcon: ({ color, focused }) => <BuildingIcon color={color} variant={focused ? 'solid' : 'outline'} /> }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings', tabBarIcon: ({ color, focused }) => <SettingsIcon color={color} variant={focused ? 'solid' : 'outline'} /> }} />
    </Tabs>
  );
}
