import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { Platform, useWindowDimensions, View, type StyleProp, type ViewStyle } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import type { EditorController } from './controller';
import { useEditorState } from './useEditora';
import { parseFromPage } from './protocol';

export interface EditoraViewProps {
  editor: EditorController;
  style?: StyleProp<ViewStyle>;
  /** Grow with the text instead of filling the space given by `style`. Read once, when the editor starts. */
  autoHeight?: boolean;
  minHeight?: number;
  /** With `autoHeight`: past this the text scrolls inside the editor, which keeps the caret in sight. */
  maxHeight?: number;
  /** What a screen reader calls the editor. */
  accessibilityLabel?: string;
  testID?: string;
}

/** Enough to crop a picture or watch a video in, where the text alone needs less. */
const COVER_HEIGHT = 320;
// Loaded with the first editor: it is large, and an app would wait for it each time it starts.
let source: { html: string } | undefined;
// eslint-disable-next-line @typescript-eslint/no-var-requires
const page = () => (source ??= { html: (require('./editorPage.generated') as typeof import('./editorPage.generated')).EDITOR_PAGE });
// Every address goes to onShouldStartLoadWithRequest below. One missing from this list would open in the browser instead.
const ORIGINS = ['*'];
const onlyThePage = (request: { url: string }) => /^(about:blank|data:text\/html)/.test(request.url);

export function EditoraView({
  editor,
  style,
  autoHeight = false,
  minHeight = 120,
  maxHeight = 400,
  accessibilityLabel = 'Rich text editor',
  testID,
}: EditoraViewProps) {
  const [generation, setGeneration] = useState(0);
  const height = useSyncExternalStore(editor.subscribe, editor.getHeight, editor.getHeight);

  const { crop, playing } = useEditorState(editor);
  const covered = !!crop || playing;

  // Android's WebView follows the text size set on the phone by itself.
  const { fontScale: systemScale } = useWindowDimensions();
  const fontScale = Platform.OS === 'ios' ? systemScale : 1;
  useEffect(() => editor.configure({ label: accessibilityLabel, fontScale }), [editor, accessibilityLabel, fontScale]);

  const attach = useCallback(
    (page: WebView | null) => {
      editor.setAutoHeight(autoHeight);
      editor.attach(page);
    },
    [editor, autoHeight],
  );
  const restart = useCallback(() => {
    editor.stop();
    setGeneration((current) => current + 1);
  }, [editor]);

  return (
    <View testID={testID} style={[autoHeight ? { height: Math.max(Math.min(Math.max(height, minHeight), maxHeight), covered ? COVER_HEIGHT : 0) } : { flex: 1 }, style]}>
      <WebView
        key={generation}
        ref={attach}
        source={page()}
        originWhitelist={ORIGINS}
        onShouldStartLoadWithRequest={onlyThePage}
        onMessage={(event: WebViewMessageEvent) => {
          const message = parseFromPage(event.nativeEvent.data);
          if (message) editor.receive(message);
        }}
        onError={(event: { nativeEvent: { description: string } }) => editor.receive({ type: 'error', message: event.nativeEvent.description })}
        // The system can end the page's process to free memory. Start again from the last text it reported.
        onContentProcessDidTerminate={restart}
        onRenderProcessGone={restart}
        style={{ flex: 1, backgroundColor: 'transparent' }}
        javaScriptEnabled
        domStorageEnabled={false}
        setSupportMultipleWindows={false}
        // An iPhone would play every video on the whole screen.
        allowsInlineMediaPlayback
        hideKeyboardAccessoryView
        keyboardDisplayRequiresUserAction={false}
        // The button that plays a video is outside the page.
        mediaPlaybackRequiresUserAction={false}
        automaticallyAdjustContentInsets={false}
        bounces={false}
        overScrollMode="never"
        nestedScrollEnabled
      />
    </View>
  );
}
