import { forwardRef, memo, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ComponentType, type ForwardedRef, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, I18nManager, Platform, useColorScheme, View, type StyleProp, type ViewStyle } from 'react-native';
import { Card, GroupCard, GroupFrame, NoteCard, ProblemSign, type RenderWorkflowIcon, type WorkflowNodeInfo } from './card';
import { clock, createDriver } from './driver';
import { Engine, type Block, type EngineProps, type Finger, type NodeState, type WorkflowDrop } from './engine';
import { bounds, CARD, dashes, grow, labelOf, labelPlacement, pathOf, strips, untilTip, type Curve, type Point, type Rect, type Size, type Viewport } from './geometry';
import { cornerOf, Guard, isInGuard, useMoved } from './guard';
import { fill, LABELS, type WorkflowLabels } from './labels';
import { Minimap } from './minimap';
import { HEAD, rulesOf } from './model';
import { lookOf, spokenOf } from './run';
import { useSame } from './same';
import { Text } from './text';
import { themeOf, type WorkflowTheme, type WorkflowThemeProp } from './theme';
import type { WorkflowChange, WorkflowDetail, WorkflowEdge, WorkflowGraph, WorkflowIssue, WorkflowNode, WorkflowRun, WorkflowSelection, WorkflowStepType } from './types';

export interface WorkflowCurve {
  /** The `d` of a path, in points of the canvas. */
  path: string;
  /** The part of the canvas it is in: the `viewBox`, and the size of the picture. */
  box: Rect;
  color: string;
  thickness: number;
  isDashed: boolean;
}
export type RenderWorkflowCurve = (curve: WorkflowCurve) => ReactNode;
export interface WorkflowCanvasProps {
  graph: WorkflowGraph;
  /** Once for each finished gesture, with the new graph. Without it nothing can be changed. */
  onChange?: (graph: WorkflowGraph, change: WorkflowChange) => void;
  /** The kinds of steps: names, icons, colors, and which are conditions. Keep them outside of your component. */
  stepTypes?: readonly WorkflowStepType[];
  selection?: WorkflowSelection | null;
  onSelect?: (selection: WorkflowSelection | null) => void;
  /** Taps add to the selected steps, and a finger on empty canvas draws a frame around more. */
  isSelecting?: boolean;
  /** What is selected was tapped again: time to show its settings. */
  onOpen?: (selection: WorkflowSelection) => void;
  /** With it, the selected line shows a plus. */
  onAddToLine?: (id: string) => void;
  /** A line was let go of where there is no step. */
  onDropLine?: (drop: WorkflowDrop) => void;
  /** Whether a line may go from one step to another. A step to itself and a second line between two never may. */
  canConnect?: (from: WorkflowNode, to: WorkflowNode) => boolean;
  /** Problems to mark on the steps: those of `useWorkflow()`, or your own. */
  issues?: readonly WorkflowIssue[];
  /** Shows how a run went: the status and time of each step, and the way it took. Nothing can be changed then. */
  run?: WorkflowRun | null;
  /** The steps of the run that wait for an answer. */
  waiting?: readonly string[];
  /** Every step can have an error line, unless its type says otherwise. */
  errorHandling?: boolean;
  /** Draws a step, in the size of its `width` and `height`. It gets no touches: those are the canvas's. Keep it the same function between renders. */
  renderNode?: (info: WorkflowNodeInfo) => ReactNode;
  /** Draws the icon of a step; without it a step shows its first letter. */
  renderIcon?: RenderWorkflowIcon;
  /** Draws round lines: `renderWorkflowCurve` of `@editora/react-native-workflow/svg`. Without it, lines have right angles. */
  renderCurve?: RenderWorkflowCurve;
  /** A step or note goes with the first pull. Left out, it is held for a moment or selected first, so that a finger can also move the canvas. For a mouse or pen. */
  quickDrag?: boolean;
  readOnly?: boolean;
  minZoom?: number;
  maxZoom?: number;
  /** Steps end up on a grid of so many points. */
  snap?: number;
  /** The size of steps that have none of their own. */
  nodeSize?: Size;
  /** A small picture of all of it in a corner. */
  minimap?: boolean;
  theme?: WorkflowThemeProp;
  labels?: Partial<WorkflowLabels>;
  onViewportChange?: (view: Viewport) => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}
