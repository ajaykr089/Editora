import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AccessibilityInfo, Alert, BackHandler, Keyboard, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import type { CommentReply, CommentThread } from './comments';
import type { EditorController } from './controller';
import type { CommentMark } from './protocol';
import { Avatar, Button, Field, useColors, type BarColors, type BarProps } from './ui';
import { useComments, useEditorState, useEditorTheme } from './useEditora';

export interface CommentLabels {
  comments: string;
  newComment: string;
  newNote: string;
  commentPlaceholder: string;
  replyPlaceholder: string;
  postComment: string;
  sendReply: string;
  open: (count: number) => string;
  resolved: (count: number) => string;
  noComments: string;
  noResolved: string;
  /** Of a comment on no text. */
  note: string;
  /** What a comment is on, when that is not text. */
  onPicture: string;
  onVideo: string;
  onAudio: string;
  onFile: string;
  replies: (count: number) => string;
  resolve: string;
  reopen: string;
  resolvedBy: (name: string) => string;
  editComment: string;
  saveEdit: string;
  cancelEdit: string;
  edited: string;
  deleteComment: string;
  deleteThread: string;
  /** Asked before something is deleted. */
  deleteQuestion: string;
  delete: string;
  keep: string;
  back: string;
  closeComments: string;
  openComment: string;
  justNow: string;
  minutesAgo: (count: number) => string;
  hoursAgo: (count: number) => string;
}

const LABELS: CommentLabels = {
  comments: 'Comments',
  newComment: 'New comment',
  newNote: 'New note',
  commentPlaceholder: 'Write a comment',
  replyPlaceholder: 'Reply',
  postComment: 'Post comment',
  sendReply: 'Send reply',
  open: (count) => `Open (${count})`,
  resolved: (count) => `Resolved (${count})`,
  noComments: 'No open comments. Select some text or a picture and press the comment button, or press + for a note about the whole document.',
  noResolved: 'Nothing resolved yet.',
  note: 'About the whole document',
  onPicture: 'Picture',
  onVideo: 'Video',
  onAudio: 'Recording',
  onFile: 'File',
  replies: (count) => `${count} ${count === 1 ? 'reply' : 'replies'}`,
  resolve: 'Resolve',
  reopen: 'Reopen',
  resolvedBy: (name) => `Resolved by ${name}`,
  editComment: 'Edit',
  saveEdit: 'Save',
  cancelEdit: 'Cancel',
  edited: 'edited',
  deleteComment: 'Delete',
  deleteThread: 'Delete comment',
  deleteQuestion: 'Delete this comment?',
  delete: 'Delete',
  keep: 'Cancel',
  back: 'Back',
  closeComments: 'Close comments',
  openComment: 'Open comment',
  justNow: 'just now',
  minutesAgo: (count) => `${count} min ago`,
  hoursAgo: (count) => `${count} h ago`,
};

const MINUTE = 60_000;
function when(iso: string, text: CommentLabels): string {
  const then = new Date(iso);
  const past = Date.now() - then.getTime();
  if (past < MINUTE) return text.justNow;
  if (past < 60 * MINUTE) return text.minutesAgo(Math.floor(past / MINUTE));
  if (past < 24 * 60 * MINUTE) return text.hoursAgo(Math.floor(past / MINUTE / 60));
  const sameYear = then.getFullYear() === new Date().getFullYear();
  return then.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: sameYear ? undefined : 'numeric' });
}

/** What the text and the comments share: above the keyboard while it is open. */
function useRoom(): number {
  const { height } = useWindowDimensions();
  const [keyboard, setKeyboard] = useState(0);
  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', (event) => setKeyboard(event.endCoordinates.height));
    const hidden = Keyboard.addListener('keyboardDidHide', () => setKeyboard(0));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);
  return (height - keyboard) * 0.55;
}

export interface EditoraCommentsProps extends BarProps {
  /** Translations. Those left out are in English. */
  labels?: Partial<CommentLabels>;
}

/**
 * The comments: a line that says what the text at the caret was commented, and the list, a thread or a new comment when one
 * is open. `EditoraToolbar` shows it: put it under the editor when there is no toolbar.
 */
