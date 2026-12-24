import { normalizeLinkUrl } from '../../plugins/link/src/LinkPlugin.native';
import type { CommandValue, EditorCommand, ImageValue, LinkValue } from '../src/protocol';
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
    case 'insertImage':
      if (value) insertImage(content, value as ImageValue);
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

function insertImage(content: HTMLElement, { url, alt, width }: ImageValue): void {
  if (content.contentEditable !== 'true') return;
  // What the editor keeps when the document is loaded again.
  if (!/^(https?:\/\/|data:image\/(png|jpe?g|gif|webp|avif);)/i.test(url)) throw new Error('A picture needs an https: address, or a data:image one.');
  const range = document.getSelection()?.rangeCount ? document.getSelection()!.getRangeAt(0) : null;
  if (!range) return;
  const htmlBefore = content.innerHTML;
  const image = document.createElement('img');
  image.src = url;
  image.alt = alt;
  if (width && width > 0) image.setAttribute('width', String(Math.round(width)));
  // The selection stays: a picture is added after it.
  range.collapse(false);
  // The picture is on a line of its own anyway. The <br> says so to the iPhone's keyboard, which otherwise takes the word
  // before the picture and what is typed after it for one word, and replaces both, and the picture, to correct it.
  const line = document.createRange();
  line.selectNodeContents((elementOf(range.startContainer)?.closest(BLOCKS) as HTMLElement | null) ?? content);
  line.setEnd(range.startContainer, range.startOffset);
  const before = line.cloneContents();
  const onItsOwn = !before.textContent!.replace(/[\u200B\uFEFF]/g, '') || /^(BR|IMG)$/.test(before.lastElementChild?.nodeName ?? '') && !before.lastChild!.textContent;
  insertAtCaret(content, range, image, onItsOwn ? undefined : document.createElement('br'));
  report(content, htmlBefore);
}

const BLOCKS = 'p, h1, h2, h3, h4, h5, h6, li, td, th, pre, blockquote, div';
const elementOf = (node: Node): Element | null => (node.nodeType === 1 ? (node as Element) : node.parentElement);

function insertAtCaret(content: HTMLElement, range: Range, node: HTMLElement, lead?: HTMLElement): void {
  // Focusing an empty document can leave the caret beside its paragraph instead of in it.
  if (range.startContainer === content && content.lastElementChild) {
    range.selectNodeContents(content.lastElementChild);
    range.collapse(false);
  }
  const parent = range.startContainer as Element;
  range.insertNode(node);
  if (lead) node.before(lead);
  // An empty paragraph holds a <br>, which would leave a blank line.
  if (parent.childNodes.length === 2) parent.querySelector?.(':scope > br')?.remove();
  range.setStartAfter(node);
  range.collapse(true);
  const selection = document.getSelection()!;
  selection.removeAllRanges();
  selection.addRange(range);
}

/** Undo and track changes both work from this. */
function report(content: HTMLElement, before: string): void {
  (window as any).execEditorCommand?.('recordDomTransaction', content, before);
  content.dispatchEvent(new InputEvent('input', { bubbles: true }));
}
