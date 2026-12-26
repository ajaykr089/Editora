// Runs the built package, as an app gets it, with stand-ins for the two native libraries: every
// react-native-svg element is drawn as the DOM element of the same name, and its props are recorded.
const assert = require('node:assert/strict');
const { readFileSync, readdirSync } = require('node:fs');
const Module = require('node:module');
const { join } = require('node:path');
const { beforeEach, test } = require('node:test');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

const root = join(__dirname, '..');
const native = { Platform: { OS: 'ios' }, I18nManager: { isRTL: false, getConstants: () => ({ isRTL: native.I18nManager.isRTL }) } };
let drawn = [];
const element = (tag) => ({ children, ...props }) => {
  drawn.push({ tag, ...props });
  return React.createElement(tag, null, children);
};
const Svg = class extends React.Component {
  render() {
    return element('svg')(this.props);
  }
};
const svg = { __esModule: true, default: Svg };
for (const name of ['Circle', 'Ellipse', 'G', 'Line', 'Path', 'Polygon', 'Polyline', 'Rect']) svg[name] = element(name.toLowerCase());

const load = Module._load;
Module._load = function (request, ...rest) {
  if (request === 'react-native') return native;
  if (request === 'react-native-svg') return svg;
  return load.call(this, request, ...rest);
};

const loadedIcons = () => Object.keys(require.cache).filter((file) => file.startsWith(join(root, 'icons'))).length;
const icons = require(root);
const loadedByRoot = loadedIcons();

