import { createStyleElement } from '../../shared/injectedStyles';
import { mountOverlay } from '../../shared/overlayHost';
import { deepActiveElement } from '../../shared/shadowSelection';

/** What a card says. */
export interface Report {
  kind: 'busy' | 'success' | 'warning' | 'error' | 'question';
  title: string;
  message?: string;
  items?: string[];
  notes?: string[];
  actions?: Array<{ label: string; run: () => void }>;
  /** Keep a success on screen until it is dismissed. */
  stay?: boolean;
}

export interface ReportCard {
  show(report: Report): void;
  close(): void;
  readonly open: boolean;
}

const STYLE_ID = 'rte-docmgr-card-styles';
const DARK_THEME = '[data-theme="dark"], .dark, .editora-theme-dark';
const CSS = `
  .rte-docmgr-card {
    --card-bg: #ffffff; --card-text: #111827; --card-muted: #4b5563; --card-border: #d1d5db; --card-hover: #f3f4f6;
    --card-accent: #1d4ed8; --card-success: #15803d; --card-warning: #a16207; --card-error: #b91c1c;
    position: fixed; right: 16px; bottom: 16px; z-index: 100001; box-sizing: border-box; pointer-events: auto;
    width: min(380px, calc(100vw - 32px)); max-height: calc(100vh - 32px); overflow: auto; padding: 14px 16px;
    border: 1px solid var(--card-border); border-radius: 10px; background: var(--card-bg); color: var(--card-text);
    box-shadow: 0 12px 32px rgba(15, 23, 42, 0.2); text-align: left;
    font: 14px/1.45 var(--rte-font-family-base, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif);
  }
  .rte-docmgr-card[data-dark] {
    --card-bg: #1f2937; --card-text: #f3f4f6; --card-muted: #c3cad5; --card-border: #4b5563; --card-hover: #374151;
    --card-accent: #93c5fd; --card-success: #4ade80; --card-warning: #facc15; --card-error: #fca5a5;
  }
  .rte-docmgr-card * { box-sizing: border-box; }
  .rte-docmgr-card-head { display: flex; align-items: flex-start; gap: 10px; }
  .rte-docmgr-card-icon { flex: none; width: 20px; height: 20px; color: var(--card-accent); }
  .rte-docmgr-card[data-kind="success"] .rte-docmgr-card-icon { color: var(--card-success); }
  .rte-docmgr-card[data-kind="warning"] .rte-docmgr-card-icon, .rte-docmgr-card[data-kind="question"] .rte-docmgr-card-icon { color: var(--card-warning); }
  .rte-docmgr-card[data-kind="error"] .rte-docmgr-card-icon { color: var(--card-error); }
  .rte-docmgr-card-title { flex: 1; min-width: 0; margin: 0; font-size: 14px; font-weight: 600; line-height: 20px; color: inherit; overflow-wrap: anywhere; }
  .rte-docmgr-card-body { padding-left: 30px; }
  .rte-docmgr-card-body p { margin: 6px 0 0; color: var(--card-muted); overflow-wrap: anywhere; }
  .rte-docmgr-card-body ul { margin: 6px 0 0; padding: 0 0 0 18px; max-height: 200px; overflow: auto; list-style: disc; }
  .rte-docmgr-card-body li { margin: 2px 0; overflow-wrap: anywhere; }
  .rte-docmgr-card-close {
    flex: none; display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; margin: -4px -6px 0 0;
    padding: 0; border: 0; border-radius: 6px; background: transparent; color: var(--card-muted); cursor: pointer;
  }
  .rte-docmgr-card-close:hover { background: var(--card-hover); color: var(--card-text); }
  .rte-docmgr-card-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
  .rte-docmgr-card-action {
    min-height: 32px; padding: 5px 12px; border: 1px solid var(--card-border); border-radius: 6px; background: transparent;
    color: var(--card-text); font: inherit; font-weight: 500; cursor: pointer;
  }
  .rte-docmgr-card-action:hover { background: var(--card-hover); }
  .rte-docmgr-card[data-kind="question"] .rte-docmgr-card-action:first-child { border-color: #1d4ed8; background: #1d4ed8; color: #ffffff; }
  .rte-docmgr-card[data-kind="question"] .rte-docmgr-card-action:first-child:hover { background: #1e40af; }
  .rte-docmgr-card button:focus-visible, .rte-docmgr-card ul:focus-visible { outline: 2px solid var(--card-accent); outline-offset: 2px; }
  @media (max-width: 480px) {
    .rte-docmgr-card { right: 8px; bottom: 8px; width: calc(100vw - 16px); }
    .rte-docmgr-card-close { width: 40px; height: 40px; margin: -10px -10px 0 0; }
    .rte-docmgr-card-action { min-height: 40px; }
  }
  @media (prefers-reduced-motion: no-preference) {
    .rte-docmgr-card { animation: rte-docmgr-card-in 160ms ease-out; }
    .rte-docmgr-card[data-kind="busy"] .rte-docmgr-card-icon { animation: rte-docmgr-spin 0.8s linear infinite; }
    @keyframes rte-docmgr-card-in { from { transform: translateY(6px); } }
    @keyframes rte-docmgr-spin { to { transform: rotate(360deg); } }
  }
`;

