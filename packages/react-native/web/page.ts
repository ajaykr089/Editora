import '../../themes/src/index.css';
import './page.css';
import { PluginLoader } from '../../core/src/config/PluginLoader';
import { isStructurallyEmpty } from '../../core/src/utils/emptyContent';
import { RichTextEditorElement } from '../../core/src/webcomponent/RichTextEditor';
import { BlockquotePlugin } from '../../plugins/blockquote/src/BlockquotePlugin.native';
import { BoldPlugin } from '../../plugins/bold/src/BoldPlugin.native';
import { ChecklistPlugin } from '../../plugins/checklist/src/ChecklistPlugin.native';
import { ClearFormattingPlugin } from '../../plugins/clear-formatting/src/ClearFormattingPlugin.native';
import { HeadingPlugin } from '../../plugins/heading/src/HeadingPlugin.native';
import { forgetDomHistory, HistoryPlugin } from '../../plugins/history/src/HistoryPlugin.native';
import { ItalicPlugin } from '../../plugins/italic/src/ItalicPlugin.native';
import { LinkPlugin } from '../../plugins/link/src/LinkPlugin.native';
import { ListPlugin } from '../../plugins/list/src/ListPlugin.native';
import { StrikethroughPlugin } from '../../plugins/strikethrough/src/StrikethroughPlugin.native';
import { bindTypingOutside, forgetComposition, TrackChangesPlugin } from '../../plugins/track-changes/src/TrackChangesPlugin.native';
import { UnderlinePlugin } from '../../plugins/underline/src/UnderlinePlugin.native';
import type { AlignValue, AudioValue, ColorValue, ColumnWidthValue, CropShapeValue, FileValue, FromPage, ImageUpdate, ImageValue, MediaUpdate, MentionValue, PageConfig, PageOptions, SharedDocument, TableValue, ToPage, VideoValue } from '../src/protocol';
import { keepCancelledDeletion, pressDeletionAtCaret } from './deletion';
import { Collaboration, socketEvent } from './collaboration';
import { Checklists, convertChecklist, itemAt } from './checklists';
import { report, runCommand, untracked } from './commands';
import { Comments, keepCaret } from './comments';
import { colorOf, setAlignment } from './styles';
import { Images } from './images';
import { Crop } from './crop';
import { followText } from './direction';
import { mediaIn, watchUrl } from './media';
import { Player } from './player';
import { enterBesideMention, guardMentions, insertMention, leaveMention, MENTION, startMention, tidyMentions, WholeMentions } from './mentions';
import { cleanPastes } from './paste';
import { cellAt, changeTable, goToCell, guardTables, insertTable, type TableCommand } from './tables';
import { TableHandles } from './tableSize';
import { readState, TRACK_CHANGE_SELECTOR } from './state';
import { isInlineFormat, TypingFormats } from './typing';

const PLUGINS: Record<string, (config?: any) => any> = {
  history: HistoryPlugin,
  bold: BoldPlugin,
  italic: ItalicPlugin,
  underline: UnderlinePlugin,
  strikethrough: StrikethroughPlugin,
  clearFormatting: ClearFormattingPlugin,
  heading: HeadingPlugin,
  blockquote: BlockquotePlugin,
  list: ListPlugin,
  checklist: ChecklistPlugin,
  link: LinkPlugin,
  trackChanges: TrackChangesPlugin,
};

const loader = new PluginLoader();
Object.entries(PLUGINS).forEach(([name, factory]) => loader.register(name, factory));
(RichTextEditorElement as any).__globalPluginLoader = loader;
if (!customElements.get('editora-editor')) customElements.define('editora-editor', RichTextEditorElement as any);

const host = window as unknown as {
  ReactNativeWebView?: { postMessage(data: string): void };
  __editora: { receive(message: ToPage): void };
};
const post = (message: FromPage) => host.ReactNativeWebView?.postMessage(JSON.stringify(message));

const EMPTY = '<p><br></p>';
/** The app's CSS for the document. */
const ownStyles = document.createElement('style');

let editor: RichTextEditorElement | null = null;
let images: Images | null = null;
let crop: Crop | null = null;
let player: Player | null = null;
let tableHandles: TableHandles | null = null;
let checklists: Checklists | null = null;
let mentions: WholeMentions | null = null;
let comments: Comments | null = null;
/** The last selection in the text. Focus moving to a native field drops the live one. */
let savedRange: Range | null = null;
/** The change the user tapped: the caret can land outside it. */
let tappedChange: HTMLElement | null = null;
let lastState = '';
let lastHeight = 0;
let stateQueued = false;
/** The text just changed, so the caret has to be in sight once the page has settled. */
let followCaret = false;
/** A word is being composed: on Android, every word is. */
let composing = false;
/** It is over, and track changes has yet to mark it. */
let finishing = false;
/** Which document this is, as the app counts them. */
let documentNumber = 0;
/** The characters that begin a mention. */
let triggers = '';
/** What arrived during a composition, to handle once it is over. */
let waiting: ToPage[] = [];

