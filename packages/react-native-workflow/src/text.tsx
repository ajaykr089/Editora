import { forwardRef, useSyncExternalStore, type ForwardedRef } from 'react';
import { Dimensions, Text as NativeText } from 'react-native';

const subscribe = (tell: () => void) => {
  const { remove } = Dimensions.addEventListener('change', tell);
  return () => remove();
};
const textSize = () => Dimensions.get('window').fontScale;

/**
 * A text that starts again when the text size of the phone is changed. An iPhone keeps the old measures of a text that stays, and cuts it off.
 * Only the text does: a field keeps its caret, and the canvas its place. Turning the phone draws nothing again.
 */
export const Text = forwardRef(function Text(props: Record<string, any>, ref: ForwardedRef<any>) {
  return <NativeText key={useSyncExternalStore(subscribe, textSize, textSize)} ref={ref} {...props} />;
});
