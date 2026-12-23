import { useEffect, useState, useSyncExternalStore } from 'react';
import { EditorController, type EditorCallbacks } from './controller';
import type { EditorState, TrackChangesOptions } from './protocol';

export interface EditoraOptions extends EditorCallbacks {
  /** The document to start with. Later changes are ignored: use `editor.setHTML()`. */
  initialHTML?: string;
  editable?: boolean;
  placeholder?: string;
  theme?: 'light' | 'dark';
  /** Turns the track changes feature on. Read once, when the editor starts. */
  trackChanges?: TrackChangesOptions;
}

/** Creates an editor for `<EditoraView>` and the bars that go with it. */
export function useEditora(options: EditoraOptions = {}): EditorController {
  const { editable = true, onChange, onReady, onLinkPress, onError } = options;
  const [editor] = useState(
    () =>
      new EditorController({
        html: options.initialHTML ?? '',
        editable,
        placeholder: options.placeholder ?? '',
        theme: options.theme ?? 'light',
        autoHeight: false,
        trackChanges: options.trackChanges,
      }),
  );
  useEffect(() => {
    editor.callbacks = { onChange, onReady, onLinkPress, onError };
  }, [editor, onChange, onReady, onLinkPress, onError]);
  useEffect(() => editor.setEditable(editable), [editor, editable]);
  return editor;
}

/** What the caret is in, for a toolbar of your own. */
export function useEditorState(editor: EditorController): EditorState {
  return useSyncExternalStore(editor.subscribe, editor.getState, editor.getState);
}
