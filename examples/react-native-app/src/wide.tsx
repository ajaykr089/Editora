import { Children, type ReactNode } from 'react';
import { useWindowDimensions, View } from 'react-native';

/** A tablet, or a large phone on its side. It follows when the window gets smaller, as on an iPad with two apps. */
export const useWide = () => useWindowDimensions().width >= 768;

/** Below each other on a phone, two beside each other on a tablet. */
export function Columns({ children }: { children: ReactNode }) {
  const wide = useWide();
  if (!wide) return <>{children}</>;
  const items = Children.toArray(children);
  return (
    <View style={{ flexDirection: 'row', gap: 16, alignItems: 'flex-start' }}>
      {[0, 1].map((side) => (
        <View key={side} style={{ flex: 1, gap: 16 }}>{items.filter((_, index) => index % 2 === side)}</View>
      ))}
    </View>
  );
}
