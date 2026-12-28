// The logic without React Native: fingers in, a graph and a viewport out.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const { Engine } = require('../dist/cjs/engine.js');
const geometry = require('../dist/cjs/geometry.js');
const { rulesOf } = require('../dist/cjs/model.js');

const PHONE = { width: 400, height: 800 };
const card = (id, x, y, more) => ({ id, type: 'step', label: id.toUpperCase(), x, y, ...more });
const line = (from, to) => ({ id: `${from}-${to}`, from, to });
/** Two steps above each other and one to the side, all on the screen at 100%. */
const SMALL = { nodes: [card('a', 20, 40), card('b', 20, 240), card('c', 20, 440)], edges: [line('a', 'b')], notes: [{ id: 'n', text: 'kept' }] };

function setup(graph = SMALL, { selected = null, snap = 0, canConnect, stepTypes, ...more } = {}) {
  let now = 0;
  let timers = [];
  let frames = [];
  const calls = { changes: [], selected: [], views: [] };
  const clock = {
    now: () => now,
    after: (run, time) => { const timer = { run, at: now + time }; timers.push(timer); return () => (timers = timers.filter((one) => one !== timer)); },
    frame: (run) => { frames.push(run); return () => (frames = frames.filter((one) => one !== run)); },
  };
  const driver = { shown: null, glides: [], set: (view) => (driver.shown = view), glide: (to, duration, easing, done) => driver.glides.push({ to, duration, easing, done }), stop: (at) => (driver.asked = at) };
  let props = { graph, selection: selected && { kind: 'step', ids: [selected] }, isSelecting: false, readOnly: false, minZoom: 0.1, maxZoom: 2, rules: rulesOf({ snap, canConnect, stepTypes }), onChange: (next, change) => { calls.changes.push(change); give({ graph: next }); }, onSelect: (selection) => { calls.selected.push(selection && selection.ids.join('+')); give({ selection }); }, onViewportChange: (view) => calls.views.push(view), ...more };
  const engine = new Engine(props, driver, clock);
  const give = (next) => engine.sync((props = { ...props, ...next }));
  const tick = (time = 16) => {
    now += time;
    timers.filter(({ at }) => at <= now).forEach((timer) => { timers = timers.filter((one) => one !== timer); timer.run(); });
    const due = frames;
    frames = [];
    due.forEach((run) => run());
  };
  const settle = () => { for (let turn = 0; turn < 500 && frames.length; turn += 1) tick(); };
  engine.subscribe('sync', () => give({})); // As the component does.
  engine.resize(PHONE);
  settle();
  // 100%, nothing moved.
  const home = (view = { x: 0, y: 0, zoom: 1 }) => { engine.view = view; engine.fill(true); settle(); };
  home();
  const f = (x, y, id = 1) => ({ id, x, y });
  return { engine, driver, calls, give, tick, settle, home, f, props: () => props, late: (time) => (now += time), at: () => now, frames: () => frames.length };
}
const near = (a, b, by = 1e-6) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);

test('lines run as in @editora/workflow', () => {
  const ts = require('typescript');
  const code = ts.transpileModule(readFileSync(join(__dirname, '../../workflow/src/geometry.ts'), 'utf8'), { compilerOptions: { module: 'CommonJS', target: 'ES2020' } }).outputText;
  const web = { exports: {} };
  new Function('exports', 'module', code)(web.exports, web);
  let seed = 7;
  const random = (most) => (seed = (seed * 48271) % 2147483647) % most;
  for (let turn = 0; turn < 5000; turn += 1) {
    const [s, t] = [0, 1].map(() => ({ x: random(900) - 450, y: random(900) - 450, width: 60 + random(240), height: 40 + random(120) }));
    assert.deepEqual(geometry.routeEdge(s, t), web.exports.routeEdge(s, t));
  }
});

test('the strips of a line join at its corners', () => {
  const route = geometry.routeEdge({ x: 0, y: 0, width: 100, height: 50 }, { x: 300, y: 200, width: 100, height: 50 });
  const strips = geometry.strips(route, 2);
  assert.equal(strips.length, 3);
  strips.slice(1).forEach((strip, index) => assert.ok(geometry.overlap(strip, strips[index])));
  strips.forEach(({ width, height }) => assert.ok(width >= 2 && height >= 2));
});

