/**
 * ToolbarRenderer - Framework-agnostic toolbar rendering
 */

import { Plugin, ToolbarItem } from '../plugins/Plugin';

export interface ToolbarConfig {
  items?: string; // "undo redo | bold italic | media table"
  sticky?: boolean;
  position?: 'top' | 'bottom';
  floating?: boolean;
}

export interface ToolbarButton {
  id?: string;
  label: string;
  /**
   * What the control is called, when `label` is the text it shows rather than its name: the heading menu shows
   * "P" (the current block) but is the "Text style" menu. Used for the accessible name and the tooltip.
   */
  ariaLabel?: string;
  command?: string;
  icon?: string;
  placeholder?: string;
  type?: 'button' | 'dropdown' | 'input' | 'separator' | 'inline-menu' | 'group';
  options?: Array<{ label: string; value: string }>;
  active?: boolean;
  disabled?: boolean;
  items?: ToolbarButton[]; // For groups
}

/**
 * Toolbar names that stand for a plugin command (`bold` for `toggleBold`). A toolbar string can use either.
 */
export const TOOLBAR_ITEM_ALIASES: Readonly<Record<string, string>> = {
  bold: "toggleBold",
  italic: "toggleItalic",
  underline: "toggleUnderline",
  strikethrough: "toggleStrikethrough",
  bullist: "toggleBulletList",
  numlist: "toggleOrderedList",
  checklist: "toggleChecklist",
  link: "openLinkDialog",
  image: "insertImage",
  table: "insertTable",
  trackChanges: "toggleTrackChanges",
  acceptTrackChanges: "acceptAllTrackChanges",
  rejectTrackChanges: "rejectAllTrackChanges",
  anchor: "insertAnchor",
  code: "toggleSourceView",
  blockquote: "toggleBlockquote",
  undo: "undo",
  redo: "redo",
  textColor: "openTextColorPicker",
  backgroundColor: "openBackgroundColorPicker",
  fontSize: "fontSize",
  fontFamily: "setFontFamily",
  lineHeight: "setLineHeight",
  heading: "setBlockType",
  paragraph: "setParagraph",
  textAlignment: "setTextAlignment",
  direction: "setDirectionLTR",
  indent: "increaseIndent",
  outdent: "decreaseIndent",
  capitalization: "setCapitalization",
  math: "insertMath",
  specialCharacters: "insertSpecialCharacter",
  emojis: "openEmojiDialog",
  embedIframe: "openEmbedIframeDialog",
  fullscreen: "toggleFullscreen",
  preview: "togglePreview",
  print: "print",
  a11yChecker: "toggleA11yChecker",
  spellCheck: "toggleSpellCheck",
  comments: "addComment",
  showHideComments: "toggleComments",
  toggleComments: "toggleComments",
  footnote: "insertFootnote",
  findReplace: "toggleFindReplace",
  findreplace: "toggleFindReplace",
  searchreplace: "toggleFindReplace",
  linkChecker: "toggleLinkChecker",
  linkchecker: "toggleLinkChecker",
  toc: "insertToc",
  tableOfContents: "insertToc",
  tableofcontents: "insertToc",
  mergeTags: "insertMergeTag",
  dataBinding: "openDataBindingDialog",
  dataBindingPreview: "openDataBindingDialog",
  contentRules: "toggleContentRulesPanel",
  contentRulesAudit: "runContentRulesAudit",
  contentRulesRealtime: "toggleContentRulesRealtime",
  mention: "insertMention",
  slash: "openSlashCommands",
  slashCommands: "openSlashCommands",
  pageBreak: "insertPageBreak",
  template: "insertTemplate",
  importWord: "importWord",
  exportWord: "exportWord",
  exportPdf: "exportPdf",
  insertImage: "insertImage",
  insertVideo: "insertVideo",
  insertAudio: "insertAudio",
  codeBlock: "insertCodeBlock",
};

/**
 * Wraps an SVG icon string for a toolbar control. The stylesheet draws every toolbar icon at 20px; an
 * icon with width/height but no viewBox is not scaled to that box but cropped by it, losing its right
 * and bottom edges (the Word and PDF arrows) and sitting off-centre. Such an icon gets the viewBox its
 * own width and height imply, so plugins that leave it out still fit.
 */
