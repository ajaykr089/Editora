import { useTheme } from '@editora/react-native-ui';
import { Stack } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView } from 'react-native';

/**
 * A page that fills the screen and has something at its bottom that stays above the keyboard. iOS 26 lets a page run on
 * below the header. What scrolls by itself, such as an editor or a chat, would be hidden there, so this header is solid.
 */
export function KeyboardPage({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={useHeaderHeight()} style={{ flex: 1, backgroundColor: colors.background }}>
      <Stack.Screen options={{ headerTransparent: false, headerStyle: { backgroundColor: colors.surface } }} />
      {children}
    </KeyboardAvoidingView>
  );
}
