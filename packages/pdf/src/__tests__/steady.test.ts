import { atan2, cos, exp, hypot, pow, sin, tan } from '../steady.js';

describe('functions of our own', () => {
  const near = (own: number, theirs: number, what: string) => expect(Math.abs(own - theirs) <= 4e-15 * Math.max(1e-3, Math.abs(theirs)) || own === theirs, `${what}: ${own} ${theirs}`).toBe(true);
  const steps = Array.from({ length: 4001 }, (_, index) => (index - 2000) / 100);

  it('agree with those of the language', () => {
    for (const x of steps) {
      near(exp(x), Math.exp(x), `exp ${x}`);
      expect(Math.abs(sin(x) - Math.sin(x))).toBeLessThan(1e-15);
      expect(Math.abs(cos(x) - Math.cos(x))).toBeLessThan(1e-15);
      near(tan(x), Math.tan(x), `tan ${x}`);
      near(pow(Math.abs(x), 2.4), Math.abs(x) ** 2.4, `pow ${x}`);
      near(atan2(x, 3), Math.atan2(x, 3), `atan ${x}`);
      near(atan2(x, -0.2), Math.atan2(x, -0.2), `atan ${x}`);
      near(hypot(x, 7), Math.hypot(x, 7), `hypot ${x}`);
    }
  });

  it('know the edges', () => {
    expect([exp(0), exp(-1e9), exp(1e9), pow(0, 2), pow(0, 0), pow(5, 1), pow(1, 1e9), pow(-3, 2)]).toEqual([1, 0, Infinity, 0, 1, 5, 1, 0]);
    expect([sin(0), cos(0), sin(NaN), cos(Infinity)]).toEqual([0, 1, 0, 1]);
    expect([atan2(0, 1), atan2(0, -1), atan2(1, 0), atan2(-1, 0)]).toEqual([0, Math.PI, Math.PI / 2, -Math.PI / 2]);
    expect(pow(1e-300, 0.5) / 1e-150).toBeCloseTo(1, 12);
    expect(pow(1e300, 0.5) / 1e150).toBeCloseTo(1, 12);
  });

  it('give exactly these bits', () => {
    const hash = steps.reduce((sum, x) => [sin(x), exp(x / 9), pow(Math.abs(x) + 0.1, 1 / 2.4), atan2(x, 1)].reduce((all, value) => (Math.imul(all, 31) + new Int32Array(new Float64Array([value]).buffer)[0]) | 0, sum), 7);
    expect(hash).toMatchInlineSnapshot(`-113004086`);
  });
});
