import { forwardRef, useImperativeHandle } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Svg from 'react-native-svg';
import { frameOf, type PngOptions } from './drawing';
import { fontOf, Ink } from './Ink';
import { isEmpty, type Drawing } from './model';
import { useSignatureTheme, type SignatureMode, type SignatureTheme } from './theme';
import { usePainter } from './usePainter';

export interface SignatureHandle {
  /** A `data:` address, or `null` when it is empty. Unlike the function `toPng`, it also paints a typed name. */
  toPng(options?: PngOptions): Promise<string | null>;
}

export interface SignatureProps {
  drawing: Drawing | null | undefined;
  /** Shows only the part with ink. */
  trim?: boolean;
  /** For strokes without a color of their own. Default: the ink of the theme. */
  color?: string;
  mode?: SignatureMode;
  theme?: Partial<SignatureTheme>;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  testID?: string;
}

/** Shows a finished signature or drawing, sharp at every size. It fills the width it gets and keeps its shape. */
export const Signature = forwardRef<SignatureHandle, SignatureProps>(function Signature({ drawing, trim, color, mode, theme, style, accessibilityLabel, testID }, handle) {
  const look = useSignatureTheme(mode, theme);
  const { paint, element } = usePainter(look);
  useImperativeHandle(handle, () => ({ toPng: (options) => paint(drawing, options) }), [drawing, paint]);
  if (!drawing || isEmpty(drawing)) return null;
  const { x, y, width, height } = frameOf(drawing, { trim });
  const name = drawing.typed?.text.trim();
  // A single line can be a hundred times as wide as it is high, or the other way round. It is put in the middle then.
  return (
    <View testID={testID} accessible accessibilityRole="image" accessibilityLabel={accessibilityLabel ?? (name || 'Signature')} style={[{ aspectRatio: Math.max(0.5, width / height), maxWidth: '100%' }, style]}>
      <Svg width="100%" height="100%" viewBox={`${x} ${y} ${width} ${height}`}>
        <Ink drawing={drawing} ink={color ?? look.ink} font={fontOf(look)} />
      </Svg>
      {element}
    </View>
  );
});
