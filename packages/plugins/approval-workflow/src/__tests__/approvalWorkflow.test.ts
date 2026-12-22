import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApprovalWorkflowPlugin, type ApprovalWorkflowPluginOptions, type ApprovalWorkflowState } from '../index';
import { sha256 } from '../sha256';

type Commands = Record<string, (...args: unknown[]) => boolean>;
const started: Array<ReturnType<typeof ApprovalWorkflowPlugin>> = [];

function mount(options: ApprovalWorkflowPluginOptions = {}, html = '<p>The <b>terms</b></p>') {
  const root = document.createElement('div');
  root.className = 'editora-editor';
  root.setAttribute('data-editora-editor', 'true');
  root.innerHTML = `<div class="editora-content" contenteditable="true">${html}</div>`;
  document.body.append(root);
  const content = root.firstElementChild as HTMLElement;
  const plugin = ApprovalWorkflowPlugin(options);
  (plugin.init as (context: unknown) => void)({ editorElement: root });
  started.push(plugin);
  const run = (command: string, value?: unknown) => (plugin.commands as unknown as Commands)[command](value, { editorElement: root, contentElement: content });
  const state = () => {
    let current: ApprovalWorkflowState | undefined;
    run('getApprovalWorkflowState', (value: ApprovalWorkflowState) => (current = value));
    return current!;
  };
  const panel = () => root.querySelector<HTMLElement>('.rte-approval-panel');
  const press = (action: string) => panel()!.querySelector<HTMLButtonElement>(`[data-action="${action}"]`)!.click();
  const type = (field: string, value: string) => (panel()!.querySelector<HTMLInputElement>(`[data-field="${field}"]`)!.value = value);
  return { root, content, plugin, run, state, panel, press, type };
}

