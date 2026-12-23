import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { CommentsPlugin } from '../CommentsPlugin.native';

// The plugin looks for new editors a moment after the page changes. When the page is gone by then (a test environment
// that was torn down), the timer must not reach for it: the error it threw failed whole test runs in which every test
// had passed.

const realDocument = globalThis.document;
const realWindow = globalThis.window;
let plugin: ReturnType<typeof CommentsPlugin>;

beforeEach(async () => {
  vi.useFakeTimers();
  document.body.innerHTML =
    '<div class="rte-editor"><div class="rte-content" contenteditable="true"><p>Alpha beta</p></div></div>';
  plugin = CommentsPlugin();
  const root = document.querySelector('.rte-editor') as HTMLElement;
  plugin.commands?.toggleComments?.(undefined, {
    editorElement: root,
    contentElement: root.querySelector('.rte-content'),
  } as never);
  // Let the scan for the editor above run, so the test starts with none waiting.
  await Promise.resolve();
  vi.runOnlyPendingTimers();
});

afterEach(() => {
  globalThis.document = realDocument;
  globalThis.window = realWindow;
  vi.clearAllTimers();
  plugin.destroy?.();
  document.body.innerHTML = '';
  vi.useRealTimers();
});

function runTimersWithoutPage(): void {
  delete (globalThis as any).document;
  delete (globalThis as any).window;
  vi.advanceTimersByTime(1000);
}

it('does not look for editors on a page that is gone', async () => {
  const before = vi.getTimerCount();
  document.body.appendChild(document.createElement('div'));
  await Promise.resolve();
  expect(vi.getTimerCount()).toBeGreaterThan(before);
  expect(runTimersWithoutPage).not.toThrow();
});
