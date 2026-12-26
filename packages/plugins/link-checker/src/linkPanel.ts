import { focusDockedPanel, openDockedPanel, revealBesidePanel, type DockedPanel } from '../../shared/dockedPanel';
import { recordDomHistory } from '../../shared/historyHelpers';
import { createStyleElement } from '../../shared/injectedStyles';
import { deepActiveElement } from '../../shared/shadowSelection';
import { severityIcon, UI_ICONS } from '../../shared/uiKit';
import { whilePageLives } from '../../shared/whilePageLives';
import { checkAddress, linksIn, webAddress, type LinkIssueKind } from './analyze';
import type { LinkCheckerLabels, LinkCheckerPluginOptions } from './LinkCheckerPlugin.native';
import type { LinkCheckResult } from './types';

const STYLE_ID = 'rte-link-checker-styles';
const PROBLEM = 'editora-link-problem';
const CURRENT = 'editora-link-current';
const RECHECK_DELAY = 400;
/** Addresses sent to the server at once, so that the first answers show before the last are in. */
const BATCH = 10;

const STYLES = `
  .rte-link-panel .rte-ui-card-more { padding: 6px 12px 12px; gap: 8px; }
  .rte-link-panel .rte-ui-field .rte-ui-button { flex: none; }
  .rte-link-panel .rte-link-address { display: block; margin-top: 2px; }
  .rte-link-panel .rte-ui-field .rte-ui-row { flex-wrap: nowrap; }
  ::highlight(${PROBLEM}) { text-decoration: underline wavy #c4320a; }
  ::highlight(${CURRENT}) { background-color: #ffe08a; color: #111827; }
`;

type Kind = LinkIssueKind | 'broken' | 'moved' | 'unknown';
const SEVERITY: Record<Kind, 'error' | 'warning' | 'info'> = {
  empty: 'error', address: 'error', unsafe: 'error', broken: 'error', anchor: 'warning', local: 'warning', contact: 'warning', moved: 'info', unknown: 'info',
};

/** One wrong address, and every link that has it. */
interface Problem {
  kind: Kind;
  href: string;
  message: string;
  suggestion?: string;
  links: HTMLAnchorElement[];
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
}

function button(text: string, run: () => void, className = 'rte-ui-button'): HTMLButtonElement {
  const element = el('button', className, text);
  element.type = 'button';
  element.addEventListener('click', run);
  return element;
}

/** The links to draw, by panel: the browser keeps one list for the whole page. */
const drawn = new Map<LinkPanel, { all: Element[]; current: Element[] }>();

function drawHighlights(): void {
  const registry = (window as { CSS?: { highlights?: Map<string, unknown> } }).CSS?.highlights;
  const Highlight = (window as unknown as { Highlight?: new (...ranges: Range[]) => unknown }).Highlight;
  if (!registry || !Highlight) return;
  for (const [name, part] of [[PROBLEM, 'all'], [CURRENT, 'current']] as const) {
    const ranges = Array.from(drawn.values()).flatMap((links) => links[part]).map((link) => {
      const range = document.createRange();
      range.selectNodeContents(link);
      return range;
    });
    if (ranges.length) registry.set(name, new Highlight(...ranges));
    else registry.delete(name);
  }
}

let ids = 0;

class LinkPanel {
  private readonly panel: DockedPanel;
  private readonly status = el('div', 'rte-ui-sr');
  private readonly summary = el('p', 'rte-ui-summary');
  private readonly progress = el('p', 'rte-ui-help');
  private readonly list = el('ul', 'rte-ui-list');
  private readonly none = el('div', 'rte-ui-empty');
  private readonly again: HTMLButtonElement;
  private readonly observer: MutationObserver;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private problems: Problem[] = [];
  private open: { kind: Kind; href: string } | null = null;
  /** What the list shows; it is only drawn again when that changes, so a half-typed address is kept. */
  private shown = '';

  private readonly results = new Map<string, LinkCheckResult>();
  private request: AbortController | null = null;
  private failed = false;

