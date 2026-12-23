import { openDockedPanel, revealBesidePanel, type DockedPanel } from './dockedPanel';

/**
 * Shows a plugin's panel in the docked panel beside the text. The plugin builds its contents once and keeps them (what
 * was typed or chosen in it stays); this puts them on the page while the panel is open.
 */
const docks = new WeakMap<HTMLElement, DockedPanel>();

export interface DockOptions {
  editor: HTMLElement;
  /** The plugin's contents. Gets the class "show" while it is open. */
  panel: HTMLElement;
  title: string;
  closeLabel?: string;
  /** Runs however the panel is closed: its button, Escape, another panel, or `undockPanel`. */
  onHidden: () => void;
}

export function dockPanel({ editor, panel, title, closeLabel, onHidden }: DockOptions): void {
  if (docks.has(panel)) return;
  const dock = openDockedPanel({
    content: editor,
    className: `${panel.classList[0]}-dock`,
    title,
    onClose: () => {
      docks.delete(panel);
      panel.classList.remove('show');
      panel.remove();
      onHidden();
    },
  });
  const close = dock.element.querySelector('.rte-docked-close');
  if (closeLabel && close) close.setAttribute('aria-label', closeLabel);
  dock.body.append(panel);
  panel.classList.add('show');
  docks.set(panel, dock);
}

export function undockPanel(panel: HTMLElement): void {
  docks.get(panel)?.close();
}

/** Scrolls `target` into view, clear of the sheet on a small screen. */
export function revealFromPanel(panel: HTMLElement | undefined, target: Element | null): void {
  if (!target) return;
  const dock = panel && docks.get(panel);
  if (dock) revealBesidePanel(dock, target);
  else target.scrollIntoView?.({ block: 'center', inline: 'nearest' });
}