export interface WorkflowCanvasRef {
  /** Shows the whole workflow. */
  fit(): void;
  zoomTo(zoom: number): void;
  centerOn(id: string, zoom?: number): void;
  /** Brings a step onto the screen when it is not there. Works for a step that was only just added. */
  reveal(id: string): void;
  /** Moves a screen reader to a step. */
  focus(id: string): void;
  getViewport(): Viewport;
  /** What is in the middle of the screen, on the canvas. */
  getCenter(): Point;
}

interface Shared {
  engine: Engine;
  theme: WorkflowTheme;
  labels: WorkflowLabels;
  renderNode: WorkflowCanvasProps['renderNode'];
  renderIcon: WorkflowCanvasProps['renderIcon'];
  renderCurve: WorkflowCanvasProps['renderCurve'];
  canEdit: boolean;
  /** The step a screen reader connects from. */
  source: string | null;
  setSource: (id: string | null) => void;
  /** The steps that are drawn. */
  views: Map<string, unknown>;
  focus: (id: string) => void;
}

/**
 * The canvas and its layers reach so far to all sides of its corner. Android takes what is in a view without a size for
 * invisible, and hides it from screen readers. The corner is in the middle, for that is what a scale is about.
 */
const REACH = 20_000;
const LAYER = { position: 'absolute', left: 0, top: 0, width: 2 * REACH, height: 2 * REACH } as const;
const CORNER = { position: 'absolute', left: REACH, top: REACH } as const;
/**
 * What holds the parts of a line: its corner is that of the canvas. It must have a size. iOS uses views again, and does
 * not move one back whose new frame is 0, 0, 0 x 0: the line would be drawn where that view was before.
 */
const GROUP = { position: 'absolute', left: 0, top: 0, width: 1, height: 1 } as const;
/** Lines are this square, scaled: that needs no layout. A size every phone can show without rounding it. */
const SQUARE = 800;
const THICK = 2;
const DOT = 14;

const Strip = ({ x, y, width, height, color }: Rect & { color: string }) => (
  <View style={[CORNER, { width: SQUARE, height: SQUARE, backgroundColor: color, transform: [{ translateX: x + (width - SQUARE) / 2 }, { translateY: y + (height - SQUARE) / 2 }, { scaleX: width / SQUARE }, { scaleY: height / SQUARE }] }]} />
);
const TURN = { down: '0deg', left: '90deg', up: '180deg', right: '270deg' };
function Arrow({ route, color }: { route: readonly Point[]; color: string }) {
  const end = route[route.length - 1];
  const before = route[route.length - 2];
  const turn = Math.abs(end.x - before.x) > Math.abs(end.y - before.y) ? (end.x > before.x ? 'right' : 'left') : end.y >= before.y ? 'down' : 'up';
  // Turned about its middle, 4 points before the end.
  const middle = { x: end.x - (turn === 'right' ? 4 : turn === 'left' ? -4 : 0), y: end.y - (turn === 'down' ? 4 : turn === 'up' ? -4 : 0) };
  return (
    <View
      style={[CORNER, { width: 0, height: 0, borderLeftWidth: 5, borderRightWidth: 5, borderTopWidth: 8, borderLeftColor: 'transparent', borderRightColor: 'transparent', borderTopColor: color, transform: [{ translateX: middle.x - 5 }, { translateY: middle.y - 4 }, { rotate: TURN[turn] }] }]}
    />
  );
}
function Line({ route, color, detail, isDashed = false, isMany = false, thick = THICK }: { route: readonly Point[]; color: string; detail: WorkflowDetail; isDashed?: boolean; /** Most lines are dashed: fewer dashes, for each is a view. */ isMany?: boolean; thick?: number }) {
  const all = detail === 'low' ? strips(route, thick * 2) : strips(untilTip(route), thick);
  return (
    <>
      {(isDashed && detail === 'full' ? all.flatMap((strip) => (isMany ? dashes(strip, 12, 24) : dashes(strip))) : all).map((strip, index) => (
        <Strip key={index} {...strip} color={color} />
      ))}
      {detail === 'full' ? <Arrow route={route} color={color} /> : null}
    </>
  );
}
/** A straight piece in any direction. */
const Piece = ({ a, b, color, thick }: { a: Point; b: Point; color: string; thick: number }) => {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  // They reach into each other, so there is no gap where they turn.
  const long = Math.hypot(dx, dy) + thick / 2;
  return <View style={[CORNER, { width: SQUARE, height: SQUARE, backgroundColor: color, transform: [{ translateX: (a.x + b.x - SQUARE) / 2 }, { translateY: (a.y + b.y - SQUARE) / 2 }, { rotate: `${Math.atan2(dy, dx)}rad` }, { scaleX: long / SQUARE }, { scaleY: thick / SQUARE }] }]} />;
};
/** A picture is as large in memory as the part of the canvas it covers: a larger one than this is put together from pieces. */
const LARGE = 300_000;
function Round({ line, color, detail, isDashed, thick, render }: { line: { route: readonly Point[]; curve: Curve; isMoving: boolean }; color: string; detail: WorkflowDetail; isDashed: boolean; thick: number; render: RenderWorkflowCurve }) {
  const { route, curve, isMoving } = line;
  const isLow = detail === 'low';
  const picture = useMemo(() => {
    if (isLow || isMoving) return null;
    const end = untilTip([curve.into, curve.to])[1];
    const box = grow(bounds([curve.from, curve.out, curve.into, curve.to]), 4);
    return box.width * box.height > LARGE ? null : { box, drawn: render({ path: pathOf({ ...curve, to: end }), box, color, thickness: thick, isDashed }) };
  }, [curve, isLow, isMoving, render, color, thick, isDashed]);
  const by = isLow ? 4 : 1;
  return (
    <>
      {picture ? (
        <View style={[CORNER, { width: picture.box.width, height: picture.box.height, transform: [{ translateX: picture.box.x }, { translateY: picture.box.y }] }]}>{picture.drawn}</View>
      ) : (
        Array.from({ length: (route.length - 1) / by }, (_, at) => (isDashed && !isLow && at % 2 ? null : <Piece key={at} a={route[at * by]} b={route[(at + 1) * by]} color={color} thick={isLow ? thick * 2 : thick} />))
      )}
      {isLow ? null : <Arrow route={route} color={color} />}
    </>
  );
}
const colorOf = ({ tone }: WorkflowEdge, theme: WorkflowTheme) => (tone === 'success' ? theme.success : tone === 'danger' ? theme.danger : theme.line);

