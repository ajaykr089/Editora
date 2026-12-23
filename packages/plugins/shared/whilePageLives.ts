/**
 * For work done in a timer: skips it when the page is gone by then. That happens when a test environment is torn down
 * right after a test. Without this the timer reaches for `document`, and the error fails a run in which every test
 * passed, in this repository or in an application's own tests.
 */
export const whilePageLives = (work: () => void) => (): void => {
  if (typeof document !== 'undefined') work();
};
