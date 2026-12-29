import { useMemo } from 'react';
import { mix } from './color';
import { useTheme } from './context';
import type { Theme } from './theme';

/**
 * The theme as props for the other Editora packages, so that a whole app has one look:
 * `<Composer {...looks.composer} />`. Plain objects: none of the packages is loaded here.
 */
export function toEditoraProps({ mode, colors, tones, radius, fonts }: Theme) {
  const { background, surface, raised, text, mutedText, border } = colors;
  const { primary, success, warning, danger } = tones;
  const font = { fontFamily: fonts.regular, boldFontFamily: fonts.bold ?? fonts.medium };
  const family = fonts.regular ? { regular: fonts.regular, bold: fonts.bold ?? fonts.medium } : undefined;
  const content = {
    fontFamily: family,
    colors: {
      text, mutedText, background, border,
      link: primary.text,
      codeBackground: surface, codeText: text, tableHeaderBackground: surface,
      mentionText: primary.text, mentionBackground: primary.soft,
      checkbox: primary.solid, checkmark: primary.onSolid,
    },
  };
  return {
    /** `IconProvider` of `react-native-icons`. */
    icons: { color: text },
    /** `useEditora` of `react-native`. */
    editor: {
      theme: mode,
      colors: { text, mutedText, border, surface, primary: primary.solid, onPrimary: primary.onSolid, link: primary.text, mentionText: primary.text, mentionBackground: primary.soft },
      barColors: { background: surface, border, text, mutedText, activeBackground: primary.soft, activeText: primary.text },
    },
    /** `EditoraContent` and `EditoraContentList` of `react-native-viewer`. */
    viewer: { colorScheme: mode, theme: content },
    /** `Markdown` and `MarkdownList` of `react-native-markdown`. */
    markdown: { colorScheme: mode, theme: content },
    /** `Composer` of `react-native-composer`. */
    composer: { colorScheme: mode, theme: { ...font, colors: { background, surface, text, mutedText, border, primary: colors.primary, danger: colors.danger } } },
    // The packages below write words or draw lines in the accent color, so it has to be one that can be seen.
    /** `AIReviewPanel` of `react-native-ai-review`. */
    aiReview: {
      colorScheme: mode,
      colors: {
        background, surface, border, text, mutedText,
        accent: primary.text, accentText: background,
        insertedText: success.text, insertedBackground: success.soft,
        deletedText: danger.text, deletedBackground: danger.soft,
        currentBackground: mix(raised, colors.warning, 0.35), error: danger.text,
      },
    },
    /** `ChartProvider` of `react-native-charts`, or one chart. For charts that are not in a `Card`, add `background`. */
    charts: {
      mode,
      theme: {
        background: surface, text, mutedText, border, radius,
        grid: mix(surface, text, 0.1), axis: mix(surface, text, 0.35),
        fontFamily: fonts.regular,
        tones: { primary: primary.text, info: colors.info, success: colors.success, warning: colors.warning, danger: colors.danger },
      },
    },
    /** `DataGrid` of `react-native-data-grid`. */
    dataGrid: { mode, theme: { ...font, radius, colors: { background, surface, raised, text, mutedText, border, primary: colors.primary, danger: colors.danger } } },
    /** `DocumentPreview` of `react-native-document-preview`. */
    documentPreview: { colorScheme: mode, theme: { ...font, content, colors: { background, behind: colors.fill, text, mutedText, border, primary: colors.primary, danger: colors.danger } } },
    /** `SignaturePad`, `SignatureField` and `Signature` of `react-native-signature`. */
    signature: {
      mode,
      theme: { background: raised, border, ink: text, text, mutedText, accent: primary.text, accentText: background, danger: danger.text, radius: radius + 4, fontFamily: fonts.regular },
    },
    /** Every component of `react-native-workflow`. */
    workflow: {
      theme: {
        canvas: mode === 'dark' ? background : surface, card: raised, border, text, muted: mutedText, line: colors.fieldBorder,
        accent: primary.text, onAccent: background,
        success: success.text, danger: danger.text, warning: warning.text,
        note: warning.soft, noteText: text,
        tones: { amber: warning.text, blue: tones.info.text, purple: primary.text, green: success.text, red: danger.text, gray: mutedText },
      },
    },
  };
}

/** `toEditoraProps` of the theme in use. */
export function useEditoraProps(): ReturnType<typeof toEditoraProps> {
  const theme = useTheme();
  return useMemo(() => toEditoraProps(theme), [theme]);
}