function createIconWrapper(icon: string): HTMLSpanElement {
  const iconWrapper = document.createElement("span");
  iconWrapper.className = "editora-toolbar-icon";
  iconWrapper.innerHTML = icon;
  const svg = iconWrapper.firstElementChild;
  if (svg && svg.tagName.toLowerCase() === "svg" && !svg.hasAttribute("viewBox")) {
    const width = parseFloat(svg.getAttribute("width") || "");
    const height = parseFloat(svg.getAttribute("height") || "");
    if (width > 0 && height > 0) {
      svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    }
  }
  return iconWrapper;
}

export class ToolbarRenderer {
  private config: ToolbarConfig;
  private plugins: Plugin[];
  private container?: HTMLElement;
  private commandHandler?: (command: string, value?: any) => void;
  private pluginLoader?: any; // PluginLoader instance to get all registered plugins

  // Overflow ("more options") state. @editora/react's Toolbar.tsx has had
  // this for a while (ResizeObserver-driven visibleCount + a "more" button
  // that reveals the rest in an expanded row); the web component toolbar
  // had no counterpart at all - items that didn't fit just wrapped or got
  // silently clipped with no way to reach them. This ports the same
  // algorithm (measure each top-level item, accumulate widths until the
  // available space runs out) onto plain DOM: hidden items are *moved*
  // (not cloned) into the expanded row, which keeps their existing click
  // handlers intact rather than needing to re-bind a duplicate.
  private itemsContainer?: HTMLElement;
  private overflowUnits: HTMLElement[] = [];
  /** Each unit's original `|`-section group div, so un-hiding restores it there (not just anywhere in itemsContainer) and compound type:"group" wrappers don't end up visually split across two rows. */
  private overflowUnitHomes = new WeakMap<HTMLElement, HTMLElement>();
  private moreButton?: HTMLButtonElement;
  private expandedRow?: HTMLElement;
  private resizeObserver?: ResizeObserver;
  private overflowRafId?: number;
  private expandedOpen = false;
  private readonly onDocumentPointerDownForOverflow = (event: MouseEvent) => {
    if (!this.expandedOpen) return;
    const target = event.target as Node | null;
    if (target && (this.moreButton?.contains(target) || this.expandedRow?.contains(target))) return;
    this.setExpandedOpen(false);
  };

  private setLastCommandTrigger(el: HTMLElement | null, command?: string): void {
    if (typeof window === 'undefined' || !el) return;
    const resolvedCommand = command || el.getAttribute('data-command') || undefined;
    if (!resolvedCommand) return;
    (window as any).__editoraLastCommandButton = el;
    (window as any).__editoraLastCommand = resolvedCommand;
  }

  constructor(config: ToolbarConfig, plugins: Plugin[], pluginLoader?: any) {
    this.config = config;
    this.plugins = plugins;
    this.pluginLoader = pluginLoader;
  }

  /**
   * Set command handler for toolbar buttons
   */
  setCommandHandler(handler: (command: string, value?: any) => void): void {
    this.commandHandler = handler;
  }

