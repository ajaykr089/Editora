import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from 'react';
import { useColorScheme } from 'react-native';
import type { CollaborationOptions, CollaborationState } from './collaboration';
import { colorStyles, type EditorColors } from './colors';
import type { CommentOptions, CommentThread } from './comments';
import { EditorController, type EditorCallbacks } from './controller';
import type { AudioOptions, FileOptions, ImageOptions, VideoOptions } from './images';
import type { MentionOptions } from './mentions';
import type { EditorState, TrackChangesOptions } from './protocol';
import type { BarColors } from './ui';

export interface EditoraOptions extends EditorCallbacks {
  /** The document to start with. Later changes are ignored: use `editor.setHTML()`. */
  initialHTML?: string;
  editable?: boolean;
  placeholder?: string;
  /** `auto` follows the phone. Defaults to `light`. The bars follow it too. */
  theme?: 'light' | 'dark' | 'auto';
  /** Colors for the document, such as those of your app. Give those of the theme in use. */
  colors?: Partial<EditorColors>;
  /** Colors for every bar of this editor. The `colors` of one bar win over them. */
  barColors?: Partial<BarColors>;
  /** CSS for the document, for example `.editora-content { font-family: Georgia; }`. */
  contentCSS?: string;
  /** Photos: how the user picks them and where they are stored. The toolbar then has a button for them. */
  images?: ImageOptions;
  /** Videos, picked by the user or from YouTube and Vimeo: `{}` for only the latter. The toolbar then has a button for them. */
  videos?: VideoOptions;
  /** Recordings, made with the recorder of your app or picked. The toolbar then has a button for them. */
  audio?: AudioOptions;
  /** Other files, shown as links with a name. The toolbar then has a button for them. */
  files?: FileOptions;
  /** People, or anything else, to name with `@`. The toolbar then has a button for it, and shows who can be chosen. */
  mentions?: MentionOptions;
  /** Comments on the text. The toolbar then has a button for them, and shows them. */
  comments?: CommentOptions;
  /** Writing in the same document with others, here and in the web editor. `initialHTML` is what a new one begins with. */
  collaboration?: CollaborationOptions;
  /** Turns the track changes feature on. Read once, when the editor starts. */
  trackChanges?: TrackChangesOptions;
}

/** Creates an editor for `<EditoraView>` and the bars that go with it. */
export function useEditora(options: EditoraOptions = {}): EditorController {
  const { editable = true, placeholder = '', onChange, onReady, onLinkPress, onError } = options;
  const system = useColorScheme() === 'dark' ? 'dark' : 'light';
  const theme = options.theme === 'auto' ? system : options.theme ?? 'light';
  const css = colorStyles(options.colors) + (options.contentCSS ?? '');
  const [editor] = useState(() => {
    const made = new EditorController({ html: options.initialHTML ?? '', editable, placeholder, theme, css, shared: !!options.collaboration, trackChanges: options.trackChanges });
    made.setBarColors(options.barColors); // Now, or the bars would be drawn in other colors first.
    return made;
  });
  useEffect(() => {
    editor.callbacks = { onChange, onReady, onLinkPress, onError };
  }, [editor, onChange, onReady, onLinkPress, onError]);
  // Written in the render, these are a new object each time.
  const bars = JSON.stringify(options.barColors ?? null);
  useLayoutEffect(() => editor.setBarColors(JSON.parse(bars) ?? undefined), [editor, bars]);
  useEffect(() => editor.setImages(options.images));
  useEffect(() => editor.setMedia(options.videos, options.files, options.audio));
  useEffect(() => editor.setMentions(options.mentions));
  useEffect(() => editor.setComments(options.comments));
  useEffect(() => editor.setCollaboration(options.collaboration));
  useEffect(() => editor.configure({ editable, placeholder, theme, css }), [editor, editable, placeholder, theme, css]);
  return editor;
}

/** What the caret is in, for a toolbar of your own. */
export function useEditorState(editor: EditorController): EditorState {
  return useSyncExternalStore(editor.subscribe, editor.getState, editor.getState);
}

/** The comments to show: in the order of the text, then the notes about the whole document. */
export function useComments(editor: EditorController): CommentThread[] {
  const { getVisible } = editor.comments;
  return useSyncExternalStore(editor.subscribe, getVisible, getVisible);
}

/** Whether there is a connection, and who else has the document open. */
export function useCollaboration(editor: EditorController): CollaborationState {
  const { getState } = editor.collaboration;
  return useSyncExternalStore(editor.subscribe, getState, getState);
}

/** The theme in use, `auto` being worked out. */
export function useEditorTheme(editor: EditorController): 'light' | 'dark' {
  return useSyncExternalStore(editor.subscribe, editor.getTheme, editor.getTheme);
}
