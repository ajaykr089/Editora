// The parts that need no phone.
const assert = require('node:assert/strict');
const { join } = require('node:path');
const { test } = require('node:test');
const zlib = require('node:zlib');
const { boundsOf, emptyDrawing, fitTo, isEmpty, isSigned, readDrawing, recolor, toPng, toPngBytes, toSvg } = require(join(__dirname, '../dist/cjs/drawing.js'));
const { eraseAt } = require(join(__dirname, '../dist/cjs/model.js'));
const { growing, outlineOf, pathOf } = require(join(__dirname, '../dist/cjs/outline.js'));

const line = (coords, width = 4, more = {}) => ({ points: coords.flatMap(([x, y], i) => [x, y, width, i * 16]), ...more });
const pad = (...strokes) => ({ width: 100, height: 50, strokes });
const across = pad(line([[10, 25], [50, 25], [90, 25]]));

/** Reads a PNG back with zlib, not with our own code. */
function read(bytes) {
  const file = Buffer.from(bytes);
  assert.equal(file.toString('latin1', 1, 4), 'PNG');
  const data = [];
  let head;
  for (let at = 8; at < file.length; ) {
    const size = file.readUInt32BE(at);
    const name = file.toString('latin1', at + 4, at + 8);
    const body = file.subarray(at + 8, at + 8 + size);
    if (name === 'IHDR') head = body;
    if (name === 'IDAT') data.push(body);
    at += size + 12;
  }
  const [width, height] = [head.readUInt32BE(0), head.readUInt32BE(4)];
  const raw = zlib.inflateSync(Buffer.concat(data));
  assert.equal(raw.length, (width * 4 + 1) * height);
  return { width, height, at: (x, y) => [...raw.subarray(y * (width * 4 + 1) + 1 + x * 4, y * (width * 4 + 1) + 5 + x * 4)] };
}

test('paints a line where it was drawn, on nothing', () => {
  const picture = read(toPngBytes(across, { scale: 2 }));
  assert.deepEqual([picture.width, picture.height], [200, 100]);
  assert.deepEqual(picture.at(100, 50), [0, 0, 0, 255]);
  assert.deepEqual(picture.at(100, 44), [0, 0, 0, 0]);
  assert.deepEqual(picture.at(5, 50), [0, 0, 0, 0]);
});

test('makes the picture as large as asked', () => {
  const size = (options) => {
    const { width, height } = read(toPngBytes(across, options));
    return [width, height];
  };
  assert.deepEqual(size({}), [300, 150]);
  assert.deepEqual(size({ width: 640 }), [640, 320]);
  assert.deepEqual(size({ height: 20 }), [40, 20]);
  assert.deepEqual(size({ width: 300, height: 300 }), [300, 300]);
  assert.deepEqual(read(toPngBytes(across, { width: 300, height: 300 })).at(150, 150), [0, 0, 0, 255], 'in the middle');
  assert.throws(() => toPngBytes(across, { width: 100000 }), RangeError);
  assert.throws(() => toPngBytes(across, { scale: 0 }), RangeError);
  assert.throws(() => toPngBytes(across, { scale: NaN }), RangeError);
});

test('trims to the ink', () => {
  assert.deepEqual(boundsOf(across), { x: 8, y: 23, width: 84, height: 4 });
  const picture = read(toPngBytes(across, { trim: true, padding: 3, scale: 1 }));
  assert.deepEqual([picture.width, picture.height], [90, 10]);
  assert.match(toSvg(across, { trim: true, padding: 0 }), /viewBox="8 23 84 4"/);
  assert.equal(boundsOf(pad()), null);
  assert.match(toSvg(pad(), { trim: true }), /viewBox="0 0 100 50"/);
});

test('a see-through stroke that crosses itself is as dark everywhere', () => {
  const eight = pad(line([[20, 10], [80, 40], [80, 10], [20, 40]], 6, { color: '#ff0000', opacity: 0.5 }));
  const picture = read(toPngBytes(eight, { scale: 4 }));
  const seen = new Set();
  for (let x = 0; x < picture.width; x++) for (let y = 0; y < picture.height; y++) seen.add(picture.at(x, y)[3]);
  assert.ok(Math.max(...seen) <= 128, `darkest is ${Math.max(...seen)}`);
  assert.equal((toSvg(eight).match(/<path/g) ?? []).length, 1);
});

