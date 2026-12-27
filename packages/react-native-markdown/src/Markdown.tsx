import { useCallback, useMemo, useRef, type ReactElement } from 'react';
import { EditoraContent, EditoraContentList, type Block, type CodeBlock, type EditoraContentListProps, type EditoraContentProps, type RenderInfo } from '@editora/react-native-viewer';
import { CodeView, DARK_CODE, LIGHT_CODE, type CodeColors, type MarkdownLabels } from './Code';
import { MarkdownReader, type MarkdownOptions } from './parser';

type Drawing = Omit<EditoraContentProps, 'html' | 'blocks' | 'changes' | 'baseUrl' | 'labels' | 'onMentionPress' | 'onCommentPress'>;

export interface MarkdownProps extends Drawing, MarkdownOptions {
  /** The whole text so far. */
  text?: string | null;
  /** Blocks from `parseMarkdown`, when the app has read the text already or changed something in it. Used instead of `text`. */
  blocks?: Block[];
  /** More text is coming: half-written marks are finished or left out until the rest is there. Default false. */
  streaming?: boolean;
  /** Shown at the end of the text while `streaming`: `true` for a block, or characters of your own. */
  cursor?: boolean | string;
  /** Puts a copy button on code. React Native has no clipboard of its own: call the one your app uses. */
  onCopyCode?: (code: string, language?: string) => void;
  /** Colors code. Default true. */
  highlightCode?: boolean;
  codeColors?: Partial<CodeColors>;
  labels?: Partial<MarkdownLabels>;
}

/** The blocks with a cursor behind the last word. Finished blocks stay the same objects. */
function withCursor(blocks: Block[], cursor: string): Block[] {
  const last = blocks[blocks.length - 1];
  const put = (block: Block): Block | undefined => {
    if (block.type === 'text') return { ...block, runs: [...block.runs, { type: 'text', text: cursor, marks: {} }] };
    if (block.type === 'quote') return { ...block, blocks: withCursor(block.blocks, cursor) };
    if (block.type === 'list' && block.items.length) {
      const items = block.items.slice();
      items.push({ ...items[items.length - 1], blocks: withCursor(items.pop()!.blocks, cursor) });
      return { ...block, items };
    }
    return undefined;
  };
  const changed = last && put(last);
  if (changed) return [...blocks.slice(0, -1), changed];
  // Code and tables show by themselves that they grow.
  return last ? blocks : [{ type: 'text', level: 0, dir: 'ltr', runs: [{ type: 'text', text: cursor, marks: {} }] }];
}

function useMarkdown(props: MarkdownProps): EditoraContentProps {
  const { text, blocks: given, streaming = false, cursor, onCopyCode, highlightCode = true, codeColors, math, breaks, baseUrl, allowImage, renderers, labels, ...rest } = props;
  const latest = useRef(props);
  latest.current = props;

  const filtered = !!allowImage;
  const reader = useMemo(
    () => new MarkdownReader({ math, breaks, baseUrl, allowImage: filtered ? (src) => latest.current.allowImage?.(src) ?? true : undefined }),
    [math, breaks, baseUrl, filtered]
  );
  const mark = streaming && cursor ? (cursor === true ? '▍' : cursor) : '';
  const blocks = useMemo(() => {
    const read = given ?? reader.read(text, streaming);
    return mark ? withCursor(read, mark) : read;
  }, [given, reader, text, streaming, mark]);

  const copies = !!onCopyCode;
  const own = renderers?.code;
  const colorsKey = JSON.stringify(codeColors ?? {});
  const colors = useMemo(() => {
    const given = JSON.parse(colorsKey) as Partial<CodeColors>;
    return { light: { ...LIGHT_CODE, ...given }, dark: { ...DARK_CODE, ...given } };
  }, [colorsKey]);
  const { copy = 'Copy', copied = 'Copied' } = labels ?? {};
  const { selectable = false, maxFontSizeMultiplier } = props;
  const code = useCallback(
    (block: CodeBlock, info: RenderInfo) => {
      const children = (
        <CodeView
          block={block}
          theme={info.theme}
          colors={info.theme.dark ? colors.dark : colors.light}
          labels={{ copy, copied }}
          selectable={selectable}
          colored={highlightCode}
          maxFontSizeMultiplier={maxFontSizeMultiplier}
          onCopy={copies ? (value, language) => latest.current.onCopyCode?.(value, language) : undefined}
        />
      );
      const drawn = own?.(block, { theme: info.theme, children });
      return drawn === undefined ? children : drawn;
    },
    [own, colors, copy, copied, selectable, maxFontSizeMultiplier, highlightCode, copies]
  );
  return { ...rest, labels, blocks, renderers: { ...renderers, code } };
}

/** Markdown as native text and views, also while it is being written. */
export function Markdown(props: MarkdownProps): ReactElement {
  return <EditoraContent {...useMarkdown(props)} />;
}

export interface MarkdownListProps extends MarkdownProps, Pick<EditoraContentListProps, 'listProps'> {}

/** The same as a list that scrolls by itself and draws only what is near the screen, for a long document. */
export function MarkdownList({ listProps, ...props }: MarkdownListProps): ReactElement {
  return <EditoraContentList {...useMarkdown(props)} listProps={listProps} />;
}