const h = React.createElement;
function draw(node) {
  drawn = [];
  const html = renderToStaticMarkup(node);
  return { html, svg: drawn.find((item) => item.tag === 'svg'), shapes: drawn.filter((item) => item.tag !== 'svg' && item.tag !== 'g'), groups: drawn.filter((item) => item.tag === 'g') };
}
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} is not ${expected}`);

beforeEach(() => {
  native.Platform.OS = 'ios';
  native.I18nManager.isRTL = false;
});

test('importing the package loads no icon, and using one loads one', () => {
  assert.equal(loadedByRoot, 0);
  assert.ok(icons.CheckIcon);
  assert.equal(loadedIcons(), 1);
});

test('the provider and defineIcon have entries of their own, and share the provider with the icons', () => {
  const { IconProvider } = require(join(root, 'provider'));
  assert.equal(IconProvider, icons.IconProvider);
  assert.equal(require(join(root, 'define')).defineIcon, icons.defineIcon);
  const { exports } = require('../package.json');
  for (const entry of ['provider', 'define']) assert.equal(join(root, entry, require(`../${entry}/package.json`).main), join(root, exports[`./${entry}`].default));
});

test('every icon of @editora/icons is there: as a file, an export, a name and typings, and it draws', () => {
  const source = readFileSync(join(root, '../icons/src/names.ts'), 'utf8');
  const names = [...source.matchAll(/^ {2}\| '([^']+)'/gm)].map((match) => match[1]).sort();
  assert.ok(names.length > 500);
  assert.deepEqual([...icons.iconNames].sort(), names);
  assert.deepEqual(readdirSync(join(root, 'icons')).filter((file) => file.endsWith('.js')).map((file) => file.slice(0, -3)).sort(), names);
  const typings = readFileSync(join(root, 'dist/types/index.d.ts'), 'utf8');
  for (const name of names) {
    const Component = icons.getIconComponent(name);
    const file = require(join(root, 'icons', name));
    assert.equal(file.default, Component);
    assert.equal(icons[Component.displayName], Component);
    assert.ok(typings.includes(`{ ${Component.displayName} } from '../../icons/${name}'`));
    for (const variant of ['outline', 'solid', 'duotone']) {
      const { shapes } = draw(h(Component, { variant, color: 'red' }));
      assert.ok(shapes.length, `${name} ${variant} draws nothing`);
      for (const shape of shapes) {
        assert.ok(!JSON.stringify(shape).includes('currentColor'), `${name} ${variant} leaves currentColor`);
        assert.ok(shape.fill === 'red' || shape.stroke === 'red', `${name} ${variant} has a shape without the color`);
        if (shape.stroke === 'red') assert.ok(shape.strokeWidth > 0, `${name} ${variant} has a line without a width`);
      }
    }
  }
});

test('the ES module build has the same exports', () => {
  const esm = readFileSync(join(root, 'dist/esm/index.js'), 'utf8');
  const main = readFileSync(join(root, 'dist/esm/main.js'), 'utf8');
  for (const name of Object.keys(icons)) assert.match(name.endsWith('Icon') && name !== 'Icon' && name !== 'defineIcon' ? esm : main, new RegExp(`\\b${name}\\b`));
});

test('defaults: 24 points, black, a line 1.5 points wide', () => {
  const { svg, shapes, groups } = draw(h(icons.CheckIcon));
  assert.equal(svg.width, 24);
  assert.equal(svg.viewBox, '0 0 24 24');
  assert.deepEqual(groups[0].transform, [1.6, 0, 0, 1.6, 0, 0]);
  assert.equal(shapes[0].stroke, 'black');
  close(shapes[0].strokeWidth * 1.6, 1.5);
});

test('a line keeps its width at every size', () => {
  for (const size of [12, 24, 48, 96]) {
    const { shapes } = draw(h(icons.CheckIcon, { size, strokeWidth: 2 }));
    close(shapes[0].strokeWidth * 1.6 * (size / 24), 2);
  }
  assert.equal(draw(h(icons.CheckIcon, { strokeWidth: 0 })).shapes[0].strokeWidth, 0);
});

test('a size that is not a positive number falls back', () => {
  for (const size of [0, -4, NaN, '32']) assert.equal(draw(h(icons.CheckIcon, { size })).svg.width, 24);
});

test('line width: prop, then weight, then the provider', () => {
  const width = (props, provider) => draw(h(icons.IconProvider, provider, h(icons.CheckIcon, props))).shapes[0].strokeWidth * 1.6;
  close(width({ strokeWidth: 3, iconWeight: 'thin' }, { strokeWidth: 2 }), 3);
  close(width({ iconWeight: 'thin' }, { strokeWidth: 2 }), 1.25);
  close(width({}, { strokeWidth: 2, iconWeight: 'thin' }), 2);
  close(width({}, { iconWeight: 'bold' }), 1.75);
});

test('a provider inside another changes only what it sets', () => {
  const inside = (outer, inner) => draw(h(icons.IconProvider, outer, h(icons.IconProvider, inner, h(icons.CheckIcon))));
  const { svg, shapes } = inside({ size: 32, color: 'red', strokeWidth: 2 }, { color: 'blue' });
  assert.equal(svg.width, 32);
  assert.equal(shapes[0].stroke, 'blue');
  close(inside({ strokeWidth: 3 }, { iconWeight: 'thin' }).shapes[0].strokeWidth * 1.6, 1.25);
});

test('variants: solid is filled, and an icon without one draws its outline', () => {
  assert.equal(draw(h(icons.CheckIcon, { variant: 'solid' })).shapes[0].fill, 'black');
  assert.equal(draw(h(icons.PlusIcon, { variant: 'solid' })).html, draw(h(icons.PlusIcon)).html);
});

test('duotone uses the second color, and the first when there is none', () => {
  const name = icons.iconNames.find((item) => readFileSync(join(root, 'icons', `${item}.js`), 'utf8').includes('"tone":"secondary"'));
  const paint = (props) => draw(h(icons.Icon, { name, variant: 'duotone', color: 'red', ...props })).shapes.flatMap((s) => [s.fill, s.stroke]);
  assert.ok(paint({ secondaryColor: 'blue' }).includes('blue'));
  assert.ok(paint({}).includes('red'));
  assert.ok(!draw(h(icons.Icon, { name, variant: 'duotone' })).shapes.some((shape) => 'tone' in shape));
});

test('a color can be a PlatformColor object', () => {
  const color = { semantic: ['label'] };
  assert.equal(draw(h(icons.CheckIcon, { color })).shapes[0].stroke, color);
});

test('icons that point somewhere follow the direction of the app', () => {
  const Arrow = icons.defineIcon({ name: 'go', rtlMirror: true, variants: { outline: { nodes: [{ tag: 'path', attrs: { d: 'M4 12h16' } }] } } });
  const mirrored = (node) => draw(node).groups.some((group) => group.transform[0] === -1);
  assert.equal(mirrored(h(Arrow)), false);
  native.I18nManager.isRTL = true;
  assert.equal(mirrored(h(Arrow)), true);
  assert.equal(mirrored(h(Arrow, { rtl: false })), false);
  assert.equal(mirrored(h(icons.IconProvider, { rtl: false }, h(Arrow))), false);
  assert.equal(mirrored(h(icons.CheckIcon)), false);
});

test('rotate turns clockwise about the middle, flipped or not', () => {
  const point = (props, [x, y]) => {
    const m = draw(h(icons.PlusIcon, props)).groups[0].transform;
    return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]].map(Math.round);
  };
  assert.deepEqual(point({ rotate: 90 }, [12, 0]), [24, 12]);
  assert.deepEqual(point({ rotate: 90, flip: 'horizontal' }, [12, 0]), [24, 12]);
  assert.deepEqual(point({ flip: 'both' }, [1, 2]), [23, 22]);
  assert.equal(draw(h(icons.PlusIcon, { rotate: 360 })).groups.length, 1);
});

test('screen readers skip an icon without a label and read one with it', () => {
  const plain = draw(h(icons.CheckIcon)).svg;
  assert.equal(plain.accessible, false);
  assert.equal(plain.accessibilityElementsHidden, true);
  assert.equal(plain.importantForAccessibility, 'no-hide-descendants');
  for (const props of [{ label: 'Done' }, { accessibilityLabel: 'Done' }]) {
    const { svg } = draw(h(icons.CheckIcon, props));
    assert.equal(svg.accessible, true);
    assert.equal(svg.accessibilityRole, 'image');
    assert.equal(svg.accessibilityLabel, 'Done');
  }
  native.Platform.OS = 'web';
  assert.equal(draw(h(icons.CheckIcon)).svg['aria-hidden'], true);
  const web = draw(h(icons.CheckIcon, { label: 'Done' })).svg;
  assert.equal(web.role, 'img');
  assert.equal(web['aria-label'], 'Done');
  assert.ok(!('accessible' in web));
});

test('Icon: a name, an alias, and nothing for an unknown name', () => {
  assert.equal(draw(h(icons.Icon, { name: 'check' })).html, draw(h(icons.CheckIcon)).html);
  assert.equal(icons.getIconComponent('close'), icons.XIcon);
  for (const name of ['no-such-icon', 'constructor', '__proto__', '']) assert.equal(draw(h(icons.Icon, { name })).html, '');
});

test('your own icon: view box, transforms and dashes', () => {
  const Mine = icons.defineIcon({
    name: 'my-icon',
    viewBox: '10 20 100 100',
    variants: { outline: { nodes: [{ tag: 'g', attrs: { transform: 'translate(10, 5) rotate(90) scale(2)' }, children: [{ tag: 'path', attrs: { d: 'M0 0h9', strokeDasharray: '4 2' } }] }] } },
  });
  assert.equal(Mine.displayName, 'MyIconIcon');
  const { svg, shapes, groups } = draw(h(Mine, { size: 50, strokeWidth: 3 }));
  assert.equal(svg.viewBox, '10 20 100 100');
  assert.deepEqual(groups[0].transform.map(Math.round), [0, 2, -2, 0, 10, 5]);
  close(shapes[0].strokeWidth, 3);
  shapes[0].strokeDasharray.forEach((dash, index) => close(dash, [4, 2][index]));
});

test('other props and the ref reach the Svg', () => {
  const { svg } = draw(h(icons.CheckIcon, { testID: 'tick', style: { margin: 4 } }));
  assert.equal(svg.testID, 'tick');
  assert.deepEqual(svg.style, { margin: 4 });
});
