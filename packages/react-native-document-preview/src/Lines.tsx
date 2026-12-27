import { forwardRef, memo, useCallback, useMemo, useRef } from 'react';
import { Text, View } from 'react-native';
import { DARK_CODE, LIGHT_CODE, highlight, type Token } from '@editora/react-native-markdown';
import { resolveMono, sideOf } from './mono';
import { finder, type Range } from './find';
import { LongList, useActive, useGoing, type BodyHandle, type BodyProps, type LongListHandle } from './reading';
import type { Look } from './theme';

export interface LinesProps extends BodyProps {
  text: string;
  language?: string;
  /** Code has numbers in front of its lines and letters of one width. */
  isCode: boolean;
  footer: React.ReactElement | null;
}
/** A line this long is a file without lines. A phone cannot lay it out in one piece. */
const LONGEST_LINE = 1200;
/** Behind this the colors are left out: they cost more than they tell. */
const LONGEST_COLORED = 200000;
interface Line {
  /** Missing in the second part of a line that was too long. */
  number?: number;
  tokens: Token[];
  text: string;
}

export function linesOf(text: string, language: string | undefined): Line[] {
  const lines: Line[] = [];
  const add = (tokens: Token[], number: number) => {
    let part: Token[] = [];
    let length = 0;
    let isFirst = true;
    const end = () => {
      lines.push({ tokens: part, text: part.map((token) => token.text).join(''), ...(isFirst ? { number } : {}) });
      part = [];
      length = 0;
      isFirst = false;
    };
    for (const token of tokens) {
      let rest = token.text;
      while (length + rest.length > LONGEST_LINE) {
        let cut = LONGEST_LINE - length;
        // Not through a letter of two halves, and between words when there are any.
        const space = rest.lastIndexOf(' ', cut);
        if (space > cut - 200 && space > 0) cut = space + 1;
        else if (/[\ud800-\udbff]/.test(rest[cut - 1] ?? '')) cut -= 1;
        if (cut > 0) part.push({ ...token, text: rest.slice(0, cut) });
        rest = rest.slice(Math.max(0, cut));
        end();
      }
      if (rest) part.push({ ...token, text: rest });
      length += rest.length;
    }
    if (part.length || isFirst) end();
  };
  const { tokens } = language && text.length <= LONGEST_COLORED ? highlight(text, language) : { tokens: [{ text }] as Token[] };
  let now: Token[] = [];
  let number = 1;
  for (const token of tokens) {
    const parts = token.text.split('\n');
    parts.forEach((part, index) => {
      if (index) {
        add(now, number);
        number += 1;
        now = [];
      }
      if (part) now.push({ ...token, text: part });
    });
  }
  // The end of the last line is not another line.
  if (now.length || number === 1) add(now, number);
  return lines;
}

/** Pieces of a line that look the same, from its colors and from what was found in it. */
export function piecesOf(tokens: Token[], found: Range[], active: number): Array<Token & { mark?: 'found' | 'active' }> {
  if (!found.length) return tokens;
  const pieces: Array<Token & { mark?: 'found' | 'active' }> = [];
  let start = 0;
  for (const token of tokens) {
    const end = start + token.text.length;
    let at = start;
    found.forEach(({ from, to }, index) => {
      if (to <= at || from >= end) return;
      if (from > at) pieces.push({ ...token, text: token.text.slice(at - start, from - start) });
      pieces.push({ ...token, text: token.text.slice(Math.max(at, from) - start, Math.min(to, end) - start), mark: index === active ? 'active' : 'found' });
      at = Math.min(to, end);
    });
    if (at < end) pieces.push({ ...token, text: token.text.slice(at - start) });
    start = end;
  }
  return pieces;
}

const NONE: Range[] = [];
const LineView = memo(function LineView({ line, found, active, look, isCode, gutter, selectable }: { line: Line; found: Range[]; active: number; look: Look; isCode: boolean; gutter: number; selectable: boolean }) {
  const { colors } = look;
  const size = isCode ? look.fontSize * 0.875 : look.fontSize;
  const palette = look.dark ? DARK_CODE : LIGHT_CODE;
  return (
    <View style={{ flexDirection: 'row', direction: isCode ? 'ltr' : undefined, paddingEnd: 16, paddingStart: isCode ? 8 : 16 }}>
      {isCode ? (
        <Text accessible={false} importantForAccessibility="no" style={{ width: gutter, paddingEnd: 12, textAlign: 'right', color: colors.mutedText, fontFamily: resolveMono, fontSize: size, lineHeight: Math.round(size * 1.5) }}>
          {line.number ?? ''}
        </Text>
      ) : null}
      <Text selectable={selectable} style={{ flex: 1, color: colors.text, fontSize: size, lineHeight: Math.round(size * 1.5), ...(isCode ? { fontFamily: resolveMono, writingDirection: 'ltr', textAlign: 'left' } : { textAlign: sideOf(line.text), ...look.font }) }}>
        {line.text
          ? piecesOf(line.tokens, found, active).map((piece, index) =>
              piece.kind || piece.mark ? (
                <Text key={index} style={piece.mark ? { backgroundColor: piece.mark === 'active' ? colors.foundActive : colors.found, color: piece.mark === 'active' ? colors.onFoundActive : colors.onFound } : { color: palette[piece.kind!] }}>
                  {piece.text}
                </Text>
              ) : (
                piece.text
              )
            )
          : ' '}
      </Text>
    </View>
  );
});

/** Text and code, line by line. */
export const Lines = forwardRef<BodyHandle, LinesProps>(function Lines({ text, language, isCode, look, query, matchCase, wholeWords, onFound, selectable, bottom, footer }, handle) {
  const lines = useMemo(() => linesOf(text, isCode ? language : undefined), [text, language, isCode]);
  const [active, setActive] = useActive(`${matchCase} ${wholeWords} ${query}`);
  const { at, ranges, firsts, hasQuery } = useMemo(() => {
    const find = finder(query, { matchCase, wholeWords });
    const where: number[] = [];
    const inLine = new Map<number, Range[]>();
    const first = new Map<number, number>();
    if (find) lines.forEach((line, index) => {
      const found = find(line.text);
      if (!found.length) return;
      inLine.set(index, found);
      first.set(index, where.length);
      found.forEach(() => where.push(index));
    });
    return { at: where, ranges: inLine, firsts: first, hasQuery: !!find };
  }, [lines, query, matchCase, wholeWords]);
  const list = useRef<LongListHandle>(null);
  useGoing({ handle, at, active, setActive, hasQuery, onFound, go: (index) => list.current?.scrollTo(index) });
  const gutter = String(lines[lines.length - 1]?.number ?? lines.length).length * look.fontSize * 0.6 + 16;
  const renderItem = useCallback((item: Line, index: number) => {
    const found = ranges.get(index);
    return <LineView line={item} found={found ?? NONE} active={found && at[active] === index ? active - firsts.get(index)! : -1} look={look} isCode={isCode} gutter={gutter} selectable={selectable} />;
  }, [ranges, firsts, at, active, look, isCode, gutter, selectable]);
  return (
    <LongList ref={list} items={lines} renderItem={renderItem} bottom={bottom} footer={footer} style={{ paddingTop: 12, backgroundColor: look.colors.background }} />
  );
});
