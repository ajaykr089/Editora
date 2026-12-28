import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { AccessibilityInfo, ActivityIndicator, BackHandler, FlatList, Pressable, ScrollView, Text, TextInput, View, useColorScheme, type StyleProp, type ViewStyle } from 'react-native';
import type { EditoraContentProps, PressedImage } from '@editora/react-native-viewer';
import { readContent, type Content } from './content';
import { LABELS, type PreviewLabels } from './labels';
import { Lines } from './Lines';
import type { LoadedFile } from './load';
import { Arrow, Cross, Lens, Out, Rows, Sheet } from './marks';
import { PdfPages, isSafeLink, openLink, type PdfViewHandle, type PdfViewProps } from './PdfView';
import { Picture } from './Picture';
import type { PdfDetails } from './protocol';
import type { BodyHandle } from './reading';
import { Rich } from './Rich';
import { MOST_COLUMNS, Table } from './Table';
import { createLook, type Look, type PreviewTheme } from './theme';
import { PreviewError, type DocumentKind, type DocumentSource } from './types';
import { useFile } from './useFile';

export interface DocumentPreviewHandle extends Omit<PdfViewHandle, 'goToOutline' | 'submitPassword'> {}
export interface OpenDetails {
  kind: DocumentKind;
  name?: string;
  /** In bytes. */
  size: number;
  /** Of a PDF file. */
  pages?: number;
  title?: string;
}
export interface UnsupportedInfo {
  error: PreviewError;
  name?: string;
  size?: number;
  retry: () => void;
  /** What the preview would draw. */
  children: ReactElement;
}
export interface DocumentPreviewProps extends Pick<PdfViewProps, 'password' | 'initialPage' | 'fit' | 'maxZoom' | 'darkPages' | 'cjk' | 'onPageChange' | 'onProgress'> {
  source: DocumentSource;
  /** The title. By default the name of the file. */
  title?: string;
  /** What the file is, when you know better than its bytes, name and type. */
  kind?: DocumentKind;
  /** The bar at the top. Default true. */
  header?: boolean;
  /** Shows a button to close it. */
  onClose?: () => void;
  /** Shows a button to share the file, or to open it in another app. */
  onShare?: (source: DocumentSource) => void;
  /** Buttons of your own at the end of the header. */
  actions?: ReactNode;
  /** In bytes. Default 100 MB. */
  maxSize?: number;
  /** Lets people select and copy text. Default true. */
  selectable?: boolean;
  /** Called instead of opening it. Only web, mail, phone and message links get here. */
  onLinkPress?: (url: string) => void;
  /** In Word, Markdown and HTML files. */
  onImagePress?: (image: PressedImage) => void;
  /** Return false for pictures that are not to be loaded, such as those on a server, which would tell it that the file was opened. */
  allowImage?: (src: string) => boolean;
  /** A component to draw pictures with in Word, Markdown and HTML files, such as the one from expo-image. */
  imageComponent?: EditoraContentProps['imageComponent'];
  /** Your own component for a file that cannot be shown. */
  renderError?: (info: UnsupportedInfo) => ReactNode;
  onOpen?: (details: OpenDetails) => void;
  onError?: (error: PreviewError) => void;
  /** `auto` follows the phone. Default `auto`. */
  colorScheme?: 'light' | 'dark' | 'auto';
  theme?: PreviewTheme;
  labels?: Partial<Omit<PreviewLabels, 'errors'>> & { errors?: Partial<PreviewLabels['errors']> };
  /** The parts of the screen that are not free, from `useSafeAreaInsets()`. */
  insets?: { top?: number; bottom?: number; left?: number; right?: number };
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

const NONE = {};
/** The text a field had when return was pressed, which can come before the last letter was drawn. */
interface Submitted {
  nativeEvent: { text: string };
}
const MOST_ENLARGED = 1.6;

/** Any document in one component: PDF, Word, Markdown, HTML, tables, code, text and pictures. */
export const DocumentPreview = forwardRef<DocumentPreviewHandle, DocumentPreviewProps>(function DocumentPreview(props, handle) {
  const { source, title, kind, header = true, maxSize = 100 * 1024 * 1024, colorScheme = 'auto', theme = NONE, labels: words = NONE as NonNullable<DocumentPreviewProps['labels']>, insets, style, testID } = props;
  const phone = useColorScheme();
  const isDark = (colorScheme === 'auto' ? phone : colorScheme) === 'dark';
  const themeKey = JSON.stringify(theme);
  const look = useMemo(() => createLook(isDark, JSON.parse(themeKey) as PreviewTheme), [isDark, themeKey]);
  const labels: PreviewLabels = { ...LABELS, ...words, errors: { ...LABELS.errors, ...words.errors } };
  const latest = useRef(props);
  latest.current = props;

  const tellError = useCallback((error: PreviewError) => latest.current.onError?.(error), []);
  const { file, error, progress, retry } = useFile(source, { maxSize, onProgress: props.onProgress, onError: tellError });
  const open = useRef<DocumentPreviewHandle | null>(null);
  // A search asked for while the file is still on its way.
  const asked = useRef<Parameters<DocumentPreviewHandle['search']> | null>(null);
  const setOpen = useCallback((shown: DocumentPreviewHandle | null) => {
    open.current = shown;
    if (!shown || !asked.current) return;
    const [text, options] = asked.current;
    asked.current = null;
    shown.search(text, options);
  }, []);
  useImperativeHandle(handle, () => ({
    goToPage: (page) => open.current?.goToPage(page),
    zoomTo: (zoom) => open.current?.zoomTo(zoom),
    zoomBy: (factor) => open.current?.zoomBy(factor),
    search: (text, options) => {
      if (open.current) open.current.search(text, options);
      else asked.current = [text, options];
    },
    nextMatch: () => open.current?.nextMatch(),
    previousMatch: () => open.current?.previousMatch(),
  }), []);
  const name = title ?? file?.name ?? (typeof source === 'object' ? source.name : undefined);
  const shared = { props, look, labels, name, header };

  return (
    <View testID={testID} style={[{ flex: 1, backgroundColor: look.colors.background, paddingTop: insets?.top, paddingLeft: insets?.left, paddingRight: insets?.right }, style]}>
      {file ? (
        <Opened key={`${file.id} ${kind}`} ref={setOpen} {...shared} file={file} retry={retry} tellError={tellError} />
      ) : (
        <>
          <Header {...shared} />
          {error ? <Failed {...shared} error={error} retry={retry} /> : <Loading look={look} labels={labels} progress={progress} />}
        </>
      )}
    </View>
  );
});

interface Shared {
  props: DocumentPreviewProps;
  look: Look;
  labels: PreviewLabels;
  name?: string;
  header: boolean;
}

const Sign = ({ label, onPress, look, isOn, disabled, children }: { label: string; onPress: () => void; look: Look; isOn?: boolean; disabled?: boolean; children: ReactNode }) => (
  <Pressable
    accessibilityRole="button"
    accessibilityLabel={label}
    accessibilityState={{ disabled: !!disabled, ...(isOn === undefined ? {} : { selected: isOn }) }}
    disabled={disabled}
    onPress={onPress}
    style={({ pressed }: { pressed: boolean }) => ({ width: 44, height: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.4 : 1, backgroundColor: pressed || isOn ? look.colors.surface : undefined })}
  >
    {children}
  </Pressable>
);
const Button = ({ label, onPress, look, isMain }: { label: string; onPress: () => void; look: Look; isMain?: boolean }) => (
  <Pressable
    accessibilityRole="button"
    onPress={onPress}
    style={({ pressed }: { pressed: boolean }) => ({ minHeight: 44, minWidth: 44, paddingHorizontal: 18, borderRadius: 10, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1, backgroundColor: isMain ? look.colors.primary : look.colors.surface })}
  >
    <Text maxFontSizeMultiplier={MOST_ENLARGED} style={{ color: isMain ? look.colors.onPrimary : look.colors.text, fontSize: look.fontSize, ...look.bold }}>{label}</Text>
  </Pressable>
);

function Header({ props: { onClose, onShare, source, actions }, look, labels, name, header, detail, children }: Shared & { detail?: string; children?: ReactNode }) {
  if (!header) return null;
  const { colors } = look;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 52, paddingHorizontal: 4, borderBottomWidth: 1, borderColor: colors.border }}>
      {onClose ? <Sign label={labels.close} look={look} onPress={onClose}><Cross color={colors.text} size={18} /></Sign> : null}
      <View style={{ flex: 1, paddingHorizontal: onClose ? 6 : 12, paddingVertical: 6 }}>
        <Text accessibilityRole="header" numberOfLines={1} ellipsizeMode="middle" maxFontSizeMultiplier={MOST_ENLARGED} style={{ color: colors.text, fontSize: look.fontSize, textAlign: 'left', ...look.bold }}>{name ?? ' '}</Text>
        {detail ? <Text numberOfLines={1} maxFontSizeMultiplier={MOST_ENLARGED} style={{ color: colors.mutedText, fontSize: look.fontSize * 0.8, textAlign: 'left', ...look.font }}>{detail}</Text> : null}
      </View>
      {children}
      {onShare ? <Sign label={labels.share} look={look} onPress={() => onShare(source)}><Out color={colors.text} /></Sign> : null}
      {actions}
    </View>
  );
}