export function EditoraComments({ editor, labels, colors: ownColors }: EditoraCommentsProps) {
  const { comments } = editor;
  const panel = useSyncExternalStore(editor.subscribe, comments.getPanel, comments.getPanel);
  const threads = useComments(editor);
  const { comment } = useEditorState(editor);
  const mentioning = useSyncExternalStore(editor.subscribe, editor.getMentions, editor.getMentions);
  const colors = useColors({ editor, colors: ownColors });
  const text = { ...LABELS, ...labels };
  const isOpen = !!panel;
  useEffect(() => {
    if (!isOpen) return undefined;
    return () => {
      // With a picture selected, or a text that is only read, there is nowhere to write: Android would leave the keyboard open.
      const { image, media, editable } = editor.getState();
      if (image || media || !editable) Keyboard.dismiss();
    };
  }, [isOpen, editor]);

  if (panel) {
    const thread = panel.view === 'thread' ? threads.find(({ id }) => id === panel.id) : undefined;
    // A key each: nothing typed for one goes to the other.
    return <Panel key={thread?.id ?? panel.view} editor={editor} threads={threads} thread={thread} quote={panel.view !== 'new' ? undefined : panel.quote === null ? null : quoted(panel.quote, panel.object, text)} colors={colors} text={text} />;
  }
  const here = comment && !mentioning ? threads.find(({ id, resolved }) => id === comment && !resolved) : undefined;
  if (!here) return null;
  return (
    <Pressable
      onPress={() => comments.open(here.id)}
      focusable={false}
      accessibilityRole="button"
      accessibilityLabel={`${text.openComment}: ${here.author.name}, ${here.text}`}
      style={({ pressed }) => [styles.here, { backgroundColor: colors.background, borderTopColor: colors.border }, pressed && { opacity: 0.6 }]}
    >
      <Text style={{ color: colors.text, flex: 1 }} numberOfLines={1} maxFontSizeMultiplier={1.4}>
        <Text style={{ fontWeight: '600' }}>{here.author.name}</Text>
        {`  ${here.text}`}
      </Text>
      {here.replies.length ? (
        <Text style={{ color: colors.mutedText, fontSize: 13, paddingLeft: 8 }} maxFontSizeMultiplier={1.4}>{text.replies(here.replies.length)}</Text>
      ) : null}
      <Text style={{ color: colors.activeText, fontWeight: '600', paddingLeft: 12 }} maxFontSizeMultiplier={1.4} >›</Text>
    </Pressable>
  );
}

interface PanelProps {
  editor: EditorController;
  threads: CommentThread[];
  thread?: CommentThread;
  /** Of a new comment. null when it is about the whole document. */
  quote?: string | null;
  colors: BarColors;
  text: CommentLabels;
}

