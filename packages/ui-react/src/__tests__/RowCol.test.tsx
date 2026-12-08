import * as React from 'react';
import { render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { Col, Row } from '../components';
import { Col as ServerCol, Row as ServerRow } from '../server';

describe('Row and Col', () => {
  it('map props to the ui-row / ui-col attributes', () => {
    const { container } = render(
      <Row columns={24} cols={{ initial: 1, md: 3 }} gap="md" rowGap={8} columnGap="2rem" align="center" justify="between" nowrap className="r">
        <Col span={{ initial: 24, lg: 8 }} md={12} offset={{ md: 2 }} order="last" align="end">a</Col>
        <Col>b</Col>
      </Row>
    );
    const row = container.querySelector('ui-row')!;
    expect(row.getAttribute('columns')).toBe('24');
    expect(row.getAttribute('cols')).toBe('{"initial":"1","md":"3"}');
    expect(row.getAttribute('gap')).toBe('md');
    expect(row.getAttribute('rowgap')).toBe('8px');
    expect(row.getAttribute('columngap')).toBe('2rem');
    expect(row.getAttribute('align')).toBe('center');
    expect(row.getAttribute('justify')).toBe('between');
    expect(row.hasAttribute('nowrap')).toBe(true);
    expect(row.getAttribute('class')).toBe('r');

    const [first, second] = Array.from(row.querySelectorAll('ui-col'));
    expect(first.getAttribute('span')).toBe('{"initial":"24","lg":"8"}');
    expect(first.getAttribute('md')).toBe('12');
    expect(first.getAttribute('offset')).toBe('{"md":"2"}');
    expect(first.getAttribute('order')).toBe('last');
    expect(first.getAttribute('align')).toBe('end');
    expect(second.getAttributeNames().filter((name) => name !== 'style')).toEqual([]);
  });

  it('leaves nowrap off when false and drops empty breakpoint objects', () => {
    const { container } = render(<Row nowrap={false} cols={{}} gap={{ md: undefined }} />);
    const row = container.querySelector('ui-row')!;
    expect(row.hasAttribute('nowrap')).toBe(false);
    expect(row.hasAttribute('cols')).toBe(false);
    expect(row.hasAttribute('gap')).toBe(false);
  });

  it('renders on the server without hooks or the DOM', () => {
    const html = renderToStaticMarkup(
      <ServerRow gap={{ initial: 'sm', lg: 24 }}>
        <ServerCol span={12} md={6}>x</ServerCol>
      </ServerRow>
    );
    expect(html).toBe('<ui-row gap="{&quot;initial&quot;:&quot;sm&quot;,&quot;lg&quot;:&quot;24px&quot;}"><ui-col span="12" md="6">x</ui-col></ui-row>');
  });

  it('registers the elements when deep-imported', async () => {
    await import('../components/Row');
    expect(customElements.get('ui-row')).toBeTruthy();
    expect(customElements.get('ui-col')).toBeTruthy();
  });
});
