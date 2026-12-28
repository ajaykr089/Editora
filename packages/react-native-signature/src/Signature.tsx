import { memo } from 'react';
import { Platform, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Path, Text as SvgText } from 'react-native-svg';
import { frameOf, isEmpty } from './drawing';
import { NAME_LINE, sizeOfName, wholesOf, type Drawing, type Stroke } from './model';
import { pathOf } from './outline';
import { useSignatureTheme, type SignatureMode, type SignatureTheme } from './theme';

// A finished stroke never changes, so its shape is worked out once.
const paths = new WeakMap<Stroke, string>();
function pathFor(stroke: Stroke): string {
  let path = paths.get(stroke);
  if (path === undefined) paths.set(stroke, (path = pathOf(stroke)));
  return path;
}

interface LineProps { all: readonly Stroke[]; ink: string }
const Line = memo(
  function Line({ all, ink }: LineProps) {
    return <Path d={all.map(pathFor).join('')} fill={all[0].color ?? ink} fillOpacity={all[0].opacity ?? 1} />;
  },
  (last: LineProps, next: LineProps) => last.ink === next.ink && last.all.length === next.all.length && last.all.every((stroke, i) => stroke === next.all[i]),
);

export const fontOf = (theme: SignatureTheme): string => theme.signatureFont ?? (Platform.OS === 'ios' ? 'Snell Roundhand' : 'cursive');

/** What a drawing consists of, for inside an `<Svg>`. */
export function Ink({ drawing, ink, font }: { drawing: Drawing; ink: string; font: string }) {
  const text = drawing.typed?.text.trim();
  return (
    <>
      {wholesOf(drawing.strokes).map((all, i) => <Line key={i} all={all} ink={ink} />)}
      {text ? (
        <SvgText x={drawing.width / 2} y={drawing.height * NAME_LINE} textAnchor="middle" fontFamily={font} fontSize={sizeOfName(text, drawing.width, drawing.height).size} fill={drawing.typed?.color ?? ink}>
          {text}
        </SvgText>
      ) : null}
    </>
  );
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
export function Signature({ drawing, trim, color, mode, theme, style, accessibilityLabel, testID }: SignatureProps) {
  const look = useSignatureTheme(mode, theme);
  if (!drawing || isEmpty(drawing)) return null;
  const { x, y, width, height } = frameOf(drawing, { trim });
  const name = drawing.typed?.text.trim();
  // A single line can be a hundred times as wide as it is high, or the other way round. It is put in the middle then.
  return (
    <View testID={testID} accessible accessibilityRole="image" accessibilityLabel={accessibilityLabel ?? (name || 'Signature')} style={[{ aspectRatio: Math.max(0.5, width / height), maxWidth: '100%' }, style]}>
      <Svg width="100%" height="100%" viewBox={`${x} ${y} ${width} ${height}`}>
        <Ink drawing={drawing} ink={color ?? look.ink} font={fontOf(look)} />
      </Svg>
    </View>
  );
}
