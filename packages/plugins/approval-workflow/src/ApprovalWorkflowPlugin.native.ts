import type { Plugin } from '@editora/core';
import { editorRootOf } from '../../shared/dockedPanel';
import { whilePageLives } from '../../shared/whilePageLives';
import { createStyleElement } from '../../shared/injectedStyles';
import { activeSelection, deepActiveElement } from '../../shared/shadowSelection';
import { ApprovalPanel, PANEL_CSS } from './approvalPanel';
import type { ApprovalWorkflowPluginOptions, ApprovalWorkflowState } from './types';
import { Workflow } from './workflow';

export type * from './types';

/**
 * Approval workflow: draft, review, approved, with sign-offs that belong to one exact text.
 *
 * It records and shows decisions. It runs in the browser, so it cannot enforce them: whatever publishes the document
 * has to check the approval on the server (see the README).
 */

const CONTENT_SELECTOR = '.rte-content, .editora-content';
const STYLE_ID = 'rte-approval-workflow-styles';
const TOOLBAR_GROUP_CLASS = 'approval';
const LEGACY_TOOLBAR_GROUP_CLASS = 'approvalWorkflow';
const DARK_THEME_SELECTOR = ':is([theme="dark"], [data-theme="dark"], .dark, .editora-theme-dark, .rte-theme-dark)';
/** Both editors list the plugins they were given on their root element under this key. */
const EDITOR_PLUGINS = Symbol.for('editora.plugins');
/** When to look for the editor a plugin was given to, in ms: React starts plugins before the editor is on the page. */
const LOOK_FOR_EDITOR = [0, 50, 200, 600, 1500, 4000];

const CSS = `
    .rte-toolbar-group-items.${TOOLBAR_GROUP_CLASS},
    .editora-toolbar-group-items.${TOOLBAR_GROUP_CLASS},
    .rte-toolbar-group-items.${LEGACY_TOOLBAR_GROUP_CLASS},
    .editora-toolbar-group-items.${LEGACY_TOOLBAR_GROUP_CLASS} {
      display: flex;
      border: 1px solid #ccc;
      border-radius: 3px;
      background: #fff;
    }

    .rte-toolbar-group-items.${TOOLBAR_GROUP_CLASS} .rte-toolbar-button,
    .editora-toolbar-group-items.${TOOLBAR_GROUP_CLASS} .editora-toolbar-button,
    .rte-toolbar-group-items.${LEGACY_TOOLBAR_GROUP_CLASS} .rte-toolbar-button,
    .editora-toolbar-group-items.${LEGACY_TOOLBAR_GROUP_CLASS} .editora-toolbar-button {
      border: none;
      border-radius: 0;
      border-right: 1px solid #ccc;
    }

    .rte-toolbar-button[data-command="toggleApprovalWorkflowPanel"].active,
    .editora-toolbar-button[data-command="toggleApprovalWorkflowPanel"].active,
    .rte-toolbar-button[data-command="reopenDraft"].active,
    .editora-toolbar-button[data-command="reopenDraft"].active {
      background-color: #ccc;
    }

    ${DARK_THEME_SELECTOR} .rte-toolbar-button[data-command="toggleApprovalWorkflowPanel"].active,
    ${DARK_THEME_SELECTOR} .editora-toolbar-button[data-command="toggleApprovalWorkflowPanel"].active,
    ${DARK_THEME_SELECTOR} .rte-toolbar-button[data-command="reopenDraft"].active,
    ${DARK_THEME_SELECTOR} .editora-toolbar-button[data-command="reopenDraft"].active {
      background: linear-gradient(180deg, #5eaaf6 0%, #4a95de 100%);
    }

    .rte-toolbar-group-items.${TOOLBAR_GROUP_CLASS} .rte-toolbar-item:last-child .rte-toolbar-button,
    .editora-toolbar-group-items.${TOOLBAR_GROUP_CLASS} .editora-toolbar-item:last-child .editora-toolbar-button,
    .rte-toolbar-group-items.${LEGACY_TOOLBAR_GROUP_CLASS} .rte-toolbar-item:last-child .rte-toolbar-button,
    .editora-toolbar-group-items.${LEGACY_TOOLBAR_GROUP_CLASS} .editora-toolbar-item:last-child .editora-toolbar-button {
      border-right: none;
    }

    ${DARK_THEME_SELECTOR} .rte-toolbar-group-items.${TOOLBAR_GROUP_CLASS},
    ${DARK_THEME_SELECTOR} .editora-toolbar-group-items.${TOOLBAR_GROUP_CLASS},
    ${DARK_THEME_SELECTOR} .rte-toolbar-group-items.${LEGACY_TOOLBAR_GROUP_CLASS},
    ${DARK_THEME_SELECTOR} .editora-toolbar-group-items.${LEGACY_TOOLBAR_GROUP_CLASS} {
      border-color: var(--editora-page-field-border, #566275);
    }
    ${DARK_THEME_SELECTOR} .rte-toolbar-group-items.${TOOLBAR_GROUP_CLASS} .rte-toolbar-button svg,
    ${DARK_THEME_SELECTOR} .editora-toolbar-group-items.${TOOLBAR_GROUP_CLASS} .editora-toolbar-button svg,
    ${DARK_THEME_SELECTOR} .rte-toolbar-group-items.${LEGACY_TOOLBAR_GROUP_CLASS} .rte-toolbar-button svg,
    ${DARK_THEME_SELECTOR} .editora-toolbar-group-items.${LEGACY_TOOLBAR_GROUP_CLASS} .editora-toolbar-button svg
    {
      fill: none;
    }

    ${DARK_THEME_SELECTOR} .rte-toolbar-group-items.${TOOLBAR_GROUP_CLASS} .rte-toolbar-button,
    ${DARK_THEME_SELECTOR} .editora-toolbar-group-items.${TOOLBAR_GROUP_CLASS} .editora-toolbar-button
    {
      border-color: #566275;
    }
    .rte-approval-locked-editor { box-shadow: inset 0 3px 0 #2f9e55; }
  ${PANEL_CSS}
`;

