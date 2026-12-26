/**
 * The looks every form field shares: `variant="outlined | filled | underlined | soft"` and `shape="pill"`.
 * One place, so a form can mix an input, a select and a date picker and they all match.
 *
 * Put the result after the field's size and density rules and before its disabled and readonly rules.
 * CSS comments ship in the bundle, so the notes are here:
 * - The background goes on the box, not on the field's own token: panels and calendars reuse that token.
 * - An underlined field has no box to put a ring around, so focus and errors thicken its line instead.
 *   Focus comes after errors: a field that is both must still show where the keyboard is.
 */
export interface FieldVariantOptions {
  /** The element that draws the border and background, e.g. `.shell`. */
  box: string;
  /** Declaration that sets the border colour, e.g. `(color) => \`--ui-input-border-color: ${color};\``. */
  line: (color: string) => string;
  /** CSS values of the field's own tokens, e.g. `var(--ui-input-color)`. */
  text: string;
  accent: string;
  danger: string;
  focus: string;
  /** Suffixes for the box while the field is in use; `:focus-within` when left out. */
  active?: string[];
  /** Selectors for an invalid field: `[host]` goes on the host, anything else on the box. */
  invalidHost?: string[];
  invalidBox?: string;
  /** Token that holds the side padding when it is not on the box itself. */
  padding?: string;
  /** Border radius of the pill; a field that can wrap to more rows passes half its one-row height. */
  pillRadius?: string;
  /** More host selectors that mean "pill", e.g. `[radius="full"]`. */
  pillHosts?: string[];
  /** Older names of the underlined look that keep working. */
  underlinedAliases?: string[];
}

export const FIELD_BORDER =
  'var(--ui-color-field-border, color-mix(in srgb, var(--ui-color-text, #0f172a) 52%, var(--ui-color-surface, #ffffff)))';

const SURFACE = 'var(--ui-color-surface, #ffffff)';

export function fieldVariantCss(options: FieldVariantOptions): string {
  const { box, line, text, accent, danger, focus, active = [':focus-within'], invalidHost = [], invalidBox, padding } = options;
  const names = ['underlined', ...(options.underlinedAliases ?? [])].map((name) => `[variant="${name}"]`);
  const lined = `:is(${names})`;
  const underlined = `:host(${lined})`;
  const looks = `:host(:is([variant="outlined"], [variant="filled"], [variant="soft"], ${names}))`;
  const using = `${underlined} ${box}:is(${active})`;
  const ring = `var(--ui-ring-color, ${focus})`;
  const invalid = invalidBox ? `${underlined} ${box}${invalidBox}` : `:host(${lined}:is(${invalidHost})) ${box}`;

  return `
  :host([variant="outlined"]) { ${line(FIELD_BORDER)} }
  :host([variant="outlined"]) ${box} { background: ${SURFACE}; }
  :host([variant="filled"]) { ${line('transparent')} }
  :host([variant="filled"]) ${box} { background: color-mix(in srgb, ${text} 6%, ${SURFACE}); }
  :host([variant="soft"]) { ${line(`color-mix(in srgb, ${accent} 28%, var(--ui-color-border, #cbd5e1))`)} }
  :host([variant="soft"]) ${box} { background: color-mix(in srgb, ${accent} 8%, ${SURFACE}); }
  :host(:is([shape="pill"]${options.pillHosts ? `, ${options.pillHosts}` : ''})) ${box} { border-radius: ${options.pillRadius ?? '999px'}; }
  ${underlined} { ${line(FIELD_BORDER)}${padding ? ` ${padding}: 0px;` : ''} }
  ${underlined} ${box} { background: transparent; border-width: 0 0 1px; border-radius: 0; box-shadow: none;${padding ? '' : ' padding-inline: 0;'} }
  ${invalid} { border-color: ${danger}; box-shadow: 0 1px 0 ${danger}; }
  ${using} { border-color: ${ring}; outline: 0; box-shadow: 0 1px 0 ${ring}; }
  @media (prefers-contrast: more) {
    :host(:is([variant="filled"], [variant="soft"])) { ${line(text)} }
  }
  @media (forced-colors: active) {
    ${looks} { ${line('CanvasText')} }
    ${looks} ${box} { background: Canvas; }
    ${using} { outline: 2px solid Highlight; }
  }
`;
}
