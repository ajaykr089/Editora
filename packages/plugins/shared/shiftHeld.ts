/** iPhone and iPad. A Mac has no touch points. */
const isAppleTouch = () => /Apple/.test(navigator.vendor) && navigator.maxTouchPoints > 1;

let shiftKeyDown = false;

/**
 * Whether Shift is really held for `event`. With automatic capitals on, the on-screen keyboard of an iPhone or iPad
 * says it is for the Return after an empty line. A keyboard with a Shift key sends that key first. Call it for every
 * key pressed, so it sees that one.
 */
export function shiftHeld(event: KeyboardEvent): boolean {
  if (event.key === 'Shift') shiftKeyDown = true;
  else if (!event.shiftKey) shiftKeyDown = false;
  return event.shiftKey && (shiftKeyDown || !isAppleTouch());
}
