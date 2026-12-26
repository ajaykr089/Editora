import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, ActivityIndicator, AppState, I18nManager, Keyboard, Platform, Pressable, Text, TextInput, useColorScheme, useWindowDimensions, View, type StyleProp, type TextInputProps, type ViewStyle } from 'react-native';
import { useAttachments, type Attachment, type PickedFile, type Upload } from './attachments';
import { join, readDraft, writeDraft, type Drafts } from './drafts';
import { fill, LABELS, type ComposerLabels } from './labels';
import { Microphone, Plus, Rows, Square, Up } from './marks';
import { Banner, Recording, Round, sizeOf, Tray, type ReplyTo } from './parts';
import { useRecorder, type Recorder } from './recorder';
import { SuggestionList, useSuggestions, type Suggestion, type SuggestionSource } from './suggestions';
import { EMPTY, format, isRtl, queryAt, replace, trimmed, typed, type Content, type Format, type Mention, type Selection } from './text';
import { createLook, type ComposerTheme } from './theme';

export interface ComposerMessage<Uploaded = unknown> extends Content {
  attachments: Attachment<Uploaded>[];
}

/** One entry behind the plus button. */
export interface AttachChoice {
  label: string;
  icon?: ReactNode;
  /** Opens your picker. Nothing means that the person changed their mind. */
  pick: () => Promise<PickedFile | PickedFile[] | null | undefined>;
}

export interface ComposerRef {
  focus(): void;
  blur(): void;
  clear(): void;
  /** What is in the box now. */
  getContent(): Content;
  /** Such as a message that is edited. */
  setContent(content: string | Content): void;
  /** At the caret, in place of what is selected. */
  insertText(text: string): void;
  addFiles(files: PickedFile | PickedFile[]): void;
}

export interface ComposerProps<Uploaded = any> {
  /** The box is empty at once. If this rejects or gives `false`, what was written comes back. */
  onSend: (message: ComposerMessage<Uploaded>) => unknown;
  /** An answer is being written. With `onStop`, the send button stops it. */
  busy?: boolean;
  onStop?: () => void;
  onChange?: (content: Content) => void;
  placeholder?: string;
  disabled?: boolean;
  autoFocus?: boolean;
  /** The return key sends. A new line is then only possible by pasting. */
  sendOnReturn?: boolean;
  /** The box grows up to this many lines, then it scrolls. Default 6. */
  maxLines?: number;
  /** Longer messages can be written, but not sent. */
  maxLength?: number;
  /** One picker opens at once, several are offered as a row. */
  attach?: AttachChoice | AttachChoice[];
  upload?: Upload<Uploaded>;
  /** Default 10. */
  maxFiles?: number;
  /** In bytes. */
  maxFileSize?: number;
  suggestions?: SuggestionSource[];
  recorder?: Recorder;
  /** Turns a recording into text, in place of attaching it. */
  transcribe?: (file: PickedFile) => Promise<string>;
  /** Keeps what is written when the app is closed. Files are not kept. */
  drafts?: Drafts;
  /** Buttons that write Markdown. */
  formatting?: boolean | Format[];
  /** What the message answers, or that a message is being edited. */
  replyTo?: ReplyTo;
  /** At the start of the row under the text, such as a choice of model. */
  tools?: ReactNode;
  /** The space of the home indicator, from `useSafeAreaInsets()`. Not used while the keyboard is open. */
  bottomInset?: number;
  colorScheme?: 'light' | 'dark' | 'auto';
  theme?: ComposerTheme;
  labels?: Partial<ComposerLabels>;
  inputProps?: Omit<TextInputProps, 'value' | 'defaultValue' | 'onChangeText' | 'multiline'>;
  maxFontSizeMultiplier?: number;
  style?: StyleProp<ViewStyle>;
}

const NO_SOURCES: SuggestionSource[] = [];
const FORMATS: Format[] = ['bold', 'italic', 'code', 'list'];
const list = <T,>(value: T | T[] | null | undefined): T[] => (value ? (Array.isArray(value) ? value : [value]) : []);

function useKeyboardOpen(): boolean {
  const [open, setOpen] = useState(() => Keyboard.isVisible());
  useEffect(() => {
    // Only iOS says it before the keyboard moves.
    const [show, hide] = Platform.OS === 'ios' ? ['keyboardWillShow', 'keyboardWillHide'] : ['keyboardDidShow', 'keyboardDidHide'];
    const listeners = [Keyboard.addListener(show, () => setOpen(true)), Keyboard.addListener(hide, () => setOpen(false))];
    return () => listeners.forEach((listener) => listener.remove());
  }, []);
  return open;
}

