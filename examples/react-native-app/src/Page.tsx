import { SortableScrollView } from '@editora/react-native-sortable';
import type { ReactNode } from 'react';
import { ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** A screen that scrolls. On a tablet the text does not run over the whole width. With `sorts`, a list in it can be put in order: the page then stays still. `wide` is for `Columns`. */
export function Page({ children, bottom = true, sorts, wide }: { children: ReactNode; bottom?: boolean; sorts?: boolean; wide?: boolean }) {
  const Scroll = sorts ? SortableScrollView : ScrollView;
  const insets = useSafeAreaInsets();
  return (
    <Scroll
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ padding: 16, paddingBottom: 24 + (bottom ? insets.bottom : 0), gap: 16, width: '100%', maxWidth: wide ? 1200 : 720, alignSelf: 'center' }}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
    >
      {children}
    </Scroll>
  );
}