/** Wide enough for a few words; the text in it takes only the room it needs. */
const WORDS = 160;
function LineText({ edge, route, curve, theme, isTaken }: { edge: WorkflowEdge; route: readonly Point[]; curve: Curve | null; theme: WorkflowTheme; isTaken: boolean | null }) {
  const { x, y: middle, align } = curve ? labelOf(route) : labelPlacement(route, !!edge.onError);
  // Beside a line that goes down, but below where another from the same step turns away: that would cross it out.
  const y = align === 'center' || curve ? middle : middle + 12;
  return (
    <View style={[CORNER, { width: WORDS, alignItems: align === 'center' ? 'center' : 'flex-start', transform: [{ translateX: align === 'center' ? x - WORDS / 2 : x }, { translateY: y }] }]} testID={`workflow-label-${edge.id}`}>
      <Text numberOfLines={1} maxFontSizeMultiplier={1.3} style={{ paddingHorizontal: 4, borderRadius: 4, overflow: 'hidden', fontSize: 12, fontWeight: '600', color: isTaken ? theme.success : isTaken === null && edge.tone && edge.tone !== 'neutral' ? colorOf(edge, theme) : theme.muted, backgroundColor: theme.canvas }}>
        {edge.label}
      </Text>
    </View>
  );
}

const Edge = memo(function Edge({ id, detail, shared: { engine, theme, renderCurve } }: { id: string; detail: WorkflowDetail; shared: Shared }) {
  const state = useSyncExternalStore(
    useCallback((listener) => engine.subscribe(`edge:${id}`, listener), [engine, id]),
    () => engine.lineState(id),
  );
  if (!state) return null;
  const { edge, route, curve, isMoving, isSelected, isTaken } = state;
  const color = isSelected ? theme.accent : isTaken ? theme.success : isTaken === null ? colorOf(edge, theme) : theme.line;
  const isDashed = edge.dashed || isTaken === false;
  const thick = isSelected ? THICK * 2 : isTaken ? THICK * 1.5 : isTaken === false && detail === 'low' ? THICK / 2 : THICK;
  return (
    // Lines from one step share their beginning: the way the run took lies on top.
    <View collapsable={false} style={[GROUP, { zIndex: isTaken ? 1 : 0 }]}>
      {curve && renderCurve ? <Round line={{ route, curve, isMoving }} render={renderCurve} detail={detail} isDashed={isDashed} thick={thick} color={color} /> : <Line route={route} detail={detail} isDashed={isDashed} isMany={isTaken !== null} thick={thick} color={color} />}
      {edge.label && detail === 'full' ? <LineText edge={edge} route={route} curve={curve} theme={theme} isTaken={isTaken} /> : null}
    </View>
  );
});