/** The message box of a chat. */
export const Composer = forwardRef<ComposerRef, ComposerProps>(function Composer(props, ref) {
  const {
    busy = false, onStop, placeholder, disabled = false, autoFocus, sendOnReturn = false, maxLines = 6, maxLength, attach, maxFiles = 10,
    suggestions = NO_SOURCES, recorder, transcribe, drafts, formatting, replyTo, tools, bottomInset = 0, colorScheme = 'auto', theme, inputProps, maxFontSizeMultiplier = 2, style,
  } = props;
  const latest = useRef(props);
  latest.current = props;
  const scheme = useColorScheme();
  const dark = colorScheme === 'auto' ? scheme === 'dark' : colorScheme === 'dark';
  const themeKey = JSON.stringify(theme ?? {});
  const look = useMemo(() => createLook(dark, JSON.parse(themeKey) as ComposerTheme), [dark, themeKey]);
  const labels = useMemo(() => ({ ...LABELS, ...props.labels }), [props.labels]);
  const { colors, fontSize } = look;
  const scale = Math.min(useWindowDimensions().fontScale, maxFontSizeMultiplier);
  const keyboardOpen = useKeyboardOpen();

  // What is written
  const input = useRef<TextInput>(null);
  const [content, show] = useState<Content>(EMPTY);
  const now = useRef<Content>(EMPTY);
  const selection = useRef<Selection>({ start: 0, end: 0 });
  const [caret, setCaret] = useState<Selection>(selection.current);
  const wanted = useRef<Selection | undefined>(undefined);
  const alive = useRef(true);
  /** Goes up when the box is closed or changes to another conversation. What was asked for before is not for that one. */
  const chat = useRef(0);
  const [notice, setNotice] = useState('');
  const [choosing, setChoosing] = useState(false);

  const select = useCallback((next: Selection) => {
    selection.current = next;
    setCaret(next);
  }, []);
  const change = useCallback(
    (next: Content, at?: Selection) => {
      now.current = next;
      show(next);
      if (at) {
        wanted.current = at;
        select(at);
      }
      latest.current.onChange?.(next);
    },
    [select]
  );
  // After the new text has reached the phone.
  const [measured, setMeasured] = useState(false);
  useLayoutEffect(() => {
    const at = wanted.current;
    wanted.current = undefined;
    if (!at) return;
    input.current?.setSelection(at.start, at.end);
    // React Native measures a field with the text it had before, unless the new one was typed. A change of its style, too
    // small to see, makes it measure again. Without it, a long message that comes back stays one line high.
    setMeasured((value) => !value);
  });

  const say = useCallback((text: string) => {
    setNotice(text);
    // Android reads the live region by itself.
    if (text && Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(text);
  }, []);

  // Drafts
  const clearFiles = useRef(() => {});
  const draftKey = drafts?.key;
  const saved = useRef<Content>(EMPTY);
  const dirty = useRef<number | undefined>(undefined);
  useEffect(() => {
    alive.current = true;
    const own = latest.current.drafts;
    if (!own) {
      return () => {
        alive.current = false;
        chat.current += 1;
      };
    }
    let current = true;
    const save = () => {
      if (saved.current === now.current) return;
      saved.current = now.current;
      void writeDraft(own, now.current);
    };
    void readDraft(own).then((draft) => {
      if (!current || !draft.text) return;
      // Written before the draft was there: nothing of either is lost.
      const next = join(draft, now.current);
      if (next === draft) saved.current = draft;
      change(next, { start: next.text.length, end: next.text.length });
    });
    const listener = AppState.addEventListener('change', (state) => state !== 'active' && save());
    return () => {
      alive.current = false;
      chat.current += 1;
      current = false;
      clearTimeout(dirty.current);
      listener.remove();
      save();
      // The box now belongs to another conversation.
      now.current = saved.current = EMPTY;
      show(EMPTY);
      setNotice('');
      setChoosing(false);
      latest.current.onChange?.(EMPTY);
      clearFiles.current();
    };
  }, [draftKey, change]);
  useEffect(() => {
    const own = latest.current.drafts;
    if (!own || content === saved.current || (saved.current === EMPTY && !content.text)) return undefined;
    dirty.current = setTimeout(() => {
      saved.current = content;
      void writeDraft(own, content);
    }, 400);
    return () => clearTimeout(dirty.current);
  }, [content, draftKey]);

  // Files
  const files = useAttachments(props.upload as Upload | undefined, (file) => say(`${file.name}: ${labels.uploadFailed}`));
  const { items } = files;
  clearFiles.current = files.clear;
  const addFiles = useCallback(
    (picked: PickedFile[], beyondLimit = false) => {
      const { maxFiles: most = 10, maxFileSize: largest } = latest.current;
      const large = picked.find(({ size }) => largest !== undefined && size !== undefined && size > largest);
      const fits = picked.filter(({ size }) => largest === undefined || size === undefined || size <= largest);
      const room = beyondLimit ? fits.length : Math.max(0, most - files.now.current.length);
      if (fits.length > room) say(fill(labels.tooMany, { count: most }));
      else say(large ? fill(labels.tooLarge, { name: large.name ?? labels.attach, size: sizeOf(largest!) }) : '');
      files.add(fits.slice(0, room));
    },
    [files.add, files.now, labels, say]
  );
  const pick = async (choice: AttachChoice) => {
    setChoosing(false);
    const here = chat.current;
    try {
      const picked = list(await choice.pick());
      if (picked.length && chat.current === here) addFiles(picked);
    } catch {
      if (chat.current === here) say(labels.attachFailed);
    }
  };
  const choices = list(attach);

  // Voice
  const insert = useCallback(
    (text: string, added?: Mention[], over: Selection = selection.current) => {
      const end = Math.min(over.end, now.current.text.length);
      const start = Math.min(over.start, end);
      change(replace(now.current, start, end, text, added), { start: start + text.length, end: start + text.length });
    },
    [change]
  );
  const voice = useRecorder(
    recorder,
    draftKey,
    async (file) => {
      // Also when the box is full by now: nobody can say the same again.
      if (!transcribe) return addFiles([{ type: 'audio/mp4', name: labels.voiceNote, ...file }], true);
      const here = chat.current;
      let text = '';
      try {
        text = (await transcribe(file)).trim();
      } catch {
        if (chat.current === here) say(labels.noTranscript);
      }
      if (!text || chat.current !== here) return;
      const { start } = selection.current;
      insert(start > 0 && !/\s/.test(now.current.text[start - 1] ?? ' ') ? ` ${text}` : text);
    },
    () => say(labels.noMicrophone)
  );

  // Suggestions
  const query = suggestions.length && !disabled ? queryAt(content, caret, suggestions) : undefined;
  const found = useSuggestions(query, suggestions, labels);
  const choose = (item: Suggestion) => {
    if (!query) return;
    const { trigger, start, end } = query;
    const over = { start, end };
    if (item.onPick) {
      insert('', undefined, over);
      item.onPick();
      return;
    }
    const name = item.insert ?? trigger + item.label;
    const after = /^\s/.test(content.text.slice(end)) ? '' : ' ';
    insert(name + after, item.insert === undefined ? [{ id: item.id, label: item.label, trigger, start: 0, end: name.length, ...(item.data === undefined ? {} : { data: item.data }) }] : undefined, over);
  };

  // Sending
  const over = maxLength === undefined ? 0 : trimmed(content).text.length - maxLength;
  const waiting = items.some(({ status }) => status === 'uploading');
  const failed = items.some(({ status }) => status === 'failed');
  const something = !!content.text.trim() || items.length > 0;
  const ready = something && !disabled && !busy && !waiting && !failed && over <= 0;
  const send = async () => {
    const written = now.current;
    const sent = files.now.current;
    // Two quick presses: the second one finds an empty box.
    if (!ready || (!written.text.trim() && !sent.length)) return;
    const own = latest.current.drafts;
    say('');
    change(EMPTY, { start: 0, end: 0 });
    files.clear();
    if (own) {
      // At once: a message that was sent must not come back as a draft.
      saved.current = EMPTY;
      void writeDraft(own, EMPTY);
    }
    let taken: unknown = false;
    try {
      taken = await latest.current.onSend({ ...trimmed(written), attachments: sent.map(({ status: _status, progress: _progress, ...file }) => file) });
    } catch {
      // Told below.
    }
    if (taken !== false) return;
    if (alive.current && latest.current.drafts?.key === own?.key) {
      const next = join(written, now.current);
      change(next, { start: next.text.length, end: next.text.length });
      files.putBack(sent);
      say(labels.notSent);
    } else if (own) {
      // The person is somewhere else by now. It waits for them there.
      await writeDraft(own, join(written, await readDraft(own)));
    }
  };

  useImperativeHandle(ref, () => ({
    focus: () => input.current?.focus(),
    blur: () => input.current?.blur(),
    clear: () => {
      change(EMPTY, { start: 0, end: 0 });
      files.clear();
      say('');
    },
    getContent: () => now.current,
    setContent: (next) => {
      const full = typeof next === 'string' ? { text: next, mentions: [] } : next;
      change(full, { start: full.text.length, end: full.text.length });
    },
    insertText: (text) => insert(text),
    addFiles: (picked) => addFiles(list(picked)),
  }), [change, insert, addFiles, files.clear, say]);

  const rtl = isRtl(content.text) ?? I18nManager.isRTL;
  const line = fontSize * 1.3 * scale;
  const recording = voice.phase === 'recording' || voice.phase === 'finishing';
  const formats = formatting === true ? FORMATS : formatting || [];
  const hint = waiting ? labels.waiting : failed ? labels.failedFiles : undefined;
  const tooLong = over > 0 ? fill(labels.tooLong, { count: over }) : '';
  const left = maxLength !== undefined && over <= 0 && -over <= maxLength * 0.1 ? String(-over) : '';

  return (
    <View style={[{ paddingHorizontal: 8, paddingTop: 8, paddingBottom: 8 + (keyboardOpen ? 0 : bottomInset), backgroundColor: colors.background }, style]}>
      {found.items ? <SuggestionList items={found.items} look={look} scale={scale} onPick={choose} /> : null}
      {notice ? (
        <Text accessibilityLiveRegion="polite" maxFontSizeMultiplier={maxFontSizeMultiplier} style={{ ...look.font, color: colors.dangerText, fontSize: fontSize * 0.875, paddingHorizontal: 12, paddingBottom: 8 }}>{notice}</Text>
      ) : null}
      <View style={{ borderRadius: look.radius, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, overflow: 'hidden' }}>
        {replyTo ? <Banner {...replyTo} look={look} labels={labels} /> : null}
        {items.length ? <Tray items={items} look={look} labels={labels} onRemove={(id) => { say(''); files.remove(id); }} onRetry={(id) => { say(''); files.retry(id); }} /> : null}
        {choosing ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, padding: 12, paddingBottom: 4 }}>
            {choices.map((choice) => (
              <Pressable
                key={choice.label}
                accessibilityRole="button"
                onPress={() => void pick(choice)}
                style={({ pressed }: { pressed: boolean }) => ({ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingHorizontal: 14, borderRadius: 22, borderWidth: 1, borderColor: colors.border, backgroundColor: pressed ? colors.fill : colors.background })}
              >
                {choice.icon}
                <Text maxFontSizeMultiplier={maxFontSizeMultiplier} style={{ ...look.font, color: colors.text, fontSize: fontSize * 0.9375 }}>{choice.label}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        {recording ? <Recording phase={voice.phase} seconds={voice.seconds} transcribes={!!transcribe} look={look} labels={labels} onCancel={() => void voice.cancel()} onFinish={() => void voice.finish()} /> : null}
        {/* Hidden, not gone, while recording: it keeps the keyboard and the caret. */}
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', padding: 2, ...(recording ? { height: 0, padding: 0, opacity: 0 } : {}) }} pointerEvents={recording ? 'none' : 'auto'} accessibilityElementsHidden={recording} importantForAccessibility={recording ? 'no-hide-descendants' : 'auto'}>
          {choices.length ? (
            <Round
              label={choosing ? labels.closeAttach : labels.attach}
              expanded={choices.length > 1 ? choosing : undefined}
              disabled={disabled || items.length >= maxFiles}
              onPress={() => (choices.length > 1 ? setChoosing(!choosing) : void pick(choices[0]))}
              look={look}
            >
              <View style={choosing ? { transform: [{ rotate: '45deg' }] } : undefined}><Plus color={disabled || items.length >= maxFiles ? colors.onOff : colors.text} /></View>
            </Round>
          ) : null}
          <TextInput
            accessibilityLabel={labels.message}
            placeholder={placeholder ?? labels.placeholder}
            placeholderTextColor={colors.placeholder}
            selectionColor={colors.primaryText}
            cursorColor={colors.primaryText}
            keyboardAppearance={dark ? 'dark' : 'light'}
            autoFocus={autoFocus}
            {...(sendOnReturn ? { submitBehavior: 'submit', returnKeyType: 'send' } : {})}
            {...inputProps}
            ref={input}
            multiline
            editable={!disabled}
            maxFontSizeMultiplier={maxFontSizeMultiplier}
            // As parts only when there is something to color: a plain value is what phones and keyboards know best.
            {...(content.mentions.length ? { children: <Written content={content} color={colors.primaryText} /> } : { value: content.text })}
            onChangeText={(text: string) => {
              const next = typed(now.current, text, selection.current);
              if (next.content === now.current) return;
              if (notice) say('');
              select({ start: next.caret, end: next.caret });
              change(next.content);
            }}
            onSelectionChange={(event: { nativeEvent: { selection: Selection } }) => {
              const { start, end } = event.nativeEvent.selection;
              if (start !== selection.current.start || end !== selection.current.end) select({ start, end });
              inputProps?.onSelectionChange?.(event);
            }}
            onSubmitEditing={(event: unknown) => {
              if (sendOnReturn) void send();
              inputProps?.onSubmitEditing?.(event);
            }}
            style={[
              look.font,
              { flex: 1, color: colors.text, fontSize, minHeight: measured ? 44 : 44.01, maxHeight: line * maxLines + 22, paddingTop: 12, paddingBottom: 10, paddingHorizontal: 0, marginStart: choices.length ? 2 : 14, marginEnd: 4, textAlignVertical: 'center', textAlign: rtl ? 'right' : 'left' },
              inputProps?.style,
            ]}
          />
          {recorder && !something && !busy ? (
            <Round label={labels.record} onPress={() => void voice.start()} look={look} disabled={disabled || voice.phase !== 'idle'} busy={voice.phase === 'starting'}><Microphone color={disabled ? colors.onOff : colors.text} /></Round>
          ) : null}
          {busy && onStop ? (
            <Round label={labels.stop} onPress={onStop} look={look} color={colors.text}><Square color={colors.background} /></Round>
          ) : (
            <Round label={labels.send} hint={hint} onPress={() => void send()} look={look} disabled={!ready} busy={busy || waiting} color={ready ? colors.primary : colors.off}>
              {busy ? <ActivityIndicator size="small" color={colors.onOff} /> : <Up color={ready ? colors.onPrimary : colors.onOff} />}
            </Round>
          )}
        </View>
        {(tools || formats.length || left || tooLong) && !recording ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 44, paddingStart: 6, paddingEnd: 14, gap: 2 }}>
            {tools}
            {formats.map((kind) => (
              <Pressable
                key={kind}
                accessibilityRole="button"
                accessibilityLabel={labels[kind]}
                disabled={disabled}
                onPress={() => {
                  const next = format(now.current, selection.current, kind);
                  change(next.content, next.selection);
                }}
                style={({ pressed }: { pressed: boolean }) => ({ width: 44, height: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? colors.fill : undefined })}
              >
                {kind === 'list' ? (
                  <Rows color={disabled ? colors.onOff : colors.mutedText} />
                ) : (
                  <Text maxFontSizeMultiplier={1.4} style={{ color: disabled ? colors.onOff : colors.mutedText, fontSize, ...(kind === 'bold' ? { fontWeight: '700' } : kind === 'italic' ? { fontStyle: 'italic' } : {}) }}>{{ bold: 'B', italic: 'I', code: '</>' }[kind]}</Text>
                )}
              </Pressable>
            ))}
            <View style={{ flex: 1 }} />
            <Text maxFontSizeMultiplier={1.6} accessibilityLiveRegion={tooLong ? 'polite' : 'none'} style={{ ...look.font, color: tooLong ? colors.dangerText : colors.mutedText, fontSize: fontSize * 0.8125 }}>{tooLong || left}</Text>
          </View>
        ) : null}
      </View>
    </View>
  );
});

function Written({ content: { text, mentions }, color }: { content: Content; color: string }) {
  const parts: ReactNode[] = [];
  let at = 0;
  for (const { start, end } of mentions) {
    if (start > at) parts.push(text.slice(at, start));
    parts.push(<Text key={start} style={{ color }}>{text.slice(start, end)}</Text>);
    at = end;
  }
  if (at < text.length) parts.push(text.slice(at));
  return <Text>{parts}</Text>;
}
