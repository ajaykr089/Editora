import { useTheme } from '@editora/react-native-ui';
import { useHeaderHeight } from 'expo-router/react-navigation';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView } from 'react-native';
import { SolidHeader } from './SolidHeader';

/** A page that fills the screen and has something at its bottom that stays above the keyboard. */
export function KeyboardPage({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={useHeaderHeight()} style={{ flex: 1, backgroundColor: colors.background }}>
      <SolidHeader />
      {children}
    </KeyboardAvoidingView>
  );
}
