import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Linking, View, useColorScheme, type StyleProp, type ViewStyle } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import type { LoadedFile } from './load';
import type { Fit, PdfDetails } from './protocol';
import { PdfSession } from './session';
import { PreviewError, type DocumentSource } from './types';
import { useFile } from './useFile';

export interface PdfViewHandle {
  goToPage: (page: number) => void;
  /** Goes to an item of the table of contents, by its place in `outline`. */
  goToOutline: (index: number) => void;
  /** 1 is as wide as the view. */
  zoomTo: (zoom: number | Fit) => void;
  /** 1.25 is a quarter larger than now. */
  zoomBy: (factor: number) => void;
  /** Marks everything that is found and goes to the first one. An empty text ends the search. */
  search: (text: string, options?: { matchCase?: boolean; wholeWords?: boolean }) => void;
  nextMatch: () => void;
  previousMatch: () => void;
  submitPassword: (password: string) => void;
}
export interface PdfViewProps {
  source: DocumentSource;
  password?: string;
  /** From 1. */
  initialPage?: number;
  /** `width`: a page is as wide as the view. `page`: a whole page is in view. Default `width`. */
  fit?: Fit;
  /** Default 5 times as large as a page that is as wide as the view. */
  maxZoom?: number;
  /** Behind the pages. */
  backgroundColor?: string;
  /** Light text on dark pages. Default false: pages look as they were made. */
  darkPages?: boolean;
  /** Room at the top and the bottom, for bars that lie over the document. */
  insets?: { top?: number; bottom?: number };
  /** The tables for Chinese, Japanese and Korean files without their own: `CMAPS` from `@editora/react-native-document-preview/cjk`. */
  cjk?: Record<string, string>;
  /** In bytes. Default 100 MB. */
  maxSize?: number;
  onProgress?: (part: number | null) => void;
  onOpen?: (details: PdfDetails) => void;
  onPageChange?: (page: number) => void;
  onZoomChange?: (zoom: number) => void;
  onMatches?: (found: { current: number; total: number; isDone: boolean }) => void;
  /** The file has a password: ask for it, and call `submitPassword`. Without this it is an error with the code `protected`. */
  onPasswordNeeded?: (wasWrong: boolean) => void;
  /** Called instead of opening it. Only web, mail and phone links get here. */
  onLinkPress?: (url: string) => void;
  onTap?: () => void;
  onError?: (error: PreviewError) => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

// Loaded with the first PDF file: these are large, and an app that imports this package would wait for them each time it starts.
let source: { html: string } | undefined;
// eslint-disable-next-line @typescript-eslint/no-var-requires
const page = () => (source ??= { html: (require('./pdfPage.generated') as typeof import('./pdfPage.generated')).PDF_PAGE });
// eslint-disable-next-line @typescript-eslint/no-var-requires
const pdfFile = (name: string): string | undefined => (require('./pdfFiles.generated') as typeof import('./pdfFiles.generated')).PDF_FILES[name];
const ORIGINS = ['about:*', 'data:*'];
const onlyThePage = ({ url }: { url: string }) => /^(about:|data:|blob:)/i.test(url);
export const isSafeLink = (url: string) => /^(https?|mailto|tel|sms):/i.test(url);
export const openLink = (url: string) => {
  Linking.openURL(url).catch(() => undefined); // No app for it on this phone.
};

type PagesProps = Omit<PdfViewProps, 'source' | 'maxSize' | 'onProgress'> & { file: LoadedFile };
/** The pages of a file that is on the phone. */
export const PdfPages = forwardRef<PdfViewHandle, PagesProps>(function PdfPages(props, handle) {
  const { file, fit = 'width', maxZoom = 5, darkPages = false, insets, initialPage = 1, password, style, testID } = props;
  const isDark = useColorScheme() === 'dark';
  const background = props.backgroundColor ?? (isDark ? '#0b1120' : '#e4e4e7');
  const { top = 0, bottom = 0 } = insets ?? {};
  const look = useMemo(() => ({ background, isDark: darkPages, maxZoom, insets: { top, bottom } }), [background, darkPages, maxZoom, top, bottom]);
  const latest = useRef(props);
  latest.current = props;
  const view = useRef<WebView>(null);
  const [generation, setGeneration] = useState(0);
  const [isOpen, setOpen] = useState(false);

  // What it was opened with counts once: a new page or password later is for the methods.
  const session = useRef<PdfSession>(null as unknown as PdfSession);
  if (!session.current) {
    session.current = new PdfSession(file, look, fit, initialPage, password, (message) => view.current?.postMessage(message), {
      onOpen: (details) => { setOpen(true); latest.current.onOpen?.(details); },
      onPage: (page) => latest.current.onPageChange?.(page),
      onZoom: (zoom) => latest.current.onZoomChange?.(zoom),
      onMatches: (found) => latest.current.onMatches?.(found),
      onPassword: (wasWrong) => {
        setOpen(true);
        if (latest.current.onPasswordNeeded) latest.current.onPasswordNeeded(wasWrong);
        else latest.current.onError?.(new PreviewError(wasWrong ? 'The password of this file is another one.' : 'This file has a password.', 'protected'));
      },
      onLink: (url) => { if (isSafeLink(url)) (latest.current.onLinkPress ?? openLink)(url); },
      onTap: () => latest.current.onTap?.(),
      onError: (error) => latest.current.onError?.(error),
      resource: (name) => {
        const found = pdfFile(name) ?? latest.current.cjk?.[name];
        if (!found && name.endsWith('.bcmap') && typeof __DEV__ !== 'undefined' && __DEV__) console.warn('This PDF file needs the East Asian tables to show all of its text: pass CMAPS from "@editora/react-native-document-preview/cjk" as `cjk`.');
        return found;
      },
    });
  }
  const now = session.current;
  const closing = useRef(false);
  useEffect(() => {
    closing.current = false;
    // Strict mode takes an effect back and runs it again at once.
    return () => {
      closing.current = true;
      void Promise.resolve().then(() => closing.current && now.close());
    };
  }, [now]);
  useEffect(() => now.setLook(look), [now, look]);
  useImperativeHandle(handle, () => ({
    goToPage: (page) => now.go(page),
    goToOutline: (index) => now.openOutline(index),
    zoomTo: (to) => now.zoom({ to }),
    zoomBy: (by) => now.zoom({ by }),
    search: (text, options) => now.find(text, options),
    nextMatch: () => now.step(1),
    previousMatch: () => now.step(-1),
    submitPassword: (value) => { setOpen(false); now.givePassword(value); },
  }), [now]);
  const restart = useCallback(() => {
    setOpen(false);
    if (now.restarted()) setGeneration((current) => current + 1);
  }, [now]);

  return (
    <View testID={testID} style={[{ flex: 1, backgroundColor: background }, style]}>
      <WebView
        key={generation}
        ref={view}
        source={page()}
        originWhitelist={ORIGINS}
        onShouldStartLoadWithRequest={onlyThePage}
        onMessage={(event: WebViewMessageEvent) => now.receive(event.nativeEvent.data)}
        // The system can end the page's process to free memory. It goes on at the same page.
        onContentProcessDidTerminate={restart}
        onRenderProcessGone={restart}
        style={{ flex: 1, backgroundColor: 'transparent' }}
        javaScriptEnabled
        domStorageEnabled={false}
        incognito
        allowFileAccess={false}
        setSupportMultipleWindows={false}
        automaticallyAdjustContentInsets={false}
        contentInsetAdjustmentBehavior="never"
        // The document scrolls inside the page.
        scrollEnabled={false}
        bounces={false}
        overScrollMode="never"
        nestedScrollEnabled
        textZoom={100}
      />
      {isOpen ? null : <Waiting />}
    </View>
  );
});
export const Waiting = () => (
  <View pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, alignItems: 'center', justifyContent: 'center' }}>
    <ActivityIndicator />
  </View>
);

/** The pages of a PDF file, with nothing around them. */
export const PdfView = forwardRef<PdfViewHandle, PdfViewProps>(function PdfView({ source, maxSize = 100 * 1024 * 1024, onProgress, ...props }, handle) {
  const { file } = useFile(source, { maxSize, onProgress, onError: props.onError });
  if (!file) return <View testID={props.testID} style={[{ flex: 1 }, props.style]}><Waiting /></View>;
  return <PdfPages key={file.id} ref={handle} {...props} file={file} />;
});
