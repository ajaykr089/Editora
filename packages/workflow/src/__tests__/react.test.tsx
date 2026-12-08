import { act, render } from '@testing-library/react';
import * as React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { editorialStepTypes } from '../presets';
import { WorkflowBuilder } from '../react';
import type { WorkflowBuilder as Builder } from '../builder';
import type { WorkflowGraph } from '../types';

const value: WorkflowGraph = {
  nodes: [
    { id: 'a', type: 'document-submitted', x: 0, y: 0 },
    { id: 'b', type: 'ai-review', x: 0, y: 112 },
  ],
  edges: [{ id: 'ab', from: 'a', to: 'b' }],
};

describe('React WorkflowBuilder', () => {
  it('renders, exposes the builder on its ref and reports edits', () => {
    const ref = React.createRef<Builder>();
    const onChange = vi.fn();
    const { container, unmount } = render(
      <div style={{ height: 600 }}>
        <WorkflowBuilder ref={ref} defaultValue={value} stepTypes={editorialStepTypes} onChange={onChange} />
      </div>,
    );
    const host = container.firstElementChild!.firstElementChild!;
    expect(host.shadowRoot!.querySelectorAll('[data-node-id]').length).toBe(2);
    expect(ref.current).toBeTruthy();
    act(() => {
      ref.current!.removeStep('b');
    });
    expect(onChange).toHaveBeenCalled();
    unmount();
    expect(host.shadowRoot!.childElementCount).toBe(0);
  });

  it('follows a controlled value and option props', () => {
    const ref = React.createRef<Builder>();
    const { rerender } = render(<WorkflowBuilder ref={ref} value={value} stepTypes={editorialStepTypes} />);
    const next: WorkflowGraph = { ...value, nodes: [...value.nodes, { id: 'c', type: 'delay', x: 0, y: 224 }] };
    rerender(<WorkflowBuilder ref={ref} value={next} stepTypes={editorialStepTypes} theme="dark" />);
    expect(ref.current!.getValue().nodes.map((n) => n.id)).toEqual(['a', 'b', 'c']);
    expect((ref.current!.shadowRoot.host as HTMLElement).dataset.ewfTheme).toBe('dark');
  });
});
