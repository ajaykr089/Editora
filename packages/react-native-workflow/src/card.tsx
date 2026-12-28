import type { ReactNode } from 'react';
import { I18nManager, Platform, View } from 'react-native';
import type { GroupState, Look } from './engine';
import { fill, type WorkflowLabels } from './labels';
import { HEAD } from './model';
import { lookOf } from './run';
import { StatusSign, statusColor } from './status';
import { Text } from './text';
import type { WorkflowTheme } from './theme';
import type { WorkflowDetail, WorkflowIcon, WorkflowNode, WorkflowNote, WorkflowTone } from './types';

export interface WorkflowNodeInfo extends Omit<Look, 'hasErrorPort'> {
  node: WorkflowNode;
  isSelected: boolean;
  /** Under the finger. */
  isHeld: boolean;
  /** The line that is drawn would end here (`yes`), or may not (`no`). */
  target: 'yes' | 'no' | null;
  detail: WorkflowDetail;
  theme: WorkflowTheme;
}
/** Draws the icon of a step. `@editora/react-native-workflow/svg` has one for the icons of the web builder. */
export type RenderWorkflowIcon = (icon: WorkflowIcon, look: { size: number; color: string }) => ReactNode;

/** The canvas is never mirrored; what is in a card is. */
export const side = (): 'rtl' | 'ltr' => (I18nManager.isRTL ? 'rtl' : 'ltr');
/** On the iPhone, all text would stay on the left. There, 'left' is the side where lines start. */
export const atStart = (): { textAlign?: 'left' } => (Platform.OS === 'ios' && I18nManager.isRTL ? { textAlign: 'left' } : {});
/** For a field, 'right' is the right. */
export const fieldAlign = (): 'right' | undefined => (I18nManager.isRTL ? 'right' : undefined);

/** The icon of a step, or the first letter of its name. */
export function Tile({ icon, tone, title, theme, renderIcon, size = 36 }: { icon: WorkflowIcon | null | undefined; tone: WorkflowTone; title: string; theme: WorkflowTheme; renderIcon?: RenderWorkflowIcon; size?: number }) {
  const drawn = icon && renderIcon?.(icon, { size: size / 2, color: theme.onAccent });
  return (
    <View style={{ width: size, height: size, borderRadius: size / 4, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.tones[tone] ?? theme.tones.gray }}>
      {drawn || (
        <Text allowFontScaling={false} style={{ color: theme.onAccent, fontSize: size * 0.44, fontWeight: '700' }}>
          {(Array.from(title.trim())[0] ?? '').toUpperCase()}
        </Text>
      )}
    </View>
  );
}