function Panel({ editor, threads, thread, quote, colors, text }: PanelProps) {
  const { comments } = editor;
  const writing = quote !== undefined;
  const about = (item: CommentThread) => quoted(item.quote, comments.getObject(item.id), text);
  const canWrite = useSyncExternalStore(editor.subscribe, comments.canWrite, comments.canWrite);
  const [showResolved, setShowResolved] = useState(false);
  const [editing, setEditing] = useState<{ replyId?: string } | null>(null);
  const [draft, setDraft] = useState(comments.getDraft(thread?.id));
  const maxHeight = useRoom();
  const list = useRef<ScrollView>(null);
  /** What was just sent is at the end, which may be out of sight. */
  const sent = useRef(false);

  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      comments.close();
      return true;
    });
    return () => back.remove();
  }, [comments]);
  const hasField = canWrite && (writing || (!!thread && (!!editing || !thread.resolved)));
  useEffect(() => {
    // Android leaves it open when the field it was for is gone.
    if (!hasField) Keyboard.dismiss();
  }, [hasField]);
  const title = writing ? (quote === null ? text.newNote : text.newComment) : text.comments;
  // The focus was in the text, and a screen reader does not see what opened below it.
  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(title);
  }, [title]);

  const write = (value: string) => {
    setDraft(value);
    if (!editing) comments.setDraft(value, thread?.id);
  };
  const stopEditing = () => {
    setEditing(null);
    setDraft(comments.getDraft(thread?.id));
  };
  const send = () => {
    if (!draft.trim()) return;
    if (writing) comments.post(draft);
    else if (thread && editing) {
      comments.edit(thread.id, draft, editing.replyId);
      stopEditing();
    } else if (thread) {
      comments.reply(thread.id, draft);
      setDraft('');
      sent.current = true;
    }
  };
  const theme = useEditorTheme(editor);
  const askToDelete = (replyId?: string) =>
    Alert.alert(text.deleteQuestion, undefined, [
      { text: text.keep, style: 'cancel' },
      {
        text: text.delete,
        style: 'destructive',
        onPress: () => {
          comments.delete(thread!.id, replyId);
          if (editing) stopEditing();
        },
      },
    ], { userInterfaceStyle: theme });

  const open = threads.filter(({ resolved }) => !resolved);
  const resolved = threads.filter((item) => item.resolved);
  const listed = showResolved ? resolved : open;
  const said = (item: CommentReply, replyId?: string) => (
    <View key={item.id} style={[styles.said, editing && editing.replyId === replyId && { backgroundColor: colors.activeBackground }]}>
      <Said item={item} colors={colors} text={text} />
      {canWrite && comments.canModify(item.author) ? (
        <View style={styles.row}>
          <Button
            label={`${text.editComment}: ${item.text}`}
            icon="edit"
            colors={colors}
            onPress={() => {
              setEditing({ replyId });
              setDraft(item.text);
            }}
          />
          {replyId ? <Button label={`${text.deleteComment}: ${item.text}`} icon="remove" colors={colors} onPress={() => askToDelete(replyId)} /> : null}
        </View>
      ) : null}
    </View>
  );

  return (
    <View style={[styles.panel, { maxHeight, backgroundColor: colors.background, borderTopColor: colors.border }]}>
      <View style={styles.header}>
        {thread ? <Button label={text.back} icon="previous" colors={colors} onPress={() => comments.open()} /> : null}
        {thread && canWrite ? (
          <Button label={thread.resolved ? text.reopen : text.resolve} colors={colors} active={!thread.resolved} onPress={() => (thread.resolved ? comments.reopen(thread.id) : comments.resolve(thread.id))}>
            {thread.resolved ? text.reopen : text.resolve}
          </Button>
        ) : null}
        {thread || writing ? (
          <Text style={[styles.title, { color: colors.text }]} numberOfLines={1} maxFontSizeMultiplier={1.4}>{writing ? title : ''}</Text>
        ) : (
          <View style={styles.tabs}>
            <Button label={text.open(open.length)} colors={colors} active={!showResolved} onPress={() => setShowResolved(false)}>{text.open(open.length)}</Button>
            <Button label={text.resolved(resolved.length)} colors={colors} active={showResolved} onPress={() => setShowResolved(true)}>{text.resolved(resolved.length)}</Button>
          </View>
        )}
        {thread && canWrite && comments.canModify(thread.author) ? <Button label={text.deleteThread} icon="remove" colors={colors} onPress={() => askToDelete()} /> : null}
        {!thread && !writing && canWrite ? <Button label={text.newNote} icon="add" colors={colors} onPress={() => comments.startNote()} /> : null}
        <Button label={text.closeComments} icon="close" colors={colors} onPress={() => comments.close()} />
      </View>

      {writing ? (
        quote ? <Quote colors={colors}>{quote}</Quote> : null
      ) : (
        <ScrollView
          ref={list}
          keyboardShouldPersistTaps="handled"
          style={styles.scroll}
          onContentSizeChange={() => {
            if (sent.current) list.current?.scrollToEnd();
            sent.current = false;
          }}
        >
          {thread ? (
            <>
              <Quote colors={colors}>{about(thread)}</Quote>
              {thread.resolved && thread.resolvedBy ? <Text style={[styles.status, { color: colors.mutedText }]} maxFontSizeMultiplier={1.4}>{text.resolvedBy(thread.resolvedBy.name)}</Text> : null}
              {said(thread)}
              {thread.replies.map((reply) => said(reply, reply.id))}
            </>
          ) : listed.length ? (
            listed.map((item) => (
              <Pressable
                key={item.id}
                onPress={() => comments.open(item.id)}
                accessibilityRole="button"
                accessibilityLabel={[item.author.name, item.text, about(item), item.replies.length ? text.replies(item.replies.length) : ''].filter(Boolean).join(', ')}
                style={({ pressed }) => [{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border, paddingBottom: 8 }, pressed && { backgroundColor: colors.activeBackground }]}
              >
                <Quote colors={colors} lines={1}>{about(item)}</Quote>
                <View style={styles.said}>
                  <Said item={item} colors={colors} text={text} lines={2} replies={item.replies.length} />
                </View>
              </Pressable>
            ))
          ) : (
            <Text style={[styles.empty, { color: colors.mutedText }]} maxFontSizeMultiplier={1.4}>{showResolved ? text.noResolved : text.noComments}</Text>
          )}
        </ScrollView>
      )}

      {hasField ? (
        <View style={styles.composer}>
          <Field
            editor={editor}
            // The field that opens for an edit is another one: it takes the focus.
            key={editing ? `edit ${editing.replyId ?? ''}` : 'write'}
            style={[styles.input, { color: colors.text, borderColor: colors.border }]}
            value={draft}
            onChangeText={write}
            placeholder={thread ? text.replyPlaceholder : text.commentPlaceholder}
            placeholderTextColor={colors.mutedText}
            accessibilityLabel={editing ? text.editComment : thread ? text.replyPlaceholder : text.commentPlaceholder}
            autoFocus={writing || !!editing}
            multiline
          />
          {editing ? <Button label={text.cancelEdit} colors={colors} onPress={stopEditing}>{text.cancelEdit}</Button> : null}
          <Button
            label={writing ? text.postComment : editing ? text.saveEdit : text.sendReply}
            icon={editing ? 'done' : 'send'}
            colors={colors}
            active
            disabled={!draft.trim()}
            onPress={send}
          />
        </View>
      ) : null}
    </View>
  );
}