  /**
   * Parse toolbar string into button groups
   */
  private parseToolbarString(toolbarString: string): ToolbarButton[][] {
    const groups: ToolbarButton[][] = [];
    const sections = toolbarString.split("|").map((s) => s.trim());

    const allToolbarItems = this.getAvailableToolbarItems();
    // Index items by command and by label (for group types with no command)
    const itemMap = new Map<string, ToolbarItem>();
    allToolbarItems.forEach((item) => {
      if (item.command) itemMap.set(item.command, item);
      if (item.type === "group" && item.label) itemMap.set(item.label, item);
    });
    // And by id, which is the name plugins document ("versionDiff" for the command "openVersionDiff"). Commands
    // and labels come first, so no name that already worked changes its meaning.
    allToolbarItems.forEach((item) => {
      if (item.id && !itemMap.has(item.id)) itemMap.set(item.id, item);
    });

    sections.forEach((section) => {
      const buttons: ToolbarButton[] = [];
      const commands = section.split(/\s+/).filter(Boolean);

      commands.forEach((cmd) => {
        // Special handling for multi-button shortcuts
        if (cmd === "direction") {
          // Direction has two buttons: LTR and RTL
          const ltrItem = itemMap.get("setDirectionLTR");
          const rtlItem = itemMap.get("setDirectionRTL");
          if (ltrItem) {
            buttons.push({
              id: "directionLTR",
              label: ltrItem.label,
              command: ltrItem.command,
              icon: ltrItem.icon,
              type: ltrItem.type || "button",
              options: ltrItem.options,
            });
          }
          if (rtlItem) {
            buttons.push({
              id: "directionRTL",
              label: rtlItem.label,
              command: rtlItem.command,
              icon: rtlItem.icon,
              type: rtlItem.type || "button",
              options: rtlItem.options,
            });
          }
          return;
        }

        if (cmd === "comments") {
          // Comments has two buttons: Add Comment and Toggle Comments
          const addCommentItem = itemMap.get("addComment");
          const toggleCommentsItem = itemMap.get("toggleComments");
          if (addCommentItem) {
            buttons.push({
              id: "addComment",
              label: addCommentItem.label,
              command: addCommentItem.command,
              icon: addCommentItem.icon,
              type: addCommentItem.type || "button",
              options: addCommentItem.options,
            });
          }
          if (toggleCommentsItem) {
            buttons.push({
              id: "toggleComments",
              label: toggleCommentsItem.label,
              command: toggleCommentsItem.command,
              icon: toggleCommentsItem.icon,
              type: toggleCommentsItem.type || "button",
              options: toggleCommentsItem.options,
            });
          }
          return;
        }

        // Try direct command first, then alias
        const actualCommand = TOOLBAR_ITEM_ALIASES[cmd] || cmd;
        let item = itemMap.get(actualCommand);
        // If not found by command, try by label (for group type)
        if (!item) item = itemMap.get(cmd);
        if (item) {
          buttons.push({
            id: cmd,
            label: item.label,
            ariaLabel: item.ariaLabel,
            command: item.command,
            icon: item.icon,
            type:
              item.type === "separator" ? "separator" : item.type || "button",
            options: item.options,
            items: item.items as unknown as ToolbarButton[] | undefined,
          });
        }
      });

      if (buttons.length > 0) {
        groups.push(buttons);
      }
    });

    return groups;
  }

  /**
   * Get all available toolbar items from plugins
   */
  private getAvailableToolbarItems(): ToolbarItem[] {
    // Use the plugins that were passed to the constructor - they should be loaded
    const items = this.plugins.flatMap((p) => p.toolbar || []);
    return items;
  }

  /**
   * Render toolbar to DOM element
   */
  render(container: HTMLElement): void {
    this.container = container;
    container.innerHTML = "";
    container.className = "editora-toolbar";

    if (this.config.sticky) {
      container.classList.add("editora-toolbar-sticky");
    }

    if (this.config.position) {
      container.classList.add(`editora-toolbar-${this.config.position}`);
    }

    const itemsContainer = document.createElement("div");
    itemsContainer.className = "editora-toolbar-items-container";
    this.itemsContainer = itemsContainer;
    // Overflow moves individual buttons, not whole `|`-delimited group divs
    // - the default (no explicit config.items string) toolbar puts every
    // plugin's button in one single group with no separators at all, so
    // treating each *group div* as the atomic hide/show unit (as a first
    // attempt at this did) meant there was only ever one giant unit to
    // measure, and it neither fit nor had anywhere to go - it just
    // overflowed the container's `overflow: hidden` and silently clipped,
    // the exact bug this was supposed to fix. Each button (or compound
    // type:"group" control, kept intact as one unit) is tracked here as
    // it's created, regardless of which `|`-section div it lives in.
    this.overflowUnits = [];

    const toolbarString = this.config.items || this.getDefaultToolbarString();
    const buttonGroups = this.parseToolbarString(toolbarString);
    buttonGroups.forEach((group, groupIndex) => {
      const groupEl = document.createElement("div");
      groupEl.className = "editora-toolbar-group";
      group.forEach((button) => {
        this.appendToolbarButton(groupEl, button);
        const unit = groupEl.lastElementChild;
        if (unit instanceof HTMLElement) {
          this.overflowUnits.push(unit);
          this.overflowUnitHomes.set(unit, groupEl);
        }
      });
      itemsContainer.appendChild(groupEl);
      // Add separator between groups (except last)
      if (groupIndex < buttonGroups.length - 1) {
        const separator = document.createElement("div");
        separator.className = "editora-toolbar-separator";
        itemsContainer.appendChild(separator);
      }
    });

    container.appendChild(itemsContainer);
    this.setupOverflow(container);
  }