export function Card({ title, description, tone, icon, kind, run, isDisabled, isSelected, isHeld, target, detail, theme, renderIcon }: WorkflowNodeInfo & { renderIcon?: RenderWorkflowIcon }) {
  const isMarked = isSelected || isHeld || target === 'yes';
  const borderRadius = kind === 'condition' ? 999 : 12;
  if (detail === 'low') return <View style={{ flex: 1, borderRadius, opacity: isDisabled ? 0.5 : 1, backgroundColor: isMarked ? theme.accent : run ? statusColor(run.status, theme) : theme.tones[tone] ?? theme.tones.gray }} />;
  /** The run did not come here. */
  const isOut = run?.status === 'skipped' || run?.status === 'pending';
  const mark = run && !isOut && run.status !== 'success' ? statusColor(run.status, theme) : theme.border;
  return (
    <View
      style={{
        flex: 1,
        direction: side(),
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingHorizontal: kind === 'condition' ? 16 : 12,
        borderRadius,
        borderWidth: isMarked || target ? 2 : 1,
        borderStyle: kind === 'condition' && !isMarked && !target ? 'dashed' : 'solid',
        borderColor: target === 'no' ? theme.danger : isMarked ? theme.accent : mark,
        backgroundColor: theme.card,
      }}
    >
      {run ? (
        <StatusSign status={run.status} theme={theme} />
      ) : (
        <View style={{ opacity: isDisabled ? 0.45 : 1 }}>
          <Tile icon={icon} tone={isDisabled ? 'gray' : tone} title={title} theme={theme} renderIcon={renderIcon} />
        </View>
      )}
      <View style={{ flex: 1 }}>
        <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={{ ...atStart(), color: isDisabled || isOut ? theme.muted : theme.text, fontSize: 14, fontWeight: '600' }}>
          {title}
        </Text>
        {description ? (
          <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={{ ...atStart(), color: run && !isOut && run.status !== 'success' ? statusColor(run.status, theme) : theme.muted, fontSize: 12 }}>
            {description}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

export function NoteCard({ note, isMarked, detail, theme }: { note: WorkflowNote; isMarked: boolean; detail: WorkflowDetail; theme: WorkflowTheme }) {
  return (
    <View style={{ flex: 1, direction: side(), padding: 10, overflow: 'hidden', borderRadius: 8, borderWidth: isMarked ? 2 : 1, borderColor: isMarked ? theme.accent : theme.border, backgroundColor: theme.note }}>
      {detail === 'full' ? (
        <Text maxFontSizeMultiplier={1.3} style={{ ...atStart(), color: theme.noteText, fontSize: 13 }}>
          {note.text}
        </Text>
      ) : null}
    </View>
  );
}

/** A minus, or a plus. */
const FoldSign = ({ isFolded, color }: { isFolded: boolean; color: string }) => (
  <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: color, alignItems: 'center', justifyContent: 'center' }}>
    <View style={{ position: 'absolute', width: 10, height: 2, borderRadius: 1, backgroundColor: color }} />
    {isFolded ? <View style={{ position: 'absolute', width: 2, height: 10, borderRadius: 1, backgroundColor: color }} /> : null}
  </View>
);
/** The frame of an open group, beneath all else. */
export function GroupFrame({ state, theme }: { state: GroupState; theme: WorkflowTheme }) {
  const isMarked = state.isSelected || state.isHeld;
  const tone = theme.tones[state.note.tone ?? 'gray'] ?? theme.tones.gray;
  return (
    <View style={{ flex: 1, borderRadius: 16, borderWidth: isMarked ? 2 : 1, borderColor: isMarked ? theme.accent : tone, overflow: 'hidden' }}>
      <View style={{ flex: 1, backgroundColor: tone, opacity: 0.1 }} />
    </View>
  );
}
/** The title of an open group, or the card of a folded one. Above the lines, which would go through the words. */
export function GroupCard({ state, detail, theme, labels }: { state: GroupState; detail: WorkflowDetail; theme: WorkflowTheme; labels: WorkflowLabels }) {
  const { note, steps, isFolded, status, problem } = state;
  const isMarked = state.isSelected || state.isHeld;
  const tone = theme.tones[note.tone ?? 'gray'] ?? theme.tones.gray;
  const title = note.text || labels.group;
  const whole = { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 } as const;
  if (!isFolded) {
    return detail === 'full' ? (
      <View style={{ direction: side(), flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, height: HEAD, paddingHorizontal: 7 }}>
        <View style={{ flexShrink: 1, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 7, backgroundColor: theme.canvas }}>
          <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={{ ...atStart(), color: theme.text, fontSize: 13, fontWeight: '700' }}>
            {title}
          </Text>
        </View>
        <View style={{ borderRadius: 11, backgroundColor: theme.canvas }}>
          <FoldSign isFolded={false} color={theme.muted} />
        </View>
      </View>
    ) : null;
  }
  if (detail === 'low') return <View style={{ flex: 1, borderRadius: 12, backgroundColor: isMarked ? theme.accent : status ? statusColor(status, theme) : tone }} />;
  const color = isMarked ? theme.accent : status === null || status === 'success' || status === 'skipped' || status === 'pending' ? theme.border : statusColor(status, theme);
  const plate = { ...whole, borderRadius: 12, borderWidth: 1, borderColor: color, backgroundColor: theme.card };
  const count = steps.length === 1 ? labels.oneStep : fill(labels.someSteps, { count: steps.length });
  return (
    <View style={{ flex: 1 }}>
      {/* More cards below it: there is something in it. */}
      <View style={{ ...plate, left: 10, right: 10, bottom: -8 }} />
      <View style={{ ...plate, left: 5, right: 5, bottom: -4 }} />
      <View style={{ flex: 1, direction: side(), flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, borderRadius: 12, borderWidth: isMarked ? 2 : 1, borderColor: color, backgroundColor: theme.card }}>
        {status ? <StatusSign status={status} theme={theme} /> : <View style={{ width: 8, alignSelf: 'stretch', marginVertical: 12, borderRadius: 4, backgroundColor: tone }} />}
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={{ ...atStart(), color: theme.text, fontSize: 14, fontWeight: '600' }}>
            {title}
          </Text>
          <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={{ ...atStart(), color: theme.muted, fontSize: 12 }}>
            {status ? `${lookOf({ status: status === 'waiting' ? 'running' : status }, status === 'waiting', labels).label} · ${count}` : count}
          </Text>
        </View>
        <FoldSign isFolded color={theme.muted} />
      </View>
      {problem ? <ProblemSign isBad={problem === 'error'} theme={theme} /> : null}
    </View>
  );
}
export const ProblemSign = ({ isBad, theme }: { isBad: boolean; theme: WorkflowTheme }) => (
  <View style={{ position: 'absolute', right: -8, top: -8, width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: isBad ? theme.danger : theme.warning }}>
    <Text allowFontScaling={false} style={{ color: theme.onAccent, fontSize: 13, lineHeight: 16, fontWeight: '800' }}>
      !
    </Text>
  </View>
);
