import { memo, useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject, type ReactNode } from 'react';
import { AccessibilityInfo, ActivityIndicator, Alert, BackHandler, FlatList, I18nManager, Pressable, StyleSheet, Text, TextInput, useColorScheme, View } from 'react-native';
import { DEFAULT_LABELS, DEFAULT_PRESETS, type AIReviewLabels, type Preset } from './labels';
import { readParagraphs, type ReviewOptions } from './session';
import { DARK, LIGHT, type AIReviewColors } from './theme';
import type { AIReviewError, BlockKind, Paragraph, ReviewChange, ReviewedParagraph, ReviewPart } from './types';
import { useAIReview } from './useAIReview';

export interface AIReviewPanelProps extends Omit<ReviewOptions, 'instruction' | 'paragraphs' | 'formatting'> {
  /** The person pressed Apply: the document with the accepted changes. */
  onApply: (html: string, info: { accepted: number }) => void;
  /** The person wants to leave without changing anything. */
  onClose: () => void;
  /** Starts with this at once, without asking what to change. */
  instruction?: string;
  /** The choices offered. Default: improve, fix spelling, shorter, longer, more formal, more friendly, simplify. */
  presets?: readonly Preset[];
  /** `false` leaves out the field for an instruction in the person's own words. */
  customInstruction?: boolean;
  /**
   * Whether the model may change formatting: bold, italic, headings, lists and quotes. By default it may for what the
   * person types, and for presets that say so. `false`: never, and those presets are left out. `true`: always.
   */
  formatting?: boolean;
  /** Shown before anything is sent, for example which company reads the text. */
  notice?: string;
  labels?: Partial<Omit<AIReviewLabels, 'errors'>> & { errors?: Partial<AIReviewLabels['errors']> };
  /** `auto` (default) follows the phone. */
  colorScheme?: 'auto' | 'light' | 'dark';
  colors?: Partial<AIReviewColors>;
  /** Room for the bars of the phone, for example from `useSafeAreaInsets()`. */
  insets?: { top?: number; bottom?: number };
  /** What went wrong, in detail. The person sees a short message. */
  onError?: (error: AIReviewError) => void;
}

// In an app that runs from right to left, React Native swaps the two.
const RIGHT = { textAlign: I18nManager.isRTL ? ('left' as const) : ('right' as const) };
const SIZES: Record<string, number> = { h1: 24, h2: 21, h3: 19 };
const looks = (tag: string) => ({ fontSize: SIZES[tag] ?? 16, lineHeight: Math.round((SIZES[tag] ?? 16) * 1.5), fontWeight: /^(h[1-6]|th|summary)$/.test(tag) ? ('700' as const) : ('400' as const) });
const short = (text: string) => {
  const one = text.replace(/\s+/g, ' ').trim();
  const chars = Array.from(one);
  return chars.length > 60 ? `${chars.slice(0, 59).join('')}…` : one;
};
const describe = (change: ReviewChange, labels: AIReviewLabels) => {
  const { type, deleted, inserted, text = '', block = 'paragraph', on = true, blocks = [] } = change;
  if (type === 'bold' || type === 'italic') return labels.look(short(text), type, on);
  if (type === 'block') return labels.turn(short(text), labels.blocks[block]);
  if (type === 'add') return labels.add(short(inserted), labels.blocks[block]);
  if (type === 'split') return labels.split(blocks.length);
  return !deleted.trim() ? labels.insert(short(inserted)) : !inserted.trim() ? labels.remove(short(deleted)) : labels.replace(short(deleted), short(inserted));
};
const tagOf = (block: BlockKind, tag = 'p') => (block.startsWith('heading') ? `h${block[7]}` : /^(th|summary|dt|dd)$/.test(tag) ? tag : 'p');

function Button({ children, label, onPress, colors, kind = 'plain', disabled }: { children: ReactNode; label?: string; onPress: () => void; colors: AIReviewColors; kind?: 'plain' | 'filled' | 'outline'; disabled?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      hitSlop={4}
      style={({ pressed }: { pressed: boolean }) => [
        styles.button,
        kind === 'filled' && { backgroundColor: colors.accent, borderColor: colors.accent },
        kind === 'outline' && { borderColor: colors.border, backgroundColor: colors.background },
        (pressed || disabled) && { opacity: disabled ? 0.4 : 0.6 },
      ]}
    >
      <Text maxFontSizeMultiplier={1.5} style={[styles.buttonText, typeof children === 'string' && children.length === 1 && styles.arrow, { color: kind === 'filled' ? colors.accentText : colors.accent }]}>
        {children}
      </Text>
    </Pressable>
  );
}

