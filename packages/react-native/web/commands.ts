import { normalizeLinkUrl } from '../../plugins/link/src/LinkPlugin.native';
import type { CommandValue, EditorCommand, LinkValue } from '../src/protocol';
import { changeAt } from './state';

interface Editor {
  execCommand(name: string, ...args: unknown[]): boolean;
}

const PLUGIN_COMMANDS: Partial<Record<EditorCommand, string>> = {
  bold: 'toggleBold',
  italic: 'toggleItalic',
  underline: 'toggleUnderline',
  strikethrough: 'toggleStrikethrough',
  clearFormatting: 'clearFormatting',
  paragraph: 'setParagraph',
  bulletList: 'toggleBulletList',
  orderedList: 'toggleOrderedList',
  checklist: 'toggleChecklist',
  blockquote: 'toggleBlockquote',
  removeLink: 'removeLink',
  undo: 'undo',
  redo: 'redo',
  toggleTrackChanges: 'toggleTrackChanges',
  nextChange: 'nextTrackChange',
  previousChange: 'previousTrackChange',
  acceptAllChanges: 'acceptAllTrackChanges',
  rejectAllChanges: 'rejectAllTrackChanges',
};

export function runCommand(
  editor: Editor,
  content: HTMLElement,
  name: EditorCommand,
  value: CommandValue | undefined,
  tapped: HTMLElement | null,
): void {
  switch (name) {
    case 'setLink':
      if (value) setLink(content, value as LinkValue);
      return;
    case 'indent':
    case 'outdent':
      // The list plugin has keys for this, not commands. Phone keyboards have no Tab.
      content.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: name === 'outdent', bubbles: true, cancelable: true }));
      return;
    case 'heading1':
    case 'heading2':
    case 'heading3': {
      // Pressing the button of the heading the caret is in goes back to a paragraph.
      const level = name.slice(-1);
      const node = document.getSelection()?.anchorNode;
      const element = node?.nodeType === 1 ? (node as Element) : node?.parentElement;
      editor.execCommand(element?.closest(`h${level}`) ? 'setParagraph' : `setHeading${level}`);
      return;
    }
    case 'acceptChange':
    case 'rejectChange': {
      const selection = document.getSelection();
      const marker = tapped ?? changeAt(content, selection?.rangeCount ? selection.getRangeAt(0) : null);
      if (marker) editor.execCommand(name === 'acceptChange' ? 'acceptTrackChange' : 'rejectTrackChange', marker);
      return;
    }
    default: {
      const command = PLUGIN_COMMANDS[name];
      if (command) editor.execCommand(command);
    }
  }
}

/** Links the selection, changes the link the caret is in, or inserts new linked text at the caret. */
function setLink(content: HTMLElement, { url, text }: LinkValue): void {
  if (content.contentEditable !== 'true') return;
  const normalized = normalizeLinkUrl(url);
  if ('error' in normalized) throw new Error(normalized.error);
  const selection = document.getSelection();
  if (!selection?.rangeCount) return;
  const range = selection.getRangeAt(0);
  const before = content.innerHTML;
  const node = range.startContainer;
  const existing = (node.nodeType === 1 ? (node as Element) : node.parentElement)?.closest('a');

  if (existing && content.contains(existing)) {
    existing.setAttribute('href', normalized.url);
  } else if (range.collapsed) {
    const link = document.createElement('a');
    link.setAttribute('href', normalized.url);
    link.textContent = text?.trim() || url.trim();
    insertAtCaret(content, range, link);
  } else {
    document.execCommand('createLink', false, normalized.url);
  }

  report(content, before);
}

function insertAtCaret(content: HTMLElement, range: Range, node: HTMLElement): void {
  // Focusing an empty document can leave the caret beside its paragraph instead of in it.
  if (range.startContainer === content && content.lastElementChild) {
    range.selectNodeContents(content.lastElementChild);
    range.collapse(false);
  }
  const parent = range.startContainer as Element;
  range.insertNode(node);
  // An empty paragraph holds a <br>, which would leave a blank line.
  if (parent.childNodes.length === 2) parent.querySelector?.(':scope > br')?.remove();
  range.setStartAfter(node);
  range.collapse(true);
  const selection = document.getSelection()!;
  selection.removeAllRanges();
  selection.addRange(range);
}

/** Runs `step`, and what it reports is no suggestion. */
export function untracked(content: HTMLElement, step: () => void): void {
  const tracking = content.getAttribute('data-track-changes');
  // Track changes marks nothing while this says it is off.
  if (tracking) content.setAttribute('data-track-changes', 'false');
  try {
    step();
  } finally {
    if (tracking) content.setAttribute('data-track-changes', tracking);
  }
}

/** Undo and track changes both work from this. */
export function report(content: HTMLElement, before: string): void {
  (window as any).execEditorCommand?.('recordDomTransaction', content, before);
  content.dispatchEvent(new InputEvent('input', { bubbles: true }));
}