/** The document is shared, or about to be. */
let shares = false;
let collaboration: Collaboration | null = null;
/** When the server refused a change, lately. */
let refusals: number[] = [];
/** Whether the app lets the user write. */
let editable = true;
/** Every change of the user's is a suggestion. */
let onlySuggests = false;

const contentOf = () => editor?.querySelector<HTMLElement>('.editora-content') ?? null;

const formats = new TypingFormats(contentOf, (name) => runCommand(editor!, contentOf()!, name, undefined, null));
let settling: ReturnType<typeof setTimeout> | undefined;

/** After track changes has marked the text, which it does a moment after a composition ends. */
function settleFormats(): void {
  clearTimeout(settling);
  settling = setTimeout(() => {
    // The next word has begun: changing the text under the keyboard makes it drop letters. Both are done at its end.
    if (composing) return;
    comments!.settle();
    formats.settle();
    queueState();
  }, 10);
}

/** The comment the caret is in. */
function commentAt(): string | null {
  const range = savedRange;
  if (images?.block) return images.commentable && comments!.at(images.commentable);
  return range ? comments!.atRange(range) : null;
}

function sendState(): void {
  const content = contentOf();
  if (!editor || !content) return;
  if (tappedChange && !content.contains(tappedChange)) tappedChange = null;
  const state = { ...formats.applyTo(readState(content, savedRange, tappedChange, triggers)), image: images?.state() ?? null, media: images?.media() ?? null, playing: !!player?.isOpen, crop: crop?.state() ?? null, uploading: images?.uploading ?? 0, comment: commentAt() };
  comments!.tell();
  collaboration?.draw();
  tableHandles?.draw();
  const json = JSON.stringify(state);
  if (json === lastState) return;
  lastState = json;
  post({ type: 'state', state });
}

/** Once per burst of events. A timer, because a page that is not on screen gets no animation frames. */
function queueState(): void {
  if (stateQueued) return;
  stateQueued = true;
  setTimeout(() => {
    stateQueued = false;
    sendState();
    if (followCaret) revealCaret();
    followCaret = false;
  }, 0);
}

/** For a change of the text. Not for one of the selection alone: scrolling away from the caret to read must stay possible. */
function queueFollow(): void {
  followCaret = true;
  queueState();
}

function sendHeight(): void {
  const content = contentOf();
  if (!content) return;
  const height = Math.ceil(content.getBoundingClientRect().height);
  if (height === lastHeight) return;
  lastHeight = height;
  post({ type: 'height', height });
}

/** Where the caret is drawn. An empty line has no rectangle of its own: its element, or the <br> in it, stands in. */
function caretRect(range: Range): DOMRect | undefined {
  const drawn = [...range.getClientRects()].find((rect) => rect.height > 0);
  if (drawn) return drawn;
  const node = range.startContainer;
  if (node.nodeType !== Node.ELEMENT_NODE) return node.parentElement?.getBoundingClientRect();
  const beside = node.childNodes[range.startOffset] ?? node.childNodes[range.startOffset - 1];
  if (!beside) return (node as Element).getBoundingClientRect();
  const line = document.createRange();
  line.selectNode(beside);
  const rect = line.getBoundingClientRect();
  return rect.height ? rect : (node as Element).getBoundingClientRect();
}

/** The browser scrolls for plain typing only: not when a plugin makes the new line, nor when the page gets shorter. */
function revealCaret(): void {
  const content = contentOf();
  if (!content || document.activeElement !== content) return;
  const selection = document.getSelection();
  // `selectionchange`, which saves the range, can still be on its way.
  const current = selection?.rangeCount ? selection.getRangeAt(0) : savedRange;
  if (!current || !content.contains(current.startContainer)) return;
  const range = current.cloneRange();
  range.collapse(false);
  const rect = caretRect(range);
  if (!rect) return;
  const margin = 16;
  const bottom = window.visualViewport?.height ?? window.innerHeight;
  if (rect.bottom > bottom - margin) window.scrollBy(0, rect.bottom - bottom + margin);
  else if (rect.top < 0) window.scrollBy(0, rect.top - margin);
}

/**
 * Drawn by page.css over an empty first paragraph. The editor's own placeholder needs a document without any
 * paragraph, and then adds one while the first letter is being typed: WebKit types that letter outside it.
 */
function showPlaceholder(content: HTMLElement): void {
  const blank = content.children.length <= 1 && isStructurallyEmpty(content);
  content.toggleAttribute('data-blank', blank);
}

const BLOCKS = 'p, h1, h2, h3, h4, h5, h6, li, div';

/**
 * Enter in the middle of a word: Gboard sends the word and the line end as one text. The WebView makes the new
 * paragraph but leaves the caret in the old one, where the next word would go.
 */
