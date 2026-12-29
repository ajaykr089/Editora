import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, FlatList, Platform, Pressable, ScrollView, useColorScheme, View, type StyleProp, type ViewStyle } from 'react-native';
import { WorkflowCanvas, type WorkflowCanvasProps, type WorkflowCanvasRef } from './canvas';
import { atStart } from './card';
import { fill, LABELS, type WorkflowLabels } from './labels';
import { rulesOf, titleOf } from './model';
import { aheadOf, attentionIn, formatDuration, lookOf, runningIn, runOrder, runTotal, spokenOf, stepOf } from './run';
import { answersOf, type WorkflowStepResult } from './runs';
import { useSame } from './same';
import { Button, Sheet, Toolbar, type Insets } from './sheet';
import { StatusSign, statusColor } from './status';
import { Text } from './text';
import { themeOf, type WorkflowTheme } from './theme';
import type { WorkflowNode, WorkflowRun, WorkflowRunStep, WorkflowRunTone, WorkflowSelection } from './types';

export interface WorkflowRunStepProps {
  node: WorkflowNode;
  /** How it went; nothing when the run did not come here. */
  step: WorkflowRunStep | undefined;
  run: WorkflowRun;
  isWaiting: boolean;
  /** Answers a step that waits, as `onResume` does, and closes the details. */
  resume: (result?: WorkflowStepResult) => void;
  theme: WorkflowTheme;
}
export interface WorkflowRunViewProps extends Pick<WorkflowCanvasProps, 'graph' | 'stepTypes' | 'renderNode' | 'renderIcon' | 'renderCurve' | 'nodeSize' | 'minZoom' | 'maxZoom' | 'theme' | 'minimap' | 'onViewportChange'> {
  run: WorkflowRun | null | undefined;
  /** Steps that wait for an answer. */
  waiting?: readonly string[];
  /** Left out, it runs while one of its steps does. */
  isRunning?: boolean;
  /** Why it did not run at all. */
  error?: string;
  /** Each button is there when you give what it does. */
  onRerun?: () => void;
  onRunFrom?: (step: string) => void;
  onCancel?: () => void;
  onEdit?: () => void;
  /** An answer to a step that waits. */
  onResume?: (step: string, result: WorkflowStepResult) => void;
  /** The button above what a step made, named by `output.action`. */
  onOutputAction?: (step: string) => void;
  /** Other runs, to choose from. */
  runs?: readonly WorkflowRun[];
  onShowRun?: (id: string) => void;
  onRemoveRun?: (id: string) => void;
  /** More about a step, above its output. For a step that waits, it takes the place of the buttons: a form, say. */
  renderStep?: (props: WorkflowRunStepProps) => ReactNode;
  labels?: Partial<WorkflowLabels>;
  /** Room for the home bar and the like: what `useSafeAreaInsets()` gives. */
  insets?: Insets;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

const toneColor = (tone: WorkflowRunTone | undefined, theme: WorkflowTheme) => (tone === 'success' ? theme.success : tone === 'warning' ? theme.warning : tone === 'danger' ? theme.danger : tone === 'info' ? theme.accent : theme.muted);

/** How long a run takes, going on by itself between the news of its steps. */
function Elapsed({ run, isRunning, labels }: { run: WorkflowRun; isRunning: boolean; labels: WorkflowLabels }) {
  const total = runTotal(run);
  const since = useMemo(() => Date.now(), [run]);
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!isRunning) return;
    let timer: number;
    const tick = () => void (timer = setTimeout(() => {
      setTick((count) => count + 1);
      tick();
    }, 1000));
    tick();
    return () => clearTimeout(timer);
  }, [isRunning]);
  if (!isRunning) return <>{total ? formatDuration(total, labels) : ''}</>;
  // Whole seconds: parts of one would only flicker.
  const seconds = Math.floor((total + Date.now() - since) / 1000);
  return <>{seconds < 60 ? fill(labels.seconds, { count: seconds }) : formatDuration(seconds * 1000, labels)}</>;
}