  /** Measures top-level items in `itemsContainer` and moves whatever doesn't
   * fit into a collapsible "more options" row, re-measuring on resize. */
  private setupOverflow(container: HTMLElement): void {
    const itemsContainer = this.itemsContainer;
    if (!itemsContainer || typeof ResizeObserver === "undefined") return;

    const moreButton = document.createElement("button");
    moreButton.type = "button";
    moreButton.className = "editora-toolbar-more-button";
    moreButton.title = "Show more options";
    moreButton.setAttribute("aria-label", "More toolbar options");
    moreButton.innerHTML =
      '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>';
    moreButton.style.display = "none";
    moreButton.addEventListener("click", (e) => {
      e.preventDefault();
      this.setExpandedOpen(!this.expandedOpen);
    });
    this.moreButton = moreButton;
    container.appendChild(moreButton);

    const expandedRow = document.createElement("div");
    expandedRow.className = "editora-toolbar-expanded-row";
    this.expandedRow = expandedRow;
    container.appendChild(expandedRow);

    document.addEventListener("mousedown", this.onDocumentPointerDownForOverflow, true);

    const recalculate = () => {
      const units = this.overflowUnits;
      if (units.length === 0) return;

      // Every hidden unit currently lives in expandedRow - restore each to
      // its original `|`-section home first (in original order, so shared
      // homes with multiple units end up correctly ordered again), or
      // measuring a still-moved node would give a wrong/zero width.
      units.forEach((unit) => {
        if (unit.parentElement === expandedRow) {
          this.overflowUnitHomes.get(unit)?.appendChild(unit);
        }
      });
      // Measure with every group and separator shown, as the full toolbar would be.
      Array.from(itemsContainer.children).forEach((child) => {
        (child as HTMLElement).style.removeProperty("display");
      });

      const toolbarWidth = container.clientWidth;
      const padding = 16;
      const moreButtonWidth = 40;
      const gap = 4;
      const fullWidth = Math.max(0, toolbarWidth - padding);
      const availableWidth = Math.max(0, fullWidth - moreButtonWidth - gap);

      // Measure where each button really ends, from the start of the items row. Adding up button
      // widths left out the space between `|` groups (group gaps, separators), so the last button
      // counted as fitting was cut in half by the row's overflow: hidden.
      const rtl = getComputedStyle(container).direction === "rtl";
      const origin = itemsContainer.getBoundingClientRect();
      const extent = (unit: HTMLElement) => {
        const rect = unit.getBoundingClientRect();
        return rtl ? origin.right - rect.left : rect.right - origin.left;
      };

      let visibleCount = 0;
      if (extent(units[units.length - 1]) <= fullWidth) {
        // Everything fits without a "more" button.
        visibleCount = units.length;
      } else {
        for (const unit of units) {
          if (extent(unit) <= availableWidth) visibleCount++;
          else break;
        }
      }
      visibleCount = Math.max(1, Math.min(visibleCount, units.length));

      const hasOverflow = visibleCount < units.length;
      moreButton.style.display = hasOverflow ? "" : "none";
      moreButton.classList.toggle("active", hasOverflow && this.expandedOpen);
      if (!hasOverflow && this.expandedOpen) this.setExpandedOpen(false);

      units.forEach((unit, index) => {
        if (index >= visibleCount) expandedRow.appendChild(unit);
      });
      this.hideEmptyGroups(itemsContainer);
    };

    const scheduleRecalculate = () => {
      if (this.overflowRafId !== undefined) cancelAnimationFrame(this.overflowRafId);
      this.overflowRafId = requestAnimationFrame(recalculate);
    };

    this.resizeObserver = new ResizeObserver(() => scheduleRecalculate());
    this.resizeObserver.observe(container);
    scheduleRecalculate();
  }