function ensureStyles(): void {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
  const style = createStyleElement();
  style.id = STYLE_ID;
  style.textContent = CSS;
  document.head.appendChild(style);
}

/** By editor, not by its text element: an editor whose settings change makes itself a new one. */
const workflows = new WeakMap<HTMLElement, Workflow>();
const panels = new WeakMap<HTMLElement, ApprovalPanel>();
const optionsByPlugin = new WeakMap<object, ApprovalWorkflowPluginOptions>();

interface CommandContext {
  editorElement?: unknown;
  contentElement?: unknown;
}

function contentIn(host: unknown): HTMLElement | null {
  if (!(host instanceof HTMLElement)) return null;
  return host.matches(CONTENT_SELECTOR) ? host : host.querySelector<HTMLElement>(CONTENT_SELECTOR);
}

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
  return (
    element?.closest<HTMLElement>(CONTENT_SELECTOR) ??
    deepActiveElement()?.closest<HTMLElement>(CONTENT_SELECTOR) ??
    document.querySelector<HTMLElement>(CONTENT_SELECTOR)
  );
}

function syncToolbar(workflow: Workflow): void {
  const root = editorRootOf(workflow.content);
  const active: Record<string, boolean> = {
    toggleApprovalWorkflowPanel: panels.has(root),
    requestApprovalReview: workflow.status === 'review',
    openApprovalForm: workflow.status === 'approved',
    reopenDraft: workflow.status === 'draft',
  };
  for (const [command, on] of Object.entries(active)) {
    root.querySelectorAll<HTMLElement>(`:is(.rte-toolbar-button, .editora-toolbar-button)[data-command="${command}"]`).forEach((button) => {
      button.classList.toggle('active', on);
      button.setAttribute('aria-pressed', String(on));
      button.setAttribute('data-active', String(on));
    });
  }
}

const onStateChanged = (event: Event) => {
  const workflow = event.target instanceof HTMLElement ? workflows.get(editorRootOf(event.target)) : undefined;
  if (workflow) syncToolbar(workflow);
};

