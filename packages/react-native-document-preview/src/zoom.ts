/** Where a picture is: how much larger than it fits, and how far its middle is from the middle of the view. */
export interface Place {
  zoom: number;
  x: number;
  y: number;
}
export interface Size {
  width: number;
  height: number;
}
export const WHOLE: Place = { zoom: 1, x: 0, y: 0 };
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value)) + 0;

/** The size at which all of a picture is in view, and small ones are not made larger. */
export function fitted(picture: Size, view: Size): Size {
  const scale = Math.min(view.width / picture.width, view.height / picture.height, 1);
  return { width: picture.width * scale, height: picture.height * scale };
}
/** A decoded picture takes four bytes for each dot. More dots than this, and a phone refuses to draw it. */
const MOST_DOTS = 24e6;
/**
 * How many times larger than `fit` a picture is to be decoded to be sharp at a zoom: 1 when that adds nothing.
 * It goes up in whole steps, so that a small change of the zoom does not decode it again.
 */
export function detail(picture: Size, fit: Size, zoom: number, density: number, isAndroid: boolean): number {
  const natural = picture.width / (fit.width * density);
  let most = Math.min(natural, Math.sqrt(MOST_DOTS / (fit.width * fit.height)) / density);
  if (isAndroid) {
    // Android can only leave out every second, fourth, eighth dot, and takes the size that is nearest.
    let every = 1;
    while ((picture.width * picture.height) / every ** 2 > MOST_DOTS) every *= 2;
    if (every > 1) most = Math.min(most, (natural * 1.3) / every);
  }
  const wanted = zoom > 1.1 ? Math.min(Math.ceil(zoom - 0.05), most) : 1;
  return wanted > 1.1 ? wanted : 1;
}
/** Nobody can push a picture out of view, or a side of it further in than the edge. */
export function held({ zoom, x, y }: Place, shown: Size, view: Size): Place {
  const across = Math.max(0, (shown.width * zoom - view.width) / 2);
  const down = Math.max(0, (shown.height * zoom - view.height) / 2);
  return { zoom, x: clamp(x, -across, across), y: clamp(y, -down, down) };
}
/** Zooms around a point, counted from the middle of the view, and moves it along with `to`. */
export function zoomed(place: Place, zoom: number, from: { x: number; y: number }, to = from, most = 8): Place {
  const next = clamp(zoom, 1, most);
  const factor = next / place.zoom;
  return { zoom: next, x: to.x - (from.x - place.x) * factor, y: to.y - (from.y - place.y) * factor };
}