/** So much of a text is drawn at once: a phone takes seconds for a million letters. */
const PART = 8000;
const CODE = Platform.OS === 'ios' ? 'Menlo' : 'monospace';
function LongText({ text, theme, labels, isCode }: { text: string; theme: WorkflowTheme; labels: WorkflowLabels; isCode?: boolean }) {
  const [most, setMost] = useState(PART);
  const left = text.length - most;
  return (
    <>
      <Text selectable style={{ ...(isCode ? { writingDirection: 'ltr', textAlign: 'left' } : atStart()), fontSize: 13, lineHeight: 19, fontFamily: isCode ? CODE : undefined, color: theme.text }}>
        {left > 0 ? `${text.slice(0, most)}…` : text}
      </Text>
      {left > 0 ? <Button title={fill(labels.moreData, { count: left })} onPress={() => setMost(most + PART)} theme={theme} /> : null}
    </>
  );
}
const textOf = (data: unknown): string => {
  try {
    return typeof data === 'string' ? data : JSON.stringify(data, null, 2) ?? String(data);
  } catch {
    return String(data);
  }
};

function Section({ title, theme, children }: { title: string; theme: WorkflowTheme; children: ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      <Text accessibilityRole="header" style={{ ...atStart(), fontSize: 14, fontWeight: '700', color: theme.muted }}>
        {title}
      </Text>
      {children}
    </View>
  );
}
const Box = ({ theme, children }: { theme: WorkflowTheme; children: ReactNode }) => <View style={{ gap: 4, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.canvas }}>{children}</View>;

/** All about one step of a run. */
function StepDetails({ node, run, isWaiting, answers, canRunFrom, labels, theme, renderStep, onResume, onOutputAction, onRunFrom }: { node: WorkflowNode; run: WorkflowRun; isWaiting: boolean; answers: readonly string[]; canRunFrom: boolean; labels: WorkflowLabels; theme: WorkflowTheme; onResume: (result?: WorkflowStepResult) => void; onOutputAction?: () => void; onRunFrom: () => void } & Pick<WorkflowRunViewProps, 'renderStep'>) {
  const step = stepOf(run, node.id);
  const look = lookOf(step, isWaiting, labels);
  const { items = [], note, action, data } = step?.output ?? {};
  const logs = step?.logs ?? [];
  const own = renderStep?.({ node, step, run, isWaiting, resume: onResume, theme });
  const times = [step?.startedAt === undefined ? '' : fill(labels.startedAfter, { time: formatDuration(step.startedAt, labels) }), look.time ? fill(labels.took, { time: look.time }) : ''].filter(Boolean).join(' · ');
  const isBare = !items.length && !note && data === undefined;
  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 20, padding: 16, paddingTop: 4 }}>
      <View accessible style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <StatusSign status={look.status} theme={theme} size={32} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ ...atStart(), fontSize: 16, fontWeight: '600', color: statusColor(look.status, theme) }}>{[look.label, look.summary].filter(Boolean).join(' · ')}</Text>
          {times ? <Text style={{ ...atStart(), fontSize: 14, color: theme.muted }}>{times}</Text> : null}
        </View>
      </View>
      {/* The last line tells why. */}
      {look.status === 'error' && logs.length ? <Text selectable style={{ ...atStart(), fontSize: 15, color: theme.danger }}>{logs[logs.length - 1]}</Text> : null}
      {own ?? null}
      {isWaiting && !own ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {answers.length ? answers.map((branch, at) => <Button key={branch} title={branch} isMain={!at} onPress={() => onResume({ branch })} theme={theme} />) : <Button title={labels.goOn} isMain onPress={() => onResume()} theme={theme} />}
        </View>
      ) : null}
      {isBare && (look.status === 'skipped' || look.status === 'pending' || isWaiting || look.status === 'running') ? null : (
        <Section title={labels.output} theme={theme}>
          {action && onOutputAction ? <View style={{ flexDirection: 'row' }}><Button title={action} onPress={onOutputAction} theme={theme} /></View> : null}
          {items.map(({ title, detail }, at) => (
            <Box key={at} theme={theme}>
              <Text selectable style={{ ...atStart(), fontSize: 15, fontWeight: '600', color: theme.text }}>{title}</Text>
              {detail ? <Text selectable style={{ ...atStart(), fontSize: 14, color: theme.muted }}>{detail}</Text> : null}
            </Box>
          ))}
          {note ? <Text selectable style={{ ...atStart(), fontSize: 14, color: theme.text }}>{note}</Text> : null}
          {isBare ? <Text style={{ ...atStart(), fontSize: 14, color: theme.muted }}>{labels.noOutput}</Text> : null}
        </Section>
      )}
      {data === undefined ? null : (
        <Section title={labels.data} theme={theme}>
          <Box theme={theme}><LongText isCode text={textOf(data)} theme={theme} labels={labels} /></Box>
        </Section>
      )}
      {logs.length ? (
        <Section title={labels.logs} theme={theme}>
          <Box theme={theme}><LongText text={logs.join('\n')} theme={theme} labels={labels} /></Box>
        </Section>
      ) : null}
      {canRunFrom ? <Button title={labels.runFrom} onPress={onRunFrom} theme={theme} /> : null}
    </ScrollView>
  );
}