interface LineProps {
  parts: ReviewPart[];
  block: BlockKind;
  tag?: string;
  /** Of a numbered item. */
  number: number;
  rtl: boolean;
  muted?: boolean;
  decisions: ReadonlyMap<string, ReviewChange>;
  current: string | undefined;
  onPress: (id: string) => void;
  colors: AIReviewColors;
}

/** One paragraph, heading or list item. */
function Line({ parts, block, tag, number, rtl, muted, decisions, current, onPress, colors }: LineProps) {
  const look = looks(tagOf(block, tag));
  const list = block === 'bullet' || block === 'number' || tag === 'dt' || tag === 'dd';
  const text = (
    <Text style={[look, { color: muted ? colors.mutedText : colors.text, writingDirection: rtl ? 'rtl' : 'auto' }, rtl && RIGHT, (list || block === 'quote') && styles.grow]}>
      {parts.map((part, index) => {
        const id = part.change;
        const style = [part.bold && styles.bold, part.italic && styles.italic];
        if (part.type === 'same') return part.bold || part.italic ? <Text key={index} style={style}>{part.text}</Text> : part.text;
        const decision = id ? decisions.get(id)?.decision : undefined;
        const chosen = id !== undefined && id === current;
        // Once decided, only what stays is shown, unless the change is looked at again.
        if (!chosen && (part.type === 'deleted' ? decision === 'accepted' : part.type === 'inserted' && decision === 'rejected')) return null;
        const decided = !chosen && decision !== undefined && decision !== 'pending';
        const removed = part.type === 'deleted';
        const isLook = part.type === 'formatted';
        return (
          <Text
            key={index}
            onPress={id ? () => onPress(id) : undefined}
            suppressHighlighting
            style={[
              style,
              decided
                ? { backgroundColor: colors.surface }
                : {
                    color: chosen || isLook ? colors.text : removed ? colors.deletedText : colors.insertedText,
                    backgroundColor: chosen ? colors.currentBackground : removed ? colors.deletedBackground : colors.insertedBackground,
                    textDecorationLine: isLook ? 'none' : removed ? 'line-through' : 'underline',
                  },
            ]}
          >
            {part.text}
          </Text>
        );
      })}
    </Text>
  );
  if (block === 'quote') return <View style={[styles.paragraph, styles.quote, rtl ? styles.quoteEnd : styles.quoteStart, { borderColor: colors.border }]}>{text}</View>;
  if (!list) return <View style={styles.paragraph}>{text}</View>;
  return (
    <View style={[styles.paragraph, styles.row, styles.item, rtl && styles.reversed]}>
      <Text accessible={false} importantForAccessibility="no" style={[looks('li'), { color: colors.mutedText }]}>{block === 'number' ? `${number}.  ` : '•  '}</Text>
      {text}
    </View>
  );
}

/** What a paragraph is on the screen: what it would become, until that is rejected. */
const blockOf = ({ block, turns }: ReviewedParagraph, decisions: ReadonlyMap<string, ReviewChange>) => (turns && decisions.get(turns.change)?.decision !== 'rejected' ? turns.block : block);

/** The number each paragraph starts to count from. */
function numbersOf(paragraphs: ReviewedParagraph[], decisions: ReadonlyMap<string, ReviewChange>): number[] {
  let last = 0;
  const shown = (change: string) => decisions.get(change)?.decision !== 'rejected';
  return paragraphs.map((paragraph) => {
    const from = last;
    const split = paragraph.after?.find(({ change }) => decisions.get(change)?.type === 'split');
    const own = split && decisions.get(split.change)?.decision === 'accepted' ? [] : [blockOf(paragraph, decisions)];
    const all = [...(paragraph.before ?? []).filter(({ change }) => shown(change)).map(({ block }) => block), ...own, ...(paragraph.after ?? []).filter(({ change }) => shown(change)).map(({ block }) => block)];
    for (const block of all) last = block === 'number' ? last + 1 : 0;
    return from;
  });
}

