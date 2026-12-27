import { BackHandler } from 'react-native';

// "Back" comes when the finger is lifted, some time after the system has taken it from the pad.
const LATE = 2000;
// Who does it twice in a row, with no line in between, wants to go back.
const AGAIN = 5000;
let taken = 0;
let stopped = 0;
let stop: (() => void) | undefined;

const forget = () => {
  taken = 0;
  stop?.();
  stop = undefined;
};

/**
 * True, once, when the "back" that has just come was a line drawn from the edge of an Android screen, which the system takes for
 * a swipe. For the `onRequestClose` of a Modal with a pad in it, where it need not close. Elsewhere the pad stops that "back" itself.
 */
export function isStrayBack(): boolean {
  const now = Date.now();
  const stray = now - taken < LATE && now - stopped > AGAIN;
  stopped = stray ? now : 0;
  forget();
  return stray;
}

/** A line was drawn to its end, so the pad is still being used. */
export function lineDrawn(): void {
  stopped = 0;
}

/** The system has taken the finger in the middle of a line. */
export function lineTaken(): void {
  forget();
  taken = Date.now();
  // Added only now, so it is asked before the navigation of the app, whenever that was added.
  const listener = BackHandler.addEventListener('hardwareBackPress', isStrayBack);
  const late = setTimeout(forget, LATE);
  stop = () => {
    clearTimeout(late);
    listener.remove();
  };
}
