// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { EditorController } from '../src/controller';
import { EditoraPresence } from '../src/presence';
import type { ToPage } from '../src/protocol';

afterEach(cleanup);
const people = (...names: string[]) => names.map((name, i) => ({ id: String(i), name, color: '#0369a1' }));

async function setup() {
  const editor = new EditorController({ shared: true });
  editor.setCollaboration({ url: 'wss://a.test', room: 'n', role: 'editor', user: { name: 'Arun' } });
  const sent: ToPage[] = [];
  editor.attach({ injectJavaScript: (script) => new Function('window', script)({ __editora: { receive: (message: ToPage) => sent.push(message) } }) });
  editor.receive({ type: 'ready' });
  await act(async () => {});
  const say = (message: object) =>
    act(() => {
      const { session } = (sent.filter(({ type }) => type === 'collaborate').at(-1) as Extract<ToPage, { type: 'collaborate' }>).document;
      editor.receive({ type: 'collaboration', session, people: [], code: 0, reason: '', ...message } as never);
    });
  return { editor, sent, say };
}

it('shows nothing for a document that is not shared', () => {
  const { container } = render(<EditoraPresence editor={new EditorController({})} />);
  expect(container.innerHTML).toBe('');
});

it('tells who is there', async () => {
  const { editor, say } = await setup();
  render(<EditoraPresence editor={editor} max={2} />);
  screen.getByText('Connecting…');
  say({ status: 'connected' });
  screen.getByLabelText('Connected. Only you are here');
  say({ status: 'connected', people: people('Wanda Lee', 'Ines', 'Tom') });
  screen.getByLabelText('Connected. Wanda Lee, Ines and 1 more');
  screen.getByText('WL');
  screen.getByText('+1');
  say({ status: 'offline' });
  screen.getByText('Offline. Your changes are sent later.');
});

it('says why it has stopped, in the words of the app, and tries again', async () => {
  const { editor, say } = await setup();
  const again = vi.spyOn(editor.collaboration, 'reconnect');
  render(<EditoraPresence editor={editor} labels={{ reconnect: 'Nochmal', problems: { forbidden: 'Kein Zugriff.' } as never }} />);
  say({ status: 'stopped', code: 4403 });
  screen.getByText('Kein Zugriff.');
  fireEvent.click(screen.getByRole('button', { name: 'Nochmal' }));
  expect(again).toHaveBeenCalled();
  say({ status: 'connecting' });
  say({ status: 'stopped', code: 4429 });
  screen.getByText('Too many people have this document open.');
});
