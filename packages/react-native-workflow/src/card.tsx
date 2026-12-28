import type { ReactNode } from 'react';
import { I18nManager, Platform, View } from 'react-native';
import type { Look } from './engine';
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
        <Text maxFontSizeMultiplier={1.3} style={{ ...atStart(), color: theme.noteText, fontSize: 13, lineHeight: 18 }}>
          {note.text}
        </Text>
      ) : null}
    </View>
  );
}