const ReviewedText = memo(function ReviewedText({ paragraph, from, decisions, current, onPress, colors, labels }: { paragraph: ReviewedParagraph; from: number; decisions: ReadonlyMap<string, ReviewChange>; current: string | undefined; onPress: (id: string) => void; colors: AIReviewColors; labels: AIReviewLabels }) {
  const { before = [], after = [], turns, rtl } = paragraph;
  const shared = { rtl, decisions, current, onPress, colors };
  const decisionOf = (change: string) => (change === current ? 'pending' : decisions.get(change)?.decision);
  let number = from;
  const count = (block: BlockKind) => (number = block === 'number' ? number + 1 : 0);
  const added = (blocks: typeof before) =>
    blocks.map(({ change, block, parts }, index) => (decisionOf(change) === 'rejected' ? null : <Line key={index} {...shared} parts={parts} block={block} number={count(block)} />));
  const block = blockOf(paragraph, decisions);
  const gone = paragraph.parts.every((part) => part.type === 'deleted' && part.change !== undefined && decisionOf(part.change) === 'accepted');
  const turn = turns ? decisionOf(turns.change) : undefined;
  return (
    <View>
      {added(before)}
      {turns && turn === 'pending' ? (
        <Text onPress={() => onPress(turns.change)} style={[styles.small, styles.turn, { color: colors.text, backgroundColor: turns.change === current ? colors.currentBackground : colors.insertedBackground }]}>
          {`${labels.blocks[paragraph.block]} → ${labels.blocks[turns.block]}`}
        </Text>
      ) : null}
      {gone ? null : <Line {...shared} parts={paragraph.parts} block={block} tag={paragraph.tag} number={count(block)} muted={paragraph.state === 'waiting' || paragraph.state === 'kept'} />}
      {added(after)}
    </View>
  );
});

const Choice = memo(function Choice({ paragraph, chosen, onToggle, colors }: { paragraph: Paragraph; chosen: boolean; onToggle: (index: number) => void; colors: AIReviewColors }) {
  return (
    <Pressable
      onPress={() => onToggle(paragraph.index)}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: chosen }}
      accessibilityLabel={short(paragraph.text)}
      style={[styles.choice, { borderColor: colors.border }]}
    >
      <View style={[styles.box, { borderColor: chosen ? colors.accent : colors.mutedText, backgroundColor: chosen ? colors.accent : 'transparent' }]}>
        {chosen ? <Text allowFontScaling={false} style={[styles.tick, { color: colors.accentText }]}>{'✓\ufe0e'}</Text> : null}
      </View>
      <Text numberOfLines={2} style={[styles.grow, styles.body, { color: chosen ? colors.text : colors.mutedText, fontWeight: looks(paragraph.tag).fontWeight, writingDirection: paragraph.rtl ? 'rtl' : 'auto' }, paragraph.rtl && RIGHT]}>
        {paragraph.text}
      </Text>
    </Pressable>
  );
});

/**
 * Asks what to change, shows what the model suggests as it writes, and lets the person accept or reject each change. It
 * fills the space it is given. `AIReviewModal` is the same over the whole screen.
 */