  /**
   * Groups whose buttons all moved to the "more" row are hidden, and a `|` separator shows only between two groups
   * that still have buttons: a narrow toolbar showed a row of empty separators before its "more" button.
   */
  private hideEmptyGroups(itemsContainer: HTMLElement): void {
    let seenFilledGroup = false;
    let pendingSeparator: HTMLElement | null = null;
    Array.from(itemsContainer.children).forEach((node) => {
      const child = node as HTMLElement;
      if (child.classList.contains("editora-toolbar-separator")) {
        child.style.display = "none";
        if (seenFilledGroup && !pendingSeparator) pendingSeparator = child;
        return;
      }
      const empty = child.childElementCount === 0;
      child.style.display = empty ? "none" : "";
      if (empty) return;
      if (pendingSeparator) {
        pendingSeparator.style.removeProperty("display");
        pendingSeparator = null;
      }
      seenFilledGroup = true;
    });
  }

  private setExpandedOpen(open: boolean): void {
    this.expandedOpen = open;
    this.expandedRow?.classList.toggle("show", open);
    this.moreButton?.classList.toggle("active", open);
  }

  /**
   * Append a toolbar button or group to a parent element
   */
  private appendToolbarButton(
    parent: HTMLElement,
    button: ToolbarButton,
  ): void {
    if (button.type === "separator") {
      const separator = document.createElement("div");
      separator.className = "editora-toolbar-separator";
      parent.appendChild(separator);
    } else if (button.type === "dropdown") {
      const dropdownEl = this.createDropdown(button);
      parent.appendChild(dropdownEl);
    } else if (button.type === "inline-menu") {
      const inlineMenuEl = this.createInlineMenu(button);
      parent.appendChild(inlineMenuEl);
    } else if (button.type === "group" && button.items && button.items.length) {
      const groupButtonEl = this.createGroupButton(button);
      parent.appendChild(groupButtonEl);
    } else if (button.type === "input") {
      const inputEl = this.createInput(button);
      parent.appendChild(inputEl);
    } else {
      const buttonEl = this.createButton(button);
      parent.appendChild(buttonEl);
    }
  }

  /**
   * Create a toolbar button element
   */
  private createGroupButton(button: ToolbarButton): HTMLElement {
    const el = document.createElement("div");
    const groupClass = button.label.toLowerCase().replace(/\s+/g, "-");
    el.className = `editora-toolbar-group-button ${groupClass}`;
    el.title = button.label;
    // Optionally add a label or icon for the group itself
    if (button.icon) {
      if (button.icon.startsWith("<svg") && button.icon.endsWith("</svg>")) {
        const iconWrapper = createIconWrapper(button.icon);
        el.appendChild(iconWrapper);
      } else {
        el.innerHTML = button.icon;
      }
    }
    // Recursively render group items
    if (button.items && button.items.length) {
      const itemsContainer = document.createElement("div");
      itemsContainer.className = `editora-toolbar-group-items ${groupClass}`;
      button.items.forEach((child) => {
        this.appendToolbarButton(itemsContainer, child);
      });
      el.appendChild(itemsContainer);
    }
    return el;
  }

  /**
   * Create a toolbar button element
   */
  private createInput(button: ToolbarButton): HTMLElement {
    const el = document.createElement("input");
    el.className = `editora-toolbar-input ${button.label.toLowerCase().replace(/\s+/g, "-")}`;
    el.type = "text";
    el.title = button.label;
    // A title alone is not a reliable accessible name (it is only a fallback).
    el.setAttribute("aria-label", button.label);
    el.placeholder = button.placeholder || "";
    if (button.command) {
      el.setAttribute("data-command", button.command);
    }

    if (button.active) {
      el.classList.add("active");
    }

    if (button.disabled) {
      el.disabled = true;
    }

    el.addEventListener("click", (e) => {
      e.preventDefault();
      this.setLastCommandTrigger(el, button.command);
      if (this.commandHandler && button.command) {
        this.commandHandler(button.command);
      }
    });

    return el;
  }