function followEnter(content: HTMLElement, composed: string): void {
  const word = composed.endsWith('\n') ? composed.slice(0, -1) : '';
  const selection = document.getSelection();
  if (!word || !selection?.rangeCount) return;
  const caret = selection.getRangeAt(0);
  const block = (caret.startContainer.nodeType === 1 ? (caret.startContainer as Element) : caret.startContainer.parentElement)?.closest(BLOCKS);
  // The paragraph of a checklist's item is alone in it: the new one is in the next item.
  const line: Element | null | undefined = block && !block.nextElementSibling && block.parentElement?.localName === 'li' ? block.parentElement : block;
  const next = line?.nextElementSibling;
  if (!block || !next || !content.contains(line!) || !next.matches(BLOCKS) || !block.textContent?.endsWith(word)) return;
  const rest = caret.cloneRange();
  rest.selectNodeContents(block);
  rest.setStart(caret.endContainer, caret.endOffset);
  if (rest.toString()) return;
  selection.collapse(line === block ? next : next.querySelector('p') ?? next, 0);
}

/** A line end that a keyboard sends as text, by itself: the same as the key, for all that go by the key. */
function pressEnter(target: EventTarget): void {
  const init = { bubbles: true, cancelable: true };
  if (!target.dispatchEvent(new KeyboardEvent('keydown', { ...init, key: 'Enter' }))) return;
  if (target.dispatchEvent(new InputEvent('beforeinput', { ...init, inputType: 'insertParagraph' }))) document.execCommand('insertParagraph');
}

/** Puts the selection back where it was, unless the text still has it. */
function restoreSelection(content: HTMLElement, hadFocus = true): void {
  const selection = document.getSelection();
  if (!selection) return;
  if (hadFocus && selection.rangeCount && content.contains(selection.anchorNode)) return;
  const range = document.createRange();
  if (savedRange && content.contains(savedRange.commonAncestorContainer)) {
    range.setStart(savedRange.startContainer, savedRange.startOffset);
    range.setEnd(savedRange.endContainer, savedRange.endOffset);
  } else {
    // At the end of the last line, not after it: there, a command would find no paragraph to change.
    let last: Element = content;
    while (last.lastElementChild?.matches('p, h1, h2, h3, h4, h5, h6, ul, ol, li, blockquote, pre, div')) last = last.lastElementChild;
    range.selectNodeContents(last);
    range.collapse(!last.textContent?.trim() && !last.querySelector('img, table, figure'));
  }
  selection.removeAllRanges();
  selection.addRange(range);
}

/**
 * Android's WebView can end a composition without an event for it, when the text it was in is replaced. Track changes would
 * then still hold the text from before it, and compare that with whatever is there at the end of the next one.
 */
function endComposition(content: HTMLElement): void {
  content.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: '' }));
}

