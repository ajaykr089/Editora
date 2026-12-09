import { describe, expect, it } from 'vitest';
import { labelPlacement, longestSegment, routeEdge, routeErrorEdge, routePath, segmentMiddle, tidyLayout, unionRect } from '../geometry';

const card = (x: number, y: number, width = 224, height = 64) => ({ x, y, width, height });

describe('routeErrorEdge', () => {
  it('leaves from the right edge, where the red port is, for a step below', () => {
    // Publish to CMS at (352, 496); the alert under the newsletter at (352, 720).
    expect(routeErrorEdge(card(352, 496), card(352, 720))).toEqual([
      { x: 576, y: 528 },
      { x: 600, y: 528 },
      { x: 600, y: 704 },
      { x: 464, y: 704 },
      { x: 464, y: 719 },
    ]);
  });

  it('runs straight across to a step on the right', () => {
    expect(routeErrorEdge(card(148, 384), card(460, 384))).toEqual(routeEdge(card(148, 384), card(460, 384)));
  });

  it('goes across, then down, to a step below and to the right', () => {
    expect(routeErrorEdge(card(0, 0), card(400, 200))).toEqual([
      { x: 224, y: 32 },
      { x: 512, y: 32 },
      { x: 512, y: 199 },
    ]);
  });

  it('puts its label on a level stretch rather than beside the long drop', () => {
    const points = routeErrorEdge(card(352, 496), card(352, 720));
    expect(labelPlacement(points)).toEqual({ x: 612, y: 608, align: 'start' });
    expect(labelPlacement(points, true)).toEqual({ x: 532, y: 676, align: 'center' });
  });

  it('goes around into the right edge of a step above or to the left', () => {
    expect(routeErrorEdge(card(352, 496), card(40, 48))).toEqual([
      { x: 576, y: 528 },
      { x: 600, y: 528 },
      { x: 600, y: 80 },
      { x: 265, y: 80 },
    ]);
  });
});

describe('routeEdge', () => {
  it('runs straight down to a step below', () => {
    expect(routeEdge(card(148, 48), card(148, 160))).toEqual([
      { x: 260, y: 112 },
      { x: 260, y: 159 },
    ]);
  });

  it('runs straight across to a step on the right', () => {
    expect(routeEdge(card(148, 384), card(460, 384))).toEqual([
      { x: 372, y: 416 },
      { x: 459, y: 416 },
    ]);
  });

  it('loops up and into the side of a step above and to the left (the Resubmit line)', () => {
    expect(routeEdge(card(460, 384), card(148, 48))).toEqual([
      { x: 572, y: 384 },
      { x: 572, y: 80 },
      { x: 373, y: 80 },
    ]);
  });

  it('bends through the middle when the cards are not lined up', () => {
    expect(routeEdge(card(0, 0, 100, 40), card(200, 200, 100, 40))).toEqual([
      { x: 50, y: 40 },
      { x: 50, y: 120 },
      { x: 250, y: 120 },
      { x: 250, y: 199 },
    ]);
  });

  it('detours around the right of overlapping cards', () => {
    const points = routeEdge(card(0, 0, 100, 40), card(20, 10, 100, 40));
    expect(points[0]).toEqual({ x: 100, y: 20 });
    expect(points[1].x).toBeGreaterThan(120);
  });
});

describe('routePath', () => {
  it('stops the line short so the arrow head ends on the card', () => {
    expect(routePath([{ x: 0, y: 0 }, { x: 0, y: 50 }])).toBe('M 0 0 L 0 46');
  });

  it('splits a bent dashed line into one subpath per segment, each starting at a bend', () => {
    const d = routePath([{ x: 572, y: 384 }, { x: 572, y: 80 }, { x: 373, y: 80 }], 4, true);
    expect(d).toBe('M 572 80 L 572 384 M 572 80 L 377 80');
  });
});

describe('labels', () => {
  it('puts a label above a horizontal line, centred', () => {
    expect(labelPlacement([{ x: 372, y: 416 }, { x: 459, y: 416 }])).toEqual({ x: 416, y: 388, align: 'center' });
  });

  it('puts a label beside a vertical line', () => {
    expect(labelPlacement([{ x: 260, y: 448 }, { x: 260, y: 495 }])).toEqual({ x: 272, y: 464, align: 'start' });
  });

  it('uses the longest segment', () => {
    const seg = longestSegment([{ x: 0, y: 0 }, { x: 0, y: 10 }, { x: 100, y: 10 }]);
    expect(seg.horizontal).toBe(true);
    expect(segmentMiddle(seg)).toEqual({ x: 50, y: 10 });
  });
});

describe('unionRect', () => {
  it('covers every rect', () => {
    expect(unionRect([card(10, 10, 10, 10), card(40, 0, 10, 50)])).toEqual({ x: 10, y: 0, width: 40, height: 50 });
    expect(unionRect([])).toBeNull();
  });
});

describe('tidyLayout', () => {
  const items = ['a', 'b', 'c', 'd'].map((id) => ({ id, width: 224, height: 64 }));

  it('stacks a chain top-down and puts a second branch to the right', () => {
    const at = tidyLayout(items, [
      { from: 'a', to: 'b' },
      { from: 'b', to: 'c' },
      { from: 'b', to: 'd' },
    ]);
    expect(at.a).toEqual({ x: 148, y: 48 });
    expect(at.b).toEqual({ x: 148, y: 160 });
    expect(at.c).toEqual({ x: 148, y: 272 });
    expect(at.d.y).toBe(272);
    expect(at.d.x).toBe(148 + 224 + 88);
  });

  it('ignores a loop back to the start when ranking', () => {
    const at = tidyLayout(items.slice(0, 3), [
      { from: 'a', to: 'b' },
      { from: 'b', to: 'c' },
      { from: 'c', to: 'a' },
    ]);
    expect([at.a.y, at.b.y, at.c.y]).toEqual([48, 160, 272]);
  });
});