const row = (theme: WorkflowTheme) => ({ pressed }: { pressed: boolean }) => ({ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8, backgroundColor: pressed ? theme.canvas : 'transparent' });
/** All steps of a run in the order they ran, with a bar for when each did, or all their logs. */
function StepList({ nodes, run, waiting, name, labels, theme, onPick }: { nodes: readonly WorkflowNode[]; run: WorkflowRun; waiting: readonly string[]; name: (node: WorkflowNode) => string; labels: WorkflowLabels; theme: WorkflowTheme; onPick: (id: string) => void }) {
  const [isLogs, setLogs] = useState(false);
  const order = useMemo(() => runOrder(nodes, run), [nodes, run]);
  const lines = useMemo(() => (isLogs ? order.flatMap((node) => (stepOf(run, node.id)?.logs ?? []).map((line) => ({ node, line }))) : []), [isLogs, order, run]);
  const total = runTotal(run);
  return (
    <>
      <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingBottom: 8 }}>
        <Button title={labels.steps} isOn={!isLogs} onPress={() => setLogs(false)} theme={theme} />
        <Button title={labels.logs} isOn={isLogs} onPress={() => setLogs(true)} theme={theme} />
      </View>
      {isLogs ? (
        <FlatList
          key="logs"
          style={{ flexShrink: 1 }}
          contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingBottom: 16 }}
          data={lines}
          keyExtractor={(_: unknown, at: number) => String(at)}
          ListEmptyComponent={<Text style={{ ...atStart(), fontSize: 15, color: theme.muted }}>{labels.noLogs}</Text>}
          renderItem={({ item: { node, line } }: { item: { node: WorkflowNode; line: string } }) => (
            <Text selectable style={{ ...atStart(), fontSize: 13, lineHeight: 19, color: theme.text }}>
              <Text style={{ fontWeight: '700' }}>{name(node)}: </Text>
              {line}
            </Text>
          )}
        />
      ) : (
        <FlatList
          key="steps"
          style={{ flexShrink: 1 }}
          contentContainerStyle={{ paddingBottom: 16 }}
          data={order}
          extraData={waiting}
          keyExtractor={({ id }: WorkflowNode) => id}
          renderItem={({ item: node }: { item: WorkflowNode }) => {
            const step = stepOf(run, node.id);
            const look = lookOf(step, waiting.includes(node.id), labels);
            const color = statusColor(look.status, theme);
            const from = total > 0 && step?.startedAt !== undefined ? Math.min(0.99, step.startedAt / total) : null;
            const long = from === null ? 0 : Math.min(1 - from, Math.max(0.01, (step!.duration ?? total - step!.startedAt!) / total));
            return (
              <Pressable accessibilityRole="button" accessibilityLabel={`${name(node)}, ${spokenOf(look)}`} onPress={() => onPick(node.id)} style={row(theme)}>
                <StatusSign status={look.status} theme={theme} size={24} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ ...atStart(), fontSize: 16, fontWeight: '600', color: look.status === 'skipped' || look.status === 'pending' ? theme.muted : theme.text }}>{name(node)}</Text>
                  <Text style={{ ...atStart(), fontSize: 14, color: look.status === 'success' ? theme.muted : color }}>{[look.label, look.summary, look.time].filter(Boolean).join(' · ')}</Text>
                  {from === null ? null : (
                    <View style={{ height: 4, marginTop: 4, borderRadius: 2, backgroundColor: theme.canvas }}>
                      <View testID={`workflow-bar-${node.id}`} style={{ position: 'absolute', left: `${from * 100}%`, width: `${long * 100}%`, height: 4, borderRadius: 2, backgroundColor: color }} />
                    </View>
                  )}
                </View>
              </Pressable>
            );
          }}
        />
      )}
    </>
  );
}