  /**
   * A toolbar control's name and tooltip. A text icon ("P", "B") would otherwise be what a screen reader
   * announces, since the text inside a button wins over its title.
   */
  private nameControl(el: HTMLElement, button: ToolbarButton): void {
    const name = button.ariaLabel || button.label;
    el.title = name;
    if (name) el.setAttribute("aria-label", name);
  }

  /**
   * Create a toolbar button element
   */
  private createButton(button: ToolbarButton): HTMLElement {
    const el = document.createElement("button");
    el.className = "editora-toolbar-button";
    el.type = "button";
    this.nameControl(el, button);
    if (button.command) {
      el.setAttribute("data-command", button.command);
    }

    if (button.icon) {
      // Check if it's an SVG icon
      if (button.icon.startsWith("<svg") && button.icon.endsWith("</svg>")) {
        const iconWrapper = createIconWrapper(button.icon);
        el.appendChild(iconWrapper);
      } else {
        // Plain text icon or HTML
        el.innerHTML = button.icon;
      }
    } else {
      el.textContent = button.label;
    }

    if (button.active) {
      el.classList.add("active");
    }

    if (button.disabled) {
      el.disabled = true;
    }

    el.addEventListener("click", (e) => {
      e.preventDefault();
      if (this.commandHandler && button.command) {
        this.commandHandler(button.command);
      }
    });

    return el;
  }