const STEPS: Record<string, readonly [number, number]> = { moveUp: [0, -40], moveDown: [0, 40], moveLeft: [-40, 0], moveRight: [40, 0] };
const say = (text: string) => AccessibilityInfo.announceForAccessibility(text);
interface Action {
  name: string;
  label: string;
  run: () => void;
}
const spoken = (label: string, isSelected: boolean, activate: () => void, actions: readonly Action[]) => ({
  accessible: true,
  accessibilityRole: 'button',
  accessibilityLabel: label,
  accessibilityState: { selected: isSelected },
  accessibilityActions: [{ name: 'activate' }, ...actions.map(({ name, label: text }) => ({ name, label: text }))],
  onAccessibilityAction: ({ nativeEvent: { actionName } }: { nativeEvent: { actionName: string } }) => {
    if (actionName === 'activate') activate();
    else actions.find(({ name }) => name === actionName)?.run();
  },
});
/** As a tap does. */
const activate = ({ props }: Engine, { kind, ids }: WorkflowSelection) => {
  const { selection, isSelecting } = props;
  const had = selection?.kind === kind ? selection.ids : [];
  const isIn = had.includes(ids[0]);
  if (isSelecting && kind === 'step') {
    const next = isIn ? had.filter((id) => id !== ids[0]) : [...had, ...ids];
    props.onSelect?.(next.length ? { kind, ids: next } : null);
  } else if (isIn && had.length === 1) props.onOpen?.({ kind, ids });
  else props.onSelect?.({ kind, ids });
};

function useReader({ engine, labels, canEdit, source, setSource, focus }: Shared, state: NodeState | null) {
  if (!state) return {};
  const { node, look } = state;
  const { id } = node;
  const { out, into } = engine.around(id);
  const isTarget = source !== null && source !== id;
  const finish = () => {
    setSource(null);
    say(engine.connect(source!, id) ? labels.connected : labels.notAllowed);
  };
  const go = (step: string) => () => {
    engine.centerOn(step);
    focus(step);
  };
  const connecting: Action = isTarget
    ? { name: 'connectHere', label: labels.connectHere, run: finish }
    : {
        name: 'connect',
        label: labels.connect,
        run: () => {
          setSource(id);
          say(fill(labels.connecting, { step: look.title }));
        },
      };
  const moves = (['moveUp', 'moveDown', 'moveLeft', 'moveRight'] as const).map((name) => ({ name, label: labels[name], run: () => engine.shiftBy('step', [id], { x: STEPS[name][0], y: STEPS[name][1] }) }));
  const actions: Action[] = [
    ...(isTarget && canEdit ? [connecting] : []),
    ...out.map(({ step, title }) => ({ name: `to:${step}`, label: fill(labels.goTo, { step: title }), run: go(step) })),
    ...into.map(({ step, title }) => ({ name: `back:${step}`, label: fill(labels.goBackTo, { step: title }), run: go(step) })),
    ...(canEdit
      ? [
          ...(isTarget ? [] : [connecting]),
          ...moves,
          ...out.map(({ edge, title }) => ({ name: `cut:${edge.id}`, label: fill(labels.removeLineTo, { step: title }), run: () => engine.remove({ kind: 'line', ids: [edge.id] }) })),
          { name: 'delete', label: labels.delete, run: () => engine.remove({ kind: 'step', ids: [id] }) },
        ]
      : []),
  ];
  const name = [look.title, look.run ? spokenOf(look.run) : look.description, ...look.issues.map(({ message }) => message)].filter(Boolean).join(', ');
  const steps = out.map(({ edge, title }) => (edge.label ? `${edge.label}: ${title}` : title)).join(labels.and);
  return spoken(steps ? fill(labels.leadsTo, { step: name, steps }) : name, state.isSelected, () => (isTarget && canEdit ? finish() : activate(engine, { kind: 'step', ids: [id] })), actions);
}

