import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type ForwardedRef, type ReactNode } from 'react';
import { Dimensions, Pressable, ScrollView, TextInput, useColorScheme, View, type StyleProp, type ViewStyle } from 'react-native';
import { WorkflowCanvas, type WorkflowCanvasProps } from './canvas';
import { atStart, fieldAlign } from './card';
import { fill, LABELS } from './labels';
import { useIsLow } from './low';
import { groupsOf } from './model';
import { WorkflowPalette } from './palette';
import { useSame } from './same';
import { Button, Sheet, Toolbar, type Insets } from './sheet';
import { WorkflowSettings, type WorkflowSettingsProps, type WorkflowSettingsRef } from './settings';
import { Text } from './text';
import { themeOf } from './theme';
import type { WorkflowIssue, WorkflowNode, WorkflowSelection, WorkflowStepType } from './types';
import { useWorkflow, type UseWorkflowOptions, type Workflow, type WorkflowPlace } from './workflow';

export interface WorkflowEditorProps extends UseWorkflowOptions, Pick<WorkflowCanvasProps, 'renderNode' | 'renderIcon' | 'renderCurve' | 'quickDrag' | 'theme' | 'minZoom' | 'maxZoom' | 'onViewportChange'> {
  /** A step was tapped again, or its Settings button was. With this, you show your own form for it in place of the settings here. */
  onOpenStep?: (step: WorkflowNode) => void;
  /** With it there is a Run button. The problems tell whether the workflow is ready: refuse to run while there are errors. */
  onRun?: (issues: readonly WorkflowIssue[]) => void;
  /** Draws a setting in your own way. Give `undefined` for those that stay as they are. */
  renderField?: WorkflowSettingsProps['renderField'];
  /** A small picture of all of it. Left out, it is there from 12 steps on. */
  minimap?: boolean;
  /** The list of steps and the settings beside the canvas, in place of sheets. Left out, they are there when the editor is at least 960 wide, as on a tablet on its side. */
  sides?: boolean;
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

/** So wide that there is room at both sides of the canvas. */
const WIDE = 960;
/** Where the step that is picked next goes. */
type Adding = { place?: WorkflowPlace };

/** A whole editor: the canvas with its toolbar, the list of steps, notes and problems. */
export const WorkflowEditor = forwardRef(function WorkflowEditor(props: WorkflowEditorProps, ref: ForwardedRef<Workflow>) {
  const { renderNode, renderIcon, renderCurve, quickDrag, sides, theme: look, minZoom, maxZoom, onViewportChange, onOpenStep, onRun, renderField, minimap, insets = {}, empty, style, testID, ...options } = props;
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
  const [wide, setWide] = useState(() => Dimensions.get('window').width >= WIDE);
  const hasSides = sides ?? wide;
  const form = useRef<WorkflowSettingsRef>(null);
  const openStep = (node: WorkflowNode) => (onOpenStep ? onOpenStep(node) : hasSides ? workflow.select({ kind: 'step', ids: [node.id] }) : setOpened(node.id));

  const steps = selection?.kind === 'step' ? selection.ids : [];
  const step = steps.length === 1 ? graph.nodes.find(({ id }) => id === steps[0]) : undefined;
  const group = selection?.kind === 'note' ? groupsOf(graph).get(selection.ids[0]) : undefined;
  const isInGroup = steps.some((id) => workflow.groupOf(id));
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
  // With the list at the side, there is no need for the button.
  const hasList = hasSides && !readOnly && stepTypes.length > 0;
  const hasForm = hasSides && !onOpenStep;
  const add = (title: string) => (hasList ? null : button(title, () => setAdding({}), { isMain: true, isOff: !stepTypes.length }));
  const undo = [button(words.undo, workflow.undo, { isOff: !workflow.canUndo }), button(words.redo, workflow.redo, { isOff: !workflow.canRedo })];
  const problems = issues.length ? button(issues.length === 1 ? words.oneProblem : fill(words.someProblems, { count: issues.length }), () => setIssues(true), { isBad: true, testID: 'workflow-problems' }) : null;
  const removal = button(words.delete, () => workflow.remove(), { isBad: true });
  const start = onRun ? button(words.runNow, () => onRun(issues), { isOff: !graph.nodes.length }) : null;
  const isPicking = isSelecting || steps.length > 1;
  const makeGroup = () => {
    const id = workflow.group();
    workflow.setSelecting(false);
    if (id) setNote({ id, text: '' });
  };
  const tools = readOnly
    ? [step && !hasForm ? button(words.settings, () => openStep(step), { isMain: true }) : null, button(words.fit, () => workflow.canvas.current?.fit()), start, problems]
    : isPicking
      ? [
          button(words.done, () => {
            workflow.setSelecting(false);
            workflow.select(null);
          }, { isMain: true }),
          button(words.selectAll, workflow.selectAll),
          button(words.duplicate, () => workflow.duplicate(), { isOff: !steps.length }),
          button(words.copy, () => workflow.copy(), { isOff: !steps.length }),
          button(words.group, makeGroup, { isOff: !steps.length }),
          isInGroup ? button(words.leaveGroup, () => workflow.leaveGroup()) : null,
          button(isOff ? words.turnOn : words.turnOff, () => workflow.setDisabled(!isOff), { isOff: !steps.length }),
          button(words.delete, () => workflow.remove(), { isBad: true, isOff: !steps.length }),
          ...undo,
        ]
      : step
        ? [
            add(words.addAfter),
            hasForm ? null : button(words.settings, () => openStep(step)),
            button(words.duplicate, () => workflow.duplicate()),
            button(words.copy, () => workflow.copy()),
            isInGroup ? button(words.leaveGroup, () => workflow.leaveGroup()) : null,
            button(isOff ? words.turnOn : words.turnOff, () => workflow.setDisabled(!isOff)),
            removal,
            ...undo,
          ]
        : selection?.kind === 'line'
          ? [add(words.addToLine), removal, ...undo]
          : group
            ? [
                button(group.note.folded ? words.unfold : words.fold, () => workflow.setFolded(group.note.id, !group.note.folded), { isMain: true }),
                button(words.rename, () => openNote(group.note.id)),
                button(words.selectSteps, () => {
                  if (group.note.folded) workflow.setFolded(group.note.id, false);
                  workflow.select({ kind: 'step', ids: group.steps });
                }),
                button(words.ungroup, () => workflow.remove()),
                ...undo,
              ]
          : selection?.kind === 'note'
            ? [button(words.editNote, () => openNote(selection.ids[0]), { isMain: true }), removal, ...undo]
            : [
                add(words.addStep),
                start,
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
  const isNaming = !!note && groupsOf(graph).has(note.id);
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
          title: isNaming ? words.groupName : words.note,
          close: words.done,
          onClose: closeNote,
          children: (
          <NoteInput
            autoFocus
            multiline={!isNaming}
            textAlign={fieldAlign()}
            accessibilityLabel={isNaming ? words.groupName : words.note}
            {...(isNaming && { returnKeyType: 'done', onSubmitEditing: closeNote })}
            value={note.text}
            onChangeText={(text: string) => setNote({ ...note, text })}
            style={{ margin: 16, marginTop: 4, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: theme.border, fontSize: 16, textAlignVertical: isNaming ? 'center' : 'top', color: isNaming ? theme.text : theme.noteText, backgroundColor: isNaming ? theme.canvas : theme.note, ...(isNaming && { minHeight: 48 }) }}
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
                    const hidden = workflow.groupOf(nodeId!);
                    if (hidden?.folded) workflow.setFolded(hidden.id, false);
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
  const panel = (width: number, label: string, children: ReactNode, isFirst: boolean) => (
    <View
      accessibilityLabel={label}
      style={{ width, paddingTop: 12 + (insets.top ?? 0), paddingBottom: insets.bottom ?? 0, [isFirst ? 'paddingLeft' : 'paddingRight']: (isFirst ? insets.left : insets.right) ?? 0, [isFirst ? 'borderEndWidth' : 'borderStartWidth']: 1, borderColor: theme.border, backgroundColor: theme.card }}
    >
      {children}
    </View>
  );
  return (
    <View
      testID={testID}
      onLayout={sides === undefined ? ({ nativeEvent: { layout } }: { nativeEvent: { layout: { width: number } } }) => setWide(layout.width >= WIDE) : undefined}
      style={[{ flex: 1, flexDirection: 'row', backgroundColor: theme.canvas }, style]}
    >
      {hasList ? panel(280, words.addStep, <WorkflowPalette stepTypes={stepTypes} filter={filter} onPick={pick} renderIcon={renderIcon} theme={theme} labels={words} />, true) : null}
      <View key="middle" style={{ flex: 1 }}>
        <View style={{ flex: 1 }}>
          <WorkflowCanvas
            {...workflow.canvasProps}
            renderNode={renderNode}
            renderIcon={renderIcon}
            renderCurve={renderCurve}
            quickDrag={quickDrag}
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
        <Toolbar
          // Another set of buttons starts at its beginning.
          key={isPicking ? 'several' : selection?.kind ?? 'none'}
          label={words.tools}
          theme={theme}
          insets={insets}
          note={
            count ? (
              <Text accessibilityLiveRegion="polite" style={{ ...atStart(), paddingHorizontal: 16, paddingTop: 8, fontSize: 13, fontWeight: '600', color: theme.muted }}>
                {count}
              </Text>
            ) : null
          }
        >
          {tools}
        </Toolbar>
      </View>
      {hasForm
        ? panel(
            340,
            words.settings,
            step ? (
              <>
                <Text accessibilityRole="header" numberOfLines={2} style={{ ...atStart(), paddingHorizontal: 16, paddingBottom: 8, fontSize: 18, fontWeight: '700', color: theme.text }}>
                  {workflow.titleOf(step.id)}
                </Text>
                <WorkflowSettings key={step.id} ref={form} workflow={workflow} step={step.id} theme={theme} renderField={renderField} />
              </>
            ) : (
              <Text style={{ ...atStart(), padding: 16, fontSize: 15, color: theme.muted }}>{words.chooseStep}</Text>
            ),
            false,
          )
        : null}
      {/* One sheet for all: an iPhone does not open one while another one closes. */}
      {sheet ? (
        <Sheet {...sheet} theme={theme} insets={insets} />
      ) : null}
    </View>
  );
});