/** What a comment is on, in a line. */
function quoted(quote: string | undefined, object: CommentMark['object'], text: CommentLabels): string {
  const kind = object && { image: text.onPicture, video: text.onVideo, player: text.onVideo, audio: text.onAudio, file: text.onFile }[object];
  return [kind, quote].filter(Boolean).join(': ') || text.note;
}

function Quote({ children, colors, lines = 2 }: { children: string; colors: BarColors; lines?: number }) {
  return (
    <View style={styles.quote}>
      <Text style={{ color: colors.mutedText, fontSize: 14 }} numberOfLines={lines} maxFontSizeMultiplier={1.4}>{children}</Text>
    </View>
  );
}

function Said({ item, colors, text, lines, replies }: { item: CommentReply; colors: BarColors; text: CommentLabels; lines?: number; replies?: number }) {
  return (
    <>
      <Avatar name={item.author.name} image={item.author.avatar} colors={colors} />
      <View style={styles.words}>
        <Text style={{ color: colors.mutedText, fontSize: 13 }} numberOfLines={1} maxFontSizeMultiplier={1.4}>
          <Text style={{ color: colors.text, fontWeight: '600', fontSize: 15 }}>{item.author.name}</Text>
          {`  ${when(item.createdAt, text)}${item.editedAt ? ` · ${text.edited}` : ''}`}
        </Text>
        <Text style={{ color: colors.text, fontSize: 16 }} numberOfLines={lines} maxFontSizeMultiplier={1.6}>{item.text}</Text>
        {replies ? <Text style={{ color: colors.activeText, fontSize: 13, paddingTop: 2 }} maxFontSizeMultiplier={1.4}>{text.replies(replies)}</Text> : null}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  here: { flexDirection: 'row', alignItems: 'center', minHeight: 44, paddingHorizontal: 14, borderTopWidth: StyleSheet.hairlineWidth },
  // Gives way when there is less room than it wants: the text above keeps a part of it.
  panel: { flexShrink: 1, borderTopWidth: StyleSheet.hairlineWidth },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingHorizontal: 4 },
  title: { flex: 1, fontSize: 17, fontWeight: '600', paddingHorizontal: 10 },
  tabs: { flex: 1, flexDirection: 'row', flexWrap: 'wrap' },
  row: { flexDirection: 'row' },
  scroll: { flexShrink: 1 },
  quote: { marginHorizontal: 14, marginTop: 8, paddingLeft: 10, borderLeftWidth: 3, borderLeftColor: '#d97706' },
  status: { paddingHorizontal: 14, paddingTop: 8, fontSize: 13 },
  said: { flexDirection: 'row', alignItems: 'flex-start', paddingLeft: 14, paddingRight: 4, paddingTop: 10 },
  words: { flex: 1, paddingLeft: 10 },
  empty: { padding: 16, fontSize: 15 },
  composer: { flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: 4, paddingVertical: 6 },
  input: { flex: 1, minHeight: 40, maxHeight: 110, marginHorizontal: 8, paddingHorizontal: 10, paddingVertical: 8, borderWidth: 1, borderRadius: 8, fontSize: 16 },
});
