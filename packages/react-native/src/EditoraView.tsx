import { useCallback, useState, useSyncExternalStore } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import type { EditorController } from './controller';
import { EDITOR_PAGE } from './editorPage.generated';
import { parseFromPage } from './protocol';

export interface EditoraViewProps {
  editor: EditorController;
  style?: StyleProp<ViewStyle>;
  /** Grow with the text instead of filling the space given by `style`. Read once, when the editor starts. */
  autoHeight?: boolean;
  minHeight?: number;
  /** With `autoHeight`: past this the text scrolls inside the editor, which keeps the caret in sight. */
  maxHeight?: number;
  accessibilityLabel?: string;
}

const SOURCE = { html: EDITOR_PAGE };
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
}: EditoraViewProps) {
  const [generation, setGeneration] = useState(0);
  const height = useSyncExternalStore(editor.subscribe, editor.getHeight, editor.getHeight);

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
    <View
      style={[autoHeight ? { height: Math.min(Math.max(height, minHeight), maxHeight) } : { flex: 1 }, style]}
      accessibilityLabel={accessibilityLabel}
    >
      <WebView
        key={generation}
        ref={attach}
        source={SOURCE}
        originWhitelist={ORIGINS}
        onShouldStartLoadWithRequest={onlyThePage}
        onMessage={(event: WebViewMessageEvent) => {
          const message = parseFromPage(event.nativeEvent.data);
          if (message) editor.receive(message);
        }}
        // The system can end the page's process to free memory. Start again from the last text it reported.
        onContentProcessDidTerminate={restart}
        onRenderProcessGone={restart}
        style={{ flex: 1, backgroundColor: 'transparent' }}
        javaScriptEnabled
        domStorageEnabled={false}
        setSupportMultipleWindows={false}
        hideKeyboardAccessoryView
        keyboardDisplayRequiresUserAction={false}
        automaticallyAdjustContentInsets={false}
        bounces={false}
        overScrollMode="never"
        nestedScrollEnabled
      />
    </View>
  );
}
