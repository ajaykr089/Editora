import type { ReactNode } from 'react';
import { Platform, Text } from 'react-native';
import { contrast, over, parseColor, readableOn, toCss, type Rgba } from './css';
import type { Align, Change, Direction, Marks, Run, Target } from './model';
import { useShared, type Shared } from './shared';
import type { FontFamily, ResolvedTheme } from './theme';

type Style = Record<string, unknown>;

/** What a paragraph gives its runs. */
export interface TextLook {
  /** In pixels, before the reader's own text size. */
  size: number;
  bold: boolean;
  color: string;
  strike?: boolean;
  heading?: boolean;
  /** What the text stands on, when that is not the page: a table cell's color. */
  on?: Rgba;
}

function fontStyle(family: FontFamily | undefined, bold: boolean, italic: boolean): Style {
  const weight: Style = { fontWeight: bold ? '700' : '400', fontStyle: italic ? 'italic' : 'normal' };
  if (!family) return weight;
  if (typeof family === 'string') return { ...weight, fontFamily: family };
  const own = bold && italic ? family.boldItalic : bold ? family.bold : italic ? family.italic : family.regular;
  // A family made for the style has it already; asked for again, Android would draw it bolder or more slanted.
  if (own) return { fontFamily: own, fontWeight: 'normal', fontStyle: 'normal' };
  return { ...weight, fontFamily: family.regular };
}

// Text cannot be raised inside a line on every platform, so the characters made for it are used where they exist.
const SUPERSCRIPT = '⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ⁿⁱ';
const SUBSCRIPT = '₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎ₙᵢ';
const PLAIN_SCRIPT = '0123456789+-=()ni';
export function toScript(text: string, script: 'sup' | 'sub'): string | undefined {
  const table = script === 'sup' ? SUPERSCRIPT : SUBSCRIPT;
  let result = '';
  for (const char of text.replace(/\u2212/g, '-')) {
    const index = PLAIN_SCRIPT.indexOf(char);
    if (index === -1) return undefined;
    result += table[index];
  }
  return result;
}

export function changeColors(change: Change, theme: ResolvedTheme): { background: string; bar: string } {
  const { colors } = theme;
  if (change === 'insert') return { background: colors.insertBackground, bar: colors.insertBar };
  if (change === 'delete') return { background: colors.deleteBackground, bar: colors.deleteBar };
  return { background: colors.changeBackground, bar: colors.changeBar };
}

export function runStyle(marks: Marks, target: Target | undefined, look: TextLook, shared: Shared, scripted = false): Style {
  const { theme } = shared;
  const { colors } = theme;
  const isCode = marks.code || marks.font === 'mono';
  const family = isCode ? theme.monoFontFamily : marks.font === 'serif' ? theme.serifFontFamily : look.heading ? theme.headingFontFamily : theme.fontFamily;
  const style = fontStyle(family, marks.bold ?? look.bold, !!marks.italic);

  let size = marks.size !== undefined ? (marks.size * theme.fontSize) / 16 : look.size;
  if (marks.script && !scripted) size *= 0.75;
  else if (marks.code) size *= 0.9;
  if (size !== look.size) style.fontSize = size;

  let color: Rgba | undefined = marks.color;
  let behind: Rgba | undefined = marks.background;
  let own = look.color;
  if (marks.code && !behind) {
    behind = parseColor(colors.codeBackground);
    own = colors.codeText;
  }
  if (target?.mention) {
    behind = parseColor(colors.mentionBackground);
    own = colors.mentionText;
    color = undefined;
    style.fontWeight = '600';
  } else if (target?.link) {
    own = colors.link;
    style.textDecorationLine = 'underline';
  }
  if (marks.tag && !behind) behind = parseColor(colors.mentionBackground);
  if (target?.comment && shared.pressComment) behind = parseColor(target.comment.resolved ? colors.resolvedCommentBackground : colors.commentBackground);

  let underline = marks.underline || !!(target?.link && !target.mention);
  let strike = marks.strike || !!look.strike;
  if (marks.change) {
    const change = changeColors(marks.change, theme);
    behind = parseColor(change.background);
    style.textDecorationColor = change.bar;
    if (marks.change === 'insert') underline = true;
    if (marks.change === 'delete') strike = true;
  }
  if (underline || strike) style.textDecorationLine = [underline && 'underline', strike && 'line-through'].filter(Boolean).join(' ');

  const page = look.on ?? theme.background;
  const under = behind ? over(behind, page) : page;
  if (behind) style.backgroundColor = toCss(behind);
  // A color someone chose on a white page has to be readable on this one: a dark theme, or their own highlight.
  if (color && !behind && !theme.dark && !look.on) style.color = toCss(color);
  else {
    const wanted = color ?? parseColor(own);
    if (wanted && (color || behind || look.on)) style.color = toCss(readableOn(under, wanted) === wanted ? wanted : readable(under, wanted, !color, theme));
    else if (own !== look.color) style.color = own;
  }
  return style;
}