/** One place on the edge of a card where a line can be pulled from. */
const Port = ({ x, y, isSelected, color, theme }: Point & { isSelected: boolean; color: string; theme: WorkflowTheme }) => {
  const size = isSelected ? DOT + 6 : DOT;
  return <View style={{ position: 'absolute', left: x - size / 2, top: y - size / 2, width: size, height: size, borderRadius: size / 2, borderWidth: 2, borderColor: color, backgroundColor: isSelected ? color : theme.card }} />;
};

const Node = memo(function Node({ id, detail, shared }: { id: string; detail: WorkflowDetail; shared: Shared }) {
  const { engine, theme, renderNode, renderIcon, canEdit, views } = shared;
  const state = useSyncExternalStore(
    useCallback((listener) => engine.subscribe(`node:${id}`, listener), [engine, id]),
    () => engine.state(id),
  );
  const own = useCallback((view: unknown) => void (view ? views.set(id, view) : views.delete(id)), [views, id]);
  const reader = useReader(shared, state);
  const node = state?.node;
  const look = state?.look;
  const isSelected = !!state?.isSelected;
  const isHeld = !!state?.isHeld;
  const target = state?.target ?? null;
  // Where it is does not matter for what is in it: moving a step does not draw it again.
  const content = useMemo(() => {
    if (!node || !look) return null;
    const { hasErrorPort: _, ...rest } = look;
    const info = { node, ...rest, isSelected, isHeld, target, detail, theme };
    return renderNode ? renderNode(info) : <Card {...info} renderIcon={renderIcon} />;
  }, [renderNode, renderIcon, node, look, isSelected, isHeld, target, detail, theme]);
  if (!state || !look) return null;
  const { x, y, width, height } = state;
  const isBad = look.issues.some(({ severity }) => severity !== 'warning');
  return (
    <View {...reader} ref={own} collapsable={false} style={[CORNER, { width, height, transform: [{ translateX: x }, { translateY: y }] }]}>
      {content}
      {canEdit && detail === 'full' ? <Port x={width / 2} y={height} isSelected={isSelected} color={isSelected ? theme.accent : theme.line} theme={theme} /> : null}
      {canEdit && detail === 'full' && look.hasErrorPort ? <Port x={width} y={height / 2} isSelected={isSelected} color={theme.danger} theme={theme} /> : null}
      {look.issues.length ? (
        <ProblemSign isBad={isBad} theme={theme} />
      ) : null}
    </View>
  );
});

const Note = memo(function Note({ id, detail, shared: { engine, theme, labels, canEdit } }: { id: string; detail: WorkflowDetail; shared: Shared }) {
  const state = useSyncExternalStore(
    useCallback((listener) => engine.subscribe(`note:${id}`, listener), [engine, id]),
    () => engine.noteState(id),
  );
  if (!state) return null;
  const { note, x, y, width, height, isSelected, isHeld } = state;
  const reader = spoken(note.text ? fill(labels.noteIs, { text: note.text }) : labels.emptyNote, isSelected, () => activate(engine, { kind: 'note', ids: [id] }), canEdit ? [{ name: 'delete', label: labels.delete, run: () => engine.remove({ kind: 'note', ids: [id] }) }] : []);
  return (
    <View {...reader} collapsable={false} style={[CORNER, { width, height, transform: [{ translateX: x }, { translateY: y }] }]}>
      <NoteCard note={note} isMarked={isSelected || isHeld} detail={detail} theme={theme} />
    </View>
  );
});