function Loading({ look, labels, progress }: { look: Look; labels: PreviewLabels; progress: number | null }) {
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={labels.loading} accessibilityValue={progress === null ? undefined : { min: 0, max: 100, now: Math.round(progress * 100) }} style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
      {progress === null ? <ActivityIndicator color={look.colors.primaryText} /> : (
        <View style={{ width: 160, height: 4, borderRadius: 2, overflow: 'hidden', backgroundColor: look.colors.border }}>
          <View style={{ width: `${progress * 100}%`, height: 4, backgroundColor: look.colors.primary }} />
        </View>
      )}
    </View>
  );
}

function Failed({ props: { onShare, source, renderError, insets }, look, labels, name, error, size, retry }: Shared & { error: PreviewError; size?: number; retry: () => void }) {
  const { colors } = look;
  const about = [name, size === undefined ? undefined : labels.size(size)].filter(Boolean).join(' · ');
  const children = (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24, paddingBottom: 24 + (insets?.bottom ?? 0) }}>
      <Sheet color={colors.mutedText} />
      <Text accessibilityLiveRegion="polite" style={{ color: colors.text, fontSize: look.fontSize, textAlign: 'center', maxWidth: 420, ...look.bold }}>{labels.errors[error.code]}</Text>
      {about ? <Text style={{ color: colors.mutedText, fontSize: look.fontSize * 0.875, textAlign: 'center', ...look.font }}>{about}</Text> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 12, marginTop: 8 }}>
        {error.code === 'network' || error.code === 'http' ? <Button label={labels.retry} look={look} onPress={retry} isMain /> : null}
        {onShare ? <Button label={labels.share} look={look} onPress={() => onShare(source)} /> : null}
      </View>
    </ScrollView>
  );
  const own = renderError?.({ error, name, size, retry, children });
  return own === undefined ? children : <>{own}</>;
}

