import { memo, useEffect, useRef, useState, type ReactElement } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import type { CodeBlock, ContentLabels, ResolvedTheme } from '@editora/react-native-viewer';
import { highlight, type OpenToken, type Token, type TokenKind } from './highlight';

/** The colors of code. */
export type CodeColors = Record<TokenKind, string>;

export interface MarkdownLabels extends ContentLabels {
  /** The button on code. */
  copy: string;
  /** The button for a moment after it was pressed. */
  copied: string;
}

export const LIGHT_CODE: CodeColors = {
  comment: '#5f6b7a',
  string: '#0a6b3d',
  number: '#a03b00',
  keyword: '#a3167d',
  function: '#5a3fc0',
  type: '#0b5e8a',
  property: '#1a56b0',
  tag: '#a3167d',
  inserted: '#0a6b3d',
  deleted: '#b42318',
};
export const DARK_CODE: CodeColors = {
  comment: '#97a3b4',
  string: '#7ee2a8',
  number: '#ffb27a',
  keyword: '#ff9bdc',
  function: '#c3b1ff',
  type: '#7fd0f7',
  property: '#9cc3ff',
  tag: '#ff9bdc',
  inserted: '#7ee2a8',
  deleted: '#ff9d94',
};

/** Longer code is drawn in pieces of this many lines, so that code being written does not draw itself again from the top. */
const PIECE = 30;
/** Behind this the colors are left out: they cost more than they tell. */
const LONGEST = 40000;

interface Piece {
  text: string;
  language?: string;
  /** What is open where it starts, and where it ends. */
  state?: OpenToken;
  end?: OpenToken;
}

/** The pieces of the code. Those before it grew are taken over from `before`, so that only its end is read again. */
export function piecesOf(text: string, language: string | undefined, before: Piece[] = []): Piece[] {
  const lines = text.split('\n');
  const known = text.length > LONGEST ? undefined : language;
  const out: Piece[] = [];
  let state: OpenToken | undefined;
  for (let from = 0; from < lines.length; from += PIECE) {
    const part = lines.slice(from, from + PIECE).join('\n');
    const last = from + PIECE >= lines.length;
    const old = before[out.length];
    const same = !last && out.length < before.length - 1 && old.text === part && old.language === known && old.state?.end === state?.end && old.state?.kind === state?.kind;
    const piece: Piece = same ? old : { text: part, language: known, state };
    if (!same && known && !last) piece.end = highlight(`${part}\n`, known, state).state;
    out.push(piece);
    state = piece.end;
  }
  return out;
}

interface CodeTextProps {
  text: string;
  language?: string;
  end?: string;
  kind?: TokenKind;
  colors: CodeColors;
  theme: ResolvedTheme;
  selectable: boolean;
  maxFontSizeMultiplier?: number;
}

const CodeText = memo(function CodeText({ text, language, end, kind, colors, theme, selectable, maxFontSizeMultiplier }: CodeTextProps) {
  const { tokens } = highlight(text, language, end && kind ? { end, kind } : undefined);
  const size = theme.fontSize * 0.875;
  return (
    <Text
      selectable={selectable}
      maxFontSizeMultiplier={maxFontSizeMultiplier}
      style={{ color: theme.colors.codeText, fontFamily: theme.monoFontFamily, fontSize: size, lineHeight: Math.round(size * 1.5), textAlign: 'left', writingDirection: 'ltr' }}
    >
      {tokens.map((token: Token, index: number) => (token.kind ? <Text key={index} style={{ color: colors[token.kind] }}>{token.text}</Text> : token.text))}
    </Text>
  );
});

export interface CodeViewProps {
  block: CodeBlock;
  theme: ResolvedTheme;
  colors: CodeColors;
  labels: Pick<MarkdownLabels, 'copy' | 'copied'>;
  selectable: boolean;
  colored: boolean;
  maxFontSizeMultiplier?: number;
  onCopy?: (code: string, language?: string) => void;
}

export function CodeView({ block, theme, colors, labels, selectable, colored, maxFontSizeMultiplier, onCopy }: CodeViewProps): ReactElement {
  const { language } = block;
  const before = useRef<Piece[]>([]);
  const pieces = piecesOf(block.text, colored ? language : undefined, before.current);
  before.current = pieces;
  return (
    <View style={{ direction: 'ltr', borderRadius: Math.max(theme.radius, 8), backgroundColor: theme.colors.codeBackground, overflow: 'hidden' }}>
      {language || onCopy ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: onCopy ? 44 : 32, paddingStart: 12, borderBottomWidth: 1, borderColor: theme.colors.border }}>
          <Text numberOfLines={1} maxFontSizeMultiplier={1.6} style={{ flexShrink: 1, color: theme.colors.mutedText, fontSize: theme.fontSize * 0.8125, fontFamily: theme.monoFontFamily }}>
            {language ?? ''}
          </Text>
          {onCopy ? <CopyButton labels={labels} theme={theme} onPress={() => onCopy(block.text, language)} /> : null}
        </View>
      ) : null}
      <ScrollView horizontal nestedScrollEnabled contentContainerStyle={{ padding: 12 }}>
        <View>
          {pieces.map((piece, index) => (
            <CodeText
              key={index}
              text={piece.text}
              language={piece.language}
              end={piece.state?.end}
              kind={piece.state?.kind}
              colors={colors}
              theme={theme}
              selectable={selectable}
              maxFontSizeMultiplier={maxFontSizeMultiplier}
            />
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

function CopyButton({ labels, theme, onPress }: { labels: CodeViewProps['labels']; theme: ResolvedTheme; onPress: () => void }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const press = () => {
    onPress();
    setCopied(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 2000);
  };
  return (
    <Pressable accessibilityRole="button" accessibilityLiveRegion="polite" onPress={press} style={{ minHeight: 44, minWidth: 44, justifyContent: 'center', paddingHorizontal: 12 }}>
      <Text maxFontSizeMultiplier={1.6} style={{ color: theme.colors.link, fontSize: theme.fontSize * 0.8125, fontWeight: '600' }}>
        {copied ? labels.copied : labels.copy}
      </Text>
    </Pressable>
  );
}