const Frame = memo(function Frame({ id, shared: { engine, theme } }: { id: string; detail: WorkflowDetail; shared: Shared }) {
  const state = useSyncExternalStore(
    useCallback((listener) => engine.subscribe(`group:${id}`, listener), [engine, id]),
    () => engine.groupState(id),
  );
  if (!state || state.isFolded) return null;
  const { x, y, width, height } = state;
  return (
    <View collapsable={false} style={[CORNER, { width, height, transform: [{ translateX: x }, { translateY: y }] }]}>
      <GroupFrame state={state} theme={theme} />
    </View>
  );
});
const Group = memo(function Group({ id, detail, shared }: { id: string; detail: WorkflowDetail; shared: Shared }) {
  const { engine, theme, labels, canEdit, views } = shared;
  const state = useSyncExternalStore(
    useCallback((listener) => engine.subscribe(`group:${id}`, listener), [engine, id]),
    () => engine.groupState(id),
  );
  const own = useCallback((view: unknown) => void (view ? views.set(id, view) : views.delete(id)), [views, id]);
  if (!state) return null;
  const { note, steps, x, y, width, height, isFolded, status } = state;
  const count = steps.length === 1 ? labels.oneStep : fill(labels.someSteps, { count: steps.length });
  const name = [fill(labels.groupIs, { title: note.text || labels.group }), count, status && lookOf({ status: status === 'waiting' ? 'running' : status }, status === 'waiting', labels).label].filter(Boolean).join(', ');
  const reader = spoken(name, state.isSelected, () => activate(engine, { kind: 'note', ids: [id] }), [
    { name: 'fold', label: isFolded ? labels.unfold : labels.fold, run: () => engine.toggle(id) },
    ...(canEdit
      ? [
          ...(['moveUp', 'moveDown', 'moveLeft', 'moveRight'] as const).map((way) => ({ name: way, label: labels[way], run: () => engine.shiftBy('note', [id], { x: STEPS[way][0], y: STEPS[way][1] }) })),
          { name: 'delete', label: labels.ungroup, run: () => engine.remove({ kind: 'note', ids: [id] }) },
        ]
      : []),
  ]);
  // A frame is only its title here: one that covers its steps would hide them from a screen reader.
  const place = [CORNER, { width, height: isFolded ? height : HEAD, transform: [{ translateX: x }, { translateY: y }] }];
  return (
    <View {...reader} ref={own} collapsable={false} accessibilityState={{ selected: state.isSelected, expanded: !isFolded }} style={place}>
      <GroupCard state={state} detail={detail} theme={theme} labels={labels} />
    </View>
  );
});

const PLUS = 26;
/** The plus on the selected line. */
function Plus({ id, engine, theme }: { id: string } & Pick<Shared, 'engine' | 'theme'>) {
  // It goes with its line.
  useSyncExternalStore(
    useCallback((listener) => engine.subscribe(`edge:${id}`, listener), [engine, id]),
    () => engine.lineState(id),
  );
  const plus = engine.plus();
  if (!plus) return null;
  const { x, y } = plus.at;
  const bar = { position: 'absolute', backgroundColor: theme.onAccent, borderRadius: 1 } as const;
  return (
    <View testID="workflow-plus" style={[CORNER, { width: PLUS, height: PLUS, borderRadius: PLUS / 2, backgroundColor: theme.accent, transform: [{ translateX: x - PLUS / 2 }, { translateY: y - PLUS / 2 }] }]}>
      <View style={[bar, { left: 6, top: 12, width: 14, height: 2 }]} />
      <View style={[bar, { left: 12, top: 6, width: 2, height: 14 }]} />
    </View>
  );
}
/** A line under the finger, round or not. */
const Drawn = ({ route, color, detail }: { route: readonly Point[]; color: string; detail: WorkflowDetail }) =>
  route.length < 9 ? (
    <Line route={route} color={color} detail={detail} />
  ) : (
    <>
      {route.slice(1).map((b, at) => (
        <Piece key={at} a={route[at]} b={b} color={color} thick={THICK} />
      ))}
      <Arrow route={route} color={color} />
    </>
  );
/** What is only there while a finger draws. */
function Draft({ engine, theme }: Pick<Shared, 'engine' | 'theme'>) {
  const listen = useCallback((listener: () => void) => engine.subscribe('draft', listener), [engine]);
  const draft = useSyncExternalStore(listen, () => engine.draft);
  const frame = useSyncExternalStore(listen, () => engine.frame);
  return (
    <>
      {draft ? <Drawn route={draft.route} color={draft.isError ? theme.danger : draft.isAllowed ? theme.accent : theme.muted} detail="full" /> : null}
      {frame ? <View style={[CORNER, { width: Math.max(1, frame.width), height: Math.max(1, frame.height), borderWidth: 1, borderColor: theme.accent, transform: [{ translateX: frame.x }, { translateY: frame.y }] }]} /> : null}
    </>
  );
}
function Tools({ engine, theme }: Pick<Shared, 'engine' | 'theme'>) {
  const line = useSyncExternalStore(
    useCallback((listener) => engine.subscribe('tools', listener), [engine]),
    () => engine.plus()?.id ?? null,
  );
  return line === null ? null : <Plus key={line} id={line} engine={engine} theme={theme} />;
}

