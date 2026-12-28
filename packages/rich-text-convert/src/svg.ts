import type { ImageNode, Link } from './ast';
import { escapeAttr, escapeText, type HElement, type HNode } from './html-parser';

/** Names SVG writes with capitals, which HTML (and this package's parser) does not tell apart. */
const NAMES = new Map(
  ['viewBox', 'preserveAspectRatio', 'gradientUnits', 'gradientTransform', 'spreadMethod', 'clipPath', 'clipPathUnits', 'linearGradient', 'radialGradient', 'patternUnits', 'patternTransform', 'patternContentUnits', 'textPath', 'startOffset', 'textLength', 'lengthAdjust', 'markerWidth', 'markerHeight', 'markerUnits', 'refX', 'refY', 'maskUnits', 'maskContentUnits', 'pathLength', 'foreignObject', 'stdDeviation', 'filterUnits', 'primitiveUnits', 'baseFrequency', 'numOctaves', 'tableValues', 'feGaussianBlur', 'feOffset', 'feMerge', 'feMergeNode', 'feColorMatrix', 'feBlend', 'feFlood', 'feComposite', 'feDropShadow', 'feTurbulence', 'feComponentTransfer', 'feFuncA', 'feFuncR', 'feFuncG', 'feFuncB', 'feMorphology', 'feTile', 'feImage', 'feDisplacementMap', 'feConvolveMatrix', 'feDiffuseLighting', 'feSpecularLighting', 'feDistantLight', 'fePointLight', 'feSpotLight', 'stitchTiles', 'xChannelSelector', 'yChannelSelector', 'surfaceScale', 'diffuseConstant', 'specularConstant', 'specularExponent', 'limitingConeAngle', 'pointsAtX', 'pointsAtY', 'pointsAtZ', 'kernelMatrix', 'kernelUnitLength', 'edgeMode', 'targetX', 'targetY', 'preserveAlpha'].map((name) => [name.toLowerCase(), name]),
);
const named = (name: string) => NAMES.get(name) ?? name;

function markup(node: HNode, root = false, label = false): string {
  if (typeof node === 'string') return escapeText(node).replace(/&nbsp;/g, '&#160;');
  // Scripts and event handlers have no place in a picture.
  if (node.tag === 'script') return '';
  const attrs = Object.entries(node.attrs)
    .filter(([name]) => !/^on/.test(name) && !(root && /^xmlns/.test(name)))
    .map(([name, value]) => ` ${named(name)}="${escapeAttr(value).replace(/&nbsp;/g, '&#160;')}"`)
    .join('');
  const names = root ? ' xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"' : label && !node.attrs.xmlns ? ' xmlns="http://www.w3.org/1999/xhtml"' : '';
  return `<${named(node.tag)}${names}${attrs}>${node.children.map((child) => markup(child, false, node.tag === 'foreignobject')).join('')}</${named(node.tag)}>`;
}

const textOf = (node: HNode): string => (typeof node === 'string' ? node : node.children.map(textOf).join(''));

/** A drawing written in the page (`<svg>`) as an image; undefined for one marked as decoration. */
export function readSvg(element: HElement, link?: Link): ImageNode | undefined {
  if (element.attrs['aria-hidden'] === 'true' || !element.children.some((child) => typeof child !== 'string')) return undefined;
  const title = element.children.find((child): child is HElement => typeof child !== 'string' && child.tag === 'title');
  const alt = (element.attrs['aria-label'] ?? (title ? textOf(title) : '')).trim();
  return { type: 'image', src: `data:image/svg+xml,${encodeURIComponent(markup(element, true))}`, ...(alt ? { alt } : {}), ...(link ? { link } : {}) };
}