type Bar = 'none' | 'search' | 'page' | 'contents';
const NOTHING = { current: 0, total: 0, isDone: true };

const Opened = forwardRef<DocumentPreviewHandle, Shared & { file: LoadedFile & { id: number }; retry: () => void; tellError: (error: PreviewError) => void }>(function Opened({ file, retry, tellError, ...shared }, handle) {
  const { props, look, labels, name } = shared;
  const { colors } = look;
  const { insets, selectable = true, onPageChange, onLinkPress = openLink } = props;
  const latest = useRef(props);
  latest.current = props;
  const [content, setContent] = useState<Content | null>(null);
  const [error, setError] = useState<PreviewError | null>(null);
  const [details, setDetails] = useState<PdfDetails | null>(null);
  const [page, setPage] = useState(props.initialPage ?? 1);
  const [asks, setAsks] = useState<{ wasWrong: boolean; count: number } | null>(null);
  const [bar, setBar] = useState<Bar>('none');
  const [typed, setTyped] = useState('');
  const [search, setSearch] = useState({ text: '', matchCase: false, wholeWords: false });
  const [found, setFound] = useState(NOTHING);
  const pdf = useRef<PdfViewHandle>(null);
  const body = useRef<BodyHandle>(null);
  const isPdf = content?.kind === 'pdf';
  const bottom = insets?.bottom ?? 0;

  const fail = useCallback((failed: PreviewError) => {
    setError(failed);
    tellError(failed);
  }, [tellError]);
  useEffect(() => {
    let isOver = false;
    readContent(file, latest.current.kind, latest.current.allowImage && ((src) => latest.current.allowImage?.(src) ?? true)).then(
      (read) => {
        if (isOver) return;
        setContent(read);
        // A PDF file says itself when it is open.
        if (read.kind !== 'pdf') latest.current.onOpen?.({ kind: read.kind, name: file.name, size: file.size });
      },
      (cause: unknown) => !isOver && !file.isOver && fail(cause instanceof PreviewError ? cause : new PreviewError('The file could not be read.', 'damaged', { cause }))
    );
    return () => { isOver = true; };
  }, [file, fail]);

  // While people type the document is left alone for a moment.
  const timer = useRef<number>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const lookFor = useCallback((next: { text: string; matchCase: boolean; wholeWords: boolean }, wait = 0) => {
    clearTimeout(timer.current);
    setFound((now) => (next.text.trim() ? { ...now, isDone: false } : NOTHING));
    const start = () => {
      setSearch({ ...next, text: next.text.trim() });
      pdf.current?.search(next.text, next);
    };
    if (wait) timer.current = setTimeout(start, wait);
    else start();
  }, []);
  const close = useCallback(() => {
    setBar('none');
    setTyped('');
    lookFor({ text: '', matchCase: false, wholeWords: false });
  }, [lookFor]);
  const step = useCallback((by: 1 | -1) => {
    if (body.current) body.current.step(by);
    else if (by > 0) pdf.current?.nextMatch();
    else pdf.current?.previousMatch();
  }, []);
  const early = useRef<{ text: string; matchCase: boolean; wholeWords: boolean } | null>(null);
  const canSearch = !!content && content.kind !== 'image' && (!isPdf || !!details);
  useImperativeHandle(handle, () => ({
    goToPage: (to) => pdf.current?.goToPage(to),
    zoomTo: (zoom) => pdf.current?.zoomTo(zoom),
    zoomBy: (factor) => pdf.current?.zoomBy(factor),
    search: (text, { matchCase = false, wholeWords = false } = {}) => {
      early.current = null;
      if (!text.trim()) return close();
      if (!canSearch) {
        // As in `onOpen`, or before: once there is something to search in.
        early.current = { text, matchCase, wholeWords };
        return undefined;
      }
      setBar('search');
      setTyped(text);
      return lookFor({ text, matchCase, wholeWords });
    },
    nextMatch: () => step(1),
    previousMatch: () => step(-1),
  }), [canSearch, close, lookFor, step]);

  useEffect(() => {
    if (!canSearch || !early.current) return;
    setBar('search');
    setTyped(early.current.text);
    lookFor(early.current);
    early.current = null;
  }, [canSearch, lookFor]);
  // The back button of an Android phone closes what is open first.
  useEffect(() => {
    if (bar === 'none') return undefined;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      close();
      return true;
    });
    return () => back.remove();
  }, [bar, close]);
  const count = !search.text || !found.isDone ? '' : found.total ? labels.matches(found.current, found.total) : labels.noMatches;
  useEffect(() => {
    if (count) AccessibilityInfo.announceForAccessibility(count);
  }, [count]);

  const cut = content && 'isCut' in content && content.isCut ? labels.cut : content?.kind === 'table' && content.rows.some((row) => row.length > MOST_COLUMNS) ? labels.cutColumns(MOST_COLUMNS, Math.max(...content.rows.map((row) => row.length))) : undefined;
  const footer = cut ? <Text style={{ color: colors.mutedText, fontSize: look.fontSize * 0.875, textAlign: 'center', padding: 16, ...look.font }}>{cut}</Text> : null;
  const reading = { look, query: search.text, matchCase: search.matchCase, wholeWords: search.wholeWords, onFound: setFound, selectable, bottom, footer };
  const pressLink = useCallback((url: string) => { if (isSafeLink(url)) (latest.current.onLinkPress ?? openLink)(url); }, []);

  if (error) return (<><Header {...shared} /><Failed {...shared} error={error} size={file.size} retry={retry} /></>);
  const outline = details?.outline ?? [];
  const isCovered = bar === 'contents' || !!asks;
  return (
    <>
      <Header {...shared} detail={details && details.pages > 1 ? labels.page(page, details.pages) : labels.size(file.size)}>
        {outline.length ? <Sign label={labels.contents} look={look} isOn={bar === 'contents'} onPress={() => (bar === 'contents' ? close() : setBar('contents'))}><Rows color={colors.text} /></Sign> : null}
        {canSearch ? <Sign label={labels.search} look={look} isOn={bar === 'search'} onPress={() => (bar === 'search' ? close() : setBar('search'))}><Lens color={colors.text} /></Sign> : null}
      </Header>
      {bar === 'search' ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2, paddingHorizontal: 8, paddingVertical: 6, borderBottomWidth: 1, borderColor: colors.border }}>
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', borderRadius: 10, backgroundColor: colors.surface }}>
            <TextInput
              keyboardAppearance={look.dark ? 'dark' : 'light'}
              autoFocus={!typed}
              value={typed}
              onChangeText={(text: string) => { setTyped(text); lookFor({ ...search, text }, 250); }}
              onSubmitEditing={({ nativeEvent: { text } }: Submitted) => (text.trim() === search.text && found.isDone ? step(1) : lookFor({ ...search, text }))}
              submitBehavior="submit"
              returnKeyType="search"
              autoCapitalize="none"
              autoCorrect={false}
              accessibilityLabel={labels.searchHint}
              placeholder={labels.searchHint}
              placeholderTextColor={colors.placeholder}
              selectionColor={colors.primary}
              maxFontSizeMultiplier={MOST_ENLARGED}
              style={{ flex: 1, minHeight: 44, paddingVertical: 6, paddingHorizontal: 12, color: colors.text, fontSize: look.fontSize, ...look.font }}
            />
            {count ? <Text maxFontSizeMultiplier={1.3} style={{ paddingEnd: 10, color: found.total ? colors.mutedText : colors.dangerText, fontSize: look.fontSize * 0.8, ...look.font }}>{count}</Text> : null}
          </View>
          <Sign label={labels.matchCase} look={look} isOn={search.matchCase} onPress={() => lookFor({ ...search, text: typed, matchCase: !search.matchCase })}>
            <Text allowFontScaling={false} style={{ color: search.matchCase ? colors.primaryText : colors.text, fontSize: 16, ...look.bold }}>Aa</Text>
          </Sign>
          <Sign label={labels.previous} look={look} disabled={!found.total} onPress={() => step(-1)}><Arrow color={colors.text} /></Sign>
          <Sign label={labels.next} look={look} disabled={!found.total} onPress={() => step(1)}><Arrow color={colors.text} isDown /></Sign>
        </View>
      ) : null}
      {bar === 'page' && details ? <PageBar look={look} labels={labels} pages={details.pages} onGo={(to) => { pdf.current?.goToPage(to); setBar('none'); }} /> : null}
      <View style={{ flex: 1 }}>
        {!content ? <Loading look={look} labels={labels} progress={null} /> : null}
        {/* What is behind something else is not there for a screen reader either. */}
        <View style={{ flex: content ? 1 : undefined }} accessibilityElementsHidden={isCovered} importantForAccessibility={isCovered ? 'no-hide-descendants' : 'auto'}>
        {isPdf ? (
          <PdfPages
            ref={pdf}
            file={file}
            password={props.password}
            initialPage={props.initialPage}
            fit={props.fit}
            maxZoom={props.maxZoom}
            darkPages={props.darkPages}
            cjk={props.cjk}
            backgroundColor={colors.behind}
            insets={{ bottom }}
            onOpen={(opened) => {
              setAsks(null);
              // Again after the phone ended the page: it is the same document.
              if (!details) latest.current.onOpen?.({ kind: 'pdf', name: file.name, size: file.size, pages: opened.pages, title: opened.title });
              setDetails(opened);
            }}
            onPageChange={(to) => { setPage(to); onPageChange?.(to); }}
            onMatches={setFound}
            onPasswordNeeded={(wasWrong) => setAsks((now) => ({ wasWrong, count: (now?.count ?? 0) + 1 }))}
            onLinkPress={onLinkPress}
            onError={fail}
          />
        ) : null}
        {content?.kind === 'image' ? <Picture uri={content.uri} natural={content.size} name={name} background={colors.behind} maxZoom={props.maxZoom ?? 5} onError={() => fail(new PreviewError('The picture could not be shown.', 'damaged'))} /> : null}
        {content && 'blocks' in content ? <Rich ref={body} {...reading} blocks={content.blocks} contentTheme={look.content} labels={labels.content} onLinkPress={pressLink} onImagePress={props.onImagePress} imageComponent={props.imageComponent} /> : null}
        {content && 'text' in content ? <Lines ref={body} {...reading} text={content.text} language={content.language} isCode={content.kind === 'code'} /> : null}
        {content && 'rows' in content ? <Table ref={body} {...reading} rows={content.rows} /> : null}

        </View>
        {details && details.pages > 1 && !isCovered ? (
          <View pointerEvents="box-none" style={{ position: 'absolute', bottom: 12 + bottom, left: 0, right: 0, alignItems: 'center' }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={labels.page(page, details.pages)}
              accessibilityHint={labels.goToPage}
              onPress={() => setBar((now) => (now === 'page' ? 'none' : 'page'))}
              hitSlop={8}
              style={{ paddingHorizontal: 14, paddingVertical: 7, borderRadius: 18, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background }}
            >
              <Text maxFontSizeMultiplier={MOST_ENLARGED} style={{ color: colors.text, fontSize: look.fontSize * 0.875, fontVariant: ['tabular-nums'], ...look.bold }}>{`${page} / ${details.pages}`}</Text>
            </Pressable>
          </View>
        ) : null}
        {bar === 'contents' ? (
          <FlatList
            data={outline}
            keyExtractor={(_: unknown, index: number) => String(index)}
            style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: colors.background }}
            contentContainerStyle={{ paddingVertical: 8, paddingBottom: 24 + bottom }}
            renderItem={({ item, index }: { item: PdfDetails['outline'][number]; index: number }) => (
              <Pressable
                accessibilityRole="button"
                onPress={() => { pdf.current?.goToOutline(index); setBar('none'); }}
                style={({ pressed }: { pressed: boolean }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44, paddingVertical: 8, paddingEnd: 16, paddingStart: 16 + Math.min(item.level, 5) * 18, backgroundColor: pressed ? colors.surface : undefined })}
              >
                <Text style={{ flex: 1, color: colors.text, fontSize: look.fontSize, ...(item.level ? look.font : look.bold) }}>{item.title}</Text>
                {item.page ? <Text style={{ color: colors.mutedText, fontSize: look.fontSize * 0.875, ...look.font }}>{item.page}</Text> : null}
              </Pressable>
            )}
          />
        ) : null}
        {asks ? <Password key={asks.count} look={look} labels={labels} wasWrong={asks.wasWrong} onGive={(value) => pdf.current?.submitPassword(value)} /> : null}
      </View>
    </>
  );
});

