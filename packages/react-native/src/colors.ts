/** Colors for the document, in place of the editor's own. Those left out stay as they are in the theme. */
export interface EditorColors {
  text: string;
  /** Quotes, finished checklist items and the placeholder. */
  mutedText: string;
  link: string;
  /** Lines of tables and quotes. */
  border: string;
  /** Behind code, quotes and the first row of a table. */
  surface: string;
  /** Ticked boxes, the caret, and the frame of what is selected. */
  primary: string;
  /** The tick on `primary`. */
  onPrimary: string;
  mentionText: string;
  mentionBackground: string;
}

// page.css has rules of its own for these, and takes the colors from here.
const VARIABLES: Partial<Record<keyof EditorColors, string>> = {
  mutedText: 'muted', link: 'link', primary: 'primary', mentionText: 'mention-text', mentionBackground: 'mention-background',
};
const TICK = "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath d='M3.5 8.5l3 3 6-7' fill='none' stroke='%23000' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E\") center / 75% no-repeat";
const TICKED = "li[data-type='checklist-item'][data-checked='true']";
const RULES: { [name in keyof EditorColors]?: (color: string) => string } = {
  text: (color) => `&, & :is(h1, h2, h3, h4, h5, h6, code, pre) { color: ${color}; }`,
  mutedText: (color) => `& :is(blockquote, blockquote p, ${TICKED} > p) { color: ${color}; }`,
  border: (color) => `& :is(td, th, blockquote, hr) { border-color: ${color}; }`,
  surface: (color) => `& :is(code, pre, th, blockquote) { background-color: ${color}; }`,
  primary: (color) => `& { caret-color: ${color}; } & ${TICKED}::before { background: ${color}; border-color: ${color}; }`,
  onPrimary: (color) => `& ${TICKED}::after { background: ${color}; -webkit-mask: ${TICK}; mask: ${TICK}; }`,
};

/** The colors as styles for the page. They win over the editor's own, and `contentCSS` wins over them. */
export function colorStyles(colors: Partial<EditorColors> | undefined): string {
  // A color is a value: what would end it is left out, so that nothing but a color can come from it.
  const given = (Object.entries(colors ?? {}) as [keyof EditorColors, string | undefined][]).filter(([, color]) => color && !/[;{}<>]/.test(color)) as [keyof EditorColors, string][];
  if (!given.length) return '';
  const variables = given.filter(([name]) => VARIABLES[name]).map(([name, color]) => `--editora-${VARIABLES[name]}: ${color};`);
  // A layer of its own, after the editor's. Written out, as nested rules need iOS 17.2.
  const rules = given.map(([name, color]) => RULES[name]?.(color).replace(/&/g, '.editora-content') ?? '');
  return `:root { ${variables.join(' ')} } @layer app { ${rules.join(' ')} }\n`;
}
