import type { Plugin } from '@editora/core';
import { findComments } from '../../shared/commentsAccess';
import { editorRootOf } from '../../shared/dockedPanel';
import { recordDomHistory } from '../../shared/historyHelpers';
import { createStyleElement } from '../../shared/injectedStyles';
import { notify } from '../../shared/notify';
import { activeSelection, deepActiveElement } from '../../shared/shadowSelection';
import { DEFAULT_LABELS, getDocumentManagerConfig, type DocumentManagerConfig, type DocumentManagerLabels } from './constants';
import type { MadeFile } from './documentManager';
import { openReportCard, type ReportCard } from './reportCard';

const CONTENT_SELECTOR = '.rte-content, .editora-content';
const BUSY_STYLE_ID = 'rte-document-manager-styles';
const BUSY_CSS = `
.rte-toolbar-button[data-busy="true"], .editora-toolbar-button[data-busy="true"] { position: relative; cursor: progress; }
.rte-toolbar-button[data-busy="true"] > *, .editora-toolbar-button[data-busy="true"] > * { visibility: hidden; }
.rte-toolbar-button[data-busy="true"]::after, .editora-toolbar-button[data-busy="true"]::after {
  content: ""; position: absolute; top: 50%; left: 50%; width: 14px; height: 14px; margin: -7px 0 0 -7px;
  border: 2px solid currentColor; border-right-color: transparent; border-radius: 50%; opacity: 0.7;
  animation: rte-docmgr-busy 0.7s linear infinite;
}
@keyframes rte-docmgr-busy { to { transform: rotate(360deg); } }
`;

interface CommandContext {
  editorElement?: unknown;
  contentElement?: unknown;
}

function contentIn(host: unknown): HTMLElement | null {
  if (!(host instanceof HTMLElement)) return null;
  return host.matches(CONTENT_SELECTOR) ? host : host.querySelector<HTMLElement>(CONTENT_SELECTOR);
}

/** The text of the editor the command was given in, also when it is read-only and when there are several on the page. */
function resolveContent(context?: CommandContext): HTMLElement | null {
  const direct = contentIn(context?.contentElement) ?? contentIn(context?.editorElement);
  if (direct) return direct;
  const commandRoot = (window as { __editoraCommandEditorRoot?: unknown }).__editoraCommandEditorRoot;
  if (commandRoot instanceof HTMLElement && commandRoot.isConnected) {
    const content = contentIn(commandRoot) ?? contentIn(editorRootOf(commandRoot));
    if (content) return content;
  }
  const selection = activeSelection();
  const node = selection && selection.rangeCount > 0 ? selection.getRangeAt(0).startContainer : null;
  const element = node instanceof Element ? node : node?.parentElement;
  const near = element?.closest<HTMLElement>(CONTENT_SELECTOR) ?? deepActiveElement()?.closest<HTMLElement>(CONTENT_SELECTOR);
  if (near) return near;
  // With two editors on the page a guess could hand over the wrong document.
  const all = document.querySelectorAll<HTMLElement>(CONTENT_SELECTOR);
  return all.length === 1 ? all[0] : null;
}

/** Show a spinner on the button that was pressed. It keeps the focus, so the keyboard stays where it was. */
function markBusy(content: HTMLElement): () => void {
  const button = (window as { __editoraLastCommandButton?: unknown }).__editoraLastCommandButton;
  if (!(button instanceof HTMLElement) || !button.isConnected || !editorRootOf(content).contains(button)) return () => undefined;
  if (!document.getElementById(BUSY_STYLE_ID)) {
    const style = createStyleElement();
    style.id = BUSY_STYLE_ID;
    style.textContent = BUSY_CSS;
    document.head.appendChild(style);
  }
  button.setAttribute('data-busy', 'true');
  button.setAttribute('aria-busy', 'true');
  return () => {
    button.removeAttribute('data-busy');
    button.removeAttribute('aria-busy');
  };
}

/** Editors with an import or export under way: pressing the button again does not start a second one. */
const working = new WeakSet<HTMLElement>();

const fill = (text: string, values: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (whole, key: string) => (key in values ? String(values[key]) : whole));

