import { memo, type ReactElement, type ReactNode } from 'react';
import { ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { over, parseColor, type Rgba } from './css';
import { GalleryView, ImageView, MediaCard } from './Media';
import type { Block, CodeBlock, ListBlock, Run, TableCell, TextBlock } from './model';
import { RichText, changeColors, textAlign, type TextLook } from './RichText';
import { useShared, type Shared } from './shared';
import { TableView } from './Table';
import type { ResolvedTheme } from './theme';

// The editor's own sizes and spaces, as multiples of the text size.
const HEADING_SIZE = [1, 2, 1.5, 1.17, 1, 0.875, 0.8125];
const HEADING_SPACE = [1, 0.67, 0.75, 0.83, 1.33, 1.5, 1.7];

/** What the blocks inside something take from it. */
interface Inherited {
  color?: string;
  strike?: boolean;
  on?: Rgba;
  /** In a list or a table cell paragraphs stand closer together. */
  tight?: boolean;
}

function spaceOf(block: Block, theme: ResolvedTheme, inherited: Inherited): number {
  if (inherited.tight) return block.type === 'list' ? theme.fontSize * 0.25 : theme.fontSize * 0.5 * theme.paragraphSpacing;
  if (block.type === 'text' && block.level) return HEADING_SIZE[block.level] * HEADING_SPACE[block.level] * theme.fontSize;
  return theme.fontSize * theme.paragraphSpacing;
}

/** Two spaces that meet are one, the larger, as in a browser. */
export function gapBetween(before: Block | undefined, after: Block, theme: ResolvedTheme, inherited: Inherited = {}): number {
  return before ? Math.max(spaceOf(before, theme, inherited), spaceOf(after, theme, inherited)) : 0;
}

export function BlockList({ blocks, inherited = {} }: { blocks: Block[]; inherited?: Inherited }) {
  const { theme } = useShared();
  return (
    <>
      {blocks.map((block, index) => (
        <View key={index} style={{ marginTop: gapBetween(blocks[index - 1], block, theme, inherited) }}>
          <BlockView block={block} inherited={inherited} />
        </View>
      ))}
    </>
  );
}

/** One block, with its indent and the bar of a suggestion. */
export const BlockView = memo(function BlockView({ block, inherited = {} }: { block: Block; inherited?: Inherited }) {
  const shared = useShared();
  const { theme } = shared;
  const removed = block.change === 'delete' && !inherited.strike;
  const own = <Content block={block} inherited={removed ? { ...inherited, strike: true } : inherited} shared={shared} />;
  const caption = 'caption' in block && block.caption ? <Caption runs={block.caption} align={block.type === 'image' ? block.align : 'center'} dir={block.dir} /> : null;
  const { indent, change } = block;
  if (!indent && !change && !caption) return own;
  return (
    <View
      style={{
        direction: block.dir,
        ...(indent ? { paddingStart: Math.min((indent * theme.fontSize) / 16, 160) } : {}),
        ...(change ? { borderStartWidth: 3, borderColor: changeColors(change, theme).bar, paddingStart: 8 + (indent ?? 0) } : {}),
      }}
    >
      {own}
      {caption}
    </View>
  );
});

function Caption({ runs, align, dir }: { runs: Run[]; align: 'left' | 'center' | 'right'; dir: Block['dir'] }) {
  const { theme } = useShared();
  return (
    <View style={{ marginTop: 6 }}>
      <RichText runs={runs} dir={dir} align={align} lineHeight={1.4} look={{ size: theme.fontSize * 0.875, bold: false, color: theme.colors.mutedText }} />
    </View>
  );
}

function Content({ block, inherited, shared }: { block: Block; inherited: Inherited; shared: Shared }): ReactElement | null {
  const { theme, renderers } = shared;
  const { colors } = theme;
  const custom = (own: ReactNode, children: ReactElement): ReactElement => (own === undefined ? children : <>{own}</>);

  switch (block.type) {
    case 'text':
      return <Paragraph block={block} inherited={inherited} />;
    case 'list':
      return <List block={block} inherited={inherited} />;
    case 'quote':
      return (
        <View style={{ direction: block.dir, borderStartWidth: 4, borderColor: colors.border, paddingStart: theme.fontSize }}>
          <BlockList blocks={block.blocks} inherited={{ ...inherited, color: colors.mutedText }} />
        </View>
      );
    case 'code': {
      const children = <Code block={block} />;
      return custom(renderers.code?.(block, { theme, children }), children);
    }
    case 'formula': {
      const children = (
        <View style={{ borderWidth: 1, borderColor: colors.border, borderRadius: theme.radius, backgroundColor: colors.codeBackground, padding: 12 }}>
          <Text selectable={shared.selectable} style={{ color: colors.codeText, fontFamily: theme.monoFontFamily, fontSize: theme.fontSize * 0.9, textAlign: 'center' }}>
            {block.formula}
          </Text>
        </View>
      );
      return custom(renderers.formula?.({ formula: block.formula, format: block.format, inline: false }, { theme, children }), children);
    }
    case 'image': {
      const children = <ImageView block={block} />;
      return custom(renderers.image?.(block, { theme, children }), children);
    }
    case 'gallery': {
      const children = <GalleryView block={block} />;
      return custom(renderers.gallery?.(block, { theme, children }), children);
    }
    case 'media': {
      const children = <MediaCard block={block} />;
      return custom(renderers.media?.(block, { theme, children }), children);
    }
    case 'table': {
      const renderCell = (cell: TableCell) => {
        const behind = cell.background ?? (cell.header ? parseColor(colors.tableHeaderBackground) : undefined);
        return <BlockList blocks={cell.blocks} inherited={{ tight: true, on: behind && over(behind, theme.background) }} />;
      };
      const children = <TableView block={block} renderCell={renderCell} />;
      return custom(renderers.table?.(block, { theme, children }), children);
    }
    case 'rule':
      return <View style={{ height: 1, backgroundColor: colors.border }} />;
    default:
      return null;
  }
}

function useScale(): number {
  const { maxFontSizeMultiplier } = useShared();
  return Math.min(useWindowDimensions().fontScale || 1, maxFontSizeMultiplier || Infinity);
}

function Paragraph({ block, inherited }: { block: TextBlock; inherited: Inherited }) {
  const { theme } = useShared();
  const scale = useScale();
  const heading = block.level > 0;
  const look: TextLook = {
    size: HEADING_SIZE[block.level] * theme.fontSize,
    bold: heading,
    heading,
    color: inherited.color ?? theme.colors.text,
    strike: inherited.strike,
    on: inherited.on,
  };
  if (!block.runs.length) return <View style={{ height: Math.round(look.size * (block.lineHeight ?? theme.lineHeight) * scale) }} />;
  return <RichText runs={block.runs} look={look} dir={block.dir} align={block.align} lineHeight={block.lineHeight} />;
}

function Code({ block }: { block: CodeBlock }) {
  const { theme, selectable, maxFontSizeMultiplier } = useShared();
  const { colors } = theme;
  const size = theme.fontSize * 0.875;
  // Long lines scroll sideways: broken ones change what code means.
  return (
    <View style={{ direction: 'ltr', borderRadius: theme.radius, backgroundColor: colors.codeBackground, overflow: 'hidden' }}>
      <ScrollView horizontal nestedScrollEnabled contentContainerStyle={{ padding: 12 }}>
        <Text
          selectable={selectable}
          maxFontSizeMultiplier={maxFontSizeMultiplier}
          style={{ color: colors.codeText, fontFamily: theme.monoFontFamily, fontSize: size, lineHeight: Math.round(size * 1.5), textAlign: 'left', writingDirection: 'ltr' }}
        >
          {block.text}
        </Text>
      </ScrollView>
    </View>
  );
}

function Checkbox({ checked, size, top }: { checked: boolean; size: number; top: number }) {
  const { theme, labels } = useShared();
  const { colors } = theme;
  return (
    <View
      accessible
      accessibilityLabel={checked ? labels.checked : labels.unchecked}
      style={{
        direction: 'ltr', // In text from the right, React Native would mirror the checkmark's borders.
        width: size,
        height: size,
        marginTop: top,
        borderWidth: 2,
        borderRadius: 4,
        borderColor: checked ? colors.checkbox : colors.mutedText,
        backgroundColor: checked ? colors.checkbox : 'transparent',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {checked ? (
        <View
          style={{
            width: size * 0.3,
            height: size * 0.56,
            marginTop: -size * 0.12,
            borderRightWidth: 2,
            borderBottomWidth: 2,
            borderColor: colors.checkmark,
            transform: [{ rotate: '45deg' }],
          }}
        />
      ) : null}
    </View>
  );
}

function List({ block, inherited }: { block: ListBlock; inherited: Inherited }) {
  const { theme, maxFontSizeMultiplier } = useShared();
  const { colors, fontSize } = theme;
  const scale = useScale();
  const isChecklist = block.items.some((item) => item.checked !== undefined);
  const longest = block.ordered ? block.items.reduce((most, item) => Math.max(most, item.marker.length), 0) : 1;
  // Room for the longest marker, so that "100." does not push its text out of line.
  const room = (isChecklist ? fontSize * 1.9 : Math.max(fontSize * 1.5, (longest + 1) * fontSize * 0.62)) * scale;
  // Against the text: the side a line ends on.
  const markerAlign = textAlign(block.dir === 'rtl' ? 'left' : 'right', block.dir);

  return (
    <View style={{ direction: block.dir }}>
      {block.items.map((item, index) => {
        const first = item.blocks[0];
        const line = Math.round((first?.type === 'text' && first.level ? HEADING_SIZE[first.level] * fontSize * 1.3 : fontSize * ((first?.type === 'text' && first.lineHeight) || theme.lineHeight)));
        const size = Math.round(fontSize * 1.15 * scale);
        const around: Inherited = item.change === 'delete' ? { ...inherited, strike: true } : inherited;
        const look: Inherited = { ...around, tight: true, ...(item.checked ? { strike: true, color: colors.mutedText } : {}) };
        return (
          <View
            key={index}
            style={{
              flexDirection: 'row',
              marginTop: index ? fontSize * (isChecklist ? 0.5 : 0.25) : 0,
              ...(item.change ? { borderStartWidth: 3, borderColor: changeColors(item.change, theme).bar, paddingStart: 5 } : {}),
            }}
          >
            <View style={{ width: room }}>
              {item.checked !== undefined ? (
                <Checkbox checked={item.checked} size={size} top={Math.max(0, Math.round((line * scale - size) / 2))} />
              ) : item.marker ? (
                <Text
                  // A number is part of what is read; a bullet is not.
                  aria-hidden={!block.ordered}
                  numberOfLines={1}
                  maxFontSizeMultiplier={maxFontSizeMultiplier}
                  style={{ color: inherited.color ?? colors.text, fontSize, lineHeight: line, textAlign: markerAlign, writingDirection: block.dir, paddingEnd: fontSize * 0.5 }}
                >
                  {item.marker}
                </Text>
              ) : null}
            </View>
            <View style={{ flex: 1 }}>
              <ItemBlocks item={item.blocks} look={look} inherited={around} />
            </View>
          </View>
        );
      })}
    </View>
  );
}

/** A finished item is struck through; a list under it has states of its own. */
function ItemBlocks({ item, look, inherited }: { item: Block[]; look: Inherited; inherited: Inherited }) {
  const { theme } = useShared();
  return (
    <>
      {item.map((block, index) => (
        <View key={index} style={{ marginTop: gapBetween(item[index - 1], block, theme, look) }}>
          <BlockView block={block} inherited={block.type === 'text' ? look : { ...inherited, tight: true }} />
        </View>
      ))}
    </>
  );
}
