import React, { StrictMode, useState } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { EditoraEditor } from '../index';

// A plugin's hooks come in pairs: `init` when an editor starts using it, `destroy` when that editor stops.
// `init` used to run while rendering (twice in Strict Mode) and `destroy` never.

function probe(name = 'probe') {
  const calls: string[] = [];
  let live = 0;
  let max = 0;
  const plugin = {
    name,
    toolbar: [],
    init: () => {
      live += 1;
      max = Math.max(max, live);
      calls.push('init');
    },
    destroy: (context?: any) => {
      live -= 1;
      calls.push(`destroy ${context?.editorElement?.id}`);
    },
  };
  return { plugin, calls, live: () => live, max: () => max };
}

beforeAll(() => {
  (globalThis as any).ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

afterEach(() => cleanup());

describe('<EditoraEditor> plugin hooks', () => {
  it('starts a plugin once and ends it once on unmount', () => {
    const { plugin, calls } = probe();
    const plugins = [plugin];
    const view = render(<EditoraEditor id="a" plugins={plugins} />);
    expect(calls).toEqual(['init']);
    view.unmount();
    expect(calls).toEqual(['init', 'destroy a']);
  });

  it('pairs the hooks in Strict Mode, with one start live at a time', () => {
    const { plugin, calls, live, max } = probe();
    const plugins = [plugin];
    const view = render(<StrictMode><EditoraEditor id="a" plugins={plugins} /></StrictMode>);
    expect([live(), max()]).toEqual([1, 1]);
    view.unmount();
    expect(live()).toBe(0);
    expect(calls.filter((c) => c === 'init')).toHaveLength(calls.length / 2);
  });

  it('counts each editor when a list is shared, and names the one that goes away', () => {
    const { plugin, calls, live } = probe();
    const plugins = [plugin];
    const Page = ({ both }: { both: boolean }) => (
      <>
        <EditoraEditor id="a" plugins={plugins} />
        {both && <EditoraEditor id="b" plugins={plugins} />}
      </>
    );
    const view = render(<Page both />);
    expect(live()).toBe(2);
    view.rerender(<Page both={false} />);
    expect(calls).toEqual(['init', 'init', 'destroy b']);
    view.unmount();
    expect(live()).toBe(0);
  });

  it('only ends and starts the plugins that changed when the list does', () => {
    const kept = probe('kept');
    const dropped = probe('dropped');
    const added = probe('added');
    const view = render(<EditoraEditor id="a" plugins={[kept.plugin, dropped.plugin]} />);
    view.rerender(<EditoraEditor id="a" plugins={[kept.plugin, added.plugin]} />);
    expect(kept.calls).toEqual(['init']);
    expect(dropped.calls).toEqual(['init', 'destroy a']);
    expect(added.calls).toEqual(['init']);
    view.unmount();
    expect([kept.live(), dropped.live(), added.live()]).toEqual([0, 0, 0]);
  });

  it('starts nothing for a render that React throws away', async () => {
    const { plugin, calls } = probe();
    const plugins = [plugin];
    let release!: () => void;
    let ready = false;
    const wait = new Promise<void>((resolve) => { release = () => { ready = true; resolve(); }; });
    const Late = () => {
      if (!ready) throw wait;
      return null;
    };
    render(
      <React.Suspense fallback={null}>
        <EditoraEditor id="a" plugins={plugins} />
        <Late />
      </React.Suspense>,
    );
    expect(calls).toEqual([]);
    await act(async () => { release(); await wait; });
    expect(calls).toEqual(['init']);
  });

  it('starts plugins before onInit, with the editor on the page, and ends them while its text is', () => {
    const order: string[] = [];
    const look = (hook: string) => order.push(`${hook} ${document.querySelector('.rte-content') ? 'with' : 'without'} text`);
    const plugins = [{ name: 'order', init: () => look('init'), destroy: () => look('destroy') }];
    const view = render(<EditoraEditor plugins={plugins as any} onInit={() => order.push('onInit')} />);
    view.unmount();
    expect(order).toEqual(['init with text', 'onInit', 'destroy with text']);
  });

  it('leaves plugins alone when only other props change', () => {
    const { plugin, calls } = probe();
    const plugins = [plugin];
    let rerender!: () => void;
    const Page = () => {
      const [count, setCount] = useState(0);
      rerender = () => setCount((n) => n + 1);
      return <EditoraEditor id="a" plugins={plugins} placeholder={`Write ${count}`} />;
    };
    render(<Page />);
    act(() => rerender());
    expect(calls).toEqual(['init']);
  });

  it('goes on when a hook throws', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { plugin, calls } = probe();
    const plugins = [{ name: 'throws', destroy: () => { throw new Error('no'); } }, plugin];
    const view = render(<EditoraEditor id="a" plugins={plugins as any} />);
    view.unmount();
    expect(calls).toEqual(['init', 'destroy a']);
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });
});
