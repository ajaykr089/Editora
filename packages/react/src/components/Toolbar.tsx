import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Editor } from '@editora/core';
import { ToolbarItem } from '@editora/core';
import { EditorIcons, EditorIconName } from './EditorIcons';
import { InlineMenu, InlineMenuOption } from './InlineMenu';
import { isApprovalLocked, isViewOnlyCommand } from '../utils/lockedEditor';
import { useIsomorphicLayoutEffect } from '../hooks/useIsomorphicLayoutEffect';
import {
  getToolbarSelectionState,
  isToolbarCommandActive,
  ToolbarSelectionState,
} from '../utils/toolbarSelectionState';

/**
 * Toolbar icons are drawn at 20px by the stylesheet. An SVG string with width/height but no viewBox is
 * cropped to that box instead of scaled into it (the Word and PDF arrows lose their bottom edge), so give
 * it the viewBox its own width and height imply.
 */
const withIconViewBox = (svg: string): string => {
  const openTag = svg.match(/^<svg\b[^>]*>/i)?.[0];
  if (!openTag || /\sviewBox\s*=/i.test(openTag)) return svg;
  const width = parseFloat(openTag.match(/\swidth\s*=\s*["']?([\d.]+)/i)?.[1] ?? '');
  const height = parseFloat(openTag.match(/\sheight\s*=\s*["']?([\d.]+)/i)?.[1] ?? '');
  if (!(width > 0 && height > 0)) return svg;
  return `<svg viewBox="0 0 ${width} ${height}"${svg.slice(4)}`;
};


type ToolbarItemLike = ToolbarItem | {
  type: 'separator';
  command: string;
  label: string;
};

interface ToolbarProps {
  editor: Editor;
  position?: 'top' | 'bottom';
  sticky?: boolean;
  floating?: boolean;
  readonly?: boolean;
  showMoreOptions?: boolean;
  itemsOverride?: string | string[] | ToolbarItem[];
}

const normalizeToolbarToken = (value: string): string =>
  value.toLowerCase().replace(/[^a-z0-9]/g, '');

const getToolbarItemMeasureKey = (item: ToolbarItemLike, index: number): string =>
  `${index}:${item.type}:${item.command || ''}:${item.label || ''}`;

const COMMAND_ALIASES: Record<string, string> = {
  undo: 'undo',
  redo: 'redo',
  bold: 'toggleBold',
  italic: 'toggleItalic',
  underline: 'toggleUnderline',
  strikethrough: 'toggleStrikethrough',
  textcolor: 'openTextColorPicker',
  backgroundcolor: 'openBackgroundColorPicker',
  fontsize: 'setFontSize',
  formatpainter: 'toggleFormatPainter',
  findreplace: 'toggleFindReplace',
  searchreplace: 'toggleFindReplace',
  increasefontsize: 'increaseFontSize',
  decreasefontsize: 'decreaseFontSize',
  heading: 'setBlockType',
  paragraph: 'setBlockType',
  textalignment: 'setTextAlignment',
  direction: 'setDirectionLTR',
  bullist: 'toggleBulletList',
  numlist: 'toggleOrderedList',
  checklist: 'toggleChecklist',
  indent: 'increaseIndent',
  outdent: 'decreaseIndent',
  link: 'openLinkDialog',
  image: 'insertImage',
  video: 'insertVideo',
  audio: 'insertAudio',
  table: 'insertTable',
  trackchanges: 'toggleTrackChanges',
  accepttrackchanges: 'acceptAllTrackChanges',
  rejecttrackchanges: 'rejectAllTrackChanges',
  clearformatting: 'clearFormatting',
  databinding: 'openDataBindingDialog',
  databindingpreview: 'openDataBindingDialog',
};

const resolveToolbarItems = (
  pluginItems: ToolbarItem[],
  itemsOverride?: string | string[] | ToolbarItem[],
): ToolbarItemLike[] => {
  if (itemsOverride == null || itemsOverride === '') {
    return pluginItems;
  }

  const overrideItems = typeof itemsOverride === 'string' ? [itemsOverride] : itemsOverride;
  if (!Array.isArray(overrideItems) || overrideItems.length === 0) {
    return pluginItems;
  }

  const hasStringItems = overrideItems.every((item) => typeof item === 'string');
  if (!hasStringItems) {
    return overrideItems as ToolbarItem[];
  }

  const byNormalizedCommand = new Map<string, ToolbarItem>();
  const byNormalizedLabel = new Map<string, ToolbarItem>();

  pluginItems.forEach((item) => {
    byNormalizedCommand.set(normalizeToolbarToken(item.command || ''), item);
    byNormalizedLabel.set(normalizeToolbarToken(item.label || ''), item);
  });

  const tokens = (overrideItems as string[])
    .flatMap((entry) => entry.split(/\s+/))
    .map((entry) => entry.trim())
    .filter(Boolean);

  const resolved: ToolbarItemLike[] = [];
  let separatorCount = 0;

  tokens.forEach((token) => {
    if (token === '|') {
      separatorCount += 1;
      resolved.push({
        type: 'separator',
        command: `__separator__${separatorCount}`,
        label: '|',
      });
      return;
    }

    const normalizedToken = normalizeToolbarToken(token);
    const aliasCommand = COMMAND_ALIASES[normalizedToken];
    const directMatch =
      byNormalizedCommand.get(normalizedToken) ||
      (aliasCommand ? byNormalizedCommand.get(normalizeToolbarToken(aliasCommand)) : undefined) ||
      byNormalizedLabel.get(normalizedToken) ||
      pluginItems.find((item) =>
        normalizeToolbarToken(item.command || '').includes(normalizedToken),
      );

    if (directMatch) {
      resolved.push(directMatch);
    }
  });

  return resolved.length > 0 ? resolved : pluginItems;
};

export const Toolbar: React.FC<ToolbarProps> = ({
  editor,
  position = 'top',
  sticky = false,
  floating = false,
  readonly = false,
  showMoreOptions = true,
  itemsOverride,
}) => {
  const [trackChangesEnabled, setTrackChangesEnabled] = useState(false);
  const [formatPainterActive, setFormatPainterActive] = useState(false);
  const [approvalLocked, setApprovalLocked] = useState(false);
  const [openDropdown, setOpenDropdown] = useState<string | null>(null);
  const [openInlineMenu, setOpenInlineMenu] = useState<string | null>(null);
  /** Where the focus goes in an inline menu that was opened from the keyboard. */
  const [inlineMenuFocusRequest, setInlineMenuFocusRequest] = useState<'first' | 'last' | null>(null);
  const [visibleCount, setVisibleCount] = useState<number | null>(null);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [selectionState, setSelectionState] = useState<ToolbarSelectionState>(() => getToolbarSelectionState(null));
  const selectionStateSignatureRef = useRef('');
  const visibleCountRef = useRef<number | null>(null);
  const showMoreMenuRef = useRef(false);
  const storedSelectionRef = useRef<Range | null>(null);
  const storedExpandedSelectionRef = useRef<Range | null>(null);
  const buttonRefs = useRef<Record<string, React.RefObject<HTMLButtonElement>>>({});
  const itemWidthCacheRef = useRef<Record<string, number>>({});
  const itemSignatureRef = useRef<string>('');
  const toolbarRef = useRef<HTMLDivElement>(null);
  const dropdownMenuRef = useRef<HTMLDivElement>(null);
  /** Where focus goes in a dropdown that was opened from the keyboard (a mouse click leaves it in the editor). */
  const dropdownFocusRequestRef = useRef<'active' | 'first' | 'last' | null>(null);
  const itemsContainerRef = useRef<HTMLDivElement>(null);
  const moreButtonRef = useRef<HTMLButtonElement>(null);
  const items = useMemo(
    () => resolveToolbarItems(editor.pluginManager.getToolbarItems(), itemsOverride),
    [editor, itemsOverride],
  );
  const itemMeasureKeys = useMemo(
    () => items.map((item, index) => getToolbarItemMeasureKey(item, index)),
    [items],
  );

  useEffect(() => {
    visibleCountRef.current = visibleCount;
  }, [visibleCount]);

  useEffect(() => {
    showMoreMenuRef.current = showMoreMenu;
  }, [showMoreMenu]);

  /** What cannot be done now: anything that edits, in a read-only editor or one whose text is approved. */
  const isBlocked = (command: string) => (readonly || approvalLocked) && !isViewOnlyCommand(command);

  // The approval workflow plugin locks an approved text, and unlocks it when it is reopened.
  useEffect(() => {
    const root = toolbarRef.current?.closest('[data-editora-editor]');
    if (!root) return;
    const update = () => setApprovalLocked(isApprovalLocked(getEditorContentElement()));
    update();
    root.addEventListener('editora:approval-state-changed', update);
    return () => root.removeEventListener('editora:approval-state-changed', update);
  }, []);

  const updateStoredSelection = (range: Range | null) => {
    storedSelectionRef.current = range;
    if (range && !range.collapsed) {
      storedExpandedSelectionRef.current = range;
    } else {
      storedExpandedSelectionRef.current = null;
    }
  };

  const getEditorContentElement = (): HTMLElement | null => {
    const editorContainer = toolbarRef.current?.closest('[data-editora-editor]');
    return (editorContainer?.querySelector('.rte-content, .editora-content') as HTMLElement) || null;
  };

  const updateToolbarSelectionState = () => {
    const nextState = getToolbarSelectionState(getEditorContentElement());
    const nextSignature = JSON.stringify(nextState);
    if (nextSignature === selectionStateSignatureRef.current) return;

    selectionStateSignatureRef.current = nextSignature;
    setSelectionState(nextState);
  };

  const setActiveCommandEditorContext = () => {
    if (typeof window === 'undefined') return;
    const editorContainer = toolbarRef.current?.closest('[data-editora-editor]') as HTMLElement | null;
    (window as any).__editoraCommandEditorRoot = editorContainer || null;
  };

  const setLastCommandTrigger = (element: HTMLElement | null) => {
    if (typeof window === 'undefined' || !element) return;
    const command = element.getAttribute('data-command');
    if (!command) return;
    (window as any).__editoraLastCommandButton = element;
    (window as any).__editoraLastCommand = command;
  };

  const getSelectionInEditor = (): Range | null => {
    const contentEl = getEditorContentElement();
    if (!contentEl) return null;

    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return null;

    const range = selection.getRangeAt(0);
    if (!contentEl.contains(range.commonAncestorContainer)) return null;

    return range.cloneRange();
  };

  const captureSelectionFromEditor = () => {
    const range = getSelectionInEditor();
    if (range) {
      updateStoredSelection(range);
    }
  };

  useEffect(() => {
    const editorContainer = toolbarRef.current?.closest('[data-editora-editor]') as HTMLElement | null;
    if (!editorContainer) return;

    const contentEl = editorContainer.querySelector('.rte-content, .editora-content') as HTMLElement | null;
    setTrackChangesEnabled(contentEl?.getAttribute('data-track-changes') === 'true');

    const handleTrackChangesToggle = (event: Event) => {
      const custom = event as CustomEvent<{ enabled?: boolean }>;
      setTrackChangesEnabled(Boolean(custom.detail?.enabled));
    };

    editorContainer.addEventListener('editora:track-changes-toggle', handleTrackChangesToggle as EventListener);
    return () => {
      editorContainer.removeEventListener('editora:track-changes-toggle', handleTrackChangesToggle as EventListener);
    };
  }, []);

  useEffect(() => {
    const editorContainer = toolbarRef.current?.closest('[data-editora-editor]') as HTMLElement | null;
    if (!editorContainer) return;

    const contentEl = editorContainer.querySelector('.rte-content, .editora-content') as HTMLElement | null;
    setFormatPainterActive(contentEl?.classList.contains('rte-format-painter-active') ?? false);

    const handleFormatPainterToggle = (event: Event) => {
      const custom = event as CustomEvent<{ active?: boolean }>;
      setFormatPainterActive(Boolean(custom.detail?.active));
    };

    editorContainer.addEventListener('editora:format-painter-toggle', handleFormatPainterToggle as EventListener);
    return () => {
      editorContainer.removeEventListener('editora:format-painter-toggle', handleFormatPainterToggle as EventListener);
    };
  }, []);

  useEffect(() => {
    const handleSelectionChange = () => {
      captureSelectionFromEditor();
      updateToolbarSelectionState();
    };

    const contentEl = getEditorContentElement();
    document.addEventListener('selectionchange', handleSelectionChange);
    contentEl?.addEventListener('input', updateToolbarSelectionState);
    contentEl?.addEventListener('keyup', updateToolbarSelectionState);
    contentEl?.addEventListener('mouseup', updateToolbarSelectionState);
    updateToolbarSelectionState();

    return () => {
      document.removeEventListener('selectionchange', handleSelectionChange);
      contentEl?.removeEventListener('input', updateToolbarSelectionState);
      contentEl?.removeEventListener('keyup', updateToolbarSelectionState);
      contentEl?.removeEventListener('mouseup', updateToolbarSelectionState);
    };
  }, []);

  useEffect(() => {
    if (!openDropdown) return;

    const handleOutsidePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (!(target instanceof Element)) return;

      if (!target.closest('.rte-toolbar-dropdown')) {
        setOpenDropdown(null);
      }
    };

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpenDropdown(null);
      }
    };

    document.addEventListener('pointerdown', handleOutsidePointerDown, true);
    document.addEventListener('keydown', handleEscape);

    return () => {
      document.removeEventListener('pointerdown', handleOutsidePointerDown, true);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [openDropdown]);

  const shouldPreferExpandedSelection = (command: string): boolean => {
    return [
      'toggleBold',
      'toggleItalic',
      'toggleUnderline',
      'toggleStrikethrough',
      'openTextColorPicker',
      'openBackgroundColorPicker',
      'openLinkDialog',
      'removeLink',
      'toggleCode',
    ].includes(command);
  };

  const restoreSelectionToEditor = (preferExpanded = false) => {
    const contentEl = getEditorContentElement();
    if (!contentEl) return false;

    const selection = window.getSelection();
    if (!selection) return false;

    const isRangeInEditor = (range: Range | null): range is Range => {
      if (!range) return false;
      return (
        range.startContainer.isConnected &&
        range.endContainer.isConnected &&
        contentEl.contains(range.startContainer) &&
        contentEl.contains(range.endContainer)
      );
    };

    const currentRange =
      selection.rangeCount > 0 && isRangeInEditor(selection.getRangeAt(0))
        ? selection.getRangeAt(0)
        : null;
    const storedSelection = isRangeInEditor(storedSelectionRef.current)
      ? storedSelectionRef.current
      : null;
    const storedExpandedSelection =
      isRangeInEditor(storedExpandedSelectionRef.current) &&
      !storedExpandedSelectionRef.current.collapsed
        ? storedExpandedSelectionRef.current
        : null;

    const candidateRange = preferExpanded
      ? (storedExpandedSelection || storedSelection || currentRange)
      : (storedSelection || currentRange || storedExpandedSelection);

    if (candidateRange) {
      try {
        contentEl.focus({ preventScroll: true });
        selection.removeAllRanges();
        selection.addRange(candidateRange);
        return true;
      } catch {
        // Ignore stale ranges and fallback to caret placement below.
      }
    }

    // Nobody has clicked into this editor yet: work at the end of the document, as the web component does. Without a
    // caret, commands such as Insert table did nothing at all.
    contentEl.focus({ preventScroll: true });
    const caret = document.createRange();
    caret.selectNodeContents(contentEl.lastElementChild ?? contentEl);
    caret.collapse(false);
    selection.removeAllRanges();
    selection.addRange(caret);
    return true;
  };

  // Calculate visible items based on available space
  useIsomorphicLayoutEffect(() => {
    if (!showMoreOptions) {
      setVisibleCount(null);
      setShowMoreMenu(false);
      visibleCountRef.current = null;
      showMoreMenuRef.current = false;
      itemWidthCacheRef.current = {};
      itemSignatureRef.current = '';
      return;
    }

    const nextSignature = itemMeasureKeys.join('|');
    const itemsChanged = itemSignatureRef.current !== nextSignature;

    if (itemsChanged) {
      itemSignatureRef.current = nextSignature;
      itemWidthCacheRef.current = {};
      if (showMoreMenuRef.current) {
        showMoreMenuRef.current = false;
        setShowMoreMenu(false);
      }
      if (visibleCountRef.current !== null) {
        visibleCountRef.current = null;
        setVisibleCount(null);
        return;
      }
    }

    let rafId: number | null = null;

    const calculateVisibleItems = () => {
      if (!toolbarRef.current || !itemsContainerRef.current) return;

      const toolbarWidth = toolbarRef.current.clientWidth;
      const padding = 16; // 8px on each side
      const moreButtonWidth = 40; // Width of more button
      const gap = 4; // Gap between items
      const availableWidth = Math.max(0, toolbarWidth - padding - moreButtonWidth - gap);

      let accumulatedWidth = 0;
      let count = 0;

      const itemElements = itemsContainerRef.current.children;
      for (let i = 0; i < itemElements.length; i++) {
        const element = itemElements[i] as HTMLElement;
        const measureKey = itemMeasureKeys[i];
        const cachedWidth = measureKey ? itemWidthCacheRef.current[measureKey] : undefined;
        const measuredWidth =
          typeof cachedWidth === 'number' && cachedWidth > 0
            ? cachedWidth
            : element.getBoundingClientRect().width;

        // Cache the non-zero width so hidden items keep a stable width estimate.
        if (measureKey && measuredWidth > 0) {
          itemWidthCacheRef.current[measureKey] = measuredWidth;
        }

        const stableWidth =
          (measureKey ? itemWidthCacheRef.current[measureKey] : undefined) ?? measuredWidth;
        const itemWidth = (stableWidth > 0 ? stableWidth : 40) + gap;

        if (accumulatedWidth + itemWidth <= availableWidth) {
          accumulatedWidth += itemWidth;
          count++;
        } else {
          break;
        }
      }

      // Ensure at least one item is visible
      const nextVisibleCount = Math.max(1, Math.min(count, itemElements.length));
      visibleCountRef.current = nextVisibleCount;
      setVisibleCount((prev) => (prev === nextVisibleCount ? prev : nextVisibleCount));
    };

    const scheduleCalculation = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
      }
      rafId = requestAnimationFrame(calculateVisibleItems);
    };

    scheduleCalculation();

    // Recalculate on toolbar resize
    const resizeObserver = new ResizeObserver(() => {
      scheduleCalculation();
    });
    
    if (toolbarRef.current) {
      resizeObserver.observe(toolbarRef.current);
    }

    return () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
      }
      resizeObserver.disconnect();
    };
  }, [itemMeasureKeys, showMoreOptions]);

  // Auto-close expanded row when all items fit again.
  useEffect(() => {
    if (showMoreMenu && visibleCount !== null && visibleCount >= items.length) {
      setShowMoreMenu(false);
    }
  }, [showMoreMenu, visibleCount, items.length]);

  const getButtonRef = (command: string) => {
    if (!buttonRefs.current[command]) {
      buttonRefs.current[command] = React.createRef<HTMLButtonElement>();
    }
    return buttonRefs.current[command];
  };

  const handleCommand = (command: string, value?: string) => {
    if (isBlocked(command)) return;
    setActiveCommandEditorContext();
    const skipSelectionRestore =
      command === 'addComment' || command === 'toggleComments';
    if (!skipSelectionRestore) {
      restoreSelectionToEditor(shouldPreferExpandedSelection(command));
    }

    // Use global command execution
    if (typeof window !== 'undefined' && (window as any).executeEditorCommand) {
      (window as any).executeEditorCommand(command, value);
    }
    requestAnimationFrame(updateToolbarSelectionState);
    setOpenDropdown(null);
  };

  const handleDropdownOpen = (command: string, focus: 'active' | 'first' | 'last' | null = null) => {
    if (isBlocked(command)) return;
    // Store current selection when opening dropdown
    captureSelectionFromEditor();
    const closing = openDropdown === command && focus === null;
    dropdownFocusRequestRef.current = closing ? null : focus;
    setOpenDropdown(closing ? null : command);
  };

  const dropdownItems = (): HTMLElement[] =>
    Array.from(dropdownMenuRef.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]') ?? []);

  /** Arrow keys, Home and End move between a dropdown's items; Enter and Space choose one; Escape gives the focus back. */
  const handleDropdownMenuKeyDown = (event: React.KeyboardEvent<HTMLDivElement>, command: string) => {
    const items = dropdownItems();
    if (items.length === 0) return;
    const index = items.indexOf(document.activeElement as HTMLElement);
    const move = (to: number) => {
      event.preventDefault();
      items[(to + items.length) % items.length].focus();
    };

    switch (event.key) {
      case 'ArrowDown':
        return move(index + 1);
      case 'ArrowUp':
        return move(index < 0 ? items.length - 1 : index - 1);
      case 'Home':
        return move(0);
      case 'End':
        return move(items.length - 1);
      case 'Enter':
      case ' ':
        event.preventDefault();
        if (index >= 0) items[index].click();
        return;
      case 'Escape':
        event.preventDefault();
        event.stopPropagation();
        setOpenDropdown(null);
        getButtonRef(command).current?.focus();
        return;
      case 'Tab':
        // Leave the menu with the focus where Tab takes it, and close it behind.
        setOpenDropdown(null);
        return;
      default:
    }
  };

  // A dropdown opened from the keyboard takes the focus into its menu, on the current choice if there is one.
  useEffect(() => {
    const request = dropdownFocusRequestRef.current;
    if (!openDropdown || !request) return;
    dropdownFocusRequestRef.current = null;
    const items = dropdownItems();
    const target =
      request === 'last'
        ? items[items.length - 1]
        : request === 'active'
          ? items.find((item) => item.getAttribute('data-active') === 'true') ?? items[0]
          : items[0];
    target?.focus();
  }, [openDropdown]);

  const handleInlineMenuOpen = (command: string, focus: 'first' | 'last' | null = null) => {
    if (isBlocked(command)) return;
    // Store current selection when opening inline menu
    captureSelectionFromEditor();
    const closing = openInlineMenu === command && focus === null;
    setInlineMenuFocusRequest(closing ? null : focus);
    setOpenInlineMenu(closing ? null : command);
    setOpenDropdown(null); // Close any open dropdowns
  };

  const handleInlineMenuSelect = (command: string, value: string) => {
    if (isBlocked(command)) return;
    restoreSelectionToEditor();

    handleCommand(command, value);
    setOpenInlineMenu(null);
  };

  const renderIcon = (iconName?: string, command?: string) => {
    // Handle inline SVG strings from plugins
    if (iconName && iconName.startsWith('<svg') && iconName.endsWith('</svg>')) {
      return <span dangerouslySetInnerHTML={{ __html: withIconViewBox(iconName) }} />;
    }

    // Handle single character icons (B, I, U, S, H)
    if (iconName && iconName.length === 1 && /^[BIUSH]$/.test(iconName)) {
      return <span style={{ fontWeight: 'bold', fontSize: '14px', lineHeight: '1' }}>{iconName}</span>;
    }

    // Final fallback
    return iconName || '⚪';
  };

  const toolbarStyle: React.CSSProperties = {
    ...(sticky && {
      position: 'sticky',
      top: 0,
      zIndex: 100,
      backgroundColor: '#fff',
      boxShadow: '0 2px 4px rgba(0,0,0,0.1)'
    }),
    ...(position === 'bottom' && {
      order: 2, // Move to bottom in flex container
    })
  };
  const toolbarLayoutReady = !showMoreOptions || visibleCount !== null;
  const hasOverflow = showMoreOptions && visibleCount !== null && visibleCount < items.length;

  const handleToolbarMouseDownCapture = (e: React.MouseEvent) => {
    const target = e.target as HTMLElement;
    const isToolbarAction = target.closest('.rte-toolbar-button, .rte-toolbar-dropdown-item, .rte-toolbar-more-button');
    if (!isToolbarAction) return;

    setLastCommandTrigger(target.closest('[data-command]') as HTMLElement | null);

    setActiveCommandEditorContext();
    captureSelectionFromEditor();
    e.preventDefault();
  };

  const renderToolbarItems = (
    itemsToRender: ToolbarItemLike[],
    applyOverflowVisibility = true,
  ) => {
    return itemsToRender.map((item, idx) => {
      const itemCommand = item.command || '';
      const isActive =
        (itemCommand === 'toggleTrackChanges' && trackChangesEnabled) ||
        (itemCommand === 'toggleFormatPainter' && formatPainterActive) ||
        isToolbarCommandActive(itemCommand, selectionState);
      const itemOptions = 'options' in item ? item.options : undefined;
      const dropdownLabel =
        itemCommand === 'setBlockType'
          ? itemOptions?.find((option) => option.value === (selectionState.blockType || 'p'))?.label || item.label
          : item.label;
      return (
        <div
          key={idx}
          className="rte-toolbar-item"
          style={{
            display:
              applyOverflowVisibility &&
              showMoreOptions &&
              visibleCount !== null &&
              idx >= visibleCount
                ? "none"
                : "flex",
          }}
        >
          {item.type === "separator" ? (
            <div className="rte-toolbar-separator" aria-hidden="true" />
          ) : item.type === "dropdown" ? (
            <div className="rte-toolbar-dropdown">
              <button
                type="button"
                ref={getButtonRef(itemCommand)}
                className={`rte-toolbar-button ${isActive ? "active" : ""}`}
                data-command={itemCommand}
                data-active={isActive ? "true" : "false"}
                aria-haspopup="menu"
                aria-expanded={openDropdown === itemCommand ? "true" : "false"}
                title={item.label}
                onMouseDown={(e) => {
                    e.preventDefault();
                    captureSelectionFromEditor();
                  }}
                  // A click with no pointer behind it (Enter or Space) is from the keyboard: take the focus into the menu.
                  onClick={(e) => handleDropdownOpen(itemCommand, e.detail === 0 ? 'active' : null)}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                      e.preventDefault();
                      handleDropdownOpen(itemCommand, e.key === 'ArrowDown' ? 'first' : 'last');
                    }
                  }}
                disabled={isBlocked(itemCommand)}
              >
                {dropdownLabel}
                <svg className="rte-toolbar-caret" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </button>
              {openDropdown === itemCommand && (
                <div
                  ref={dropdownMenuRef}
                  className="rte-toolbar-dropdown-menu"
                  role="menu"
                  aria-label={item.label}
                  onKeyDown={(e) => handleDropdownMenuKeyDown(e, itemCommand)}
                >
                  {item.options?.map((opt) => {
                    const choiceKnown = itemCommand === 'setBlockType';
                    const optionActive = choiceKnown && selectionState.blockType === opt.value;
                    return (
                      <div
                        key={opt.value}
                        className={`rte-toolbar-dropdown-item ${optionActive ? 'active' : ''}`}
                        data-active={optionActive ? 'true' : 'false'}
                        role={choiceKnown ? 'menuitemradio' : 'menuitem'}
                        aria-checked={choiceKnown ? (optionActive ? 'true' : 'false') : undefined}
                        tabIndex={-1}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => handleCommand(itemCommand, opt.value)}
                      >
                        {opt.label}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : item.type === "inline-menu" ? (
            <button
              type="button"
              ref={getButtonRef(itemCommand)}
              className={`rte-toolbar-button ${isActive ? "active" : ""}`}
              data-command={itemCommand}
              data-active={isActive ? "true" : "false"}
              aria-haspopup="menu"
              aria-expanded={openInlineMenu === itemCommand ? "true" : "false"}
              onMouseDown={(e) => {
                e.preventDefault();
                captureSelectionFromEditor();
              }}
              // A click with no pointer behind it (Enter or Space) is from the keyboard: take the focus into the menu.
              onClick={(e) => handleInlineMenuOpen(itemCommand, e.detail === 0 ? 'first' : null)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                  e.preventDefault();
                  handleInlineMenuOpen(itemCommand, e.key === 'ArrowDown' ? 'first' : 'last');
                }
              }}
              disabled={isBlocked(itemCommand)}
              title={item.label}
              aria-label={item.label}
            >
              {renderIcon(item.icon, itemCommand)}
            </button>
          ) : item.type === "input" ? (
            <input
              type="text"
              className={`rte-toolbar-input ${item.label.toLowerCase().replace(/\s+/g, "-")}`}
              placeholder={item.placeholder}
              aria-label={item.label}
              onChange={(e) => handleCommand(itemCommand, e.target.value)}
              disabled={isBlocked(itemCommand)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  handleCommand(
                    itemCommand,
                    (e.target as HTMLInputElement).value,
                  );
                }
              }}
              title={item.label}
            />
          ) : item.type === "group" ? (
            <div
              className={`rte-toolbar-group-button ${item.label.toLowerCase().replace(/\s+/g, "-")}`}
              title={`${item.label}`}
            >
              <div
                className={`rte-toolbar-group-items ${item.label.toLowerCase().replace(/\s+/g, "-")}`}
              >
                {renderToolbarItems(item.items || [], false)}
              </div>
            </div>
          ) : (
            <button
              type="button"
              className={`rte-toolbar-button ${isActive ? "active" : ""}`}
              data-command={itemCommand}
              data-active={isActive ? "true" : "false"}
              aria-pressed={isActive ? "true" : "false"}
              onMouseDown={(e) => {
                e.preventDefault();
                captureSelectionFromEditor();
              }}
              onClick={() => handleCommand(itemCommand)}
              disabled={isBlocked(itemCommand)}
              title={item.label}
            >
              {renderIcon(item.icon, itemCommand)}
            </button>
          )}
        </div>
      );
    });
  };

  const hiddenItems =
    showMoreOptions && visibleCount !== null
      ? items.filter((_, idx) => idx >= visibleCount)
      : [];
  return (
    <>
      <div
        className="rte-toolbar-wrapper"
        style={{
          ...toolbarStyle,
          ...(toolbarLayoutReady ? null : { visibility: 'hidden' })
        }}
        onMouseDownCapture={handleToolbarMouseDownCapture}
      >
        {/* Main toolbar row */}
        <div className="rte-toolbar" ref={toolbarRef}>
          <div
            className="rte-toolbar-items-container"
            ref={itemsContainerRef}
            style={showMoreOptions ? undefined : { flexWrap: "wrap" }}
          >
            {renderToolbarItems(items)}
          </div>

          {/* More button - only show if there are hidden items */}
          {hasOverflow && (
            <button
              type="button"
              ref={moreButtonRef}
              className={`rte-toolbar-more-button ${showMoreMenu ? "active" : ""}`}
              onMouseDown={(e) => {
                e.preventDefault();
                captureSelectionFromEditor();
              }}
              onClick={() => setShowMoreMenu(!showMoreMenu)}
              title="Show more options"
              aria-label="More toolbar options"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <circle cx="5" cy="12" r="1.8" />
                <circle cx="12" cy="12" r="1.8" />
                <circle cx="19" cy="12" r="1.8" />
              </svg>
            </button>
          )}
        </div>

        {/* Hidden items expansion row - slides down inline */}
        {hasOverflow && (
          <div className={`rte-toolbar-expanded-row ${showMoreMenu ? "show" : ""}`}>
            {renderToolbarItems(hiddenItems, false)}
          </div>
        )}
      </div>

      {/* Render all inline menus outside toolbar items to prevent width issues */}
      {items.map((item) => {
        if (item.type === "inline-menu") {
          const itemCommand = item.command || '';
          return (
            <InlineMenu
              key={`menu-${itemCommand || 'unknown'}`}
              isOpen={openInlineMenu === itemCommand}
              options={item.options || []}
              onSelect={(value) => handleInlineMenuSelect(itemCommand, value)}
              onClose={() => setOpenInlineMenu(null)}
              anchorRef={getButtonRef(itemCommand)}
              label={item.label}
              focusRequest={openInlineMenu === itemCommand ? inlineMenuFocusRequest : null}
            />
          );
        }
        return null;
      })}
    </>
  );
};