/** A name every file system takes. */
function safeName(name: string): string {
  const clean = Array.from(name.normalize('NFC').replace(/[\u0000-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069<>:"/\\|?*]+/g, ' ').replace(/\s+/g, ' ').trim())
    .slice(0, 80)
    .join('')
    .replace(/^\.+|[. ]+$/g, '');
  return clean || 'document';
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

const isEditable = (content: HTMLElement) => content.getAttribute('contenteditable') !== 'false';

function placeCaretAtStart(content: HTMLElement): void {
  content.focus({ preventScroll: true });
  const range = document.createRange();
  const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
  const first = walker.nextNode();
  if (first) range.setStart(first, 0);
  else range.setStart(content.firstElementChild ?? content, 0);
  range.collapse(true);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

/**
 * Opens Word files in the editor and saves the document as Word or PDF, in the browser: nothing is uploaded unless a
 * server for Word export is configured. After each import or export a card says what could not be kept.
 */
export const DocumentManagerPlugin = (options: Partial<DocumentManagerConfig> = {}): Plugin => {
  const configNow = (): DocumentManagerConfig => ({ ...getDocumentManagerConfig(), ...options });
  const labelsNow = (config: DocumentManagerConfig): DocumentManagerLabels => ({ ...DEFAULT_LABELS, ...config.labels });

  function fileNameFor(config: DocumentManagerConfig, content: HTMLElement, title: string, extension: string): string {
    const given = typeof config.fileName === 'function' ? config.fileName(content) : config.fileName;
    const name = safeName(given || title);
    return name.toLowerCase().endsWith(extension) ? name : name + extension;
  }

  function tell(callback: (() => void) | undefined): void {
    try {
      callback?.();
    } catch (error) {
      console.error('[document-manager] a callback threw', error);
    }
  }

  async function exportFile(content: HTMLElement, format: 'word' | 'pdf'): Promise<boolean> {
    if (working.has(content)) return false;
    working.add(content);
    const done = markBusy(content);
    const config = configNow();
    const labels = labelsNow(config);
    const card = openReportCard(content, labels.dismiss);
    const extension = format === 'word' ? '.docx' : '.pdf';
    let filename = fileNameFor(config, content, '', extension);
    card.show({ kind: 'busy', title: fill(labels.making, { name: filename }) });
    try {
      // What is in the editor now goes into the file, whatever is typed while it is made.
      const source = content.innerHTML;
      let maker: typeof import('./documentManager');
      try {
        maker = await import('./documentManager');
      } catch (error) {
        console.error('[document-manager] the converter could not be loaded', error);
        throw new Error(labels.loadFailed);
      }
      const prepared = maker.prepareForExport(source, format);
      filename = fileNameFor(config, content, prepared.title, extension);
      card.show({ kind: 'busy', title: fill(labels.making, { name: filename }) });

      const comments = findComments(content);
      const file = await (format === 'word'
        ? maker.makeWord(prepared, filename, { config, editor: content, comments: comments?.get() })
        : maker.makePdf(prepared, { config, editor: content }));

      const save = () => {
        maker.download(file.blob, filename);
        report(card, file, format, fill(labels.saved, { name: filename }), labels, maker.summarize);
        tell(() => config.onExport?.({ format, filename, warnings: file.warnings, editor: content }));
      };
      const unreadable = file.unreadable && [...file.unreadable.unshaped, ...file.unreadable.reversed, ...file.unreadable.missing];
      if (!unreadable?.length) {
        save();
        return true;
      }

      // A file full of question marks must not go out as if it were the document.
      const list = maker.describeUnreadable(file.unreadable!);
      card.show({
        kind: 'question',
        title: fill(labels.unreadableTitle, { name: filename }),
        message: fill(labels.unreadableText, { list }),
        notes: [labels.unreadableHelp],
        actions: [
          {
            label: labels.print,
            run: () => {
              card.close();
              void import('../../shared/printFrame')
                .then(({ printHtml }) => printHtml(maker.sanitizeHtml(prepared.html), { title: prepared.title || filename.slice(0, -extension.length), lang: content.closest('[lang]')?.getAttribute('lang') ?? undefined }))
                .catch((error) => notify(messageOf(error), 'error'));
            },
          },
          { label: labels.downloadAnyway, run: save },
        ],
      });
      return true;
    } catch (error) {
      console.error(`[document-manager] the ${format} file could not be made`, error);
      card.show({ kind: 'error', title: fill(labels.exportFailed, { name: filename }), message: messageOf(error) });
      return false;
    } finally {
      working.delete(content);
      done();
    }
  }

  function report(
    card: ReportCard,
    file: Pick<MadeFile, 'warnings' | 'serverFailed'>,
    format: 'word' | 'pdf',
    title: string,
    labels: DocumentManagerLabels,
    summarize: (warnings: string[], format: 'word' | 'pdf') => { items: string[]; notes: string[] },
    more: { notes?: string[]; actions?: Array<{ label: string; run: () => void }> } = {},
  ): void {
    const { items, notes } = summarize(file.warnings, format);
    const message = items.length > 1 ? fill(labels.lostMany, { count: items.length }) : items.length ? labels.lostOne : notes.length ? labels.onlyLooks : labels.allKept;
    const extra = [...(file.serverFailed ? [labels.serverFailed] : []), ...(more.notes ?? [])];
    card.show({
      kind: items.length ? 'warning' : 'success',
      // Good news goes away by itself, but not a button someone may still want.
      stay: notes.length > 0 || extra.length > 0 || !!more.actions,
      title,
      message,
      items,
      notes: [...notes, ...extra],
      actions: more.actions,
    });
  }

  async function importFile(content: HTMLElement, file: File): Promise<void> {
    if (working.has(content)) return;
    working.add(content);
    const done = markBusy(content);
    const config = configNow();
    const labels = labelsNow(config);
    const card = openReportCard(content, labels.dismiss);
    card.show({ kind: 'busy', title: fill(labels.reading, { name: file.name }) });
    try {
      let reader: typeof import('./documentManager');
      try {
        reader = await import('./documentManager');
      } catch (error) {
        console.error('[document-manager] the converter could not be loaded', error);
        throw new Error(labels.loadFailed);
      }
      const comments = findComments(content);
      const result = await reader.importFromWord(file, config.wordImport, new Set(comments?.get().map((thread) => thread.id)));
      // Reading takes a moment, in which the document can be locked, or the editor closed.
      if (!content.isConnected) throw new Error(labels.editorGone);
      if (!isEditable(content)) throw new Error(labels.readOnly);

      const before = content.innerHTML;
      const replaced = !!content.textContent?.trim() || !!content.querySelector('img, table, video, iframe, hr');
      content.innerHTML = result.html;
      recordDomHistory(content, before);
      if (result.comments.length) comments?.add(result.comments);
      content.dispatchEvent(new Event('input', { bubbles: true }));
      placeCaretAtStart(content);
      const after = content.innerHTML;

      const warnings = [...result.warnings];
      const { header, footer } = result.layout;
      if (header || footer) warnings.push(header && footer ? 'The header and footer were left out' : `The ${header ? 'header' : 'footer'} was left out`);
      if (result.comments.length && !comments) warnings.push(result.comments.length === 1 ? 'A comment was left out' : `${result.comments.length} comments were left out`);

      const undo = () => {
        if (content.innerHTML !== after || !isEditable(content)) return;
        content.innerHTML = before;
        recordDomHistory(content, after);
        content.dispatchEvent(new Event('input', { bubbles: true }));
        placeCaretAtStart(content);
        card.close();
        notify(labels.undone);
      };
      const show = (undoable: boolean) =>
        report(card, { warnings }, 'word', fill(labels.imported, { name: file.name }), labels, reader.summarize, {
          notes: replaced ? [labels.replaced] : [],
          actions: replaced && undoable ? [{ label: labels.undo, run: undo }] : undefined,
        });
      show(true);
      if (replaced) {
        // Once the new text is edited, the button would throw that work away: the editor's own Undo goes step by step.
        const watcher = new MutationObserver(() => {
          if (card.open && content.innerHTML === after) return;
          watcher.disconnect();
          if (card.open) show(false);
        });
        watcher.observe(content, { childList: true, characterData: true, subtree: true });
      }
      tell(() => config.onImport?.({ file, html: result.html, layout: result.layout, comments: result.comments, warnings, editor: content }));
    } catch (error) {
      console.error('[document-manager] the Word file could not be imported', error);
      card.show({ kind: 'error', title: fill(labels.importFailed, { name: file.name }), message: messageOf(error) });
    } finally {
      working.delete(content);
      done();
    }
  }

  const on =
    <T>(run: (content: HTMLElement) => T) =>
    (value?: unknown, context?: CommandContext): T | false => {
      // The web component gives the context first when a command has no value.
      const first = value as CommandContext | undefined;
      const content = resolveContent(context ?? (first && typeof first === 'object' ? first : undefined));
      if (!content) {
        notify(labelsNow(configNow()).noEditor);
        return false;
      }
      return run(content);
    };

  return {
    name: 'document-manager',

    toolbar: [
      {
        id: 'importWord',
        label: 'Import Word',
        command: 'importWord',
        icon: '<svg width="24" height="24" viewBox="0 0 24 24" focusable="false"><path fill-rule="evenodd" clip-rule="evenodd" d="M7 3h7.4L19 7.6V15h-2V9h-4V5H5c0-1.1.9-2 2-2Z"></path><path d="M9.5 7A1.5 1.5 0 0 1 11 8.4v7.1A1.5 1.5 0 0 1 9.6 17H2.5A1.5 1.5 0 0 1 1 15.6V8.5A1.5 1.5 0 0 1 2.4 7h7.1Zm-1 2.8-1 2.6-1-2.5v-.1a.6.6 0 0 0-1 0l-.1.1-.9 2.5-1-2.5v-.1a.6.6 0 0 0-1 .4v.1l1.5 4v.1a.6.6 0 0 0 1 0v-.1l1-2.5.9 2.5v.1a.6.6 0 0 0 1 0H8l1.6-4v-.2a.6.6 0 0 0-1.1-.4Z"></path><path fill-rule="evenodd" clip-rule="evenodd" d="M11.4 18.2a1 1 0 0 0 1.2 1.6l1.4-1V22a1 1 0 1 0 2 0v-3.1l1.4 1a1 1 0 0 0 1.2-1.7L15 15.8l-3.6 2.4Z"></path></svg>',
        type: 'button',
      },
      {
        id: 'exportWord',
        label: 'Export Word',
        command: 'exportWord',
        icon: '<svg width="24" height="24" viewBox="0 0 24 24" focusable="false"><path d="M9.5 7A1.5 1.5 0 0 1 11 8.4v7.1A1.5 1.5 0 0 1 9.6 17H2.5A1.5 1.5 0 0 1 1 15.6V8.5A1.5 1.5 0 0 1 2.4 7h7.1Zm-1 2.8-1 2.6-1-2.5v-.1a.6.6 0 0 0-1 0l-.1.1-.9 2.5-1-2.5v-.1a.6.6 0 0 0-1 .4v.1l1.5 4v.1a.6.6 0 0 0 1 0v-.1l1-2.5.9 2.5v.1a.6.6 0 0 0 1 0H8l1.6-4v-.2a.6.6 0 0 0-1.1-.4Z"></path><path fill-rule="evenodd" clip-rule="evenodd" d="M7 3h7.4L19 7.6V17h-2V9h-4V5H7v3H5V5c0-1.1.9-2 2-2ZM15 17a1 1 0 1 0-2 0v3.1l-1.4-1a1 1 0 1 0-1.2 1.7l3.6 2.4 3.6-2.4a1 1 0 0 0-1.2-1.6l-1.4 1V17Z"></path></svg>',
        type: 'button',
      },
      {
        id: 'exportPdf',
        label: 'Export PDF',
        command: 'exportPdf',
        icon: '<svg width="24" height="24" viewBox="0 0 24 24" focusable="false"><path fill-rule="evenodd" clip-rule="evenodd" d="M7 3h7.4L19 7.6V17h-2V9h-4V5H7v3H5V5c0-1.1.9-2 2-2Z"></path><path d="M2.6 15.2v-1.9h1c.6 0 1-.2 1.4-.5.3-.3.5-.7.5-1.2s-.2-.9-.5-1.2a2 2 0 0 0-1.3-.4H1v5.2h1.6Zm.4-3h-.4v-1.1h.5l.6.1.2.5c0 .1 0 .3-.2.4l-.7.1Zm5.7 3 1-.1c.3 0 .5-.2.7-.4l.5-.8c.2-.3.2-.7.2-1.3v-1l-.5-.8c-.2-.3-.4-.5-.7-.6L8.7 10H6.3v5.2h2.4Zm-.4-1.1H8v-3h.4c.5 0 .8.2 1 .4l.2 1.1-.1 1-.3.3-.8.2Zm5.3 1.2V13h2v-1h-2v-1H16V10h-4v5.2h1.6Z"></path><path fill-rule="evenodd" clip-rule="evenodd" d="M15 17a1 1 0 1 0-2 0v3.1l-1.4-1a1 1 0 1 0-1.2 1.7l3.6 2.4 3.6-2.4a1 1 0 0 0-1.2-1.6l-1.4 1V17Z"></path></svg>',
        type: 'button',
      },
    ],

    commands: {
      /** Opens the file dialog. The editor the command was given in gets the file, whatever has the focus afterwards. */
      importWord: on((content) => {
        if (!isEditable(content)) return false;
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document';
        input.style.display = 'none';
        // Safari can forget an input that is not in the page before the file is chosen.
        document.body.appendChild(input);
        input.addEventListener('change', () => {
          const file = input.files?.[0];
          input.remove();
          if (file) void importFile(content, file);
        });
        input.addEventListener('cancel', () => input.remove());
        input.click();
        return true;
      }),
      exportWord: on((content) => exportFile(content, 'word')),
      exportPdf: on((content) => exportFile(content, 'pdf')),
    },

    keymap: {},
  };
};