test('a quick pull pans, also when it starts on a step', () => {
  const { engine, driver, calls, f } = setup();
  engine.down([f(100, 70)], 0);
  engine.move([f(100, 90)], 16);
  engine.move([f(110, 150)], 32);
  assert.deepEqual(driver.shown, { zoom: 1, x: 10, y: 60 });
  engine.up([], [f(110, 150)], 200);
  assert.deepEqual(calls.changes, []);
  assert.equal(driver.glides.length, 0, 'it rested before it was let go');
});

test('a swipe without a single move still pans', () => {
  const { engine, driver, calls, f } = setup();
  engine.down([f(100, 700)], 0);
  engine.up([], [f(100, 600)], 60);
  assert.deepEqual(calls.selected, []);
  assert.equal(driver.glides.length, 1, 'and glides on, for it was quick');
  assert.ok(driver.glides[0].to.y < -100);
});

test('a fling glides on, as far as something stays on the screen, and stops under a finger', () => {
  const { engine, driver, f, tick } = setup();
  engine.down([f(200, 700)], 0);
  for (let turn = 1; turn <= 5; turn += 1) engine.move([f(200, 700 - turn * 20)], turn * 16);
  engine.up([], [f(200, 600)], 90);
  const [{ to, easing }] = driver.glides;
  assert.ok(to.y < engine.view.y - 50);
  assert.ok(to.y + 504 * to.zoom >= 90, 'the last step can still be seen');
  near(easing(0), 0);
  near(easing(1), 1);
  engine.track({ x: 0, y: -100, zoom: 1 });
  engine.down([f(200, 300)], 200);
  engine.move([f(200, 320)], 216);
  // The answer comes late, and it went 7 points further than was known.
  driver.asked({ x: 0, y: -107, zoom: 1 });
  engine.move([f(200, 330)], 232);
  assert.equal(engine.view.y, -97);
  tick();
});

