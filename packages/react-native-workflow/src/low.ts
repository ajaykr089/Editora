import { useEffect, useState } from 'react';
import { Dimensions, Keyboard } from 'react-native';

/** Less room than this over the keyboard is not enough for a title, a name and a field with its suggestions. */
const ENOUGH = 300;
type Shown = { endCoordinates?: { height: number } } | null | undefined;
const isShort = (shown: Shown) => !!shown?.endCoordinates && Dimensions.get('window').height - shown.endCoordinates.height < ENOUGH;

/** Whether the keyboard leaves little room, as on a phone on its side. */
export function useIsLow(): boolean {
  const [isLow, setLow] = useState(() => {
    const height = Keyboard.isVisible?.() ? Keyboard.metrics?.()?.height : undefined;
    return height !== undefined && isShort({ endCoordinates: { height } });
  });
  useEffect(() => {
    const all = [Keyboard.addListener('keyboardDidShow', (shown: Shown) => setLow(isShort(shown))), Keyboard.addListener('keyboardDidHide', () => setLow(false))];
    return () => all.forEach((one) => one.remove());
  }, []);
  return isLow;
}