function watch(content: HTMLElement, config: PageConfig): void {
  mentions = new WholeMentions(content, () => setTimeout(refocus, 0));
  const { learn, forget } = { learn: () => mentions!.learn(), forget: () => mentions!.forget() };
  content.addEventListener('compositionstart', learn, true);
  content.addEventListener(
    'beforeinput',
    ({ isTrusted, inputType }) => {
      if (composing || !isTrusted) return;
      if (/^(insertText|insertReplacementText|delete(Content|Word))/.test(inputType)) learn();
      else if (!inputType.startsWith('insertComposition')) forget();
    },
    true,
  );
  for (const type of ['paste', 'cut', 'drop']) content.addEventListener(type, forget, true);
  document.addEventListener('selectionchange', () => {
    const selection = document.getSelection();
    if (!selection?.rangeCount) return;
    const range = selection.getRangeAt(0);
    if (!content.contains(range.commonAncestorContainer)) return;
    savedRange = range.cloneRange();
    if (!composing) {
      mentions!.caretMoved();
      formats.caretMoved();
    }
    queueState();
  });
  let shift = false;
  for (const type of ['keydown', 'keyup'] as const) window.addEventListener(type, (event) => (shift = event.shiftKey), true);
  pressDeletionAtCaret(content);
  keepCancelledDeletion(content);
  // Not in a word that was begun meanwhile: the keyboard would lose it.
  guardMentions(content, () => !composing && caretPlaced());
  content.addEventListener(
    'beforeinput',
    (event) => {
      if (comments!.isOpening && event.isTrusted && event.cancelable) {
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      if (composing && event.isTrusted && !event.isComposing) endComposition(content);
      // Shaking an iPhone, for one. The browser only knows what was typed.
      if (collaboration?.isBound && /^history/.test(event.inputType)) {
        event.preventDefault();
        event.stopImmediatePropagation();
        collaboration.step(event.inputType === 'historyRedo');
        return;
      }
      formats.typingStarted();
      if (event.inputType.startsWith('insert')) comments!.typingStarts(composing);
      if (!shift && enterBesideMention(content, event)) return;
      if (event.inputType !== 'insertText' || event.data !== '\n' || !event.cancelable) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      pressEnter(content);
    },
    true,
  );
  content.addEventListener('input', () => {
    if (collaboration?.isApplying) {
      // Someone else's. The page stays where it is.
      showPlaceholder(content);
      queueState();
      return;
    }
    if (!composing) {
      mentions!.restore();
      settleFormats();
    } else mentions!.composed();
    // What is selected stays selected when it changes.
    tappedChange = images?.block?.closest<HTMLElement>(TRACK_CHANGE_SELECTOR) ?? null;
    showPlaceholder(content);
    queueFollow();
  });
  content.addEventListener('focus', queueState);
  content.addEventListener('blur', queueState);
  followText(content);
  // Tracking that starts with the editor is switched on a moment after it is ready, without an event.
  new MutationObserver(queueState).observe(content, { attributes: true, attributeFilter: ['data-track-changes'] });
  content.addEventListener('compositionstart', () => {
    composing = true;
    formats.typingStarted();
    comments!.typingStarts(false);
  });
  content.addEventListener(
    'compositionend',
    (event) => {
      composing = false;
      finishing = true;
      setTimeout(() => {
        finishing = false;
      }, 10);
      checklists?.newItems();
      mentions!.restore();
      followEnter(content, event.data);
      settleFormats();
    },
    // Before track changes reads where the caret is.
    true,
  );
  editor!.addEventListener('content-change', (event) => {
    // Track changes marks a word when it is finished, and the text is reported again then.
    if (composing && (mentions!.mixed || content.getAttribute('data-track-changes') === 'true')) return;
    post({ type: 'change', html: (event as CustomEvent<{ html: string }>).detail.html, document: documentNumber });
  });
  document.addEventListener(
    'click',
    (event) => {
      const target = event.target as Element | null;
      if (crop?.contains(target) || player?.contains(target)) return;
      if (checklists?.tap(event)) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (images?.tap(target)) {
        event.preventDefault();
        event.stopPropagation();
        tappedChange = images.block?.closest<HTMLElement>(TRACK_CHANGE_SELECTOR) ?? null;
        queueState();
        return;
      }
      const mention = target?.closest?.<HTMLElement>(MENTION);
      if (mention && content.contentEditable !== 'true') post({ type: 'mention', id: mention.dataset.mentionId ?? '', text: mention.textContent ?? '' });
      else if (mention) document.getSelection()?.collapse(mention.parentNode, [...mention.parentNode!.childNodes].indexOf(mention) + 1);
      const link = target?.closest?.('a[href]');
      if (link) {
        // The page must never navigate away from the editor. A tap while editing places the caret.
        event.preventDefault();
        if (content.contentEditable !== 'true') post({ type: 'link', url: link.getAttribute('href')! });
      }
      const embedded = content.contentEditable !== 'true' && !link ? mediaIn(target?.closest?.('figure.rte-embed')) : null;
      if (embedded) post({ type: 'link', url: watchUrl(embedded.getAttribute('src') ?? '') });
      // A tap on a video or a recording plays it.
      const plays = target?.matches?.('video, audio');
      const comment = content.contentEditable !== 'true' && !embedded && !link && !mention && !plays ? comments!.at(target) : null;
      if (comment) post({ type: 'commentPressed', id: comment });
      const change = target?.closest?.(TRACK_CHANGE_SELECTOR) as HTMLElement | null;
      tappedChange = change && content.contains(change) ? change : null;
      queueState();
    },
    true,
  );
  // The editor makes some lines itself, and puts the caret there: the next item of a checklist, the paragraph after a list.
  window.addEventListener(
    'keydown',
    (event) => {
      // Undo, for one.
      if (event.ctrlKey || event.metaKey) mentions!.forget();
      if (event.key === 'Enter' && !event.isComposing) setTimeout(() => event.defaultPrevented && caretPlaced(), 0);
    },
    true,
  );
  window.addEventListener('resize', () => comments!.reveal() || revealCaret());
  if (config.autoHeight) {
    new ResizeObserver(sendHeight).observe(content);
    sendHeight();
  }
}

/** What a screen reader calls the text. */
let name = '';

/** An attribute, not a new configuration: the text, the undo history and the suggestions stay as they are. */
function applyEditable(): void {
  const readonly = String(!(editable && (!shares || !!collaboration?.canWrite(onlySuggests))));
  if (editor!.querySelector<HTMLElement>('.editora-content')?.contentEditable === String(readonly === 'false')) return;
  if (readonly === 'true') {
    crop!.close();
    player!.close();
    images!.select(null);
  }
  editor!.setAttribute('readonly', readonly);
  // Plugins go by the attribute being there, whatever it says. One that was never there cannot be taken away.
  if (readonly === 'false') editor!.removeAttribute('readonly');
  // The editor has just put its own there.
  if (name) editor!.querySelector('.editora-content')?.setAttribute('aria-label', name);
}

function stopSharing(): void {
  collaboration?.destroy();
  collaboration = null;
}

function share(content: HTMLElement, document_: SharedDocument): void {
  stopSharing();
  shares = true;
  collaboration = new Collaboration(content, document_, {
    post,
    changed: () => {
      // The first time, the constructor is still at work.
      setTimeout(() => {
        if (collaboration?.isBound) {
          forgetDomHistory(content);
          forgetComposition(content);
        }
        applyEditable();
        showPlaceholder(content);
        queueState();
      }, 0);
    },
    refused: (reason) => {
      const now = Date.now();
      refusals = [...refusals.filter((at) => now - at < 60_000), now];
      post({ type: 'error', message: `The server refused the last change: ${reason}` });
      // Entered again, the room has what the server has. More of the same would go on for ever.
      if (refusals.length <= 3) {
        post({ type: 'documentState', session: document_.session, state: null });
        share(content, { ...document_, state: null });
      } else collaboration?.stop(4409, reason);
    },
    ranges: () => [savedRange, comments!.range].filter((range): range is Range => !!range),
  });
  applyEditable();
}

function configure(content: HTMLElement, options: Partial<PageOptions>): void {
  const { placeholder, theme, label, css, fontScale, mentionTriggers } = options;
  if (options.shared !== undefined && options.shared !== shares) {
    shares = options.shared;
    if (!shares) stopSharing();
  }
  if (options.editable !== undefined) editable = options.editable;
  if (theme) {
    editor!.setAttribute('theme', theme);
    document.documentElement.style.colorScheme = theme;
  }
  if (mentionTriggers !== undefined) {
    triggers = mentionTriggers;
    queueState();
  }
  if (placeholder !== undefined) {
    content.toggleAttribute('data-placeholder', !!placeholder);
    if (placeholder) {
      content.dataset.placeholder = placeholder;
      content.setAttribute('aria-placeholder', placeholder);
    } else content.removeAttribute('aria-placeholder');
  }
  if (label) {
    name = label;
    content.setAttribute('aria-label', label);
  }
  if (css !== undefined) {
    ownStyles.textContent = css;
    document.head.append(ownStyles);
  }
  if (fontScale) document.documentElement.style.setProperty('--editora-text-scale', String(fontScale));
  applyEditable();
}

async function init(config: PageConfig): Promise<void> {
  if (editor) return;
  documentNumber = config.document;
  onlySuggests = config.trackChanges?.role === 'reviewer';
  // Screen readers and hyphenation go by it.
  document.documentElement.lang = navigator.language;
  document.documentElement.style.colorScheme = config.theme;
  document.documentElement.classList.toggle('auto-height', config.autoHeight);
  document.documentElement.classList.toggle('apple', /Apple/.test(navigator.vendor));
  const element = document.createElement('editora-editor') as RichTextEditorElement;
  editor = element;
  element.addEventListener(
    'editor-ready',
    () => {
      const content = contentOf()!;
      // Phone keyboards offer these; the desktop editor leaves them to the browser.
      content.setAttribute('autocapitalize', 'sentences');
      content.setAttribute('autocorrect', 'on');
      showPlaceholder(content);
      comments = new Comments(content, post);
      comments.loaded(documentNumber);
      cleanPastes(content, comments);
      tidyMentions(content);
      checklists = new Checklists(
        content,
        (before) => report(content, before),
        () => {
          // The page stays where it is, wherever the caret may be.
          followCaret = false;
          queueState();
        },
        () => !!collaboration?.isApplying,
      );
      guardTables(content, (before) => report(content, before), caretPlaced);
      tableHandles = new TableHandles(content, {
        cell: () => {
          const isWriting = document.activeElement === content && content.contentEditable === 'true';
          return isWriting && !images?.block && !crop?.state() && !player?.isOpen ? cellAt(content, savedRange) : null;
        },
        begin: () => {
          if (composing) refocus();
          collaboration?.dragging(true);
        },
        ended: () => {
          queueState();
          // Once this is in the shared document.
          setTimeout(() => collaboration?.dragging(false), 0);
        },
        record: (before) => report(content, before),
      });
      images = new Images(content, {
        post,
        changed: queueState,
        record: (before) => {
          // Recording a change puts the focus in the text. It may be in a field of the app by the time a photo is stored.
          const writing = document.activeElement === content;
          report(content, before);
          if (!writing) content.blur();
        },
        caret: () => savedRange,
        author: config.trackChanges?.author,
        isShared: () => shares,
      });
      images.tidy();
      crop = new Crop(element, {
        post,
        changed: queueState,
        done: (image) => post({ type: 'imageEdited', id: images!.hold(), image }),
      });
      player = new Player(element, queueState);
      configure(content, { ...config, theme: undefined });
      watch(content, config);
      post({ type: 'ready' });
      sendState();
    },
    { once: true },
  );
  const { trackChanges } = config;
  // Also for an app without suggestions: a document can come with some.
  bindTypingOutside();
  await element.setConfig({
    plugins: Object.keys(PLUGINS).filter((name) => name !== 'trackChanges' || trackChanges).join(' '),
    toolbar: false,
    statusbar: false,
    theme: config.theme,
    readonly: !config.editable || config.shared,
    content: config.html || EMPTY,
    paste: { clean: false, keepFormatting: true },
    pluginConfig: trackChanges
      ? {
          trackChanges: {
            author: trackChanges.author,
            role: trackChanges.role ?? 'editor',
            enabledByDefault: trackChanges.enabled ?? false,
            editableSuggestions: true,
          },
        }
      : undefined,
  } as any);
  document.body.appendChild(element);
}

function runImageCommand({ name, value }: Extract<ToPage, { type: 'command' }>): void {
  if (name === 'insertImage') images!.insert(value as ImageValue);
  else if (name === 'updateImage') images!.update(value as ImageUpdate);
  else if (name === 'removeImage') images!.remove();
  else if (name === 'moveImageUp') images!.move(-1);
  else if (name === 'moveImageDown') images!.move(1);
  else if (name === 'cropImage') {
    const { picture } = images!;
    if (picture && images!.state()!.canCrop) crop!.open(picture.getAttribute('src')!, picture.getBoundingClientRect());
  } else if (name === 'restoreImage') images!.restore();
  else if (name === 'cancelImageChange') images!.cancelChange();
  else images!.select(null);
}

function runMediaCommand({ name, value }: Extract<ToPage, { type: 'command' }>): void {
  if (name === 'insertVideo') images!.insertVideo(value as VideoValue);
  else if (name === 'insertAudio') images!.insertAudio(value as AudioValue);
  else if (name === 'insertFile') images!.insertFile(value as FileValue);
  else if (name === 'updateMedia') images!.updateMedia(value as MediaUpdate);
  else if (name === 'removeMedia') images!.remove();
  else if (name === 'moveMediaUp') images!.move(-1);
  else if (name === 'moveMediaDown') images!.move(1);
  else if (name === 'playMedia') {
    const { playable } = images!;
    if (playable) player!.open(playable.getAttribute('src')!, playable.localName as 'video' | 'audio');
  } else if (name === 'cancelMediaChange') images!.cancelChange();
  else if (name === 'deselectMedia') images!.select(null);
}

function runCropCommand({ name, value }: Extract<ToPage, { type: 'command' }>): void {
  if (name === 'setCropShape') crop!.setShape((value as CropShapeValue).shape);
  else if (name === 'rotateCropLeft') crop!.turn(-1);
  else if (name === 'rotateCropRight') crop!.turn(1);
  else if (name === 'flipCrop') crop!.flip('h');
  else if (name === 'flipCropVertical') crop!.flip('v');
  else if (name === 'applyCrop') crop!.apply();
  else crop!.close();
}

/** Checklists, colours and alignment. Returns whether it was one of those. */
function runStyleCommand(content: HTMLElement, { name, value }: Extract<ToPage, { type: 'command' }>): boolean {
  if (name === 'setTextColor' || name === 'setHighlight') {
    const { color } = value as ColorValue;
    const known = color === null ? null : colorOf(color);
    if (color !== null && !known) throw new Error(`Not a color: ${color}`);
    formats.pick(name === 'setTextColor' ? 'color' : 'highlight', known);
    return true;
  }
  const selection = document.getSelection();
  const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
  const item = itemAt(content, range);
  if (name === 'toggleChecked') {
    if (item) checklists!.toggle(item);
    return true;
  }
  if (name === 'align') {
    if (!range) return true;
    const before = content.innerHTML;
    setAlignment(content, range, (value as AlignValue).align);
    if (content.innerHTML !== before) report(content, before);
    return true;
  }
  if (item && (name === 'bulletList' || name === 'orderedList')) {
    const before = content.innerHTML;
    convertChecklist(item, name === 'bulletList' ? 'ul' : 'ol');
    report(content, before);
    return true;
  }
  return false;
}

const TABLE_COMMANDS = /^(add(Row|Column)|delete(Row|Column|Table)|toggleHeader|merge|splitCell|insertTable|(next|previous)Cell|(narrow|widen)Column|setColumnWidth|fitTable|resetTableSize)/;

function runTableCommand(content: HTMLElement, { name, value }: Extract<ToPage, { type: 'command' }>): void {
  if (content.contentEditable !== 'true') return;
  const selection = document.getSelection();
  const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
  const cell = cellAt(content, range);
  const before = content.innerHTML;
  if (name === 'insertTable') insertTable(content, range, value as TableValue);
  else if (!cell) return;
  else if (name === 'nextCell' || name === 'previousCell') goToCell(cell, name === 'nextCell' ? 1 : -1);
  else changeTable(content, cell, name as TableCommand, (value as ColumnWidthValue | undefined)?.width);
  if (content.innerHTML !== before) report(content, before);
  caretPlaced();
}

function handle(message: ToPage): void {
  if (message.type === 'init') {
    void init(message.config).catch((error) => post({ type: 'error', message: String(error?.message ?? error) }));
    return;
  }
  const content = contentOf();
  if (!editor || !content) return;
  switch (message.type) {
    case 'collaborate':
      refusals = [];
      share(content, message.document);
      break;
    case 'socket':
      socketEvent(message.id, message);
      break;
    case 'threads':
      collaboration?.share(message.set, message.removed, message.before);
      break;
    case 'addImages':
      images!.add(message.images);
      caretPlaced();
      showPlaceholder(content);
      queueState();
      break;
    case 'imageProgress':
      images!.progress(message.id, message.progress);
      break;
    case 'imageFailed':
      images!.fail(message.id);
      break;
    case 'imageDone': {
      const { id } = message;
      images!.finish(id, message.url, message.alt).catch((error: Error) => {
        images!.fail(id);
        post({ type: 'error', message: error.message });
      });
      break;
    }
    case 'holdImage':
      images!.hold(message.id, message.kind);
      break;
    case 'picture':
      crop!.provide(message.url, message.data);
      break;
    case 'replaceImage':
      void images!.replace(message.id, message.url, message.data, message.alt).catch((error: Error) => post({ type: 'error', message: error.message }));
      break;
    case 'replaceMedia':
      images!.replaceMedia(message.id, message.url, message.item);
      break;
    case 'command':
      collaboration?.newStep();
      // Once this is in the shared document.
      setTimeout(() => collaboration?.newStep(), 0);
      if (/Crop/.test(message.name)) {
        runCropCommand(message);
        break;
      }
      // Anything else done to the document ends it.
      crop!.close();
      player!.close();
      if (/Image|Media|insert(Video|Audio|File)/.test(message.name)) {
        if (/Image/.test(message.name)) runImageCommand(message);
        else runMediaCommand(message);
        if (/^(insert|remove)/.test(message.name)) caretPlaced();
        showPlaceholder(content);
        queueFollow();
        break;
      }
      images!.select(null);
      restoreSelection(content);
      if (isInlineFormat(message.name)) formats.press(message.name);
      else if (TABLE_COMMANDS.test(message.name)) {
        formats.clear();
        runTableCommand(content, message);
      } else if (message.name === 'startMention' || message.name === 'insertMention') {
        formats.clear();
        if (message.name === 'startMention') startMention(content, triggers.slice(0, 1));
        else insertMention(content, triggers, message.value as MentionValue);
        caretPlaced();
      } else if (content.contentEditable === 'true' && runStyleCommand(content, message)) {
        // Done.
      } else {
        formats.clear();
        const isStep = message.name === 'undo' || message.name === 'redo';
        const run = () => (isStep && shares ? collaboration?.step(message.name === 'redo') : runCommand(editor!, content, message.name, message.value, tappedChange));
        if (isStep) keepCaret(content, () => images!.throughHistory(run));
        else run();
        if (/^(undo|redo)$/.test(message.name)) leaveMention();
        if (/^(checklist|undo|redo|accept|reject)/.test(message.name)) caretPlaced();
      }
      if (message.name === 'nextChange' || message.name === 'previousChange') tappedChange = null;
      showPlaceholder(content);
      // Commands move the selection without an event for it in every browser.
      queueFollow();
      break;
    case 'comments':
      if (message.record) collaboration?.newStep();
      comments!.update(message);
      if (message.record) setTimeout(() => collaboration?.newStep(), 0);
      queueState();
      break;
    case 'startComment':
      if (images!.commentable) comments!.startOn(images!.commentable);
      else comments!.start(!images!.block && savedRange && content.contains(savedRange.commonAncestorContainer) ? savedRange : null);
      break;
    case 'cancelComment':
      comments!.cancel();
      break;
    case 'addComment': {
      collaboration?.newStep();
      const caret = comments!.add(message.id, message.anchorId);
      setTimeout(() => collaboration?.newStep(), 0);
      if (caret) {
        // Behind the comment, not on what was selected: the next letter would take its place.
        savedRange = caret;
        document.getSelection()?.removeAllRanges();
        if (document.activeElement === content) restoreSelection(content, false);
      }
      queueState();
      break;
    }
    case 'showComment':
      comments!.show(message.id);
      break;
    case 'setHTML':
      // First: for the others, the text would be deleted.
      stopSharing();
      applyEditable();
      crop!.close();
      player!.close();
      images!.forget();
      savedRange = null;
      tappedChange = null;
      formats.clear();
      documentNumber = message.document;
      editor.setContent(message.html || EMPTY);
      forgetDomHistory(content);
      forgetComposition(content);
      tidyMentions(content);
      comments!.loaded(message.document);
      images!.tidy();
      if (document.activeElement === content) {
        restoreSelection(content, false);
        caretPlaced();
        // Google's keyboard would add the word it knows from the document before to this one, with the next Enter.
        if (!/Apple/.test(navigator.vendor)) refocus();
      }
      window.scrollTo(0, 0);
      showPlaceholder(content);
      queueState();
      break;
    case 'replaceHTML':
      post({ type: 'replaced', id: message.id, done: replaceText(content, message.html, message.from) });
      break;
    case 'getHTML':
      post({ type: 'html', id: message.id, html: editor.value });
      break;
    case 'configure':
      configure(content, message.options);
      queueState();
      break;
    case 'focus': {
      crop!.close();
      player!.close();
      images!.select(null);
      // Focusing puts the caret at the start of the text.
      const hadFocus = document.activeElement === content;
      content.focus({ preventScroll: true });
      restoreSelection(content, hadFocus);
      revealCaret();
      break;
    }
    case 'blur':
      content.blur();
      break;
  }
}

/** Other text in the same document, as one step for Undo. */
function replaceText(content: HTMLElement, html: string, from: string | undefined): boolean {
  if ((shares && !collaboration!.canWrite(false)) || images!.uploading) return false;
  if (from !== undefined && editor!.value !== from) return false;
  crop!.close();
  player!.close();
  images!.select(null);
  formats.clear();
  tappedChange = null;
  const before = content.innerHTML;
  const next = document.createElement('div');
  next.innerHTML = editor!['sanitizeLoadedContent'](html || EMPTY);
  // What is the same at the start and at the end stays: its pictures are loaded, and others may write in it.
  const same = (a?: Node, b?: Node) => !!a && !!b && a.isEqualNode(b);
  const old = [...content.childNodes];
  const fresh = [...next.childNodes];
  while (same(old[0], fresh[0])) {
    old.shift();
    fresh.shift();
  }
  let behind: Node | null = null;
  while (same(old[old.length - 1], fresh[fresh.length - 1])) {
    behind = old.pop()!;
    fresh.pop();
  }
  if (!old.length && !fresh.length) return true;
  collaboration?.newStep();
  fresh.forEach((node) => content.insertBefore(node, old[0] ?? behind));
  old.forEach((node) => node.remove());
  images!.tidy();
  // It is the text now, and no suggestion.
  untracked(content, () => report(content, before));
  setTimeout(() => collaboration?.newStep(), 0);
  if (savedRange && !content.contains(savedRange.commonAncestorContainer)) savedRange = null;
  if (document.activeElement === content) {
    restoreSelection(content, false);
    caretPlaced();
    if (!/Apple/.test(navigator.vendor)) refocus();
  }
  showPlaceholder(content);
  queueState();
  return true;
}

function receive(message: ToPage): void {
  try {
    mentions?.forget();
    handle(message);
  } catch (error) {
    post({ type: 'error', message: String((error as Error)?.message ?? error) });
  }
}

/**
 * Losing the focus is what makes the browser finish the word. Taken back at once, the keyboard stays open. Android connects
 * it anew, and a key pressed in that moment, well under 0.1 s, can be lost. Without it none is, but the keyboard goes on
 * with the old word and writes it a second time: seen with only the caret moved, and with the text node replaced.
 */
function refocus(): void {
  const content = contentOf();
  const selection = document.getSelection();
  if (!content || !selection?.rangeCount) return;
  const range = selection.getRangeAt(0).cloneRange();
  content.blur();
  content.focus({ preventScroll: true });
  selection.removeAllRanges();
  selection.addRange(range);
}

/**
 * The caret was put somewhere else, not by a tap. An iPhone's keyboard goes on as if it had not moved: it takes the letters
 * typed next for the end of the word that was before, and corrects neither. It starts afresh when another field has had the
 * focus, not when the same one gets it back.
 */
function caretPlaced(): void {
  const content = contentOf();
  const selection = document.getSelection();
  if (!/Apple/.test(navigator.vendor) || document.activeElement !== content || !content || !selection?.rangeCount) return;
  const range = selection.getRangeAt(0).cloneRange();
  const field = document.createElement('input');
  field.setAttribute('aria-hidden', 'true');
  // Below 16px iOS would zoom in on it.
  field.style.cssText = 'position: fixed; top: 0; left: 0; width: 1px; height: 1px; padding: 0; border: 0; opacity: 0; font-size: 16px;';
  document.body.append(field);
  field.focus({ preventScroll: true });
  content.focus({ preventScroll: true });
  field.remove();
  selection.removeAllRanges();
  selection.addRange(range);
}

host.__editora = {
  receive(message) {
    // What others do must not end the word that is being composed.
    const ofOthers = message.type === 'socket' || message.type === 'threads' || (message.type === 'comments' && !message.set.length && !waiting.length);
    if (ofOthers && editor) {
      try {
        handle(message);
      } catch (error) {
        post({ type: 'error', message: String((error as Error)?.message ?? error) });
      }
      return;
    }
    if (!composing && !finishing && !waiting.length) {
      receive(message);
      return;
    }
    waiting.push(message);
    if (waiting.length > 1) return;
    if (composing) refocus();
    const content = contentOf();
    if (composing && content) endComposition(content);
    // Track changes marks the word just after the composition ends.
    setTimeout(() => {
      const messages = waiting;
      waiting = [];
      messages.forEach(receive);
    }, 30);
  },
};
window.addEventListener('error', (event) => {
  // Browsers report this when a size changes again while it is being handled. Nothing is wrong.
  if (!event.message?.startsWith('ResizeObserver loop')) post({ type: 'error', message: event.message || 'The editor page failed.' });
});
window.addEventListener('unhandledrejection', (event) => post({ type: 'error', message: String(event.reason?.message ?? event.reason) }));
post({ type: 'loaded' });
