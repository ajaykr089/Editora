import { useMemo, useRef, type ComponentType, type ReactElement } from 'react';
import { FlatList, Image, Linking, View, useColorScheme, useWindowDimensions, type FlatListProps, type ImageURISource, type StyleProp, type ViewStyle } from 'react-native';
import { BlockList, BlockView, gapBetween } from './Blocks';
import type { Block, Mention } from './model';
import { parseContent, type ParseOptions } from './parse';
import { LABELS, SharedProvider, type ContentLabels, type ContentRenderers, type PressedComment, type PressedImage, type Shared } from './shared';
import { resolveTheme, type ContentTheme } from './theme';

export interface EditoraContentProps extends ParseOptions {
  /** The HTML the editor saved. */
  html?: string | null;
  /** Blocks from `parseContent`, when the app has read the HTML already. Used instead of `html`. */
  blocks?: Block[];
  /** `auto` follows the phone. Default `auto`. */
  colorScheme?: 'light' | 'dark' | 'auto';
  theme?: ContentTheme;
  /** Called instead of opening the link. Only web, mail, phone and message links get here. */
  onLinkPress?: (url: string) => void;
  onMentionPress?: (mention: Mention) => void;
  /** Text with a comment is highlighted only when this is given. */
  onCommentPress?: (comment: PressedComment) => void;
  onImagePress?: (image: PressedImage) => void;
  /** Lets people select and copy text. Default false. */
  selectable?: boolean;
  /** The most the phone's text size setting may enlarge the text. No limit by default. */
  maxFontSizeMultiplier?: number;
  renderers?: ContentRenderers;
  /** A component to draw pictures with, such as the one from expo-image. Default React Native's `Image`. */
  imageComponent?: ComponentType<any>;
  /** The source of a picture, for example to add a token for your own server. */
  imageSource?: (src: string) => ImageURISource;
  /** The words the viewer says itself, in the reader's language. */
  labels?: Partial<ContentLabels>;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

const NONE = {};
const plainSource = (src: string): ImageURISource => ({ uri: src });
const openLink = (url: string) => {
  Linking.openURL(url).catch(() => undefined); // No app for it on this phone.
};

/** Everything the blocks need, unchanged while nothing that shows has changed: handlers may be new on every render. */
function useContent(props: EditoraContentProps): { blocks: Block[]; shared: Shared; textSize: number } {
  const { html, blocks: given, baseUrl, changes, colorScheme = 'auto', theme = NONE, labels = NONE, renderers = NONE } = props;
  const phone = useColorScheme();
  // Used as a key: React Native does not measure text again when the phone's text size changes, and would cut it off.
  const textSize = useWindowDimensions().fontScale;
  const dark = (colorScheme === 'auto' ? phone : colorScheme) === 'dark';
  const latest = useRef(props);
  latest.current = props;

  const blocks = useMemo(() => given ?? parseContent(html, { baseUrl, changes }), [given, html, baseUrl, changes]);
  const themeKey = JSON.stringify(theme);
  const labelsKey = JSON.stringify(labels);
  const { media, code, formula, image, gallery, table } = renderers as ContentRenderers;
  const { selectable = false, maxFontSizeMultiplier, imageComponent = Image } = props;
  const mentions = !!props.onMentionPress;
  const comments = !!props.onCommentPress;
  const images = !!props.onImagePress;

  const shared = useMemo<Shared>(
    () => ({
      theme: resolveTheme(JSON.parse(themeKey) as ContentTheme, dark),
      labels: { ...LABELS, ...(JSON.parse(labelsKey) as Partial<ContentLabels>) },
      renderers: { media, code, formula, image, gallery, table },
      selectable,
      maxFontSizeMultiplier,
      ImageComponent: imageComponent,
      imageSource: (src) => (latest.current.imageSource ?? plainSource)(src),
      openLink: (url) => (latest.current.onLinkPress ?? openLink)(url),
      pressMention: mentions ? (mention) => latest.current.onMentionPress?.(mention) : undefined,
      pressComment: comments ? (comment) => latest.current.onCommentPress?.(comment) : undefined,
      pressImage: images ? (pressed) => latest.current.onImagePress?.(pressed) : undefined,
    }),
    [themeKey, labelsKey, dark, media, code, formula, image, gallery, table, selectable, maxFontSizeMultiplier, imageComponent, mentions, comments, images]
  );
  return { blocks, shared, textSize };
}

/** What the Editora editor saved, as native text and views. */
export function EditoraContent(props: EditoraContentProps): ReactElement {
  const { blocks, shared, textSize } = useContent(props);
  // The same element while nothing changed, so that React leaves the document alone.
  const body = useMemo(() => <BlockList blocks={blocks} />, [blocks]);
  return (
    <View style={props.style} testID={props.testID}>
      <SharedProvider key={textSize} value={shared}>
        {body}
      </SharedProvider>
    </View>
  );
}

export interface EditoraContentListProps extends EditoraContentProps {
  /** Props for the `FlatList`, such as `ListHeaderComponent` and `contentContainerStyle`. */
  listProps?: Omit<Partial<FlatListProps<Block>>, 'data' | 'renderItem' | 'keyExtractor'>;
}

/** The same content as a list that scrolls by itself and draws only what is near the screen, for long documents. */
export function EditoraContentList(props: EditoraContentListProps): ReactElement {
  const { blocks, shared, textSize } = useContent(props);
  const { theme } = shared;
  const renderItem = useMemo(
    () =>
      ({ item, index }: { item: Block; index: number }) => (
        <View style={{ marginTop: gapBetween(blocks[index - 1], item, theme) }}>
          <BlockView block={item} />
        </View>
      ),
    [blocks, theme]
  );
  return (
    <SharedProvider key={textSize} value={shared}>
      <FlatList<Block> {...props.listProps} style={props.style} testID={props.testID} data={blocks} renderItem={renderItem} keyExtractor={(_: Block, index: number) => String(index)} />
    </SharedProvider>
  );
}