function PageBar({ look, labels, pages, onGo }: { look: Look; labels: PreviewLabels; pages: number; onGo: (page: number) => void }) {
  const { colors } = look;
  const [value, setValue] = useState('');
  const isPage = (text: string) => /^\d+$/.test(text) && Number(text) >= 1 && Number(text) <= pages;
  const go = (text: string) => isPage(text) && onGo(Number(text));
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 8, paddingVertical: 6, borderBottomWidth: 1, borderColor: colors.border }}>
      <TextInput
        keyboardAppearance={look.dark ? 'dark' : 'light'}
        autoFocus
        value={value}
        onChangeText={(text: string) => setValue(text.replace(/\D/g, ''))}
        onSubmitEditing={({ nativeEvent: { text } }: Submitted) => go(text)}
        keyboardType="number-pad"
        returnKeyType="go"
        accessibilityLabel={labels.goToPage}
        placeholder={`${labels.goToPage} (1–${pages})`}
        placeholderTextColor={colors.placeholder}
        selectionColor={colors.primary}
        maxFontSizeMultiplier={MOST_ENLARGED}
        style={{ flex: 1, minHeight: 44, paddingVertical: 6, paddingHorizontal: 12, borderRadius: 10, backgroundColor: colors.surface, color: colors.text, fontSize: look.fontSize, ...look.font }}
      />
      <View style={{ opacity: isPage(value) ? 1 : 0.4 }}><Button label={labels.go} look={look} onPress={() => go(value)} isMain /></View>
    </View>
  );
}

