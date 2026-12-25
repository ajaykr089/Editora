let last = 0;

/** Lets the app draw, and answer touches, before the work goes on. */
export async function pause(): Promise<void> {
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  last = Date.now();
}

/** The same, when the work has gone on for longer than a frame or three. */
export const pauseIfLong = async (): Promise<void> => (Date.now() - last > 50 ? pause() : undefined);