type Item = ComponentType<{ id: string; detail: WorkflowDetail; shared: Shared }>;
const Bundle = memo(function Bundle({ block, Item, shared }: { block: Block; Item: Item; shared: Shared }) {
  return (
    <View collapsable={false} style={LAYER}>
      {block.items.map(([id, detail]) => (
        <Item key={id} id={id} detail={detail} shared={shared} />
      ))}
    </View>
  );
});

const World = memo(function World({ shared }: { shared: Shared }) {
  const { engine } = shared;
  const { groups, notes, nodes, edges } = useSyncExternalStore(
    useCallback((listener) => engine.subscribe('drawn', listener), [engine]),
    () => engine.blocks,
  );
  const layer = (blocks: readonly Block[], Item: Item) => (
    <View collapsable={false} style={LAYER}>
      {blocks.map((block) => (
        <Bundle key={block.key} block={block} Item={Item} shared={shared} />
      ))}
    </View>
  );
  return (
    <>
      {layer(groups, Frame)}
      {layer(notes, Note)}
      {layer(edges, Edge)}
      {layer(groups, Group)}
      {layer(nodes, Node)}
      <View collapsable={false} style={LAYER}>
        <Tools engine={engine} theme={shared.theme} />
        <Draft engine={engine} theme={shared.theme} />
      </View>
    </>
  );
});

const NOWHERE: Size = { width: 0, height: 0 };
interface TouchLike {
  identifier: string | number;
  target: unknown;
  pageX: number;
  pageY: number;
  locationX: number;
  locationY: number;
  force?: number;
}
/** On an iPad only a pencil presses: a finger has no force there. */
const isPen = ({ force }: TouchLike) => Platform.OS === 'ios' && !!Platform.isPad && !!force;
interface TouchesEvent {
  nativeEvent: TouchLike & { touches: TouchLike[]; changedTouches: TouchLike[]; timestamp: number };
}