type Shown = { kind: 'step'; id: string; isFromList?: boolean } | { kind: 'steps' } | { kind: 'runs' };
const NOBODY: readonly string[] = [];
const PENDING: WorkflowRunStep = { status: 'pending' };

/** How a run went, or goes: the way it took on the canvas, and for each step its status, time, output and logs. */
export function WorkflowRunView(props: WorkflowRunViewProps) {
  const { graph, run: raw, waiting: given = NOBODY, stepTypes, error, onRerun, onRunFrom, onCancel, onEdit, onResume, onOutputAction, runs = [], onShowRun, onRemoveRun, renderStep, renderNode, renderIcon, renderCurve, nodeSize, minZoom, maxZoom, minimap, onViewportChange, theme: look, labels, insets = {}, style, testID } = props;
  const theme = themeOf(look, useColorScheme());
  const words = useSame({ ...LABELS, ...labels });
  const waiting = useSame(given);
  const rules = useMemo(() => rulesOf({ stepTypes, labels: words }), [stepTypes, words]);
  const canvas = useRef<WorkflowCanvasRef>(null);
  const nodes = graph.nodes;
  const running = useMemo(() => runningIn(nodes, raw, waiting), [nodes, raw, waiting]);
  const isRunning = props.isRunning ?? running !== undefined;
  const held = waiting.length > 0 && !isRunning;
  /** What it has not reached yet may still come. */
  const run = useMemo(() => (raw && (isRunning || held) ? { ...raw, steps: { ...Object.fromEntries(aheadOf(graph, raw, waiting).map((step) => [step, PENDING])), ...raw.steps } } : raw), [raw, isRunning, held, graph, waiting]);

  const [chosen, setSelection] = useState<string | null>(null);
  const [shown, setShown] = useState<Shown | null>(null);
  /** Until somebody looks elsewhere. */
  const [isFollowing, setFollowing] = useState(true);
  const selected = nodes.find(({ id }) => id === chosen);
  const name = (node: WorkflowNode) => titleOf(node, rules);

  // Another run, or the end of this one: show what needs a look.
  const id = run?.id;
  useEffect(() => {
    setShown(null);
    setFollowing(true);
    setSelection(null);
  }, [id]);
  const before = useRef<{ id?: string; isRunning: boolean }>({ isRunning: false });
  useEffect(() => {
    const was = before.current;
    before.current = { id, isRunning };
    if (!run || isRunning || (was.id === id && !was.isRunning)) return;
    const step = held ? nodes.find((node) => node.id === waiting[0]) : attentionIn(nodes, run);
    if (step && (isFollowing || was.id !== id)) {
      setSelection(step.id);
      canvas.current?.reveal(step.id);
    }
    // Only when it ended here: an old run that is opened says it by its heading.
    if (was.id === id && was.isRunning) AccessibilityInfo.announceForAccessibility([run.label, run.status?.label, step && name(step)].filter(Boolean).join(', '));
  });
  useEffect(() => {
    if (isRunning && isFollowing && running !== undefined) canvas.current?.reveal(running);
  }, [isRunning, isFollowing, running]);

  const select = (selection: WorkflowSelection | null) => setSelection(selection?.kind === 'step' ? selection.ids[0] : null);
  const button = (title: string, onPress: () => void, more: Partial<Parameters<typeof Button>[0]> = {}) => <Button key={title} title={title} onPress={onPress} theme={theme} {...more} />;
  const runFrom = (step: string) => {
    setShown(null);
    onRunFrom!(step);
  };
  const asks = onResume && !isRunning ? nodes.filter((node) => waiting.includes(node.id)) : [];
  const tools = [
    asks.length && !(selected && waiting.includes(selected.id)) ? button(words.answer, () => setShown({ kind: 'step', id: asks[0].id }), { isMain: true }) : null,
    selected && run ? button(asks.includes(selected) ? words.answer : words.details, () => setShown({ kind: 'step', id: selected.id }), { isMain: true }) : null,
    onRerun && !isRunning && !run ? button(words.runNow, onRerun, { isMain: true, isOff: !nodes.length }) : null,
    onCancel && (isRunning || held) ? button(words.cancelRun, onCancel, { isBad: true }) : null,
    run ? button(words.steps, () => setShown({ kind: 'steps' })) : null,
    selected && onRunFrom && !isRunning && !waiting.includes(selected.id) ? button(words.runFrom, () => runFrom(selected.id)) : null,
    onRerun && !isRunning && run ? button(words.runAgain, onRerun) : null,
    isRunning && !isFollowing ? button(words.follow, () => setFollowing(true)) : null,
    onShowRun && runs.length ? button(words.runs, () => setShown({ kind: 'runs' })) : null,
    onEdit ? button(words.editWorkflow, onEdit) : null,
    button(words.fit, () => {
      setFollowing(false);
      canvas.current?.fit();
    }),
  ];

  const node = shown?.kind === 'step' ? nodes.find((one) => one.id === shown.id) : undefined;
  const close = () => setShown(null);
  const sheet =
    run && node && shown?.kind === 'step'
      ? {
          title: name(node),
          close: words.done,
          // The button of the phone goes back to the list.
          onClose: shown.isFromList ? () => setShown({ kind: 'steps' }) : close,
          onDone: close,
          children: (
            <StepDetails
              key={node.id}
              node={node}
              run={run}
              isWaiting={waiting.includes(node.id) && !!onResume}
              answers={answersOf(graph, node.id)}
              canRunFrom={!!onRunFrom && !isRunning && !waiting.includes(node.id)}
              labels={words}
              theme={theme}
              renderStep={renderStep}
              onResume={(result = {}) => {
                setShown(null);
                setFollowing(true);
                onResume?.(node.id, result);
              }}
              onOutputAction={onOutputAction && (() => onOutputAction(node.id))}
              onRunFrom={() => runFrom(node.id)}
            />
          ),
        }
      : run && shown?.kind === 'steps'
        ? {
            title: words.steps,
            close: words.close,
            onClose: close,
            children: (
              <StepList
                nodes={nodes}
                run={run}
                waiting={waiting}
                name={name}
                labels={words}
                theme={theme}
                onPick={(step) => {
                  setSelection(step);
                  setFollowing(false);
                  canvas.current?.reveal(step);
                  setShown({ kind: 'step', id: step, isFromList: true });
                }}
              />
            ),
          }
        : shown?.kind === 'runs' && runs.length
          ? {
              title: words.runs,
              close: words.close,
              onClose: close,
              children: (
                <FlatList
                  style={{ flexShrink: 1 }}
                  contentContainerStyle={{ paddingBottom: 16 }}
                  data={runs}
                  extraData={id}
                  keyExtractor={(one: WorkflowRun) => one.id}
                  renderItem={({ item }: { item: WorkflowRun }) => {
                    const label = item.label ?? item.id;
                    return (
                      <View style={{ flexDirection: 'row', alignItems: 'center', paddingEnd: 16 }}>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityState={{ selected: item.id === id }}
                          onPress={() => {
                            close();
                            onShowRun!(item.id);
                          }}
                          style={(state: { pressed: boolean }) => ({ ...row(theme)(state), flex: 1 })}
                        >
                          <View style={{ flex: 1, gap: 2 }}>
                            <Text style={{ ...atStart(), fontSize: 16, fontWeight: item.id === id ? '700' : '500', color: item.id === id ? theme.accent : theme.text }}>{label}</Text>
                            <Text style={{ ...atStart(), fontSize: 14, color: toneColor(item.status?.tone, theme) }}>{[item.status?.label, runTotal(item) ? formatDuration(runTotal(item), words) : ''].filter(Boolean).join(' · ')}</Text>
                          </View>
                        </Pressable>
                        {onRemoveRun ? <Button title={words.delete} label={fill(words.deleteRun, { run: label })} isBad onPress={() => onRemoveRun(item.id)} theme={theme} /> : null}
                      </View>
                    );
                  }}
                />
              ),
            }
          : null;

  return (
    <View testID={testID} style={[{ flex: 1, backgroundColor: theme.canvas }, style]}>
      <View style={{ gap: 4, paddingTop: 10 + (insets.top ?? 0), paddingBottom: 10, paddingLeft: 16 + (insets.left ?? 0), paddingRight: 16 + (insets.right ?? 0), borderBottomWidth: 1, borderColor: theme.border, backgroundColor: theme.card }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 10, rowGap: 2 }}>
          <Text accessibilityRole="header" style={{ ...atStart(), flexShrink: 1, fontSize: 16, fontWeight: '700', color: theme.text }}>
            {run ? run.label ?? run.id : words.noRun}
          </Text>
          {run?.status ? <Text testID="workflow-run-status" style={{ fontSize: 15, fontWeight: '600', color: toneColor(run.status.tone, theme) }}>{run.status.label}</Text> : null}
          {run ? (
            <Text style={{ fontSize: 14, fontVariant: ['tabular-nums'], color: theme.muted }}>
              <Elapsed run={run} isRunning={isRunning} labels={words} />
            </Text>
          ) : null}
        </View>
        {run?.meta ? <Text style={{ ...atStart(), fontSize: 14, color: theme.muted }}>{run.meta}</Text> : null}
        {error ? <Text selectable style={{ ...atStart(), fontSize: 14, color: theme.danger }}>{error}</Text> : null}
      </View>
      {/* A finger on the canvas looks for itself. */}
      <View style={{ flex: 1 }} onTouchStart={() => setFollowing(false)}>
        <WorkflowCanvas
          ref={canvas}
          graph={graph}
          stepTypes={stepTypes}
          run={run}
          waiting={waiting}
          selection={selected ? { kind: 'step', ids: [selected.id] } : null}
          onSelect={select}
          onOpen={({ kind, ids: [step] }) => kind === 'step' && run && setShown({ kind: 'step', id: step })}
          renderNode={renderNode}
          renderIcon={renderIcon}
          renderCurve={renderCurve}
          nodeSize={nodeSize}
          minZoom={minZoom}
          maxZoom={maxZoom}
          onViewportChange={onViewportChange}
          minimap={minimap ?? nodes.length >= 12}
          theme={theme}
          labels={words}
        />
      </View>
      <Toolbar key={selected ? 'step' : 'none'} label={words.tools} theme={theme} insets={insets}>
        {tools}
      </Toolbar>
      {sheet ? <Sheet {...sheet} theme={theme} insets={insets} /> : null}
    </View>
  );
}
