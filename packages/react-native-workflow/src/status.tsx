import { ActivityIndicator, View } from 'react-native';
import type { WorkflowRunStatus } from './run';
import { Text } from './text';
import type { WorkflowTheme } from './theme';

export const statusColor = (status: WorkflowRunStatus, theme: WorkflowTheme): string =>
  status === 'success' ? theme.success : status === 'error' ? theme.danger : status === 'warning' || status === 'waiting' ? theme.warning : status === 'running' ? theme.accent : theme.muted;

/** How a step went, as a sign: its form tells it too, not only its color. Drawn with views, so it needs no icons. */
type SignProps = { status: WorkflowRunStatus; theme: WorkflowTheme; size?: number };
/** Another status is another view: Android would keep the background of the old one. */
export const StatusSign = (props: SignProps) => <Sign key={props.status} {...props} />;
function Sign({ status, theme, size = 28 }: SignProps) {
  const color = statusColor(status, theme);
  if (status === 'running') {
    return (
      <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator size="small" color={color} />
      </View>
    );
  }
  const isHollow = status === 'pending' || status === 'skipped';
  const ink = isHollow ? color : theme.onAccent;
  const bar = (width: number, height: number, turn = '0deg', x = 0, y = 0) => <View key={turn} style={{ position: 'absolute', width: size * width, height: size * height, borderRadius: size / 20, backgroundColor: ink, transform: [{ translateX: size * x }, { translateY: size * y }, { rotate: turn }] }} />;
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', borderWidth: isHollow ? 2 : 0, borderStyle: status === 'pending' ? 'dashed' : 'solid', borderColor: color, backgroundColor: isHollow ? 'transparent' : color }}>
      {/* Bars and not borders: those change sides from right to left. */}
      {status === 'success' ? [bar(0.3, 0.1, '45deg', -0.16, 0.08), bar(0.54, 0.1, '-45deg', 0.08, 0)] : null}
      {status === 'error' ? [bar(0.54, 0.1, '45deg'), bar(0.54, 0.1, '-45deg')] : null}
      {status === 'skipped' ? bar(0.4, 0.09) : null}
      {status === 'waiting' ? (
        <View style={{ flexDirection: 'row', gap: size * 0.13 }}>
          {[0, 1].map((at) => (
            <View key={at} style={{ width: size * 0.12, height: size * 0.42, borderRadius: size / 20, backgroundColor: ink }} />
          ))}
        </View>
      ) : null}
      {status === 'warning' ? (
        <Text allowFontScaling={false} style={{ color: ink, fontSize: size * 0.62, lineHeight: size * 0.78, fontWeight: '800' }}>
          !
        </Text>
      ) : null}
    </View>
  );
}
