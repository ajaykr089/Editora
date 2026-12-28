import { useTheme } from '@editora/react-native-ui';
import { Stack } from 'expo-router';

/** iOS 26 lets a page run on below the header. What scrolls by itself, such as an editor, a chat or a board, would be hidden there. */
export function SolidHeader() {
  const { colors } = useTheme();
  return <Stack.Screen options={{ headerTransparent: false, headerStyle: { backgroundColor: colors.surface } }} />;
}