const ICONS: Record<Report['kind'], string> = {
  busy: '<path d="M21 12a9 9 0 1 1-6.2-8.6"/>',
  success: '<path d="M20 6 9 17l-5-5"/>',
  warning: '<path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/>',
  question: '<path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/>',
  error: '<circle cx="12" cy="12" r="10"/><path d="m15 9-6 6M9 9l6 6"/>',
};

const svg = (paths: string, className: string) =>
  `<svg class="${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${paths}</svg>`;

/** Long enough to read, for a message that asks nothing. */
const SUCCESS_TIME = 6000;
let sequence = 0;
let current: ReportCard | null = null;

function element<K extends keyof HTMLElementTagNameMap>(name: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(name);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/**
 * A card in the corner of the screen that says how an import or export is going and what came of it. It takes the focus
 * only when it asks something. Good news goes away by itself; anything else stays until it is dismissed.
 */
export function openReportCard(editor: HTMLElement, dismissLabel: string): ReportCard {
  current?.close();
  if (!document.getElementById(STYLE_ID)) {
    const style = createStyleElement();
    style.id = STYLE_ID;
    style.textContent = CSS;
    document.head.appendChild(style);
  }

  const id = `rte-docmgr-card-${++sequence}`;
  const card = element('section', 'rte-docmgr-card');
  if (editor.closest(DARK_THEME)) card.setAttribute('data-dark', '');
  // Screen readers announce what changes inside a live region that was there before.
  const body = element('div', '');
  card.append(body);
  let timer = 0;
  let returnTo: HTMLElement | null = null;
  let open = true;
  let brief = false;

  const close = () => {
    if (!open) return;
    open = false;
    window.clearTimeout(timer);
    const hadFocus = card.contains(document.activeElement);
    card.remove();
    if (current === handle) current = null;
    if (hadFocus) (returnTo?.isConnected ? returnTo : editor).focus({ preventScroll: true });
  };
  card.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    close();
  });
  card.addEventListener('focusin', (event) => {
    if (event.relatedTarget instanceof HTMLElement && !card.contains(event.relatedTarget)) returnTo ??= event.relatedTarget;
  });

  const wait = () => {
    window.clearTimeout(timer);
    if (brief) timer = window.setTimeout(close, SUCCESS_TIME);
  };
  // Not while someone is reading it or on one of its buttons.
  const hold = () => window.clearTimeout(timer);
  const release = () => {
    if (open && !card.matches(':hover') && !card.contains(document.activeElement)) wait();
  };
  card.addEventListener('mouseenter', hold);
  card.addEventListener('focusin', hold);
  card.addEventListener('mouseleave', release);
  card.addEventListener('focusout', () => window.setTimeout(release));

  const show = (report: Report) => {
    if (!open) return;
    const hadFocus = card.contains(document.activeElement);
    const asks = report.kind === 'question';
    card.dataset.kind = report.kind;
    brief = report.kind === 'success' && !report.stay;
    card.setAttribute('role', asks ? 'alertdialog' : 'region');
    card.setAttribute('aria-labelledby', `${id}-title`);
    if (asks) card.setAttribute('aria-describedby', `${id}-body`);
    else card.removeAttribute('aria-describedby');
    // A question is announced when it gets the focus.
    body.setAttribute('role', report.kind === 'error' ? 'alert' : asks ? 'presentation' : 'status');

    const head = element('div', 'rte-docmgr-card-head');
    head.innerHTML = svg(ICONS[report.kind], 'rte-docmgr-card-icon');
    const title = element('p', 'rte-docmgr-card-title', report.title);
    title.id = `${id}-title`;
    head.append(title);
    if (report.kind !== 'busy') {
      const button = element('button', 'rte-docmgr-card-close');
      button.type = 'button';
      button.setAttribute('aria-label', dismissLabel);
      button.innerHTML = svg('<path d="M6 6l12 12M18 6L6 18"/>', '').replace('<svg', '<svg width="16" height="16"');
      button.addEventListener('click', close);
      head.append(button);
    }

    const details = element('div', 'rte-docmgr-card-body');
    details.id = `${id}-body`;
    if (report.message) details.append(element('p', '', report.message));
    if (report.items?.length) {
      const list = element('ul', '');
      // A long list scrolls, which has to work from the keyboard too.
      if (report.items.length > 6) {
        list.tabIndex = 0;
        list.setAttribute('aria-labelledby', title.id);
      }
      list.append(...report.items.map((item) => element('li', '', item)));
      details.append(list);
    }
    details.append(...(report.notes ?? []).map((note) => element('p', '', note)));
    let first: HTMLButtonElement | undefined;
    if (report.actions?.length) {
      const actions = element('div', 'rte-docmgr-card-actions');
      for (const action of report.actions) {
        const button = element('button', 'rte-docmgr-card-action', action.label);
        button.type = 'button';
        button.addEventListener('click', action.run);
        actions.append(button);
        first ??= button;
      }
      details.append(actions);
    }
    body.replaceChildren(head, details);

    if (asks) {
      returnTo ??= deepActiveElement();
      first?.focus({ preventScroll: true });
    } else if (hadFocus) {
      card.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
    }
    wait();
  };

  const handle: ReportCard = {
    show,
    close,
    get open() {
      return open && card.isConnected;
    },
  };
  current = handle;
  mountOverlay(card, editor);
  return handle;
}
