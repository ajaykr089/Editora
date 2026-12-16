import { afterEach, describe, expect, it } from 'vitest';
import { ToolbarRenderer } from '../ToolbarRenderer';

// Toolbar icons are drawn at 20px by the stylesheet. An icon with width="24" height="24" and no viewBox
// was cropped to that 20px box instead of scaled into it: the Word and PDF export arrows lost their bottom
// edge and every such glyph sat off-centre. The renderer gives such an icon the viewBox its size implies.

const PLUGIN = {
  name: 'icons',
  toolbar: [
    { label: 'No viewBox', command: 'noViewBox', icon: '<svg width="24" height="24"><path d="M0 0h24v24H0z"></path></svg>' },
    { label: 'Own viewBox', command: 'ownViewBox', icon: '<svg width="24" height="24" viewBox="0 0 32 32"></svg>' },
    { label: 'No size', command: 'noSize', icon: '<svg><path d="M0 0h4v4H0z"></path></svg>' },
    {
      label: 'Menu',
      command: 'menu',
      type: 'inline-menu',
      icon: '<svg width="16" height="20"></svg>',
      options: [{ label: 'One', value: '1' }],
    },
  ],
} as any;

let host: HTMLElement;
let renderer: ToolbarRenderer;

afterEach(() => {
  renderer.destroy?.();
  host.remove();
});

function render() {
  host = document.createElement('div');
  document.body.appendChild(host);
  renderer = new ToolbarRenderer({ items: 'noViewBox ownViewBox noSize menu' }, [PLUGIN]);
  renderer.render(host);
}

const svgOf = (command: string) => host.querySelector(`[data-command="${command}"] svg`) as SVGSVGElement;

describe('toolbar icon viewBox', () => {
  it('scales an icon that has a size but no viewBox instead of cropping it', () => {
    render();
    expect(svgOf('noViewBox').getAttribute('viewBox')).toBe('0 0 24 24');
  });

  it("keeps an icon's own viewBox", () => {
    render();
    expect(svgOf('ownViewBox').getAttribute('viewBox')).toBe('0 0 32 32');
  });

  it('leaves an icon with neither size nor viewBox alone', () => {
    render();
    expect(svgOf('noSize').hasAttribute('viewBox')).toBe(false);
  });

  it('fixes inline-menu trigger icons too', () => {
    render();
    const svg = host.querySelector('.editora-toolbar-inline-menu > button svg') as SVGSVGElement;
    expect(svg.getAttribute('viewBox')).toBe('0 0 16 20');
  });
});
