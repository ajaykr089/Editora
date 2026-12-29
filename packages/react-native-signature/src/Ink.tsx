import { memo } from 'react';
import { Platform } from 'react-native';
import { Path, Text as SvgText } from 'react-native-svg';
import { NAME_LINE, sizeOfName, wholesOf, type Drawing, type Stroke } from './model';
import { pathOf } from './outline';
import type { SignatureTheme } from './theme';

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
