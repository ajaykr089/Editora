import { forwardRef, useMemo } from 'react';
import { View } from 'react-native';
import { MarkdownList } from '@editora/react-native-markdown';
import type { Block, CodeBlock, ContentLabels, ContentRenderers, ContentTheme, EditoraContentProps, PressedImage, RenderInfo } from '@editora/react-native-viewer';
import { parse } from './color';
import { findInBlocks, finder, withActive, type Color } from './find';
import { useActive, useGoing, useScrollTo, type BodyHandle, type BodyProps } from './reading';

export interface RichProps extends BodyProps {
  blocks: Block[];
  onLinkPress: (url: string) => void;
  onImagePress?: (image: PressedImage) => void;
  imageComponent?: EditoraContentProps['imageComponent'];
  contentTheme: ContentTheme;
  labels?: Partial<ContentLabels>;
  footer: React.ReactElement | null;
}
const NONE: number[] = [];

/** Word, Markdown and HTML files, as native text. */
export const Rich = forwardRef<BodyHandle, RichProps>(function Rich({ blocks, look, query, matchCase, wholeWords, onFound, selectable, bottom, contentTheme, labels, footer, onLinkPress, onImagePress, imageComponent }, handle) {
  const [active, setActive] = useActive(`${matchCase} ${wholeWords} ${query}`);
  const find = useMemo(() => finder(query, { matchCase, wholeWords }), [query, matchCase, wholeWords]);
  const { found, foundActive } = look.colors;
  const colors = useMemo(() => ({ found: [...parse(found), 1] as Color, active: [...parse(foundActive), 1] as Color }), [found, foundActive]);
  const marked = useMemo(() => (find ? findInBlocks(blocks, find, -1, colors) : null), [blocks, find, colors]);
  const shown = useMemo(() => (find && marked ? withActive(blocks, marked, find, active, colors) : blocks), [blocks, marked, find, active, colors]);
  const at = marked?.at ?? NONE;
  const { list, scrollTo, scrollProps } = useScrollTo(60);
  useGoing({ handle, at, active, setActive, hasQuery: !!find, onFound, go: scrollTo });
  const code = marked?.code;
  const renderers = useMemo<ContentRenderers>(() => ({
    code: (block: CodeBlock, info: RenderInfo) => (code?.has(block) ? <View style={{ borderWidth: 2, borderRadius: 10, borderColor: foundActive }}>{info.children}</View> : info.children),
  }), [code, foundActive]);
  return (
    <MarkdownList
      blocks={shown}
      theme={contentTheme}
      colorScheme={look.dark ? 'dark' : 'light'}
      renderers={renderers}
      labels={labels}
      selectable={selectable}
      onLinkPress={onLinkPress}
      onImagePress={onImagePress}
      imageComponent={imageComponent}
      style={{ flex: 1, backgroundColor: look.colors.background }}
      listProps={{ ref: list, ...scrollProps, maxToRenderPerBatch: 30, ListFooterComponent: footer, contentContainerStyle: { padding: 16, paddingBottom: 24 + bottom } }}
    />
  );
});
