// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { EditoraToolbar } from '../src/bars';
import { EditorController } from '../src/controller';
import { INITIAL_STATE, type TableState, type ToPage } from '../src/protocol';

const TABLE: TableState = {
  row: 1, column: 1, rows: 2, columns: 2, headerRow: true, headerColumn: false, canMergeRight: true, canMergeDown: false, canSplit: false,
};

function show(table: TableState | null = null, props: Partial<Parameters<typeof EditoraToolbar>[0]> = {}) {
  const editor = new EditorController();
  const sent: ToPage[] = [];
  editor.attach({
    injectJavaScript: (script) => new Function('window', script)({ __editora: { receive: (message: ToPage) => sent.push(message) } }),
  });
  editor.receive({ type: 'ready' });
  const at = (next: TableState | null) => editor.receive({ type: 'state', state: { ...INITIAL_STATE, table: next } });
  at(table);
  render(<EditoraToolbar editor={editor} {...props} />);
  return { sent, at: (next: TableState | null) => act(() => at(next)) };
}
const button = (name: string) => screen.queryByRole('button', { name }) as HTMLButtonElement | null;
const names = () => screen.getAllByRole('button').map((item) => item.getAttribute('aria-label'));

afterEach(cleanup);

describe('tables in the toolbar', () => {
  it('asks for the size, then inserts the table', () => {
    const { sent } = show();
    fireEvent.click(button('Table')!);
    expect(button('Bold')).toBeNull();
    fireEvent.click(button('More rows')!);
    fireEvent.click(button('Fewer columns')!);
    fireEvent.click(button('Header row')!);
    fireEvent.click(button('Insert')!);
    expect(sent).toEqual([{ type: 'command', name: 'insertTable', value: { rows: 4, columns: 2, headerRow: false } }]);
    expect(button('Bold')).toBeTruthy();
  });

  it('has no table without a row or a column', () => {
    show();
    fireEvent.click(button('Table')!);
    fireEvent.click(button('Fewer rows')!);
    fireEvent.click(button('Fewer rows')!);
    expect(button('Fewer rows')!.disabled).toBe(true);
    expect(screen.getByText('Rows: 1')).toBeTruthy();
  });

  it('puts the table button first while the caret is in a table, and opens its tools', () => {
    const { sent } = show(TABLE);
    expect(names()[0]).toBe('Table');
    fireEvent.click(button('Table')!);
    expect(button('Previous cell')!.disabled).toBe(true);
    expect(button('Header row')!.getAttribute('aria-pressed')).toBe('true');
    expect([button('Merge with the cell to the right')!.disabled, button('Merge with the cell below')!.disabled, button('Split cell')!.disabled]).toEqual([false, true, true]);
    for (const name of ['Next cell', 'Add row below', 'Header column', 'Delete table']) fireEvent.click(button(name)!);
    expect(sent.map((message) => (message as { name: string }).name)).toEqual(['nextCell', 'addRowBelow', 'toggleHeaderColumn', 'deleteTable']);
  });

  it('gives the formatting buttons back outside the table, and on Done', () => {
    const { at } = show(TABLE);
    fireEvent.click(button('Table')!);
    at(null);
    expect(button('Bold')).toBeTruthy();
    at(TABLE);
    fireEvent.click(button('Done')!);
    expect(button('Bold')).toBeTruthy();
  });

  it('is translated', () => {
    show(TABLE, { labels: { table: 'Tabelle', addRowBelow: 'Zeile darunter' } });
    fireEvent.click(button('Tabelle')!);
    expect(button('Zeile darunter')).toBeTruthy();
  });

  it('shows no table button when the app leaves it out', () => {
    show(TABLE, { items: ['bold'] });
    expect(names()).toEqual(['Bold']);
  });
});
