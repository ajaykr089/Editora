import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type ForwardedRef, type ReactNode } from 'react';
import { Pressable, ScrollView, TextInput, useColorScheme, View, type StyleProp, type ViewStyle } from 'react-native';
import { WorkflowCanvas, type WorkflowCanvasProps } from './canvas';
import { atStart, fieldAlign } from './card';
import { fill, LABELS } from './labels';
import { useIsLow } from './low';
import { WorkflowPalette } from './palette';
import { useSame } from './same';
import { Button, Sheet, type Insets } from './sheet';
import { WorkflowSettings, type WorkflowSettingsProps, type WorkflowSettingsRef } from './settings';
import { Text } from './text';
import { themeOf } from './theme';
import type { WorkflowNode, WorkflowSelection, WorkflowStepType } from './types';
import { useWorkflow, type UseWorkflowOptions, type Workflow, type WorkflowPlace } from './workflow';

export interface WorkflowEditorProps extends UseWorkflowOptions, Pick<WorkflowCanvasProps, 'renderNode' | 'renderIcon' | 'theme' | 'minZoom' | 'maxZoom' | 'onViewportChange'> {
  /** A step was tapped again, or its Settings button was. With this, you show your own form for it in place of the settings here. */
  onOpenStep?: (step: WorkflowNode) => void;
  /** Draws a setting in your own way. Give `undefined` for those that stay as they are. */
  renderField?: WorkflowSettingsProps['renderField'];
  /** A small picture of all of it. Left out, it is there from 12 steps on. */
  minimap?: boolean;
  /** Room for the home bar and the like: what `useSafeAreaInsets()` gives. */
  insets?: Insets;
  /** Shown over the canvas when there are no steps, in place of the text. */
  empty?: ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/** The text of a note, which is lower when the keyboard leaves little room. */
function NoteInput({ style, ...props }: Record<string, any>) {
  const isLow = useIsLow();
  return <TextInput disableFullscreenUI {...props} style={{ ...style, flexShrink: 1, minHeight: isLow ? 48 : 120, maxHeight: 240, ...(isLow && { marginTop: 4, marginBottom: 8 }) }} />;
}

/** Where the step that is picked next goes. */
type Adding = { place?: WorkflowPlace };

/** A whole editor: the canvas with its toolbar, the list of steps, notes and problems. */
export const WorkflowEditor = forwardRef(function WorkflowEditor(props: WorkflowEditorProps, ref: ForwardedRef<Workflow>) {
  const { renderNode, renderIcon, theme: look, minZoom, maxZoom, onViewportChange, onOpenStep, renderField, minimap, insets = {}, empty, style, testID, ...options } = props;
  const { stepTypes = [], canConnect, readOnly = false, labels } = options;
  const theme = themeOf(look, useColorScheme());
  const words = useSame({ ...LABELS, ...labels });
  const workflow = useWorkflow(options);
  const { graph, selection, issues, isSelecting } = workflow;
  useImperativeHandle(ref, () => workflow);

  const [adding, setAdding] = useState<Adding | null>(null);
  const [note, setNote] = useState<{ id: string; text: string } | null>(null);
  const [hasIssues, setIssues] = useState(false);
  const [opened, setOpened] = useState<string | null>(null);
  const form = useRef<WorkflowSettingsRef>(null);
  const openStep = (node: WorkflowNode) => (onOpenStep ? onOpenStep(node) : setOpened(node.id));

  const steps = selection?.kind === 'step' ? selection.ids : [];
  const step = steps.length === 1 ? graph.nodes.find(({ id }) => id === steps[0]) : undefined;
  const openNote = (id: string) => {
    if (!readOnly) setNote({ id, text: graph.notes?.find((one) => one.id === id)?.text ?? '' });
  };
  const open = ({ kind, ids: [id] }: WorkflowSelection) => {
    if (kind === 'note') openNote(id);
    const node = kind === 'step' ? graph.nodes.find((one) => one.id === id) : undefined;
    if (node) openStep(node);
  };
  const place: WorkflowPlace | undefined = adding?.place ?? (step ? { after: step.id } : selection?.kind === 'line' ? { line: selection.ids[0] } : undefined);
  const source = place && ('after' in place ? place.after : 'from' in place ? place.from : 'line' in place ? graph.edges.find(({ id }) => id === place.line)?.from : undefined);
  const filter = useCallback(
    (type: WorkflowStepType) => {
      const from = graph.nodes.find(({ id }) => id === source);
      // Nothing leads to a trigger.
      return !from || (type.kind !== 'trigger' && canConnect?.(from, { id: '', type: type.type, x: 0, y: 0 }) !== false);
    },
    [graph, source, canConnect],
  );
  const pick = (type: string) => {
    setAdding(null);
    workflow.addStep(type, adding?.place);
  };
  const isOff = useMemo(() => {
    const chosen = new Set(steps);
    return steps.length > 0 && graph.nodes.every(({ id, disabled }) => !chosen.has(id) || disabled);
  }, [graph, selection]);

  const button = (title: string, onPress: () => void, more: Partial<Parameters<typeof Button>[0]> = {}) => <Button key={title} title={title} onPress={onPress} theme={theme} {...more} />;
  const add = (title: string) => button(title, () => setAdding({}), { isMain: true, isOff: !stepTypes.length });
  const undo = [button(words.undo, workflow.undo, { isOff: !workflow.canUndo }), button(words.redo, workflow.redo, { isOff: !workflow.canRedo })];
  const problems = issues.length ? button(issues.length === 1 ? words.oneProblem : fill(words.someProblems, { count: issues.length }), () => setIssues(true), { isBad: true, testID: 'workflow-problems' }) : null;
  const removal = button(words.delete, () => workflow.remove(), { isBad: true });
  const isPicking = isSelecting || steps.length > 1;
  const tools = readOnly
    ? [step ? button(words.settings, () => openStep(step), { isMain: true }) : null, button(words.fit, () => workflow.canvas.current?.fit()), problems]
    : isPicking
      ? [
          button(words.done, () => {
            workflow.setSelecting(false);
            workflow.select(null);
          }, { isMain: true }),
          button(words.selectAll, workflow.selectAll),
          button(words.duplicate, () => workflow.duplicate(), { isOff: !steps.length }),
          button(words.copy, () => workflow.copy(), { isOff: !steps.length }),
          button(isOff ? words.turnOn : words.turnOff, () => workflow.setDisabled(!isOff), { isOff: !steps.length }),
          button(words.delete, () => workflow.remove(), { isBad: true, isOff: !steps.length }),
          ...undo,
        ]
      : step
        ? [
            add(words.addAfter),
            button(words.settings, () => openStep(step)),
            button(words.duplicate, () => workflow.duplicate()),
            button(words.copy, () => workflow.copy()),
            button(isOff ? words.turnOn : words.turnOff, () => workflow.setDisabled(!isOff)),
            removal,
            ...undo,
          ]
        : selection?.kind === 'line'
          ? [add(words.addToLine), removal, ...undo]
          : selection?.kind === 'note'
            ? [button(words.editNote, () => openNote(selection.ids[0]), { isMain: true }), removal, ...undo]
            : [
                add(words.addStep),
                ...undo,
                problems,
                button(words.select, () => workflow.setSelecting(true), { isOff: !graph.nodes.length }),
                button(words.fit, () => workflow.canvas.current?.fit()),
                button(words.tidy, () => {
                  workflow.tidy();
                  workflow.canvas.current?.fit();
                }, { isOff: !graph.nodes.length }),
                button(words.addNote, () => {
                  const id = workflow.addNote();
                  if (id) setNote({ id, text: '' });
                }),
                button(words.paste, () => workflow.paste(), { isOff: !workflow.canPaste }),
              ];
  const count = isPicking && steps.length ? fill(words.stepsSelected, { count: steps.length }) : null;
  const closeNote = () => {
    if (note && graph.notes?.some(({ id, text }) => id === note.id && text !== note.text)) workflow.updateNote(note.id, { text: note.text });
    setNote(null);
  };
  const isGone = opened !== null && !graph.nodes.some(({ id }) => id === opened);
  useEffect(() => {
    // An undo that brings the step back does not open its settings.
    if (isGone) setOpened(null);
  }, [isGone]);
  const closeSettings = () => {
    // The button of the phone first leaves a list of choices.
    if (!form.current?.back()) setOpened(null);
  };
  const sheet = adding
    ? { title: words.addStep, close: words.close, onClose: () => setAdding(null), children: <WorkflowPalette stepTypes={stepTypes} filter={filter} onPick={pick} renderIcon={renderIcon} theme={theme} labels={words} /> }
    : note
      ? {
          title: words.note,
          close: words.done,
          onClose: closeNote,
          children: (
          <NoteInput
            autoFocus
            multiline
            textAlign={fieldAlign()}
            accessibilityLabel={words.note}
            value={note.text}
            onChangeText={(text: string) => setNote({ ...note, text })}
            style={{ margin: 16, marginTop: 4, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: theme.border, fontSize: 16, textAlignVertical: 'top', color: theme.noteText, backgroundColor: theme.note }}
          />
          ),
        }
      : opened !== null && !isGone
        ? {
            title: workflow.titleOf(opened),
            close: words.done,
            onClose: closeSettings,
            onDone: () => setOpened(null),
            children: <WorkflowSettings key={opened} ref={form} workflow={workflow} step={opened} theme={theme} renderField={renderField} />,
          }
        : hasIssues && issues.length
          ? {
              title: words.problems,
              close: words.close,
              onClose: () => setIssues(false),
              children: (
          <ScrollView contentContainerStyle={{ paddingBottom: 16 }} style={{ flexShrink: 1 }}>
            {issues.map(({ nodeId, key, message, severity }, index) => {
              const name = nodeId === undefined ? '' : workflow.titleOf(nodeId);
              return (
                <Pressable
                  key={index}
                  accessibilityRole={name ? 'button' : 'text'}
                  disabled={!name}
                  onPress={() => {
                    setIssues(false);
                    workflow.select({ kind: 'step', ids: [nodeId!] });
                    workflow.canvas.current?.centerOn(nodeId!);
                    if (key !== undefined) openStep(graph.nodes.find(({ id }) => id === nodeId)!);
                    else workflow.canvas.current?.focus(nodeId!);
                  }}
                  style={{ minHeight: 56, justifyContent: 'center', paddingHorizontal: 16, paddingVertical: 8 }}
                >
                  {name ? <Text style={{ ...atStart(), fontSize: 16, fontWeight: '600', color: theme.text }}>{name}</Text> : null}
                  <Text style={{ ...atStart(), fontSize: 14, color: severity === 'warning' ? theme.warning : theme.danger }}>{message}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
              ),
            }
          : null;
  return (
    <View testID={testID} style={[{ flex: 1, backgroundColor: theme.canvas }, style]}>
      <View style={{ flex: 1 }}>
        <WorkflowCanvas
          {...workflow.canvasProps}
          renderNode={renderNode}
          renderIcon={renderIcon}
          theme={theme}
          minZoom={minZoom}
          maxZoom={maxZoom}
          onViewportChange={onViewportChange}
          minimap={minimap ?? graph.nodes.length >= 12}
          onOpen={open}
          onAddToLine={stepTypes.length ? (line) => setAdding({ place: { line } }) : undefined}
          onDropLine={stepTypes.length ? (drop) => setAdding({ place: drop }) : undefined}
        />
        {graph.nodes.length ? null : (
          <View pointerEvents="box-none" style={{ position: 'absolute', left: 24, right: 24, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>
            {empty ?? <Text style={{ fontSize: 16, textAlign: 'center', color: theme.muted }}>{words.noSteps}</Text>}
          </View>
        )}
      </View>
      <View style={{ borderTopWidth: 1, borderColor: theme.border, paddingBottom: insets.bottom ?? 0, backgroundColor: theme.card }}>
        {count ? (
          <Text accessibilityLiveRegion="polite" style={{ ...atStart(), paddingHorizontal: 16, paddingTop: 8, fontSize: 13, fontWeight: '600', color: theme.muted }}>
            {count}
          </Text>
        ) : null}
        <ScrollView
          // Another set of buttons starts at its beginning.
          key={isPicking ? 'several' : selection?.kind ?? 'none'}
          horizontal
          accessibilityRole="toolbar"
          accessibilityLabel={words.tools}
          keyboardShouldPersistTaps="handled"
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8, paddingVertical: 8, paddingLeft: 12 + (insets.left ?? 0), paddingRight: 12 + (insets.right ?? 0) }}
        >
          {tools}
        </ScrollView>
      </View>
      {/* One sheet for all: an iPhone does not open one while another one closes. */}
      {sheet ? (
        <Sheet {...sheet} theme={theme} insets={insets} />
      ) : null}
    </View>
  );
});