export function AIReviewPanel(props: AIReviewPanelProps & { /** @internal */ leaveRef?: MutableRefObject<(() => void) | null> }) {
  const { html, onApply, onClose, presets = DEFAULT_PRESETS, customInstruction = true, formatting, notice, insets } = props;
  const phone = useColorScheme();
  const dark = props.colorScheme === 'dark' || (props.colorScheme !== 'light' && phone === 'dark');
  const colors = useMemo(() => ({ ...(dark ? DARK : LIGHT), ...props.colors }), [dark, props.colors]);
  const labels = useMemo<AIReviewLabels>(() => ({ ...DEFAULT_LABELS, ...props.labels, errors: { ...DEFAULT_LABELS.errors, ...props.labels?.errors } }), [props.labels]);

  const { review, snapshot, start, close } = useAIReview();
  const all = useMemo(() => readParagraphs(html), [html]);
  const [left, setLeft] = useState<ReadonlySet<number>>(() => new Set());
  const [typed, setTyped] = useState('');
  const [chosen, setChosen] = useState<string>();
  const list = useRef<FlatList<ReviewedParagraph>>(null);

  const latest = useRef(props);
  latest.current = props;
  const ask = useCallback((instruction: string, paragraphs?: number[], formats = false) => {
    const { provider, context, guidelines, model, temperature, maxTokens, requestLength, timeout, html: document } = latest.current;
    setChosen(undefined);
    start({ html: document, provider, instruction, paragraphs, formatting: latest.current.formatting ?? formats, context, guidelines, model, temperature, maxTokens, requestLength, timeout });
  }, [start]);
  const askFor = (instruction: string, formats?: boolean) => {
    const paragraphs = all.filter(({ index }) => !left.has(index)).map(({ index }) => index);
    if (instruction.trim() && paragraphs.length) ask(instruction.trim(), paragraphs, formats);
  };

  const given = props.instruction;
  useEffect(() => {
    if (given && readParagraphs(latest.current.html).length) ask(given);
  }, [given, ask]);

  const status = snapshot?.status;
  const error = snapshot?.error;
  const changes = useMemo(() => snapshot?.changes ?? [], [snapshot]);
  const decisions = useMemo(() => new Map(changes.map((change) => [change.id, change])), [changes]);
  const numbers = useMemo(() => numbersOf(snapshot?.paragraphs ?? [], decisions), [snapshot, decisions]);
  const accepted = changes.filter((change) => change.decision === 'accepted').length;
  const pending = changes.filter((change) => change.decision === 'pending');
  const current = (chosen !== undefined && decisions.get(chosen)) || pending[0] || changes[0];
  const at = current ? changes.indexOf(current) : -1;

  useEffect(() => {
    if (error) latest.current.onError?.(error);
  }, [error]);
  const summary = status !== 'ready' ? undefined : error ? labels.errors[error.code] : changes.length ? labels.position(1, changes.length) : labels.noChanges;
  const said = useRef<unknown>();
  useEffect(() => {
    if (!summary || said.current === review) return;
    said.current = review;
    AccessibilityInfo.announceForAccessibility(summary);
  }, [summary, review]);

  const show = useCallback((change: ReviewChange | undefined) => {
    if (!change) return;
    setChosen(change.id);
    const index = review?.getSnapshot().paragraphs.findIndex((paragraph) => paragraph.index === change.paragraph) ?? -1;
    if (index >= 0) list.current?.scrollToIndex({ index, viewPosition: 0.3, animated: true });
  }, [review]);
  const decide = (decision: 'accept' | 'reject') => {
    if (!review || !current) return;
    review[decision](current.id);
    const rest = [...changes.slice(at + 1), ...changes.slice(0, at)].find((change) => change.decision === 'pending');
    if (rest) show(rest);
    else setChosen(current.id);
  };

  const leave = useCallback(() => {
    const go = () => {
      close();
      onClose();
    };
    if (!accepted) go();
    else
      Alert.alert(labels.discardTitle, undefined, [
        { text: labels.keepReviewing, style: 'cancel' },
        { text: labels.discard, style: 'destructive', onPress: go },
      ], { userInterfaceStyle: dark ? 'dark' : 'light' });
  }, [accepted, close, dark, labels, onClose]);
  // The back button of Android, when the panel is a screen of the app. In a modal, Android tells the modal instead.
  const { leaveRef } = props;
  useEffect(() => {
    if (leaveRef) {
      leaveRef.current = leave;
      return undefined;
    }
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      leave();
      return true;
    });
    return () => back.remove();
  }, [leave, leaveRef]);

  const toggle = useCallback((index: number) => {
    setLeft((before) => {
      const next = new Set(before);
      if (!next.delete(index)) next.add(index);
      return next;
    });
  }, []);

  const header = (
    <View style={[styles.header, { borderColor: colors.border, paddingTop: 8 + (insets?.top ?? 0) }]}>
      {review && !given && !accepted ? <Button colors={colors} onPress={close}>{labels.back}</Button> : <Button colors={colors} onPress={leave}>{labels.cancel}</Button>}
      <Text accessibilityRole="header" numberOfLines={1} maxFontSizeMultiplier={1.5} style={[styles.title, { color: colors.text }]}>{labels.title}</Text>
      {review ? (
        <Button colors={colors} kind="filled" disabled={!accepted || status === 'writing'} onPress={() => onApply(review.toHTML(), { accepted })}>{labels.apply(accepted)}</Button>
      ) : (
        <View style={styles.space} />
      )}
    </View>
  );
  const frame = [styles.panel, { backgroundColor: colors.background }];
  const bottom = 10 + (insets?.bottom ?? 0);

  if (!review || !snapshot) {
    const count = all.length - left.size;
    return (
      <View style={frame}>
        {header}
        <FlatList
          data={all}
          extraData={left}
          keyExtractor={(paragraph: Paragraph) => String(paragraph.index)}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: 16, paddingBottom: bottom + 16 }}
          renderItem={({ item }: { item: Paragraph }) => <Choice paragraph={item} chosen={!left.has(item.index)} onToggle={toggle} colors={colors} />}
          ListHeaderComponent={
            all.length ? (
              <View>
                {notice ? <Text style={[styles.body, styles.notice, { color: colors.mutedText }]}>{notice}</Text> : null}
                {customInstruction ? (
                  <View style={styles.row}>
                    <TextInput
                      value={typed}
                      onChangeText={setTyped}
                      placeholder={labels.placeholder}
                      placeholderTextColor={colors.mutedText}
                      selectionColor={colors.accent}
                      cursorColor={colors.accent}
                      keyboardAppearance={dark ? 'dark' : 'light'}
                      accessibilityLabel={labels.placeholder}
                      returnKeyType="go"
                      maxLength={2000}
                      onSubmitEditing={() => askFor(typed, true)}
                      style={[styles.input, { color: colors.text, borderColor: colors.mutedText }]}
                    />
                    <Button colors={colors} kind="filled" disabled={!typed.trim() || !count} onPress={() => askFor(typed, true)}>{labels.ask}</Button>
                  </View>
                ) : null}
                <View style={styles.presets}>
                  {presets.filter((preset) => formatting !== false || !preset.formatting).map((preset) => (
                    <Button key={preset.id} colors={colors} kind="outline" disabled={!count} onPress={() => askFor(preset.instruction, preset.formatting)}>{preset.label}</Button>
                  ))}
                </View>
                {all.length > 1 ? (
                  <View style={[styles.row, styles.between]}>
                    <Text accessibilityRole="header" style={[styles.grow, styles.strong, { color: colors.text }]}>{labels.paragraphs}</Text>
                    <Button colors={colors} onPress={() => setLeft(count ? new Set(all.map(({ index }) => index)) : new Set())}>{count ? labels.selectNone : labels.selectAll}</Button>
                  </View>
                ) : null}
              </View>
            ) : (
              <Text style={[styles.body, { color: colors.mutedText }]}>{labels.noText}</Text>
            )
          }
        />
      </View>
    );
  }

  const done = snapshot.paragraphs.filter((paragraph) => paragraph.state === 'ready').length;
  return (
    <View style={frame}>
      {header}
      <FlatList
        ref={list}
        data={snapshot.paragraphs}
        extraData={current}
        keyExtractor={(paragraph: ReviewedParagraph) => String(paragraph.index)}
        contentContainerStyle={{ padding: 16 }}
        renderItem={({ item, index }: { item: ReviewedParagraph; index: number }) => (
          <ReviewedText paragraph={item} from={numbers[index] ?? 0} labels={labels} decisions={decisions} current={status === 'ready' && current?.paragraph === item.index ? current.id : undefined} onPress={setChosen} colors={colors} />
        )}
        onScrollToIndexFailed={({ index, averageItemLength }: { index: number; averageItemLength: number }) => {
          list.current?.scrollToOffset({ offset: index * averageItemLength, animated: false });
          setTimeout(() => list.current?.scrollToIndex({ index, viewPosition: 0.3, animated: false }), 80);
        }}
      />
      <View style={[styles.bar, { backgroundColor: colors.surface, borderColor: colors.border, paddingBottom: bottom }]}>
        {status === 'writing' ? (
          <View style={styles.row}>
            <ActivityIndicator color={colors.accent} />
            <Text style={[styles.body, styles.grow, styles.beside, { color: colors.text }]}>{labels.writing(done, snapshot.paragraphs.length)}</Text>
            <Button colors={colors} kind="outline" onPress={() => review.stop()}>{labels.stop}</Button>
          </View>
        ) : null}
        {status === 'ready' && (error || (!changes.length && done < snapshot.paragraphs.length)) ? (
          <View style={styles.row}>
            <Text style={[styles.body, styles.grow, { color: error ? colors.error : colors.mutedText }]}>{error ? labels.errors[error.code] : ''}</Text>
            <Button colors={colors} kind="outline" onPress={() => void review.retry()}>{labels.retry}</Button>
          </View>
        ) : null}
        {status === 'ready' && !changes.length && !error && done === snapshot.paragraphs.length ? <Text style={[styles.body, { color: colors.text }]}>{labels.noChanges}</Text> : null}
        {status === 'ready' && snapshot.skipped ? <Text style={[styles.small, { color: colors.mutedText }]}>{labels.skipped(snapshot.skipped)}</Text> : null}
        {status === 'ready' && current ? (
          <View>
            <View style={styles.row}>
              <Text maxFontSizeMultiplier={1.5} style={[styles.small, styles.grow, { color: colors.mutedText }]}>
                {labels.position(at + 1, changes.length)}
                {current.decision === 'pending' ? '' : ` · ${labels[current.decision]}`}
              </Text>
              <Button colors={colors} label={labels.previous} disabled={changes.length < 2} onPress={() => show(changes[(at || changes.length) - 1])}>‹</Button>
              <Button colors={colors} label={labels.next} disabled={changes.length < 2} onPress={() => show(changes[(at + 1) % changes.length])}>›</Button>
            </View>
            <Text accessibilityLiveRegion="polite" numberOfLines={3} maxFontSizeMultiplier={1.7} style={[styles.body, { color: colors.text }]}>{describe(current, labels)}</Text>
            <View style={[styles.row, styles.actions]}>
              {current.decision === 'pending' ? (
                <>
                  <Button colors={colors} kind="outline" onPress={() => decide('reject')}>{labels.reject}</Button>
                  <Button colors={colors} kind="filled" onPress={() => decide('accept')}>{labels.accept}</Button>
                </>
              ) : (
                <Button colors={colors} kind="outline" onPress={() => {
                  setChosen(current.id);
                  review.reset(current.id);
                }}>{labels.undo}</Button>
              )}
              {pending.length > 1 ? (
                <View style={[styles.row, styles.all]}>
                  <Button colors={colors} onPress={() => review.rejectAll()}>{labels.rejectAll}</Button>
                  <Button colors={colors} onPress={() => review.acceptAll()}>{labels.acceptAll}</Button>
                </View>
              ) : null}
            </View>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 8, paddingBottom: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  title: { flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '600' },
  space: { width: 64 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  reversed: { flexDirection: 'row-reverse' },
  between: { marginTop: 20 },
  grow: { flex: 1 },
  beside: { marginStart: 4 },
  body: { fontSize: 16, lineHeight: 23 },
  small: { fontSize: 14, lineHeight: 20 },
  strong: { fontSize: 16, fontWeight: '600' },
  notice: { marginBottom: 14 },
  bold: { fontWeight: '700' },
  italic: { fontStyle: 'italic' },
  item: { alignItems: 'flex-start' },
  quote: { flexDirection: 'row' },
  quoteStart: { borderLeftWidth: 3, paddingLeft: 12 },
  quoteEnd: { borderRightWidth: 3, paddingRight: 12 },
  turn: { alignSelf: 'flex-start', paddingHorizontal: 6, borderRadius: 4, marginBottom: 4 },
  input: { flex: 1, minHeight: 44, borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, fontSize: 16 },
  presets: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 },
  button: { minHeight: 44, minWidth: 44, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, borderWidth: 1, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontSize: 16, fontWeight: '600' },
  choice: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 12, minHeight: 48, borderBottomWidth: StyleSheet.hairlineWidth },
  box: { width: 22, height: 22, borderWidth: 2, borderRadius: 5, alignItems: 'center', justifyContent: 'center' },
  tick: { fontSize: 14, lineHeight: 17, fontWeight: '700' },
  paragraph: { marginBottom: 14, alignItems: 'stretch' },
  bar: { borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: 12, paddingTop: 8, gap: 6 },
  all: { marginStart: 'auto', gap: 0 },
  arrow: { fontSize: 26, lineHeight: 28 },
  actions: { marginTop: 8, flexWrap: 'wrap' },
});