/** Plain text on a highlight has no color of its own to keep: it becomes black or white. */
function readable(under: Rgba, wanted: Rgba, plain: boolean, theme: ResolvedTheme): Rgba {
  if (!plain) return readableOn(under, wanted, theme.text);
  return contrast([0, 0, 0, 1], under) > contrast([255, 255, 255, 1], under) ? [0, 0, 0, 1] : [255, 255, 255, 1];
}

/** On a phone "left" means the side the text starts from; on the web it means left. */
export function textAlign(align: Align | undefined, dir: Direction): Align {
  const wanted = align ?? (dir === 'rtl' ? 'right' : 'left');
  if (Platform.OS === 'web' || dir === 'ltr' || (wanted !== 'left' && wanted !== 'right')) return wanted;
  return wanted === 'left' ? 'right' : 'left';
}

const sameTarget = (a: Target | undefined, b: Target | undefined) =>
  a === b || (a?.link === b?.link && a?.mention === b?.mention && a?.comment?.id === b?.comment?.id);

export interface RichTextProps {
  runs: Run[];
  look: TextLook;
  dir: Direction;
  align?: Align;
  lineHeight?: number;
}

export function RichText({ runs, look, dir, align, lineHeight }: RichTextProps) {
  const shared = useShared();
  const { theme } = shared;

  const draw = (run: Run, key: number): ReactNode => {
    if (run.type === 'formula') {
      const children = (
        <Text key={key} style={runStyle({ ...run.marks, code: true }, run.target, look, shared)}>
          {run.formula}
        </Text>
      );
      const own = shared.renderers.formula?.({ formula: run.formula, format: run.format, inline: true }, { theme, children });
      return own === undefined ? children : <Text key={key}>{own}</Text>;
    }
    const script = run.marks.script && toScript(run.text, run.marks.script);
    const style = runStyle(run.marks, run.target, look, shared, !!script);
    return (
      <Text key={key} style={style}>
        {script || run.text}
      </Text>
    );
  };

  // Runs with one target, such as a link with a bold word in it, are one thing to press and to be read out.
  const parts: ReactNode[] = [];
  for (let start = 0; start < runs.length; ) {
    const { target } = runs[start];
    let end = start + 1;
    while (end < runs.length && sameTarget(runs[end].target, target)) end += 1;
    const inside = runs.slice(start, end).map((run, index) => draw(run, start + index));
    const press = target && pressOf(target, shared);
    if (press) {
      parts.push(
        <Text key={`t${start}`} onPress={press.onPress} accessibilityRole={press.role} suppressHighlighting={false}>
          {inside}
        </Text>
      );
    } else {
      parts.push(...inside);
    }
    start = end;
  }

  // One line height for the paragraph, tall enough for the largest text in it: a smaller one cuts letters off.
  const largest = runs.reduce((size, run) => Math.max(size, run.marks.size !== undefined ? (run.marks.size * theme.fontSize) / 16 : 0), look.size);
  return (
    <Text
      selectable={shared.selectable}
      maxFontSizeMultiplier={shared.maxFontSizeMultiplier}
      accessibilityRole={look.heading ? 'header' : undefined}
      style={{
        ...fontStyle(look.heading ? theme.headingFontFamily : theme.fontFamily, look.bold, false),
        fontSize: look.size,
        lineHeight: Math.round(largest * (lineHeight ?? (look.heading ? 1.3 : theme.lineHeight))),
        color: look.color,
        textAlign: textAlign(align, dir),
        writingDirection: dir,
        direction: dir,
      }}
    >
      {parts}
    </Text>
  );
}

function pressOf(target: Target, shared: Shared): { onPress: () => void; role: 'link' | 'button' } | undefined {
  const { link, mention, comment } = target;
  if (link) return { onPress: () => shared.openLink(link), role: 'link' };
  if (mention && shared.pressMention) return { onPress: () => shared.pressMention!(mention), role: 'button' };
  if (comment && shared.pressComment) return { onPress: () => shared.pressComment!(comment), role: 'button' };
  return undefined;
}
