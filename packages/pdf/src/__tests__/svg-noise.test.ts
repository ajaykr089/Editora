import { imageOf, turbulence } from '../svg-noise.js';

const at = (attrs: Record<string, string>, area: [number, number, number, number] = [0, 0, 40, 20]) => turbulence(attrs, area, 1, false);

describe('the noise of feTurbulence', () => {
  it('is what the program in the SVG specification gives', () => {
    // Flat where the frequency is 0: no turbulence at all, and the middle for fractal noise.
    expect(Array.from(at({}).data.slice(0, 4))).toEqual([0, 0, 0, 0]);
    expect(Array.from(at({ type: 'fractalNoise' }).data.slice(0, 4))).toEqual([0.5, 0.5, 0.5, 0.5]);
    // Looked the same as in Chrome when this was written; it must stay so.
    const { data, width, height } = at({ baseFrequency: '0.05', numOctaves: '3', type: 'fractalNoise' });
    expect([width, height]).toEqual([40, 20]);
    expect(Array.from(data.slice(4 * 410, 4 * 410 + 4), (value) => Number(value.toFixed(3)))).toMatchInlineSnapshot(`
      [
        0.533,
        0.307,
        0.516,
        0.34,
      ]
    `);
  });

  it('changes with the seed, and joins at the edges when asked to', () => {
    const attrs = { baseFrequency: '0.13', type: 'fractalNoise' };
    expect(at({ ...attrs, seed: '2' }).data).not.toEqual(at(attrs).data);
    const jump = (stitchTiles: string, x = 0) => {
      const { data, width, height } = at({ ...attrs, stitchTiles }, [x, x, x + 40, x + 20]);
      return Math.max(...Array.from({ length: height }, (_, row) => Math.abs(data[row * width * 4] - data[(row * width + width - 1) * 4])));
    };
    expect(jump('stitch')).toBeLessThan(0.15);
    // Wherever the area is; Chrome joins them only at the start of the drawing.
    expect(jump('stitch', 450)).toBeLessThan(0.15);
    expect(jump('noStitch')).toBeGreaterThan(0.15);
  });

  it('stays small, whatever the size', () => {
    const { width, height } = turbulence({ baseFrequency: '0.1' }, [0, 0, 1e5, 1e4], 3, false);
    expect(width * height).toBeLessThan(260_000);
    expect(width / height).toBeCloseTo(10, 0);
    expect(imageOf(at({ baseFrequency: '0.1' })).width).toBe(30);
  });
});