test('sharp turns and points on one place leave no holes', () => {
  // Back and forth on one line: every pixel in the middle of it is covered.
  const scribble = pad(line([[10, 25], [90, 25], [10, 25], [90, 25.5], [90, 25.5], [10, 25]], 8));
  const picture = read(toPngBytes(scribble, { scale: 2 }));
  for (let x = 20; x < 180; x++) assert.equal(picture.at(x, 50)[3], 255, `hole at ${x}`);
  let seed = 11;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let round = 0; round < 200; round++) {
    const { polygons, circles } = outlineOf(line(Array.from({ length: 2 + Math.floor(random() * 12) }, () => [random() * 100, random() * 50]), 0.5 + random() * 12));
    for (const polygon of polygons) {
      let area = 0;
      for (let i = 0; i < polygon.length; i += 2) {
        const j = (i + 2) % polygon.length;
        area += polygon[i] * polygon[j + 1] - polygon[j] * polygon[i + 1];
        assert.ok(Number.isFinite(polygon[i]) && Number.isFinite(polygon[i + 1]));
      }
      assert.ok(area > -1e-6, 'all shapes turn the same way');
    }
    assert.ok(circles.every(({ r }) => r > 0));
  }
});

test('ink outside the pad is cut off, not wrapped around', () => {
  const out = pad(line([[-40, 10], [140, 10]]), line([[50, -500], [50, 500]]), line([[-90, 40], [-20, 40]]));
  const picture = read(toPngBytes(out, { scale: 1 }));
  for (const x of [0, 30, 99]) assert.equal(picture.at(x, 10)[3], 255);
  for (const y of [0, 49]) assert.equal(picture.at(50, y)[3], 255);
  for (const x of [0, 99]) assert.equal(picture.at(x, 40)[3], 0);
});

test('colors', () => {
  const at = (color, options) => read(toPngBytes(pad(line([[10, 25], [90, 25]], 10, color ? { color } : {})), { scale: 1, ...options })).at(50, 25);
  assert.deepEqual(at('#1d4ed8'), [29, 78, 216, 255]);
  assert.deepEqual(at('#f00'), [255, 0, 0, 255]);
  assert.deepEqual(at('rgb(1, 2, 3)'), [1, 2, 3, 255]);
  assert.deepEqual(at('rgba(255,0,0,0.5)', { background: 'white' }), [255, 128, 128, 255]);
  assert.deepEqual(at('rgb(255 0 0 / 50%)').slice(0, 3), [255, 0, 0]);
  assert.deepEqual(at(undefined, { ink: 'navy' }), [0, 0, 128, 255]);
  assert.deepEqual(['hsl(217, 91%, 60%)', 'hsla(0 100% 50% / 50%)', 'rebeccapurple'].map((color) => Array.from(at(color))), [[60, 131, 246, 255], [255, 0, 0, 128], [102, 51, 153, 255]]);
  assert.throws(() => at('constructor'), /Unknown color/);
  assert.throws(() => at('chartreuse-ish'), /Unknown color/);
  assert.throws(() => toSvg(pad(line([[1, 1]], 1, { color: '"/><script>' }))), /Unknown color/);
  assert.ok(recolor(pad(line([[1, 1]], 1, { color: 'red', opacity: 0.4 })), '#123456').strokes.every(({ color, opacity }) => color === '#123456' && opacity === 0.4));
  assert.ok(!('color' in recolor(pad(line([[1, 1]], 1, { color: 'red' }))).strokes[0]));
});