/** The user changes the text. */
async function edit(content: HTMLElement, html: string) {
  content.innerHTML = html;
  content.dispatchEvent(new Event('input', { bubbles: true }));
  await vi.advanceTimersByTimeAsync(300);
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  started.splice(0).forEach((plugin) => plugin.destroy?.());
  document.body.innerHTML = '';
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('sha256', () => {
  it.each(['', 'abc', 'é 漢字 🎉', 'x'.repeat(55), 'x'.repeat(56), 'x'.repeat(64), 'long text '.repeat(5000)])('agrees with the server (%#)', (text) => {
    expect(sha256(text)).toBe(createHash('sha256').update(text, 'utf8').digest('hex'));
  });
});

describe('who approves', () => {
  it('does not approve without a name, and asks for one', () => {
    const editor = mount();
    expect(editor.run('approveDocument', 'Fine')).toBe(false);
    expect(editor.run('setApprovalStatus', 'approved')).toBe(false);
    expect(editor.state()).toMatchObject({ status: 'draft', signoffs: [] });
    editor.press('approve');
    expect(editor.panel()!.querySelector('.rte-approval-live')!.textContent).toBe('Enter your name first.');
    editor.type('actor', 'Dana');
    editor.press('approve');
    expect(editor.state()).toMatchObject({ status: 'approved', signoffs: [{ author: 'Dana' }] });
  });

  it('records the signed-in user, whatever name is passed along', () => {
    const editor = mount({ user: () => ({ id: '7', name: 'Dana' }) });
    expect(editor.run('approveDocument', { author: 'The CEO', comment: 'ok' })).toBe(true);
    expect(editor.state().signoffs).toMatchObject([{ author: 'Dana', authorId: '7', comment: 'ok' }]);
    editor.run('approvalWorkflow');
    expect(editor.panel()!.textContent).toContain('Signing as Dana');
    expect(editor.panel()!.querySelector<HTMLElement>('[data-field="actor"]')!.closest('label')!.hidden).toBe(true);
  });

  it('does not approve when nobody is signed in', () => {
    const editor = mount({ user: () => null, defaultActor: 'Somebody' });
    expect(editor.run('approveDocument', { author: 'Dana' })).toBe(false);
  });

  it('refuses people who may not approve, but lets them comment', () => {
    const editor = mount({ user: { name: 'Lee' }, canApprove: (user) => user?.name === 'Dana' });
    expect(editor.run('approveDocument')).toBe(false);
    editor.run('approvalWorkflow');
    expect(editor.panel()!.querySelector<HTMLElement>('[data-action="approve"]')!.hidden).toBe(true);
    editor.type('comment', 'Please check section 2');
    editor.press('add-comment');
    expect(editor.state().comments).toMatchObject([{ author: 'Lee', message: 'Please check section 2', kind: 'comment' }]);
  });

  it('waits for as many different people as it takes', () => {
    const editor = mount({ requiredApprovals: 2 });
    expect(editor.run('approveDocument', { author: 'Dana' })).toBe(true);
    expect(editor.state().status).toBe('review');
    expect(editor.run('approveDocument', { author: ' dana ' })).toBe(false);
    editor.run('approvalWorkflow');
    expect(editor.panel()!.querySelector('.rte-approval-status')!.textContent).toContain('1 of 2 approvals');
    expect(editor.run('approveDocument', { author: 'Lee' })).toBe(true);
    expect(editor.state()).toMatchObject({ status: 'approved', locked: true });
  });

  it('asks for a comment when one is required', () => {
    const editor = mount({ requireCommentOnApprove: true, defaultActor: 'Owner' });
    expect(editor.run('approveDocument')).toBe(false);
    expect(editor.state()).toMatchObject({ status: 'draft', signoffs: [] });
    expect(editor.run('approveDocument', 'Approved with policy note.')).toBe(true);
    expect(editor.state()).toMatchObject({ status: 'approved', signoffs: [{ comment: 'Approved with policy note.' }] });
  });

  it('opens the form from the toolbar and the shortcut instead of approving at once', () => {
    const editor = mount({ defaultActor: 'Owner' });
    const approve = (editor.plugin.toolbar![0] as { items: Array<{ id: string; command: string }> }).items.find((item) => item.id === 'approvalApprove')!;
    expect(approve.command).toBe('openApprovalForm');
    expect((editor.plugin.keymap as Record<string, string>)['Mod-Alt-Shift-p']).toBe('openApprovalForm');
    editor.run('openApprovalForm');
    expect(editor.state().status).toBe('draft');
    expect(document.activeElement).toBe(editor.panel()!.querySelector('[data-field="comment"]'));
  });
});

describe('an approval is of one text', () => {
  it('records the hash of the HTML it hands over', () => {
    const onStateChange = vi.fn();
    const editor = mount({ defaultActor: 'Owner', onStateChange });
    editor.run('approveDocument');
    const [state, { html }] = onStateChange.mock.calls[0];
    expect(html).toBe('<p>The <b>terms</b></p>');
    expect(state.signoffs[0].contentHash).toBe(createHash('sha256').update(html).digest('hex'));
  });

  it('is withdrawn when the text changes, and reported', async () => {
    const onStateChange = vi.fn();
    const editor = mount({ defaultActor: 'Owner', lockOnApproval: false, onStateChange });
    editor.run('approveDocument');
    await edit(editor.content, '<p>The <b>new</b> terms</p>');
    expect(onStateChange).toHaveBeenCalledTimes(2);
    expect(onStateChange.mock.calls[1][0]).toMatchObject({ status: 'review', signoffs: [{ withdrawnAt: expect.any(String) }] });
    expect(editor.state().comments.at(-1)!.message).toContain('no longer counts');
    // The same person can approve the new text.
    expect(editor.run('approveDocument')).toBe(true);
  });

  it('is withdrawn even when a locked text is changed from code, before anybody reads the state', () => {
    const editor = mount({ defaultActor: 'Owner' });
    editor.run('approveDocument');
    editor.content.innerHTML = '<p>Something else</p>';
    expect(editor.state()).toMatchObject({ status: 'review', locked: false });
  });

  it('withdraws the approvals given so far as well', async () => {
    const editor = mount({ requiredApprovals: 2 });
    editor.run('approveDocument', { author: 'Dana' });
    await edit(editor.content, '<p>Other</p>');
    editor.run('approveDocument', { author: 'Lee' });
    expect(editor.state()).toMatchObject({ status: 'review' });
  });

  it('stands when only a selection, a comment thread or an editing handle is added', async () => {
    const editor = mount({ defaultActor: 'Owner', lockOnApproval: false }, '<p>The terms</p><table><tbody><tr><td>1</td></tr></tbody></table><img src="/a.png">');
    editor.run('approveDocument');
    await edit(editor.content, '<p>The <span class="rte-comment" data-comment-id="1">terms</span></p><div class="rte-table-wrapper"><table><tbody><tr><td>1</td></tr></tbody></table></div><img src="/a.png" class="selected">');
    expect(editor.state().status).toBe('approved');
  });
});

describe('saving and restoring', () => {
  const approvedState = (html: string) => {
    const editor = mount({ defaultActor: 'Owner' }, html);
    editor.run('approveDocument', 'Good');
    const state = JSON.parse(JSON.stringify(editor.state()));
    editor.root.remove();
    return state as ApprovalWorkflowState;
  };

  it('continues from a saved state, locked, without reporting it back', async () => {
    const state = approvedState('<p>One</p>');
    const onStateChange = vi.fn();
    const editor = mount({ state, onStateChange }, '<p>One</p>');
    await vi.advanceTimersByTimeAsync(1000);
    expect(editor.state()).toEqual(state);
    expect(editor.content.getAttribute('contenteditable')).toBe('false');
    expect(onStateChange).not.toHaveBeenCalled();
  });

  it('says when the text is not the approved one, and waits for text that is still loading', async () => {
    const state = approvedState('<p>One</p>');
    const editor = mount({ state }, '<p>Loading</p>');
    expect(editor.state()).toMatchObject({ status: 'approved', contentChanged: true });
    editor.run('approvalWorkflow');
    expect(editor.panel()!.textContent).toContain('not exactly the text that was approved');
    editor.content.innerHTML = '<p>One</p>';
    await vi.advanceTimersByTimeAsync(300);
    expect(editor.state().contentChanged).toBeUndefined();
    editor.content.innerHTML = '<p>Two</p>';
    expect(editor.state().status).toBe('review');
  });

  it('gives everybody who signs the same text the same hash, also after a click in a table', async () => {
    const saved: Array<{ state: ApprovalWorkflowState; html: string }> = [];
    const editor = mount({ requiredApprovals: 2, onStateChange: (state, { html }) => saved.push({ state, html }) }, '<table><tbody><tr><td>1</td></tr></tbody></table>');
    editor.run('approveDocument', { author: 'Dana' });
    await edit(editor.content, '<div class="rte-table-wrapper"><table><tbody><tr><td>1</td></tr></tbody></table></div>');
    editor.run('approveDocument', { author: 'Sam' });
    const { state, html } = saved[saved.length - 1];
    expect(state.status).toBe('approved');
    const hash = createHash('sha256').update(html).digest('hex');
    expect(state.signoffs.map((signoff) => signoff.contentHash)).toEqual([hash, hash]);
  });

  it('lets somebody approve this text who had approved another one', () => {
    const state = { ...approvedState('<p>One</p>'), status: 'review' as const };
    const editor = mount({ state, requiredApprovals: 2 }, '<p>Two</p>');
    const author = state.signoffs[0].author;
    expect(editor.run('approveDocument', { author })).toBe(true);
    expect(editor.state().signoffs.filter((signoff) => !signoff.withdrawnAt)).toHaveLength(1);
    expect(editor.run('approveDocument', { author })).toBe(false);
  });

  it('takes a state later on, and survives a broken one', () => {
    const state = approvedState('<p>One</p>');
    const editor = mount({}, '<p>One</p>');
    expect(editor.run('setApprovalWorkflowState', state)).toBe(true);
    expect(editor.state()).toMatchObject({ status: 'approved', locked: true });
    editor.run('setApprovalWorkflowState', { status: 'published', comments: 'none', signoffs: [null, { author: 5 }] });
    expect(editor.state()).toMatchObject({ status: 'draft', locked: false, comments: [] });
    expect(editor.run('setApprovalWorkflowState', 'approved')).toBe(false);
  });

  it('shows names and comments as text', () => {
    const editor = mount();
    editor.run('addApprovalComment', { author: '<img src=x onerror=alert(1)>', message: '<script>x</script>' });
    editor.run('approvalWorkflow');
    expect(editor.panel()!.querySelector('.rte-approval-list img, .rte-approval-list script')).toBeNull();
  });

  it('finds its editor when React starts it before the editor is on the page', async () => {
    const state = approvedState('<p>One</p>');
    const plugin = ApprovalWorkflowPlugin({ state });
    started.push(plugin);
    (plugin.init as () => void)();
    const root = document.createElement('div');
    root.setAttribute('data-editora-editor', 'true');
    root.innerHTML = '<div class="rte-content" contenteditable="true"><p>One</p></div>';
    (root as any)[Symbol.for('editora.plugins')] = [plugin];
    document.body.append(root);
    await vi.advanceTimersByTimeAsync(100);
    expect(root.firstElementChild!.getAttribute('data-approval-locked')).toBe('true');
  });
});

describe('the lock', () => {
  it('holds while approved, and gives back what the editor had', () => {
    const editor = mount({ defaultActor: 'Approver' });
    editor.content.setAttribute('data-readonly', 'false');
    editor.run('approveDocument', { comment: 'Final sign-off.' });
    expect(editor.content.getAttribute('contenteditable')).toBe('false');
    expect(editor.content.getAttribute('data-readonly')).toBe('true');
    expect(editor.content.tabIndex).toBe(0);
    expect(editor.run('reopenDraft', { comment: 'One more thing' })).toBe(true);
    expect(editor.content.getAttribute('contenteditable')).toBe('true');
    expect(editor.content.getAttribute('data-readonly')).toBe('false');
    expect(editor.content.hasAttribute('tabindex')).toBe(false);
    expect(editor.state()).toMatchObject({ status: 'draft', signoffs: [{ withdrawnAt: expect.any(String) }] });
    expect(editor.state().comments.map((item) => item.message)).toEqual(['Reopened as a draft.', 'One more thing']);
  });

  it('is put back when the application makes the text editable', async () => {
    const editor = mount({ defaultActor: 'Approver' });
    editor.run('approveDocument');
    editor.content.setAttribute('contenteditable', 'true');
    await vi.advanceTimersByTimeAsync(10);
    expect(editor.content.getAttribute('contenteditable')).toBe('false');
  });
});

describe('the workflow', () => {
  it('goes from draft to review and back, with the reason', () => {
    const editor = mount({ user: { name: 'Dana' } });
    editor.run('approvalWorkflow');
    editor.press('request-review');
    expect(editor.state().status).toBe('review');
    editor.type('comment', 'Fix the date');
    editor.press('request-changes');
    expect(editor.state().status).toBe('draft');
    expect(editor.state().comments.map((item) => item.message)).toEqual(['Review requested.', 'Returned to draft.', 'Fix the date']);
    expect(editor.panel()!.querySelector<HTMLTextAreaElement>('[data-field="comment"]')!.value).toBe('');
  });

  it('points out suggested changes that are still open', () => {
    const editor = mount({}, '<p>a <span class="rte-track-insert" data-track-change="insert">b</span></p>');
    editor.run('approvalWorkflow');
    expect(editor.panel()!.textContent).toContain('suggested changes');
  });

  it('keeps editors apart', () => {
    const a = mount({ defaultActor: 'QA Lead' });
    const b = mount();
    expect(a.run('requestApprovalReview')).toBe(true);
    b.run('addApprovalComment', { author: 'Reviewer B', message: 'Looks good.' });
    expect(a.state()).toMatchObject({ status: 'review', comments: [{ author: 'QA Lead', message: 'Review requested.' }] });
    expect(b.state()).toMatchObject({ status: 'draft', comments: [{ author: 'Reviewer B' }] });
  });

  it('carries on when onStateChange fails', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const editor = mount({ onStateChange: () => { throw new Error('offline'); } });
    expect(editor.run('requestApprovalReview')).toBe(true);
  });

  it('does not report edits that nobody made', () => {
    const editor = mount({ defaultActor: 'Owner' });
    const onInput = vi.fn();
    editor.content.addEventListener('input', onInput);
    editor.run('requestApprovalReview');
    editor.run('approveDocument');
    expect(onInput).not.toHaveBeenCalled();
  });
});
