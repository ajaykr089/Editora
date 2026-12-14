import { ElementBase } from '../ElementBase';

const style = `
  :host {
    --ui-tree-indent: 16px;
    --ui-tree-level: 1;
    display: block;
    min-inline-size: 0;
    color: inherit;
  }

  :host([hidden]) {
    display: none !important;
  }

  .row {
    min-inline-size: 0;
    min-block-size: var(--ui-control-height-2, 32px);
    display: grid;
    grid-template-columns: auto auto minmax(0, 1fr) auto;
    align-items: center;
    gap: 8px;
    padding: 4px 8px 4px calc(8px + (var(--ui-tree-level) - 1) * var(--ui-tree-indent));
    border-radius: var(--ui-control-radius-2, var(--ui-radius, 6px));
    cursor: default;
    outline: none;
    user-select: none;
    color: inherit;
    transition: background-color 140ms ease, color 140ms ease;
  }

  .row:hover {
    background: var(--ui-color-fill, color-mix(in srgb, var(--ui-color-primary, #2563eb) 8%, transparent));
  }

  .row:focus-visible {
    outline: var(--ui-ring-width, 2px) solid var(--ui-ring-color, var(--ui-color-focus-ring, #2563eb));
    outline-offset: -2px;
  }

  :host([selected]) .row {
    background: var(--ui-color-accent-fill, color-mix(in srgb, var(--ui-color-primary, #2563eb) 14%, transparent));
    color: var(--ui-color-text-strong, var(--ui-color-text, #0f172a));
    font-weight: 500;
  }

  :host([disabled]) .row {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .twist {
    inline-size: 18px;
    block-size: 18px;
    display: inline-grid;
    place-items: center;
    border-radius: 6px;
    color: color-mix(in srgb, currentColor 66%, transparent);
    transition: transform 140ms ease, background-color 140ms ease;
  }

  .twist svg {
    inline-size: 14px;
    block-size: 14px;
    display: block;
  }

  .twist[data-has-children="true"]:hover {
    background: var(--ui-color-fill-hover, color-mix(in srgb, currentColor 10%, transparent));
  }

  .twist[data-has-children="false"] {
    visibility: hidden;
  }

  :host([expanded]) .twist {
    transform: rotate(90deg);
  }

  .prefix,
  .suffix {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-inline-size: 0;
  }

  .label {
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .children[hidden] {
    display: none;
  }

  @media (prefers-reduced-motion: reduce) {
    .row,
    .twist {
      transition: none !important;
    }
  }
`;

export class UITreeItem extends ElementBase {
  static get observedAttributes() {
    return ['expanded', 'selected', 'disabled', 'hidden'];
  }

  private _row: HTMLElement | null = null;
  private _children: HTMLElement | null = null;
  private _twist: HTMLElement | null = null;

  get value(): string {
    return this.getAttribute('value') || this.id || '';
  }

  get label(): string {
    return this.getAttribute('label') || this.textContent?.trim() || '';
  }

  get childItems(): UITreeItem[] {
    return Array.from(this.children).filter((child): child is UITreeItem => child instanceof UITreeItem);
  }

  focusRow(options?: FocusOptions): void {
    if (!this._row) return;
    try {
      this._row.focus(options);
    } catch {
      this._row.focus();
    }
  }

  applyTreeState(options: {
    level: number;
    hasChildren: boolean;
    expanded: boolean;
    selected: boolean;
    active: boolean;
    hidden: boolean;
  }): void {
    this.hidden = options.hidden;
    this.style.setProperty('--ui-tree-level', String(options.level));
    this.toggleAttribute('expanded', options.expanded);
    this.toggleAttribute('selected', options.selected);

    if (!this._row || !this._children || !this._twist) return;

    this._row.tabIndex = options.active ? 0 : -1;
    this._row.setAttribute('aria-level', String(options.level));
    this._row.setAttribute('aria-selected', options.selected ? 'true' : 'false');
    this._row.setAttribute('aria-expanded', options.hasChildren ? String(options.expanded) : 'false');
    this._twist.setAttribute('data-has-children', options.hasChildren ? 'true' : 'false');
    this._children.hidden = !options.hasChildren || !options.expanded;
  }

  protected override shouldRenderOnAttributeChange(): boolean {
    return false;
  }

  protected override render(): void {
    this.setContent(`
      <style>${style}</style>
      <div class="row" part="row" role="treeitem" tabindex="-1">
        <span class="twist" part="twist" data-action="toggle"><svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M6 3.5 10.5 8 6 12.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
        <span class="prefix" part="prefix"><slot name="prefix"></slot></span>
        <span class="label" part="label"><slot name="label">${this.label}</slot></span>
        <span class="suffix" part="suffix"><slot name="suffix"></slot></span>
      </div>
      <div class="children" part="children" role="group">
        <slot></slot>
      </div>
    `);
    this._row = this.root.querySelector('.row');
    this._children = this.root.querySelector('.children');
    this._twist = this.root.querySelector('.twist');
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'ui-tree-item': UITreeItem;
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('ui-tree-item')) {
  customElements.define('ui-tree-item', UITreeItem);
}
