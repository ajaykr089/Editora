import { IconProvider } from '@editora/react-native-icons/provider';
import { clearSharedFiles } from '@editora/react-native-data-grid/expo-files';
import { ChartProvider } from '@editora/react-native-charts';
import { toNavigationTheme, UIProvider, useEditoraProps, useTheme } from '@editora/react-native-ui';
import { useCalendars, useLocales } from 'expo-localization';
import { Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, type ReactNode } from 'react';
import { Appearance } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { BRANDS, useSettings } from '@/data/settings';

/** On iOS 26 a swipe to the right anywhere on a page goes back. Where people drag things, only one from the edge does. */
const DRAGS = { fullScreenGestureEnabled: false };

/** Home lies below a screen that was opened by a link, so that there is always a way back. */
export const unstable_settings = { anchor: '(tabs)' };

export default function RootLayout() {
  // Excel files that were shared the last time.
  useEffect(clearSharedFiles, []);
  return (
    <SafeAreaProvider>
      <Look>
        <Stack screenOptions={{ headerBackButtonDisplayMode: 'minimal' }}>
          <Stack.Screen name="(tabs)" options={{ title: 'Sitebook', headerShown: false }} />
          <Stack.Screen name="job/[id]/index" options={{ title: 'Job' }} />
          <Stack.Screen name="job/[id]/report" options={{ title: 'Report' }} />
          <Stack.Screen name="job/[id]/chat" options={{ title: 'Office' }} />
          <Stack.Screen name="job/[id]/sign" options={{ title: 'Read and sign' }} />
          <Stack.Screen name="office/plan" options={{ title: 'Plan', ...DRAGS }} />
          <Stack.Screen name="office/costs" options={{ title: 'Parts and hours', ...DRAGS }} />
          <Stack.Screen name="office/approval" options={{ title: 'After a report', ...DRAGS }} />
          <Stack.Screen name="looks" options={{ title: 'All packages' }} />
        </Stack>
      </Look>
    </SafeAreaProvider>
  );
}

/** The brand color and dark mode are chosen here, once, for everything below. */
function Look({ children }: { children: ReactNode }) {
  const { mode, brand } = useSettings();
  const [calendar] = useCalendars();
  const [locale] = useLocales();
  const { light, dark } = BRANDS[brand];
  // Also for what the phone draws: the keyboard, questions and the status bar.
  useEffect(() => Appearance.setColorScheme(mode === 'system' ? 'auto' : mode), [mode]);
  return (
    <UIProvider
      mode={mode}
      theme={{ colors: { primary: light }, radius: 10 }}
      darkTheme={{ colors: { primary: dark } }}
      insets={useSafeAreaInsets()}
      locale={locale.languageTag}
      calendar={calendar.calendar}
      clock24={calendar.uses24hourClock}
    >
      <Shared>{children}</Shared>
    </UIProvider>
  );
}

/** What takes its look from a provider: the navigation, icons and charts. */
function Shared({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const looks = useEditoraProps();
  return (
    <ThemeProvider value={toNavigationTheme(theme)}>
      <IconProvider {...looks.icons} size={22}>
        <ChartProvider {...looks.charts}>{children}</ChartProvider>
      </IconProvider>
      <StatusBar style={theme.mode === 'dark' ? 'light' : 'dark'} />
    </ThemeProvider>
  );
}