  /**
   * What a toolbar menu needs besides its look, so it can be used without a mouse: the trigger says it opens a menu
   * and whether it is open, the menu and its items have menu roles, and the keyboard works in it. Enter, Space or an
   * arrow key on the trigger opens it and moves the focus to the first (or, with ArrowUp, the last) item; arrows,
   * Home and End move between items; Escape closes it and gives the focus back to the trigger; Tab closes it. A
   * mouse click leaves the focus alone, so the editor keeps its selection.
   */
  private makeMenuAccessible(
    container: HTMLElement,
    trigger: HTMLButtonElement,
    menu: HTMLElement,
    label: string,
  ): void {
    trigger.setAttribute("aria-haspopup", "menu");
    trigger.setAttribute("aria-expanded", "false");
    menu.setAttribute("role", "menu");
    menu.setAttribute("aria-label", label);
    menu.querySelectorAll<HTMLElement>(".editora-toolbar-dropdown-item").forEach((item) => {
      item.setAttribute("role", "menuitem");
      item.tabIndex = -1;
    });

    const items = () => Array.from(menu.querySelectorAll<HTMLElement>('[role="menuitem"]'));
    const isOpen = () => menu.style.display === "block";

    // The toolbar row and the editor clip their content (overflow: hidden), and the menu used to sit inside
    // them below its button: it opened but could not be seen. An open menu now goes to the top layer as a
    // popover where the browser has them, placed under its button in viewport coordinates; elsewhere the
    // same fixed coordinates still take it out of the clipping boxes.
    const canPopover = typeof (menu as any).showPopover === "function";
    if (canPopover) menu.setAttribute("popover", "manual");
    const place = () => {
      const anchor = trigger.getBoundingClientRect();
      const rtl = getComputedStyle(trigger).direction === "rtl";
      const width = menu.offsetWidth;
      const height = menu.offsetHeight;
      const gap = 4;
      const below = anchor.bottom + gap;
      const top = below + height > window.innerHeight && anchor.top - gap - height >= 0 ? anchor.top - gap - height : below;
      let left = rtl ? anchor.right - width : anchor.left;
      left = Math.max(gap, Math.min(left, window.innerWidth - width - gap));
      menu.style.setProperty("position", "fixed");
      menu.style.setProperty("top", `${Math.round(top)}px`);
      menu.style.setProperty("left", `${Math.round(left)}px`);
    };
    let shown = false;
    const follow = () => place();
    const show = () => {
      if (canPopover && !menu.matches(":popover-open")) (menu as any).showPopover();
      place();
      window.addEventListener("scroll", follow, true);
      window.addEventListener("resize", follow);
    };
    const hide = () => {
      if (canPopover && menu.matches(":popover-open")) (menu as any).hidePopover();
      window.removeEventListener("scroll", follow, true);
      window.removeEventListener("resize", follow);
    };

    // The menu is opened and closed by setting its display from several places; follow the display, not the callers.
    const observer = new MutationObserver(() => {
      const open = isOpen();
      trigger.setAttribute("aria-expanded", open ? "true" : "false");
      if (open === shown) return; // placing the menu changes its style too
      shown = open;
      if (open) show();
      else hide();
    });
    observer.observe(menu, { attributes: true, attributeFilter: ["style"] });
    const previousCleanup = (container as any)._cleanupDropdown as (() => void) | undefined;
    (container as any)._cleanupDropdown = () => {
      observer.disconnect();
      hide();
      previousCleanup?.();
    };

    // A click with no pointer behind it is Enter or Space on the button: take the focus into the menu.
    trigger.addEventListener("click", (event) => {
      if (event.detail === 0 && isOpen()) items()[0]?.focus();
    });

    trigger.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      event.preventDefault();
      if (!isOpen()) trigger.click();
      const list = items();
      (event.key === "ArrowUp" ? list[list.length - 1] : list[0])?.focus();
    });

    menu.addEventListener("keydown", (event) => {
      const list = items();
      if (list.length === 0) return;
      const index = list.indexOf(document.activeElement as HTMLElement);
      const move = (to: number) => {
        event.preventDefault();
        list[(to + list.length) % list.length].focus();
      };

      switch (event.key) {
        case "ArrowDown":
          return move(index + 1);
        case "ArrowUp":
          return move(index < 0 ? list.length - 1 : index - 1);
        case "Home":
          return move(0);
        case "End":
          return move(list.length - 1);
        case "Escape":
          event.preventDefault();
          event.stopPropagation();
          menu.style.display = "none";
          trigger.focus();
          return;
        case "Tab":
          menu.style.display = "none";
          return;
        default:
      }
    });
  }

  /**
   * Create a dropdown element
   */
  private createDropdown(button: ToolbarButton): HTMLElement {
    const container = document.createElement("div");
    container.className = "editora-toolbar-dropdown";

    const trigger = document.createElement("button");
    trigger.className =
      "editora-toolbar-button editora-toolbar-dropdown-trigger";
    trigger.type = "button";
    trigger.textContent = button.label;
    trigger.insertAdjacentHTML(
      "beforeend",
      '<svg class="editora-toolbar-caret" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
    );
    this.nameControl(trigger, button);

    const menu = document.createElement("div");
    menu.className = "editora-toolbar-dropdown-menu";
    menu.style.display = "none";

    if (button.options) {
      button.options.forEach((option) => {
        const item = document.createElement("button");
        item.className = "editora-toolbar-dropdown-item";
        item.type = "button";
        item.textContent = option.label;
        item.setAttribute("data-value", option.value);

        item.addEventListener("click", (e) => {
          e.preventDefault();
          this.setLastCommandTrigger(trigger, button.command);
          if (this.commandHandler && button.command) {
            this.commandHandler(button.command, option.value);
          }
          menu.style.display = "none";
        });

        menu.appendChild(item);
      });
    }

    trigger.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.setLastCommandTrigger(trigger, button.command);
      const isOpen = menu.style.display === "block";
      menu.style.display = isOpen ? "none" : "block";
    });

    // Close dropdown when clicking outside
    const closeDropdown = (e: Event) => {
      if (!container.contains(e.target as Node)) {
        menu.style.display = "none";
      }
    };

    const closeOnEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        menu.style.display = "none";
      }
    };

    document.addEventListener("mousedown", closeDropdown, true);
    document.addEventListener("keydown", closeOnEscape);

    // Store the cleanup function for later removal
    (container as any)._cleanupDropdown = () => {
      document.removeEventListener("mousedown", closeDropdown, true);
      document.removeEventListener("keydown", closeOnEscape);
    };

    container.appendChild(trigger);
    container.appendChild(menu);
    this.makeMenuAccessible(container, trigger, menu, button.label);

    return container;
  }

  /**
   * Create an inline menu element (like dropdown but triggered by button click)
   */
  private createInlineMenu(button: ToolbarButton): HTMLElement {
    const container = document.createElement("div");
    container.className =
      "editora-toolbar-dropdown editora-toolbar-inline-menu";

    const trigger = document.createElement("button");
    trigger.className = "editora-toolbar-button";
    trigger.type = "button";
    this.nameControl(trigger, button);

    // Add icon if available
    if (button.icon) {
      if (button.icon.startsWith("<svg") && button.icon.endsWith("</svg>")) {
        const iconWrapper = createIconWrapper(button.icon);
        trigger.appendChild(iconWrapper);
      } else {
        trigger.innerHTML = button.icon;
      }
    } else {
      trigger.textContent = button.label;
    }

    const menu = document.createElement("div");
    menu.className = "editora-toolbar-dropdown-menu";
    menu.style.display = "none";

    if (button.options) {
      button.options.forEach((option) => {
        const item = document.createElement("button");
        item.className = "editora-toolbar-dropdown-item";
        item.type = "button";
        item.textContent = option.label;
        item.setAttribute("data-value", option.value);

        item.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          this.setLastCommandTrigger(trigger, button.command);
          if (this.commandHandler && button.command) {
            this.commandHandler(button.command, option.value);
          }
          menu.style.display = "none";
        });

        menu.appendChild(item);
      });
    }

    trigger.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.setLastCommandTrigger(trigger, button.command);

      // Close all other menus
      const allMenus = this.container?.querySelectorAll(
        ".editora-toolbar-dropdown-menu",
      );
      allMenus?.forEach((m) => {
        if (m !== menu) {
          (m as HTMLElement).style.display = "none";
        }
      });

      // Toggle this menu
      menu.style.display = menu.style.display === "none" ? "block" : "none";
    });

    // Close menu when clicking outside
    const closeMenuOutside = (e: Event) => {
      if (!container.contains(e.target as Node)) {
        menu.style.display = "none";
      }
    };

    const closeOnEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        menu.style.display = "none";
      }
    };

    document.addEventListener("mousedown", closeMenuOutside, true);
    document.addEventListener("keydown", closeOnEscape);

    // Store cleanup so destroy() removes document listeners.
    (container as any)._cleanupDropdown = () => {
      document.removeEventListener("mousedown", closeMenuOutside, true);
      document.removeEventListener("keydown", closeOnEscape);
    };

    container.appendChild(trigger);
    container.appendChild(menu);
    this.makeMenuAccessible(container, trigger, menu, button.label);

    return container;
  }

  /**
   * Get default toolbar string if none provided
   */
  private getDefaultToolbarString(): string {
    const items = this.getAvailableToolbarItems();
    return items.map((item) => item.command).join(" ");
  }

  /**
   * Update button state
   */
  updateButtonState(
    command: string,
    state: { active?: boolean; disabled?: boolean },
  ): void {
    if (!this.container) return;

    const button = this.container.querySelector(
      `[data-command="${command}"]`,
    ) as HTMLButtonElement;
    if (button) {
      if (state.active !== undefined) {
        button.classList.toggle("active", state.active);
      }
      if (state.disabled !== undefined) {
        button.disabled = state.disabled;
      }
    }
  }

  /**
   * Destroy toolbar
   */
  destroy(): void {
    if (this.container) {
      // Clean up dropdown event listeners
      const dropdowns = this.container.querySelectorAll('.editora-toolbar-dropdown');
      dropdowns.forEach(dropdown => {
        const cleanup = (dropdown as any)._cleanupDropdown;
        if (cleanup) {
          cleanup();
        }
      });
      this.container.innerHTML = "";
    }
    this.resizeObserver?.disconnect();
    this.resizeObserver = undefined;
    if (this.overflowRafId !== undefined) cancelAnimationFrame(this.overflowRafId);
    document.removeEventListener("mousedown", this.onDocumentPointerDownForOverflow, true);
    this.itemsContainer = undefined;
    this.moreButton = undefined;
    this.expandedRow = undefined;
    this.commandHandler = undefined;
  }
}