export const WorkflowCanvas = forwardRef(function WorkflowCanvas(props: WorkflowCanvasProps, ref: ForwardedRef<WorkflowCanvasRef>) {
  const { graph, onChange, stepTypes, selection: given = null, onSelect, isSelecting = false, onOpen, onAddToLine, onDropLine, canConnect, issues, run, waiting: held, errorHandling = false, renderNode, renderIcon, renderCurve, quickDrag = false, readOnly, minZoom = 0.1, maxZoom = 2, snap = 4, nodeSize = CARD, minimap = false, theme: look, labels, onViewportChange, style, testID } = props;
  const theme = themeOf(look, useColorScheme());
  const canEdit = !readOnly && !!onChange && !run;
  const answers = useSame(held);
  const words = useSame({ ...LABELS, ...labels });
  const size = useSame(nodeSize);
  const selection = useSame(given);
  const types = useSame(stepTypes);
  // A new function in every render is no new rule.
  const allows = useRef(canConnect);
  const rules = useMemo(() => rulesOf({ stepTypes: types, labels: words, size, snap, errorHandling, canConnect: (from, to) => allows.current?.(from, to) !== false }), [types, words, size, snap, errorHandling]);
  const now: EngineProps = { graph, selection, isSelecting, readOnly: !canEdit, minZoom, maxZoom, rules, issues, run, waiting: answers, isCurved: !!renderCurve, isQuick: quickDrag, isMirrored: I18nManager.isRTL, onSelect, onOpen, onAddToLine, onDropLine, onChange, onViewportChange };
  const [{ engine, driver }] = useState(() => {
    const own = createDriver((view) => made.track(view));
    const made: Engine = new Engine(now, own, clock);
    return { engine: made, driver: own };
  });
  const [, setTurn] = useState(0);
  const [source, setSource] = useState<string | null>(null);
  const [room, setRoom] = useState<Size | null>(null);
  useLayoutEffect(() => {
    allows.current = canConnect;
    engine.sync(now);
  });
  const waiting = useRef<number | undefined>(undefined);
  const [views] = useState(() => new Map<string, unknown>());
  useEffect(() => {
    const stops = [engine.subscribe('sync', () => setTurn((turn) => turn + 1)), driver.connect()];
    return () => {
      stops.forEach((stop) => stop());
      clearTimeout(waiting.current);
      engine.dispose();
    };
  }, [engine, driver]);
  /** Once it is there and the canvas is at rest: a screen reader ignores what is not drawn yet. */
  const focus = useCallback(
    (id: string) => {
      clearTimeout(waiting.current);
      const look = (left: number) => {
        waiting.current = setTimeout(() => {
          // A step in a folded group is found at the group.
          const view = views.get(id) ?? views.get(engine.viewOf(id));
          if (view) AccessibilityInfo.sendAccessibilityEvent(view, 'focus');
          else if (left) look(left - 1);
        }, 400);
      };
      look(4);
    },
    [views, engine],
  );
  useImperativeHandle(
    ref,
    () => ({ fit: () => engine.fit(), zoomTo: (zoom) => engine.zoomTo(zoom), centerOn: (id, zoom) => engine.centerOn(id, zoom), reveal: (id) => engine.reveal(id), focus, getViewport: () => engine.view, getCenter: () => engine.center() }),
    [engine, focus],
  );
  const shared = useMemo<Shared>(() => ({ engine, theme, labels: words, renderNode, renderIcon, renderCurve, canEdit, source, setSource, views, focus }), [engine, theme, words, renderNode, renderIcon, renderCurve, canEdit, source, views, focus]);

  /** The corner of the canvas on the screen, from the first touch. */
  const corner = useRef<{ x: number; y: number; target: unknown }>({ x: 0, y: 0, target: null });
  const moved = useMoved(room ?? NOWHERE);
  const touches = useMemo(() => {
    const own = (all: TouchLike[]): Finger[] =>
      all.filter(({ target }) => target === corner.current.target).map((touch) => ({ id: touch.identifier, x: touch.pageX - corner.current.x, y: touch.pageY - corner.current.y, isPen: isPen(touch) }));
    const left = ({ nativeEvent: { touches: all, changedTouches } }: TouchesEvent) => own(all).filter(({ id }) => !changedTouches.some(({ identifier }) => identifier === id));
    const lift = (event: TouchesEvent) => engine.up(left(event), own(event.nativeEvent.changedTouches), event.nativeEvent.timestamp);
    return {
      onStartShouldSetResponder: () => true,
      // Once it has the finger it keeps it, also inside a scroller.
      onResponderTerminationRequest: () => false,
      onResponderGrant: ({ nativeEvent: { changedTouches, touches: all } }: TouchesEvent) => {
        const first = changedTouches[0] ?? all[0];
        corner.current = { ...cornerOf(first, moved), target: first.target };
        // On Android, a scroller around the canvas would take the finger without this answer.
        return true;
      },
      onResponderStart: ({ nativeEvent }: TouchesEvent) => engine.down(own(nativeEvent.touches), nativeEvent.timestamp),
      onResponderMove: ({ nativeEvent }: TouchesEvent) => engine.move(own(nativeEvent.touches), nativeEvent.timestamp),
      // The end of the last finger can also mean that something else took it. Then it was not lifted, and no release follows.
      onResponderEnd: (event: TouchesEvent) => void (left(event).length && lift(event)),
      onResponderRelease: lift,
      onResponderTerminate: () => engine.cancel(),
    };
  }, [engine, moved]);

  const wheel = useCallback((x: number, y: number) => engine.wheel(x, y), [engine]);

  return (
    <View
      {...(isInGuard() ? null : touches)}
      testID={testID}
      collapsable={false}
      onLayout={({ nativeEvent: { layout } }: { nativeEvent: { layout: Rect } }) => {
        if (!layout.width || !layout.height) return;
        engine.resize({ width: layout.width, height: layout.height });
        setRoom((before) => (before?.width === layout.width && before.height === layout.height ? before : { width: layout.width, height: layout.height }));
      }}
      // Positions are data: the canvas is not mirrored from right to left.
      style={[{ flex: 1, overflow: 'hidden', backgroundColor: theme.canvas }, style, { direction: 'ltr' }]}
    >
      {room ? <Guard {...room} moved={moved} touches={touches} onWheel={wheel} /> : null}
      <Animated.View pointerEvents="none" collapsable={false} style={[LAYER, { left: -REACH, top: -REACH }, driver.style]}>
        <World shared={shared} />
      </Animated.View>
      {minimap && room ? <Minimap engine={engine} values={driver.values} size={room} theme={theme} /> : null}
    </View>
  );
});