function workflowFor(content: HTMLElement, fallback: ApprovalWorkflowPluginOptions): Workflow {
  const root = editorRootOf(content);
  const existing = workflows.get(root);
  if (existing) {
    existing.attach(content);
    return existing;
  }
  const own = ((root as unknown as Record<symbol, unknown>)[EDITOR_PLUGINS] as object[] | undefined)?.map((plugin) => optionsByPlugin.get(plugin)).find(Boolean);
  const workflow = new Workflow(content, own ?? fallback);
  workflows.set(root, workflow);
  syncToolbar(workflow);
  return workflow;
}

function openPanel(workflow: Workflow, focus: 'form' | 'none' = 'none'): ApprovalPanel {
  const root = editorRootOf(workflow.content);
  let panel = panels.get(root);
  if (panel && !panel.panel.element.isConnected) {
    panel.panel.close();
    panel = undefined;
  }
  if (!panel) {
    panel = new ApprovalPanel(workflow, () => {
      panels.delete(root);
      syncToolbar(workflow);
    });
    panels.set(root, panel);
    syncToolbar(workflow);
  }
  if (focus === 'form') panel.focusForm();
  return panel;
}

let users = 0;

/** A command's value: a text, or an object with the author and the text. */
function readEntry(value: unknown): { author?: string; comment?: string } {
  if (typeof value === 'string') return { comment: value };
  const { author, comment, message } = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  return {
    ...(typeof author === 'string' ? { author } : {}),
    ...(typeof (comment ?? message) === 'string' ? { comment: (comment ?? message) as string } : {}),
  };
}