function Password({ look, labels, wasWrong, onGive }: { look: Look; labels: PreviewLabels; wasWrong: boolean; onGive: (value: string) => void }) {
  const { colors } = look;
  const [value, setValue] = useState('');
  const [isGiven, setGiven] = useState(false);
  const give = (text: string) => {
    if (!text || isGiven) return;
    setGiven(true);
    onGive(text);
  };
  return (
    <ScrollView keyboardShouldPersistTaps="handled" style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: colors.background }} contentContainerStyle={{ alignItems: 'center', gap: 12, padding: 24, paddingTop: 48 }}>
      <Text accessibilityRole="header" style={{ color: colors.text, fontSize: look.fontSize, textAlign: 'center', ...look.bold }}>{labels.password}</Text>
      <TextInput
        keyboardAppearance={look.dark ? 'dark' : 'light'}
        autoFocus
        secureTextEntry
        value={value}
        onChangeText={setValue}
        onSubmitEditing={({ nativeEvent: { text } }: Submitted) => give(text)}
        returnKeyType="done"
        autoCapitalize="none"
        autoCorrect={false}
        // It is the password of this file, and none to keep for the app.
        autoComplete="off"
        textContentType="oneTimeCode"
        accessibilityLabel={labels.password}
        selectionColor={colors.primary}
        style={{ alignSelf: 'stretch', maxWidth: 420, minHeight: 48, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: wasWrong ? colors.dangerText : colors.mutedText, color: colors.text, fontSize: look.fontSize, ...look.font }}
      />
      {wasWrong ? <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ color: colors.dangerText, fontSize: look.fontSize * 0.875, textAlign: 'center', ...look.font }}>{labels.wrongPassword}</Text> : null}
      {isGiven ? <ActivityIndicator color={colors.primaryText} style={{ height: 44 }} /> : <Button label={labels.open} look={look} onPress={() => give(value)} isMain />}
    </ScrollView>
  );
}