  constructor(
    private readonly content: HTMLElement,
    private readonly options: LinkCheckerPluginOptions,
    private readonly labels: LinkCheckerLabels,
    onClose: () => void,
  ) {
    if (!document.getElementById(STYLE_ID)) {
      const style = createStyleElement();
      style.id = STYLE_ID;
      style.textContent = STYLES;
      document.head.appendChild(style);
    }
    this.panel = openDockedPanel({
      content,
      className: 'rte-link-panel',
      title: labels.name,
      onClose: () => {
        clearTimeout(this.timer);
        this.observer?.disconnect();
        this.request?.abort();
        drawn.delete(this);
        drawHighlights();
        onClose();
      },
    });
    this.status.setAttribute('role', 'status');
    this.again = button(labels.checkAgain, () => {
      this.results.clear();
      this.failed = false;
      this.refresh();
    });
    const stack = el('div', 'rte-ui-stack');
    stack.append(this.status, this.summary, this.list, this.none, this.progress, this.again);
    this.panel.body.append(stack);
    this.panel.footer.hidden = !!options.check;
    this.panel.footer.textContent = labels.notVisited;
    this.again.hidden = !options.check;

    this.refresh();
    focusDockedPanel(this.panel);

    // Typing, undo, setContent and other people's edits all end up here.
    this.observer = new MutationObserver(() => {
      clearTimeout(this.timer);
      this.timer = setTimeout(whilePageLives(() => this.refresh()), RECHECK_DELAY);
    });
    this.observer.observe(content, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['href', 'id', 'name', 'contenteditable'] });
  }

  close(): void {
    this.panel.close();
  }

  get connected(): boolean {
    return this.panel.element.isConnected && this.content.isConnected;
  }

  private get editable(): boolean {
    return this.content.getAttribute('contenteditable') !== 'false';
  }

  // ---- Finding the problems --------------------------------------------------------------------------------------

  private problemWith(href: string): Pick<Problem, 'kind' | 'message' | 'suggestion'> | null {
    const { issues, reasons } = this.labels;
    const issue = checkAddress(href, this.content);
    if (issue) return { ...issue, message: issues[issue.kind] };
    const address = webAddress(href, this.options.baseUrl);
    const result = address ? this.results.get(address) : undefined;
    if (!result || result.status === 'ok') return null;
    if (result.status === 'moved') {
      if (!result.location) return null;
      // The part after # is not sent to a site, so it is not in its answer either.
      const hash = href.includes('#') && !result.location.includes('#') ? href.slice(href.indexOf('#')) : '';
      return { kind: 'moved', message: issues.moved, suggestion: `${result.location}${hash}` };
    }
    return { kind: result.status, message: `${issues[result.status]}${result.reason ? `: ${reasons[result.reason] ?? result.reason}` : ''}` };
  }

  private refresh(): void {
    clearTimeout(this.timer);
    const links = linksIn(this.content);
    const found = new Map<string, Problem>();
    for (const link of links) {
      const href = link.getAttribute('href') ?? '';
      const known = found.get(href);
      if (known) {
        known.links.push(link);
        continue;
      }
      const problem = this.problemWith(href);
      if (problem) found.set(href, { ...problem, href, links: [link] });
    }
    const rank = { error: 0, warning: 1, info: 2 };
    // In the order of the text, the ones that surely do not work first.
    this.problems = Array.from(found.values()).sort((a, b) => rank[SEVERITY[a.kind]] - rank[SEVERITY[b.kind]]);
    if (this.open && !this.problems.some((problem) => this.isOpen(problem))) this.open = null;
    this.draw(links.length);
    void this.visit(links);
  }

  private async ask(urls: string[], signal: AbortSignal): Promise<LinkCheckResult[]> {
    const { check } = this.options;
    if (typeof check === 'function') return check(urls, { signal });
    const response = await fetch(check!, { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify({ urls }), signal });
    if (!response.ok) throw new Error(`The link check endpoint answered ${response.status}`);
    return ((await response.json()) as { results: LinkCheckResult[] }).results;
  }

  private async visit(links: HTMLAnchorElement[]): Promise<void> {
    if (!this.options.check || this.request || this.failed) return;
    const wanted = new Set<string>();
    for (const link of links) {
      const href = link.getAttribute('href') ?? '';
      const address = checkAddress(href, this.content) ? null : webAddress(href, this.options.baseUrl);
      if (address && !this.results.has(address)) wanted.add(address);
    }
    if (!wanted.size) return;
    const request = new AbortController();
    this.request = request;
    const urls = Array.from(wanted);
    this.again.disabled = true;
    try {
      for (let at = 0; at < urls.length; at += BATCH) {
        this.progress.textContent = this.labels.checking(at, urls.length);
        const batch = urls.slice(at, at + BATCH);
        const results = await this.ask(batch, request.signal);
        if (request.signal.aborted) return;
        batch.forEach((url) => this.results.set(url, { url, status: 'unknown', reason: 'failed' }));
        for (const result of results) if (result && batch.includes(result.url)) this.results.set(result.url, result);
        this.progress.textContent = this.labels.checking(Math.min(at + BATCH, urls.length), urls.length);
        // Shows what is known so far. `request` is still set, so it does not start a second round.
        this.refresh();
      }
      this.progress.textContent = '';
    } catch (error) {
      if (request.signal.aborted) return;
      this.failed = true;
      this.progress.textContent = this.labels.checkFailed;
      console.error('[LinkCheckerPlugin] Could not check the addresses:', error);
    } finally {
      this.request = null;
      this.again.disabled = false;
    }
    this.announce();
    // Links that were added in the meantime.
    this.refresh();
  }

  // ---- Showing them ----------------------------------------------------------------------------------------------

  private isOpen(problem: Problem): boolean {
    return this.open?.kind === problem.kind && this.open.href === problem.href;
  }

  private announce(prefix = ''): void {
    this.status.textContent = `${prefix} ${this.summary.hidden ? this.none.textContent : this.summary.textContent}`.trim();
  }

  private draw(count: number): void {
    const key = JSON.stringify([this.editable, count === 0, this.problems.map((problem) => [problem.kind, problem.href, problem.message, problem.suggestion, this.textOf(problem)])]);
    this.summary.textContent = this.labels.summary(this.problems.length, count);
    if (key !== this.shown) {
      const first = !this.shown;
      this.shown = key;
      // Drawing again removes the control that has the focus: give it back in the same place.
      const hadFocus = this.list.contains(deepActiveElement());
      this.summary.hidden = this.list.hidden = !this.problems.length;
      this.none.hidden = !!this.problems.length;
      this.none.innerHTML = UI_ICONS.check;
      this.none.append(el('strong', '', count ? this.labels.none : this.labels.noLinks), count ? this.labels.noneHelp : '');
      this.list.replaceChildren(...this.problems.map((problem) => this.drawProblem(problem)));
      if (hadFocus) this.focusList();
      if (first) this.announce();
    }
    this.sync();
  }

  private textOf(problem: Problem): string {
    const text = (problem.links[0].textContent ?? '').replace(/\s+/g, ' ').trim() || problem.links[0].querySelector('img')?.alt || '';
    const short = text.length > 80 ? `${text.slice(0, 79)}…` : text;
    return short || problem.links.length > 1 ? this.labels.text(short || this.labels.noText, problem.links.length) : this.labels.noText;
  }

  private focusList(): void {
    const target = this.list.querySelector<HTMLElement>('.active .rte-ui-card-button') ?? this.list.querySelector<HTMLElement>('.rte-ui-card-button');
    (target ?? this.panel.element.querySelector<HTMLElement>('.rte-docked-close'))?.focus({ preventScroll: true });
  }

  private drawProblem(problem: Problem): HTMLLIElement {
    const item = el('li', 'rte-ui-card');
    item.dataset.kind = problem.kind;
    const toggle = button('', () => {
      this.open = this.isOpen(problem) ? null : { kind: problem.kind, href: problem.href };
      this.sync();
      if (!this.open) return;
      item.scrollIntoView?.({ block: 'nearest' });
      const link = this.problems.find((other) => this.isOpen(other))?.links[0];
      if (link) revealBesidePanel(this.panel, link);
    }, 'rte-ui-card-button');
    toggle.innerHTML = severityIcon(SEVERITY[problem.kind]);
    const words = el('span', '', problem.message);
    words.append(el('span', 'rte-ui-meta rte-link-address', this.textOf(problem)));
    toggle.append(words);

    const more = el('div', 'rte-ui-card-more');
    more.id = `rte-link-${++ids}`;
    toggle.setAttribute('aria-controls', more.id);
    const web = webAddress(problem.href, this.options.baseUrl);
    if (!this.editable) more.append(el('p', '', problem.href));
    if (this.editable) {
      if (problem.suggestion) more.append(button(this.labels.use(problem.suggestion), () => this.change(problem, problem.suggestion!)));
      const field = el('div', 'rte-ui-field');
      const label = el('label', '', this.labels.address);
      const row = el('div', 'rte-ui-row');
      const input = el('input', 'rte-ui-input');
      input.type = 'text';
      input.id = `rte-link-${++ids}`;
      label.htmlFor = input.id;
      input.value = problem.href;
      input.autocapitalize = 'off';
      input.spellcheck = false;
      const apply = () => {
        const value = input.value.trim();
        const wrong = value ? checkAddress(value, this.content)?.kind : 'empty';
        if (value === problem.href || wrong === 'empty' || wrong === 'unsafe') {
          input.setAttribute('aria-invalid', 'true');
          input.focus();
          return;
        }
        this.change(problem, value);
      };
      input.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' || event.isComposing) return;
        event.preventDefault();
        apply();
      });
      row.append(input, button(this.labels.change, apply));
      field.append(label, row);
      more.append(field);
    }
    const actions = el('div', 'rte-ui-row');
    if (this.editable) actions.append(button(this.labels.removeLink, () => this.change(problem, null)));
    if (web && ['broken', 'unknown', 'moved'].includes(problem.kind)) {
      const visit = el('a', 'rte-ui-button', this.labels.open);
      visit.href = web;
      visit.target = '_blank';
      visit.rel = 'noopener noreferrer';
      actions.append(visit);
    }
    more.append(actions);
    item.append(toggle, more);
    return item;
  }

  private sync(): void {
    Array.from(this.list.children).forEach((item, index) => {
      const open = this.isOpen(this.problems[index]);
      item.classList.toggle('active', open);
      item.firstElementChild!.setAttribute('aria-expanded', String(open));
      (item.lastElementChild as HTMLElement).hidden = !open;
    });
    drawn.set(this, {
      all: this.problems.filter(({ kind }) => SEVERITY[kind] !== 'info').flatMap(({ links }) => links),
      current: this.problems.find((problem) => this.isOpen(problem))?.links ?? [],
    });
    drawHighlights();
  }

  // ---- Fixing them -----------------------------------------------------------------------------------------------

  /** Gives every link of a problem a new address, or with null leaves only its text. One undo step. */
  private change(problem: Problem, address: string | null): void {
    // The document may have changed since the list was drawn.
    const links = linksIn(this.content).filter((link) => (link.getAttribute('href') ?? '') === problem.href);
    const index = this.problems.findIndex((other) => other.href === problem.href);
    const before = this.content.innerHTML;
    for (const link of links) {
      if (address === null) link.replaceWith(...Array.from(link.childNodes));
      else link.setAttribute('href', address);
    }
    if (this.content.innerHTML !== before) {
      this.content.normalize();
      recordDomHistory(this.content, before);
      this.content.dispatchEvent(new Event('input', { bubbles: true }));
    }
    this.open = null;
    this.refresh();
    this.announce(this.labels.fixed);
    // On to the problem that took this one's place, so the list can be worked through from the keyboard.
    const rest = this.list.querySelectorAll<HTMLElement>('.rte-ui-card-button');
    const next = rest[Math.min(index, rest.length - 1)];
    if (next) next.focus({ preventScroll: true });
    else this.focusList();
  }
}

const openPanels = new Map<HTMLElement, LinkPanel>();

/** Opens the checker for the editor with this content, or closes it if it is open. */
export function toggleLinkPanel(content: HTMLElement, options: LinkCheckerPluginOptions, labels: LinkCheckerLabels): void {
  openPanels.forEach((panel, element) => {
    if (!panel.connected) panel.close();
    if (!element.isConnected) openPanels.delete(element);
  });
  const existing = openPanels.get(content);
  if (existing) {
    existing.close();
    content.focus({ preventScroll: true });
    return;
  }
  openPanels.set(content, new LinkPanel(content, options, labels, () => openPanels.delete(content)));
}