export const ApprovalWorkflowPlugin = (options: ApprovalWorkflowPluginOptions = {}): Plugin => {
  ensureStyles();
  /** The editors this plugin was started for. */
  const started = new Set<HTMLElement>();
  let timers: Array<ReturnType<typeof setTimeout>> = [];

  const start = (content: HTMLElement) => {
    const root = editorRootOf(content);
    const existing = workflows.get(root);
    const workflow = workflowFor(content, options);
    started.add(root);
    if (existing && existing.options !== options) {
      const restored = options.state && options.state !== existing.options.state;
      existing.options = options;
      if (restored) existing.restore(options.state);
      else existing.refresh();
    }
    syncToolbar(workflow);
  };

  /** Runs a command on the editor it was given for. From a toolbar button the context comes first. */
  const on = (run: (workflow: Workflow, value: unknown) => boolean) => (value?: unknown, context?: CommandContext) => {
    const isContext = (candidate: unknown) => Boolean(candidate && typeof candidate === 'object' && ('contentElement' in candidate || 'editorElement' in candidate));
    const contextFirst = !context && isContext(value);
    const content = resolveContent(contextFirst ? (value as CommandContext) : context);
    if (!content) return false;
    return run(workflowFor(content, options), contextFirst ? undefined : value);
  };

  const plugin: Plugin = {
    name: 'approvalWorkflow',

    toolbar: [
      {
        id: 'approvalWorkflowGroup',
        label: 'Approval',
        type: 'group',
        command: 'approvalWorkflow',
        items: [
          { id: 'approvalWorkflow', label: 'Approval Workflow', command: 'toggleApprovalWorkflowPanel', shortcut: 'Mod-Alt-Shift-w', icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" focusable="false" aria-hidden="true"><rect x="4" y="5" width="16" height="14" rx="2.5" stroke="currentColor" stroke-width="1.7"/><path d="M8 10h8M8 14h5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><path d="m16.5 16 1.8 1.8 3.2-3.2" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>' },
          { id: 'approvalRequestReview', label: 'Request Review', command: 'requestApprovalReview', icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" focusable="false" aria-hidden="true"><circle cx="11" cy="11" r="6.5" stroke="currentColor" stroke-width="1.7"/><path d="M11 8v3l2 2" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><path d="M17.5 17.5 20 20" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>' },
          { id: 'approvalApprove', label: 'Approve', command: 'openApprovalForm', shortcut: 'Mod-Alt-Shift-p', icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" focusable="false" aria-hidden="true"><path d="M5 12.5 9.5 17 19 7.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><rect x="3.8" y="3.8" width="16.4" height="16.4" rx="3" stroke="currentColor" stroke-width="1.4"/></svg>' },
          { id: 'approvalReopen', label: 'Reopen Draft', command: 'reopenDraft', icon: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" focusable="false" aria-hidden="true"><path d="M8 8H4v4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><path d="M5 12a7 7 0 1 0 2-4.95" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>' },
        ],
      },
    ],

    commands: {
      approvalWorkflow: on((workflow) => {
        openPanel(workflow, 'form');
        return true;
      }),
      toggleApprovalWorkflowPanel: on((workflow, value) => {
        const panel = panels.get(editorRootOf(workflow.content));
        const show = typeof value === 'boolean' ? value : !panel;
        if (show) openPanel(workflow, 'form');
        else panel?.panel.close();
        return true;
      }),
      openApprovalForm: on((workflow) => {
        openPanel(workflow, 'form');
        return true;
      }),
      requestApprovalReview: on((workflow, value) => {
        const changed = workflow.requestReview(readEntry(value));
        openPanel(workflow);
        return changed;
      }),
      approveDocument: on((workflow, value) => {
        const refusal = workflow.approve(readEntry(value));
        // Something is missing, such as a name: the form is where to add it.
        if (refusal === 'name' || refusal === 'comment') openPanel(workflow, 'form');
        return refusal === null;
      }),
      reopenDraft: on((workflow, value) => workflow.reopen(readEntry(value))),
      addApprovalComment: on((workflow, value) => workflow.comment(readEntry(value))),
      setApprovalStatus: on((workflow, value) => {
        if (value === 'approved') return workflow.approve({}) === null;
        if (value === 'review') return workflow.requestReview();
        return value === 'draft' ? workflow.reopen() : false;
      }),
      setApprovalWorkflowState: on((workflow, value) => {
        if (!value || typeof value !== 'object') return false;
        workflow.restore(value);
        return true;
      }),
      setApprovalWorkflowOptions: on((workflow, value) => {
        if (!value || typeof value !== 'object') return false;
        const next = value as ApprovalWorkflowPluginOptions;
        workflow.options = { ...workflow.options, ...next, labels: { ...workflow.options.labels, ...next.labels } };
        if (next.state) workflow.restore(next.state);
        else workflow.refresh();
        return true;
      }),
      getApprovalWorkflowState: on((workflow, value) => {
        const { state } = workflow;
        if (typeof value === 'function') {
          try {
            (value as (state: ApprovalWorkflowState) => void)(state);
          } catch (error) {
            console.error('[ApprovalWorkflowPlugin] The getApprovalWorkflowState callback failed:', error);
          }
        }
        workflow.publish('editora:approval-state', state);
        return true;
      }),
    },

    keymap: {
      'Mod-Alt-Shift-w': 'toggleApprovalWorkflowPanel',
      'Mod-Alt-Shift-p': 'openApprovalForm',
    },

    init: (context?: CommandContext) => {
      users += 1;
      if (users === 1) document.addEventListener('editora:approval-state-changed', onStateChanged);
      const given = contentIn(context?.contentElement) ?? contentIn(context?.editorElement);
      if (given) start(given);
      // A restored approval has to lock the text at once, not when somebody first uses the workflow. The web component
      // starts plugins before it makes its text element, or makes a new one.
      const look = () => {
        document.querySelectorAll<HTMLElement>('[data-editora-editor], editora-editor').forEach((root) => {
          const plugins = (root as unknown as Record<symbol, unknown>)[EDITOR_PLUGINS] as object[] | undefined;
          const content = plugins?.includes(plugin) ? contentIn(root) : null;
          if (content && workflows.get(root)?.content !== content) start(content);
        });
      };
      timers = LOOK_FOR_EDITOR.map((delay) => setTimeout(whilePageLives(look), delay));
    },

    destroy: () => {
      timers.forEach(clearTimeout);
      timers = [];
      started.forEach((root) => {
        panels.get(root)?.panel.close();
        workflows.get(root)?.detach();
      });
      started.clear();
      users = Math.max(0, users - 1);
      if (users === 0) document.removeEventListener('editora:approval-state-changed', onStateChanged);
    },
  };
  optionsByPlugin.set(plugin, options);
  return plugin;
};
