/**
 * The floating label of ui-input and ui-password-field. At rest it is where the text goes; with a value or
 * focus it moves out of the way, and where to depends on the style:
 * - outlined: into the border. A fieldset draws that border, so its legend leaves a real gap and the label
 *   needs no background of its own (it works on any page colour).
 * - filled, underlined and soft: to the top of the field, which is taller to make room. Filled also gets its line
 *   along the bottom.
 * - every other style: above the field, where the ordinary label would be.
 *
 * The floating label also names the control (aria-labelledby may point at something aria-hidden), so the name is
 * the text people see. The ordinary label is clipped: with the label inside it leaves the layout, otherwise its row
 * stays next to the field, below a hint, as the room the floating label moves to.
 *
 * A disabled field drops its filter: WebKit does not draw a label that sticks out of a filtered box.
 *
 * Both fields use the same `--ui-input-*` tokens. CSS comments ship in the bundle, so the notes stay here.
 */
import { FIELD_BORDER } from './field-variants';

const OUTLINED = ':host([floating-label][variant="outlined"])';
const FILLED = ':host([floating-label][variant="filled"])';
const LINED = ':host([floating-label]:is([variant="underlined"], [variant="flushed"]))';
const INSIDE = ':host([floating-label]:is([variant="filled"], [variant="underlined"], [variant="flushed"], [variant="soft"]))';
const WITHIN = ':host([floating-label]:is([variant="outlined"], [variant="filled"], [variant="underlined"], [variant="flushed"], [variant="soft"]))';
/** The box once the label is out of the way. */
const UP = '.shell:is([data-float], :focus-within)';
const RING = 'var(--ui-ring-color, var(--ui-input-focus-ring))';
const TOP_RADIUS = 'min(var(--ui-input-border-radius), 16px)';
export const FLOATING_LABEL_CSS = `
  .floating-label {
    position: absolute;
    inset-inline-start: 0;
    top: 50%;
    max-inline-size: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    transform: translateY(-50%);
    pointer-events: none;
    color: var(--ui-input-placeholder);
    font-size: var(--ui-input-font-size);
    line-height: 1.35;
    transition: transform 150ms ease, font-size 150ms ease, color 150ms ease, top 150ms ease;
    white-space: nowrap;
  }
  ${UP} .floating-label {
    top: -1px;
    transform: translateY(calc(-100% - 4px));
    font-size: 11px;
    color: var(--ui-label-color);
  }
  :host([floating-label][required]) .floating-label::after, :host([required]) .notch legend::after { content: " *"; }
  :host([floating-label]) .label { order: 1; clip-path: inset(50%); }
  :host([floating-label]) .shell:not([data-float]):not(:focus-within) input::placeholder { color: transparent; }
  :host([floating-label][disabled]) .shell { filter: none; }
  :host(:not([floating-label])) .floating-label, .notch { display: none; }

  ${WITHIN} .label, ${WITHIN} .meta:has(.description[hidden]) { position: absolute; inline-size: 1px; overflow: hidden; white-space: nowrap; }
  ${WITHIN} .control { position: static; }
  ${WITHIN} .floating-label { inset-inline-start: var(--ui-input-pad-x); max-inline-size: calc(100% - 2 * var(--ui-input-pad-x)); }

  ${OUTLINED} { --ui-input-min-height: var(--ui-min-height, calc(var(--ui-input-label-base, var(--ui-control-height-2, 32px)) + 8px)); }
  ${OUTLINED} .shell { border-color: transparent; outline: 0; box-shadow: none; }
  ${OUTLINED} ${UP} .floating-label { top: 0; transform: translateY(-50%); }
  ${OUTLINED} .notch {
    display: block;
    position: absolute;
    inset: -6px -1px -1px;
    min-inline-size: 0;
    margin: 0;
    padding: 0;
    border: var(--ui-input-border);
    border-radius: inherit;
    pointer-events: none;
  }
  ${OUTLINED} .notch legend {
    block-size: 11px;
    max-inline-size: 0;
    margin-inline-start: calc(var(--ui-input-pad-x) - 4px);
    padding: 0;
    overflow: hidden;
    visibility: hidden;
    font-size: 11px;
    line-height: 11px;
    white-space: nowrap;
  }
  ${OUTLINED} ${UP} legend { max-inline-size: calc(100% - 2 * var(--ui-input-pad-x) + 8px); padding-inline: 4px; }
  ${OUTLINED} .shell:hover .notch { border-color: var(--ui-color-field-border-hover, var(--ui-input-border-color)); }
  :host([floating-label][variant="outlined"][validation="error"]) .shell .notch { border-color: var(--ui-input-error); border-width: 2px; }
  ${OUTLINED} .shell:focus-within .notch { border-color: ${RING}; border-width: 2px; }

  ${INSIDE} { --ui-input-min-height: var(--ui-min-height, calc(var(--ui-input-label-base, var(--ui-control-height-2, 32px)) + 16px)); --ui-input-padding: 18px 0 4px; }
  :host([size="sm"]), :host([size="1"]) { --ui-input-label-base: var(--ui-control-height-1, 24px); }
  :host([size="lg"]), :host([size="3"]) { --ui-input-label-base: var(--ui-control-height-3, 40px); }
  ${INSIDE} ${UP} .floating-label { top: 6px; transform: none; }
  :host([validation="error"]) .floating-label { color: color-mix(in srgb, var(--ui-input-error) 80%, var(--ui-input-color)); }
  ${INSIDE} :is(.prefix, .suffix, .suffix-slot) { padding-block-start: 14px; }
  ${LINED} { --ui-input-pad-x: 0px; }
  ${FILLED} .shell { border-color: transparent transparent ${FIELD_BORDER}; border-radius: ${TOP_RADIUS} ${TOP_RADIUS} 0 0; }
  :host([floating-label][variant="filled"][validation="error"]) .shell { border-color: transparent transparent var(--ui-input-error); box-shadow: 0 1px 0 var(--ui-input-error); }
  ${FILLED} .shell:focus-within { border-color: transparent transparent ${RING}; outline: 0; box-shadow: 0 1px 0 ${RING}; }
  @media (forced-colors: active) {
    ${FILLED} .shell { border-color: CanvasText; }
    ${FILLED} .shell:focus-within { outline: 2px solid Highlight; }
  }
`;

/** Types whose native control always shows something, so a label resting on top would overlap it. */
const ALWAYS_FILLED = /^(date|datetime-local|month|week|time|color|range|file)$/;

export function floatingLabelMarkup(text: string, id: string): string {
  return `<span class="floating-label" id="${id}" part="floating-label" aria-hidden="true">${text}</span>`;
}

export function floatingNotchMarkup(text: string): string {
  return `<fieldset class="notch" aria-hidden="true"><legend>${text}</legend></fieldset>`;
}

/** Sets the label's text and whether something is in its resting place. `filled`: a value, a prefix, the author's own input. */
export function syncFloatingLabel(host: HTMLElement, root: ParentNode, filled: boolean, fallback: string): void {
  if (!host.hasAttribute('floating-label')) return;
  const slot = root.querySelector('slot[name="label"]') as HTMLSlotElement | null;
  const slotted = slot?.assignedNodes().map((node) => node.textContent || '').join(' ').trim();
  const text = slotted || host.getAttribute('label') || host.getAttribute('placeholder') || fallback;
  for (const el of root.querySelectorAll('.floating-label, .notch legend')) {
    if (el.textContent !== text) el.textContent = text;
  }
  root.querySelector('.shell')?.toggleAttribute('data-float', filled || ALWAYS_FILLED.test(host.getAttribute('type') || ''));
}
