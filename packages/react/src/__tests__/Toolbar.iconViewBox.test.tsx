import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { Toolbar } from '../components/Toolbar';

// Toolbar icons are drawn at 20px by the stylesheet. An icon with width="24" height="24" and no viewBox was
// cropped to that box instead of scaled into it (the Word and PDF export arrows lost their bottom edge), so the
// toolbar gives such an icon the viewBox its own size implies.
const ITEMS = [
  { label: 'No viewBox', command: 'noViewBox', icon: '<svg width="24" height="24" focusable="false"><path d="M0 0h24v24H0z"></path></svg>' },
  { label: 'Own viewBox', command: 'ownViewBox', icon: '<svg width="24" height="24" viewBox="0 0 32 32"></svg>' },
  { label: 'No size', command: 'noSize', icon: '<svg><path d="M0 0h4v4H0z"></path></svg>' },
] as any;

const editorStub = { pluginManager: { getToolbarItems: () => [] } } as any;

const svgOf = (container: HTMLElement, command: string) =>
  container.querySelector(`[data-command="${command}"] svg`) as SVGSVGElement;

afterEach(cleanup);

describe('toolbar icon viewBox', () => {
  it('scales an icon that has a size but no viewBox instead of cropping it', () => {
    const { container } = render(<Toolbar editor={editorStub} itemsOverride={ITEMS} showMoreOptions={false} />);
    const svg = svgOf(container, 'noViewBox');
    expect(svg.getAttribute('viewBox')).toBe('0 0 24 24');
    expect(svg.getAttribute('focusable')).toBe('false');
    expect(svg.querySelector('path')).not.toBeNull();
  });

  it("keeps an icon's own viewBox and leaves a sizeless icon alone", () => {
    const { container } = render(<Toolbar editor={editorStub} itemsOverride={ITEMS} showMoreOptions={false} />);
    expect(svgOf(container, 'ownViewBox').getAttribute('viewBox')).toBe('0 0 32 32');
    expect(svgOf(container, 'noSize').hasAttribute('viewBox')).toBe(false);
  });
});