test('what is between two fingers stays there', () => {
  const { engine, f } = setup();
  engine.down([f(100, 300)], 0);
  engine.down([f(100, 300), f(300, 500, 2)], 10);
  const middle = { x: 200, y: 400 };
  const point = geometry.toCanvas(middle, engine.view);
  for (let turn = 1; turn <= 30; turn += 1) {
    const [a, b] = [f(100 + turn * 2, 300 + turn), f(300 - turn, 500 - turn * 3, 2)];
    engine.move([a, b], 10 + turn * 16);
    const now = geometry.toCanvas({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, engine.view);
    near(now.x, point.x, 1e-6);
    near(now.y, point.y, 1e-6);
  }
  assert.ok(engine.view.zoom < 1);
  // One finger is left and goes on, without a jump.
  const { x, y, zoom } = engine.view;
  engine.up([f(160, 330)], [f(270, 410, 2)], 600);
  engine.move([f(165, 340)], 616);
  near(engine.view.x, x + 5);
  near(engine.view.y, y + 10);
  assert.equal(engine.view.zoom, zoom);
});

test('zoom has its limits', () => {
  const { engine, f } = setup();
  engine.down([f(195, 400), f(205, 400, 2)], 0);
  engine.move([f(0, 400), f(400, 400, 2)], 16);
  assert.equal(engine.view.zoom, 2);
  engine.move([f(199.9, 400), f(200, 400, 2)], 32);
  assert.equal(engine.view.zoom, 0.1);
});

test('a hold lifts a step, and its lines are where it is at any moment', () => {
  const { engine, calls, f, tick, props } = setup();
  let told = 0;
  engine.subscribe('edge:a-b', () => (told += 1));
  engine.down([f(100, 270)], 0);
  tick(230);
  assert.deepEqual(calls.selected, ['b']);
  for (const [x, y] of [[140, 300], [200, 380], [90, 330]]) {
    engine.move([f(x, y)], 300);
    const state = engine.state('b');
    assert.deepEqual([state.x, state.y], [20 + x - 100, 240 + y - 270]);
    assert.deepEqual(engine.route('a-b'), geometry.routeEdge(engine.state('a'), state));
  }
  assert.equal(told, 4);
  engine.up([], [f(90, 330)], 400);
  assert.deepEqual(calls.changes, [{ kind: 'move', ids: ['b'] }]);
  const { nodes, notes } = props().graph;
  assert.deepEqual([nodes[1].x, nodes[1].y], [10, 300]);
  assert.equal(nodes[0], SMALL.nodes[0], 'the others are the same objects');
  assert.equal(notes, SMALL.notes);
});

test('a selected step moves at once', () => {
  const { engine, calls, f, driver } = setup(SMALL, { selected: 'b', snap: 4 });
  const { y } = driver.shown;
  engine.down([f(60, 260)], 0);
  engine.move([f(80, 281)], 16);
  engine.up([], [f(82, 283)], 32);
  assert.equal(driver.shown.y, y);
  assert.deepEqual(calls.changes, [{ kind: 'move', ids: ['b'] }]);
  const { x, y: top } = engine.state('b');
  assert.deepEqual([x % 4, top % 4], [0, 0]);
});

test('a hold that is late waits for what the finger did', () => {
  const { engine, calls, f, late, tick } = setup();
  engine.down([f(100, 270)], 0);
  // JavaScript was busy for 600 ms; the finger had left long ago.
  late(600);
  tick(0);
  assert.deepEqual(calls.selected, []);
  engine.move([f(100, 330)], 40);
  tick(60);
  engine.up([], [f(100, 400)], 80);
  assert.deepEqual([calls.selected, calls.changes], [[], []]);
});

test('what the app does not take over goes back', () => {
  let asked = 0;
  const { engine, f, tick } = setup(SMALL, { onChange: () => (asked += 1) });
  engine.down([f(100, 270)], 0);
  tick(230);
  engine.move([f(150, 350)], 300);
  engine.up([], [f(150, 350)], 320);
  assert.equal(asked, 1);
  assert.deepEqual([engine.state('b').x, engine.state('b').y], [20, 240]);
  assert.deepEqual(engine.route('a-b'), geometry.routeEdge(engine.state('a'), engine.state('b')));
});

test('a finger that is taken away changes nothing', () => {
  const { engine, calls, f, tick } = setup();
  engine.down([f(100, 270)], 0);
  tick(230);
  engine.move([f(150, 350)], 300);
  engine.cancel();
  assert.equal(engine.state('b').x, 20);
  assert.deepEqual(calls.changes, []);
  engine.down([f(132, 304)], 400);
  engine.move([f(132, 340)], 416);
  assert.ok(engine.draft);
  engine.cancel();
  assert.equal(engine.draft, null);
});

test('a line from a port ends at the step it comes near', () => {
  const { engine, calls, f, props } = setup();
  // The port of b is at 132, 304. 15 points beside it will do.
  engine.down([f(143, 314)], 0);
  engine.move([f(150, 340)], 16);
  assert.deepEqual(engine.draft.isAllowed, false);
  engine.move([f(150, 415)], 32);
  assert.equal(engine.state('c').target, 'yes', '25 points above it');
  assert.deepEqual(engine.draft.route, geometry.routeEdge(engine.state('b'), engine.state('c')));
  engine.up([], [f(150, 415)], 48);
  const [, { id }] = props().graph.edges;
  assert.deepEqual(calls.changes, [{ kind: 'connect', ids: [id] }]);
  assert.deepEqual(props().graph.edges[1], { id, from: 'b', to: 'c' });
  assert.equal(engine.draft, null);
  assert.equal(engine.state('c').target, null);
  assert.ok(engine.route(id));
});

test('lines that may not be are not drawn', () => {
  const { engine, calls } = setup(SMALL, { canConnect: (from, to) => to.id !== 'c' });
  assert.deepEqual([['a', 'b'], ['a', 'a'], ['b', 'c'], ['a', 'x']].map(([from, to]) => engine.connect(from, to)), [false, false, false, false]);
  assert.deepEqual(calls.changes, []);
  assert.equal(engine.connect('b', 'a'), true, 'the other way round is another line');
});

for (const zoom of [1, 0.5, 0.25]) {
  test(`every port can be hit within 20 points at ${zoom * 100}%`, () => {
    const { engine, home } = setup();
    home({ x: 30, y: 60, zoom });
    for (const id of ['a', 'b', 'c']) {
      const { x, y } = engine.port(engine.state(id));
      const at = { x: x * zoom + 30, y: y * zoom + 60 };
      for (const [dx, dy] of [[0, 0], [20, 0], [-20, 0], [0, 20], [14, 14]]) assert.equal(engine.hit({ x: at.x + dx, y: at.y + dy }).port, id);
      assert.deepEqual(engine.hit({ x: at.x, y: at.y - 40 * zoom }), { node: id, port: null, isError: false, note: null }, 'its upper part is for moving');
    }
  });
}

test('the canvas scrolls while a step is held at its edge, and the step stays under the finger', () => {
  const { engine, f, tick } = setup();
  engine.down([f(100, 270)], 0);
  tick(230);
  engine.move([f(395, 400)], 300);
  for (let turn = 0; turn < 20; turn += 1) tick();
  assert.ok(engine.view.x < -100);
  const { x } = engine.state('b');
  near(x * engine.view.zoom + engine.view.x, 395 - 80, 1e-6);
  engine.up([], [f(395, 400)], 900);
  const { x: stays } = engine.view;
  tick();
  tick();
  assert.equal(engine.view.x, stays);
});

test('a tap selects, and one beside everything selects nothing', () => {
  const { engine, calls, f } = setup();
  engine.down([f(100, 60)], 0);
  engine.up([], [f(102, 61)], 60);
  engine.down([f(390, 700)], 100);
  engine.up([], [f(390, 700)], 160);
  assert.deepEqual(calls.selected, ['a', null]);
});

test('nothing can be changed when it is read only', () => {
  const { engine, calls, f, tick } = setup(SMALL, { readOnly: true });
  engine.down([f(100, 270)], 0);
  tick(400);
  engine.move([f(100, 320)], 420);
  engine.up([], [f(100, 320)], 640);
  assert.equal(engine.connect('b', 'c'), false);
  assert.deepEqual([calls.changes, engine.hit({ x: 132, y: 304 }).port], [[], null]);
});

const large = (count) => ({ nodes: Array.from({ length: count }, (_, at) => card(`n${at}`, (at % 12) * 312, Math.floor(at / 12) * 112)), edges: Array.from({ length: count - 1 }, (_, at) => line(`n${at}`, `n${at + 1}`)) });

test('at 100% what is drawn depends on the screen, not on the workflow', () => {
  const [some, many] = [300, 2000].map((count) => {
    const { engine, home } = setup(large(count));
    engine.drawn = { groups: new Map(), notes: new Map(), nodes: new Map(), edges: new Map() }; // As if it had been opened here.
    home({ x: -900, y: -900, zoom: 1 });
    return [engine.drawn.nodes.size, engine.drawn.edges.size];
  });
  assert.deepEqual(some, many);
  assert.ok(some[0] > 0 && some[0] < 60, String(some));
});

test('steps come a few at a time, those that can be seen first, and leave when all is quiet', () => {
  const { engine, home, tick, settle, f } = setup(large(300));
  home({ x: -900, y: -900, zoom: 1 });
  engine.down([f(100, 300), f(300, 500, 2)], 0);
  engine.move([f(190, 390), f(210, 410, 2)], 16);
  let before = engine.drawn.nodes.size;
  for (let turn = 0; turn < 40; turn += 1) {
    tick();
    assert.ok(engine.drawn.nodes.size - before <= 24);
    before = engine.drawn.nodes.size;
  }
  const area = geometry.seen(engine.view, PHONE);
  engine.props.graph.nodes.forEach(({ id }) => geometry.overlap(engine.state(id), area) && assert.equal(engine.drawn.nodes.get(id), 'low'));
  engine.move([f(100, 300), f(300, 500, 2)], 900);
  for (let turn = 0; turn < 20; turn += 1) tick();
  const most = engine.drawn.nodes.size;
  assert.equal(most, 300, 'none leaves while the fingers move');
  engine.up([], [f(100, 300), f(300, 500, 2)], 1000);
  settle();
  assert.ok(engine.drawn.nodes.size < 150 + 60, `${engine.drawn.nodes.size}`);
  const now = geometry.seen(engine.view, PHONE);
  engine.props.graph.nodes.forEach(({ id }) => geometry.overlap(engine.state(id), now) && assert.equal(engine.drawn.nodes.get(id), 'full'));
});

test('what was drawn a moment ago is not taken away and drawn again', () => {
  const { engine, home, settle, f } = setup(large(140));
  home({ x: 0, y: 0, zoom: 0.1 });
  assert.equal(engine.drawn.nodes.size, 140);
  engine.down([f(190, 390), f(210, 410, 2)], 0);
  engine.move([f(50, 250), f(350, 550, 2)], 16);
  engine.up([], [f(50, 250), f(350, 550, 2)], 32);
  settle();
  assert.equal(engine.drawn.nodes.size, 140);
});

test('fewer steps come at once when frames take long', () => {
  const { engine, tick, frames } = setup(large(300));
  engine.drawn = { groups: new Map(), notes: new Map(), nodes: new Map(), edges: new Map() };
  engine.view = { x: 0, y: 0, zoom: 0.1 };
  engine.fill(true);
  const came = [];
  while (frames()) {
    const before = engine.drawn.nodes.size;
    tick(80);
    came.push(engine.drawn.nodes.size - before);
  }
  assert.equal(engine.drawn.nodes.size, 300);
  assert.equal(Math.max(...came.slice(3)), 6, came.join());
});

test('cards with text come fewer at a time than small ones', () => {
  for (const [zoom, most] of [[0.1, 24], [0.52, 8]]) {
    const { engine, tick, frames } = setup(large(300));
    engine.drawn = { groups: new Map(), notes: new Map(), nodes: new Map(), edges: new Map() };
    engine.view = { x: 0, y: 0, zoom };
    engine.fill(true);
    let before = engine.drawn.nodes.size;
    while (frames()) {
      assert.ok(engine.drawn.nodes.size - before <= most, `${engine.drawn.nodes.size - before} at ${zoom}`);
      before = engine.drawn.nodes.size;
      tick();
    }
  }
});

test('steps are drawn in small blocks, and stay in theirs', () => {
  const { engine, home, tick, frames, give } = setup(large(300));
  engine.view = { x: 0, y: 0, zoom: 0.1 };
  engine.fill(true);
  const homes = new Map();
  const look = () => {
    for (const kind of ['nodes', 'edges']) {
      const ids = engine.blocks[kind].flatMap(({ key, items }) => {
        assert.ok(items.length > 0 && items.length <= 20);
        items.forEach(([id, detail]) => {
          assert.equal(engine.drawn[kind].get(id), detail);
          if (homes.has(id)) assert.equal(homes.get(id), key, 'it did not change its block');
          homes.set(id, key);
        });
        return items.map(([id]) => id);
      });
      assert.deepEqual([...ids].sort(), [...engine.drawn[kind].keys()].sort());
    }
  };
  while (frames()) { tick(); look(); }
  const before = engine.blocks.nodes;
  assert.ok(before.length <= 16);
  // One that changes does not touch the other blocks.
  const { nodes, edges } = large(300);
  give({ graph: { nodes: engine.props.graph.nodes.filter(({ id }) => id !== 'n5'), edges } });
  while (frames()) tick();
  assert.equal(nodes.length - engine.drawn.nodes.size, 1);
  assert.equal(engine.blocks.nodes.filter((block, at) => block !== before[at]).length, 1);
  home();
});

test('a step that is gone while it is held', () => {
  const { engine, f, tick, give, settle } = setup();
  engine.down([f(100, 270)], 0);
  tick(230);
  engine.move([f(140, 300)], 260);
  give({ graph: { nodes: [SMALL.nodes[0]], edges: SMALL.edges } });
  settle();
  engine.move([f(160, 310)], 280);
  engine.up([], [f(160, 310)], 300);
  assert.equal(engine.state('b'), null);
  assert.deepEqual([[...engine.drawn.nodes.keys()], [...engine.drawn.edges.keys()]], [['a'], []]);
});

test('turning the phone keeps the middle in the middle', () => {
  const { engine, home } = setup(large(300));
  home({ x: -900, y: -900, zoom: 0.8 });
  const before = geometry.toCanvas({ x: 200, y: 400 }, engine.view);
  engine.resize({ width: 800, height: 400 });
  const after = geometry.toCanvas({ x: 400, y: 200 }, engine.view);
  near(before.x, after.x);
  near(before.y, after.y);
});

test('an empty workflow, one that points nowhere, and one with a line to itself', () => {
  for (const graph of [{ nodes: [], edges: [] }, { nodes: [card('a', 0, 0)], edges: [line('a', 'gone'), line('a', 'a')] }]) {
    const { engine, f, settle } = setup(graph);
    engine.fit();
    engine.down([f(200, 200)], 0);
    engine.move([f(200, 260)], 16);
    engine.up([], [f(200, 260)], 32);
    settle();
    assert.ok(Object.values(engine.view).every(Number.isFinite), JSON.stringify(engine.view));
  }
});

test('any fingers in any order leave a sound workflow', () => {
  let seed = Number(process.env.SEED) || 1;
  const random = (most) => (seed = (seed * 48271) % 2147483647) % most;
  for (let round = 0; round < 60; round += 1) {
    const { engine, f, tick, props, settle, driver } = setup(large(40), { snap: 4 });
    let fingers = [];
    let time = 0;
    for (let turn = 0; turn < 120; turn += 1) {
      time += 16;
      const what = random(10);
      if (what < 2 && fingers.length < 3) {
        const id = [1, 2, 3].find((one) => !fingers.some((finger) => finger.id === one));
        fingers = [...fingers, f(random(400), random(800), id)];
        engine.down(fingers, time);
      } else if (what < 7 && fingers.length) {
        fingers = fingers.map(({ x, y, id }) => f(x + random(81) - 40, y + random(81) - 40, id));
        engine.move(fingers, time);
      } else if (what === 7 && fingers.length) {
        const [gone, ...left] = fingers;
        fingers = left;
        engine.up(left, [gone], time);
      } else if (what === 8 && !random(6)) {
        engine.cancel();
        fingers = [];
      } else if (driver.asked) {
        const answer = driver.asked;
        driver.asked = null;
        answer({ ...engine.view, x: engine.view.x + random(9) - 4 });
      }
      tick(random(3) ? 16 : 240);
      assert.ok(Object.values(engine.view).every(Number.isFinite));
      props().graph.edges.forEach(({ id, from, to }) => assert.deepEqual(engine.route(id), geometry.routeEdge(engine.state(from), engine.state(to))));
    }
    while (fingers.length) { const [gone, ...left] = fingers; engine.up((fingers = left), [gone], (time += 16)); }
    settle();
    const { nodes, edges } = props().graph;
    assert.equal(nodes.length, 40);
    assert.equal(new Set(edges.map(({ id }) => id)).size, edges.length);
    assert.equal(new Set(edges.map(({ from, to }) => `${from}>${to}`)).size, edges.length);
    nodes.forEach(({ id, x, y }) => assert.deepEqual([engine.state(id).x, engine.state(id).y, engine.state(id).isHeld], [x, y, false]));
    assert.equal(engine.draft, null);
  }
});

const NOTED = { ...SMALL, notes: [{ id: 'n', x: 270, y: 500, width: 120, height: 100, text: 'Hello' }] };
/** Puts a finger down, moves it there in a few steps and lifts it. */
const pull = ({ engine, f, tick, at }, from, to, wait = 0) => {
  engine.down([f(...from)], at());
  if (wait) tick(wait);
  for (const part of [0.3, 0.7, 1]) { tick(); engine.move([f(from[0] + (to[0] - from[0]) * part, from[1] + (to[1] - from[1]) * part)], at()); }
  tick(80);
  engine.up([], [f(...to)], at());
};
const tap = ({ engine, f, at }, x, y) => { engine.down([f(x, y)], at()); engine.up([], [f(x, y)], at() + 40); };

test('several selected steps move together, with their lines', () => {
  const all = setup(SMALL, { snap: 4 });
  const { engine, give, props, calls } = all;
  give({ selection: { kind: 'step', ids: ['a', 'b'] } });
  engine.down([all.f(100, 260)], 0);
  engine.move([all.f(141, 300)], 16);
  assert.deepEqual([engine.state('a').x, engine.state('a').isHeld, engine.state('c').isHeld], [61, true, false]);
  assert.deepEqual(engine.route('a-b'), geometry.routeEdge(engine.state('a'), engine.state('b')));
  engine.up([], [all.f(141, 300)], 32);
  assert.deepEqual(props().graph.nodes.map(({ x, y }) => [x, y]), [[60, 80], [60, 280], [20, 440]]);
  assert.deepEqual(calls.changes, [{ kind: 'move', ids: ['a', 'b'] }]);
  assert.deepEqual(calls.selected, [], 'they stay selected');
  // Another one, held, is moved alone.
  pull(all, [100, 460], [120, 480], 230);
  assert.deepEqual(calls.selected, ['c']);
  assert.deepEqual([props().graph.nodes[2].x, props().graph.nodes[0].x], [40, 60]);
});

test('a step that is held and let go of stays, also beside the grid', () => {
  const all = setup({ nodes: [card('a', 21, 43)], edges: [] }, { snap: 4 });
  all.engine.down([all.f(100, 60)], 0);
  all.tick(230);
  all.engine.up([], [all.f(100, 60)], 300);
  assert.deepEqual([all.calls.changes, all.engine.state('a').isHeld], [[], false]);
});

test('taps add and take away, and a frame selects what it touches', () => {
  const all = setup(SMALL, { isSelecting: true });
  const { calls, engine } = all;
  for (const y of [60, 260, 260, 60]) tap(all, 100, y);
  assert.deepEqual(calls.selected, ['a', 'a+b', 'a', null]);
  // On a port too: here it draws no line.
  tap(all, 132, 304);
  assert.equal(calls.selected.pop(), 'b');
  tap(all, 380, 700);
  assert.equal(calls.selected.length, 4, 'a tap beside does not lose them');
  engine.down([all.f(380, 420)], 1000);
  engine.move([all.f(200, 460)], 1016);
  assert.deepEqual(engine.frame, { x: 200, y: 420, width: 180, height: 40 });
  engine.up([], [all.f(200, 460)], 1032);
  assert.equal(calls.selected.pop(), 'b+c');
  assert.equal(engine.frame, null);
  // Two fingers still move the canvas.
  const { x } = engine.view;
  engine.down([all.f(100, 600), all.f(300, 600, 2)], 2000);
  engine.move([all.f(150, 600), all.f(350, 600, 2)], 2016);
  assert.equal(engine.view.x, x + 50);
});

test('a line is selected near it, and its plus adds a step', () => {
  const added = [];
  const all = setup(SMALL, { onAddToLine: (id) => added.push(id) });
  const { calls, engine, give } = all;
  tap(all, 145, 165);
  assert.deepEqual(calls.selected, ['a-b']);
  assert.equal(engine.lineState('a-b').isSelected, true);
  assert.deepEqual(engine.plus(), { id: 'a-b', at: geometry.middle(engine.route('a-b')) });
  tap(all, 135, 175);
  assert.deepEqual([added, calls.selected.length], [['a-b'], 1]);
  give({ readOnly: true });
  assert.equal(engine.plus(), null);
  tap(all, 300, 165);
  assert.equal(calls.selected[1], null);
});

test('a second tap opens, and one on nothing tells nothing twice', () => {
  const opened = [];
  const all = setup(NOTED, { onOpen: (selection) => opened.push(selection) });
  tap(all, 100, 60);
  tap(all, 100, 60);
  tap(all, 300, 550);
  tap(all, 300, 550);
  assert.deepEqual(opened, [{ kind: 'step', ids: ['a'] }, { kind: 'note', ids: ['n'] }]);
  tap(all, 390, 780);
  tap(all, 390, 780);
  assert.deepEqual(all.calls.selected, ['a', 'n', null]);
});

test('a note is moved like a step, and is under the steps', () => {
  const all = setup({ ...NOTED, notes: [{ id: 'n', x: 10, y: 430, text: '' }] });
  pull(all, [100, 460], [120, 480], 230);
  assert.deepEqual(all.calls.changes[0], { kind: 'move', ids: ['c'] });
  pull(all, [100, 535], [130, 545], 230);
  assert.deepEqual(all.calls.changes[1], { kind: 'move', ids: ['n'] });
  assert.deepEqual(all.props().graph.notes[0], { id: 'n', x: 40, y: 440, text: '' });
  assert.equal(all.engine.drawn.notes.get('n'), 'full');
});

test('a line let go of on empty canvas asks for a step, one pulled a little or beside a step does not', () => {
  const drops = [];
  const all = setup(SMALL, { onDropLine: (drop) => drops.push(drop), canConnect: () => false });
  pull(all, [132, 304], [140, 320]);
  pull(all, [132, 304], [140, 440]);
  assert.deepEqual(drops, []);
  pull(all, [132, 304], [300, 600]);
  assert.deepEqual(drops, [{ from: 'b', at: { x: 300, y: 600 }, isError: false }]);
  assert.deepEqual(all.calls.changes, []);
});

test('a step with an error line has a second port', () => {
  const graph = { ...SMALL, nodes: SMALL.nodes.map((node) => (node.id === 'a' ? { ...node, onError: { then: 'branch' } } : node)) };
  const all = setup(graph, { stepTypes: [{ type: 'step', label: 'Step', errorHandling: true }] });
  const { engine, props } = all;
  assert.deepEqual([engine.state('a').look.hasErrorPort, engine.state('b').look.hasErrorPort], [true, false]);
  assert.deepEqual(engine.hit({ x: 250, y: 74 }), { port: 'a', isError: true, node: null, note: null });
  engine.down([all.f(244, 72)], 0);
  engine.move([all.f(300, 300)], 16);
  assert.equal(engine.draft.isError, true);
  engine.move([all.f(200, 470)], 32);
  assert.deepEqual(engine.draft.route, geometry.routeErrorEdge(engine.state('a'), engine.state('c')));
  engine.up([], [all.f(200, 470)], 48);
  const { id, ...edge } = props().graph.edges[1];
  assert.deepEqual(edge, { from: 'a', to: 'c', onError: true, tone: 'danger', label: 'On error' });
  assert.deepEqual(engine.route(id), geometry.routeErrorEdge(engine.state('a'), engine.state('c')));
});

test('a step tells what its type says, and hears of other types, names and problems', () => {
  const stepTypes = [{ type: 'step', label: 'Any', description: 'Does it', tone: 'green', icon: 'bolt', kind: 'condition' }];
  const { engine, give } = setup({ nodes: [{ id: 'a', type: 'step', x: 0, y: 0 }, card('b', 0, 200)], edges: [line('a', 'b')] }, { stepTypes });
  const told = [];
  for (const id of ['a', 'b']) engine.subscribe(`node:${id}`, () => told.push(id));
  const { look } = engine.state('a');
  assert.deepEqual([look.title, look.description, look.tone, look.icon, look.kind, look.issues], ['Any', 'Does it', 'green', 'bolt', 'condition', []]);
  give({ issues: [{ nodeId: 'b', message: 'Bad' }, { message: 'All of it' }] });
  assert.deepEqual([told, engine.state('b').look.issues[0].message], [['b'], 'Bad']);
  give({ issues: [{ nodeId: 'b', message: 'Bad' }] });
  assert.deepEqual(told, ['b'], 'the same problems are no news');
  give({ rules: rulesOf({ stepTypes: [{ type: 'step', label: 'Other' }] }) });
  assert.equal(engine.state('a').look.title, 'Other');
  give({ graph: { ...engine.props.graph, nodes: engine.props.graph.nodes.map((node) => ({ ...node, disabled: true })) } });
  assert.deepEqual([engine.state('a').look.isDisabled, engine.state('a').look.description], [true, 'Turned off']);
});

test('the content of a step is the same object while it is moved', () => {
  const all = setup();
  const { look } = all.engine.state('b');
  all.engine.down([all.f(100, 270)], 0);
  all.tick(230);
  all.engine.move([all.f(140, 300)], 300);
  assert.equal(all.engine.state('b').look, look);
});

test('a step that is on its way is shown when it comes', () => {
  const { engine, give, driver } = setup();
  engine.reveal('z');
  assert.equal(driver.glides.length, 0);
  give({ graph: { ...SMALL, nodes: [...SMALL.nodes, card('z', 2000, 3000)] } });
  assert.equal(driver.glides.length, 1);
  engine.reveal('a');
  assert.equal(driver.glides.length, 1, 'it can be seen as it is');
});

test('a short line can be tapped between two steps', () => {
  const all = setup({ nodes: [card('a', 0, 0), card('b', 0, 104)], edges: [line('a', 'b')] });
  for (const y of [78, 84, 90]) {
    tap(all, 112, y);
    assert.equal(all.calls.selected.pop(), 'a-b', `at ${y}`);
    all.give({ selection: null });
  }
  tap(all, 112, 68);
  assert.equal(all.calls.selected.pop(), 'a');
});

test('hidden and shown again, the canvas is where it was', () => {
  const { engine } = setup();
  engine.view = { x: 33, y: -44, zoom: 1.3 };
  engine.resize({ width: 0, height: 0 });
  engine.resize(PHONE);
  assert.deepEqual(engine.view, { x: 33, y: -44, zoom: 1.3 });
});

test('news of a run is drawn together, less often under a finger, and the last is never lost', () => {
  const run = (count) => ({ id: 'r', steps: Object.fromEntries(['a', 'b', 'c'].slice(0, count).map((id) => [id, { status: 'success', startedAt: 0 }])) });
  const { engine, give, tick, late, f, at } = setup(SMALL, { run: run(0) });
  const done = () => ['a', 'b', 'c'].filter((id) => engine.state(id).look.run?.status === 'success').join('');
  late(1000);
  give({ run: run(1) });
  assert.equal(done(), 'a', 'at once after a pause');
  give({ run: run(2) });
  assert.equal(done(), 'a');
  give({ run: run(3) });
  tick(100);
  assert.equal(done(), 'abc');
  give({ run: run(1) });
  engine.down([f(300, 700)], at());
  engine.move([f(200, 600)], at());
  tick(100);
  late(100);
  give({ run: run(2) });
  tick(16);
  assert.notEqual(done(), 'ab', 'a finger moves the canvas');
  tick(1000);
  assert.equal(done(), 'ab');
  // Another run is no news of this one.
  give({ run: { ...run(3), id: 'other' } });
  assert.equal(done(), 'abc');
  give({ run: null });
  assert.equal(engine.state('a').look.run, null);
});