test('a typed name in an SVG cannot bring its own markup', () => {
  const svg = toSvg({ ...pad(), typed: { text: '<b onclick="x">Zoë & Søn\u0000\u0007' } }, { fontFamily: 'A"B' });
  assert.match(svg, />&#60;b onclick=&#34;x&#34;&#62;Zoë &#38; Søn<\/text>/);
  assert.match(svg, /font-family="A&#34;B"/);
  assert.throws(() => toPngBytes({ ...pad(), typed: { text: 'Ana' } }), /typed name/);
});

test('empty and signed', () => {
  assert.ok(isEmpty(null) && isEmpty(emptyDrawing()) && isEmpty({ ...pad(), typed: { text: '  ' } }));
  assert.equal(toPng(pad()), null);
  assert.equal(isSigned(across), true);
  assert.equal(isSigned(pad(line([[50, 25]]))), false, 'a dot');
  assert.equal(isSigned(pad(line([[50, 25], [55, 25]]))), false);
  assert.equal(isSigned({ ...pad(), typed: { text: 'Ana' } }), true);
  assert.match(toPng(across), /^data:image\/png;base64,iVBORw0KGgo/);
  assert.deepEqual(Buffer.from(toPng(across).split(',')[1], 'base64'), Buffer.from(toPngBytes(across)));
});

test('fits a pad of another shape and back', () => {
  const tall = fitTo(across, 50, 200);
  assert.deepEqual([tall.width, tall.height], [50, 200]);
  assert.deepEqual(tall.strokes[0].points.slice(0, 4), [5, 100, 2, 0]);
  assert.equal(fitTo(across, 100, 50), across);
  assert.deepEqual(fitTo(emptyDrawing(), 10, 10), { width: 10, height: 10, strokes: [] });
});

test('rubs out only what is under the eraser', () => {
  const cut = eraseAt(across, 50, 25, 8);
  assert.equal(cut.strokes.length, 2);
  assert.deepEqual([cut.strokes[0].points.at(-4), cut.strokes[1].points[0]], [40, 60]);
  assert.equal(eraseAt(across, 50, 25, 8, true).strokes.length, 0);
  assert.equal(eraseAt(across, 50, 45, 8), across, 'the same object when nothing was there');
  assert.equal(eraseAt(pad(line([[50, 25]])), 52, 25, 8).strokes.length, 0, 'a dot');
  // Between two points that are far apart.
  assert.equal(eraseAt(pad(line([[0, 25], [100, 25]])), 30, 25, 5).strokes.length, 2);
  assert.equal(eraseAt(across, 50, 25, 500).strokes.length, 0);
});

test('reads a stored drawing, and nothing else', () => {
  assert.deepEqual(readDrawing(JSON.stringify(across)), across);
  assert.deepEqual(readDrawing({ ...across, more: 1, typed: { text: 'Ana', x: 2 } }), { ...across, typed: { text: 'Ana' } });
  for (const bad of [null, undefined, '', '{', '[]', 'null', 7, {}, { ...across, width: -1 }, { ...across, strokes: [null] }, { ...across, strokes: [{ points: [1, 2, 3] }] }, { ...across, strokes: [{ points: [] }] }, { ...across, strokes: [{ points: [1, 2, 'x', 4] }] }, { ...across, strokes: [{ points: [NaN, 2, 3, 4] }] }, { ...across, strokes: [{ points: [1, 2, -3, 4] }] }, { ...across, strokes: [{ points: [1e9, 2, 3, 4] }] }]) {
    assert.equal(readDrawing(bad), null, JSON.stringify(bad));
  }
});

test('a line that grows looks like the finished one, and stays quick', () => {
  const points = [];
  const path = growing(points);
  const wavy = (i) => [150 + 120 * Math.cos(i / 60), 100 + 80 * Math.sin(i / 25), 2 + Math.sin(i / 9), i * 16];
  assert.ok(![1, 2, 3, 40].some((count) => {
    while (points.length < count * 4) points.push(...wavy(points.length / 4));
    return path() !== pathOf({ points });
  }), 'a short one is the same');
  while (points.length < 4000) points.push(...wavy(points.length / 4));
  // Without the round joints, which are inside.
  const corners = (d) => [...d.matchAll(/[ML]([-\d.]+) ([-\d.]+)(?=[LZ])/g)].map(([, x, y]) => [Number(x), Number(y)]);
  const finished = corners(pathOf({ points }));
  const far = corners(path()).map(([x, y]) => Math.min(...finished.slice(1).map(([bx, by], i) => {
    const [ax, ay] = finished[i];
    const [dx, dy] = [bx - ax, by - ay];
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(ax + dx * t - x, ay + dy * t - y);
  })));
  assert.ok(Math.max(...far) < 0.1, `no corner is far from the finished line: ${Math.max(...far)}`);
  // Only the end is worked out again.
  points.push(...wavy(1000));
  const asked = [];
  const watched = growing(new Proxy(points, { get: (list, key) => (typeof key === 'string' && /^\d+$/.test(key) && asked.push(Number(key)), Reflect.get(list, key)) }));
  watched();
  asked.length = 0;
  watched();
  assert.ok(Math.min(...asked) > points.length - 100 * 4);
});

test('a marker that was cut is still one line', () => {
  // There and back again over itself, cut in the middle.
  const marker = { points: [20, 50, 16, 0, 180, 50, 16, 100, 20, 54, 16, 200], color: '#facc15', opacity: 0.4 };
  const pen = { points: [20, 90, 2, 0, 180, 90, 2, 100] };
  const cut = eraseAt({ width: 200, height: 100, strokes: [marker, pen] }, 100, 50, 10);
  assert.deepEqual(cut.strokes.map(({ part }) => !!part), [false, true, true, false]);
  assert.equal(cut.strokes[3], pen);
  assert.equal(toSvg(cut).split('<path').length - 1, 2);
  // Every pixel is as dark as the marker, or lighter at an edge.
  const picture = read(toPngBytes({ ...cut, strokes: cut.strokes.slice(0, 3) }, { scale: 1 }));
  let most = 0;
  for (let x = 0; x < 200; x++) for (let y = 0; y < 100; y++) most = Math.max(most, picture.at(x, y)[3]);
  assert.equal(most, 102);
  const again = eraseAt(cut, 20, 52, 200);
  assert.equal(again.strokes.length, 0);
  const first = eraseAt(cut, 50, 90, 10);
  assert.equal(first.strokes.filter(({ part }) => part).length, 3, 'the pen is cut in two as well');
  assert.equal(eraseAt(cut, 30, 52, 3, true).strokes.length, 1, 'whole strokes: with all their parts');
  assert.deepEqual(readDrawing(JSON.stringify(cut)), cut);
  assert.equal(readDrawing({ ...cut, strokes: [cut.strokes[1]] }).strokes[0].part, undefined, 'a part needs a stroke before it');
});
