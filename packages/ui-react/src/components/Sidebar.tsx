import React, {
  Children,
  isValidElement,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef
} from 'react';
import '@editora/ui-core/sidebar';
import { createUIElement, hostOnly, flushElementRender, useNavigateBridge } from './_internals';
import { useNavigationContext } from './NavigationProvider';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;
const VOID_HTML_TAGS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr'
]);

type SidebarTone = 'default' | 'brand' | 'success' | 'warning' | 'danger';

export type SidebarItemInput = {
  value?: string;
  label?: string;
  href?: string;
  target?: string;
  rel?: string;
  icon?: React.ReactNode | string;
  iconHtml?: string;
  contentHtml?: string;
  badge?: string;
  description?: string;
  section?: string;
  disabled?: boolean;
  active?: boolean;
  tone?: SidebarTone;
  children?: SidebarItemInput[];
};

type SidebarSelectDetail = {
  index: number;
  value: string;
  label: string;
  item?: SidebarItemInput;
};

export type SidebarNavigateDetail = SidebarSelectDetail & {
  href: string;
  /** Keep the page: stop the browser from following the link (then route in the app). */
  preventDefault: () => void;
};

type SidebarProps = Omit<React.HTMLAttributes<HTMLElement>, 'onChange' | 'onSelect' | 'onToggle'> & {
  /**
   * Controlled: the sidebar is collapsed while this is true. Update it from `onCollapseChange`, or the
   * collapse button and responsive collapsing will be undone on your next change of this prop.
   */
  collapsed?: boolean;
  /**
   * Uncontrolled: start collapsed, then let the sidebar (collapse button, rail clicks, small screens)
   * keep its own state. Read changes with `onCollapseChange`. Ignored when `collapsed` is set.
   */
  defaultCollapsed?: boolean;
  collapsible?: boolean;
  /** With `collapsible`: a chevron button in the header row that collapses / expands the sidebar. */
  collapseButton?: boolean;
  rail?: boolean;
  /**
   * `dual`: the top-level items become an icon rail and the open one's `children` fill a panel beside
   * it (as in Slack or Supabase). `collapsed` then hides the panel and keeps the rail; `width` sizes
   * the panel. Put a logo or avatar on the rail with `Sidebar.RailStart` / `Sidebar.RailEnd`.
   */
  layout?: 'list' | 'dual';
  resizable?: boolean;
  position?: 'left' | 'right';
  value?: string;
  items?: SidebarItemInput[];
  /**
   * Look: `inset` (with Layout inset), `indicator` (a brand bar on the current item), `pill`, `solid` (the
   * current item filled with the brand colour), `gradient` (deep brand gradient), `glass` (frosted, for a
   * photo or gradient behind it), `contrast` (dark), `minimal`, `split`, `surface`, `soft`, `floating`.
   */
  variant?: 'surface' | 'soft' | 'floating' | 'contrast' | 'minimal' | 'split' | 'inset' | 'indicator' | 'pill' | 'solid' | 'gradient' | 'glass';
  size?: 'sm' | 'md' | 'lg' | '1' | '2' | '3';
  density?: 'compact' | 'default' | 'comfortable';
  tone?: SidebarTone;
  radius?: number | string;
  itemRadius?: number | string;
  /** Space between an item's icon, label and badge. */
  itemGap?: number | string;
  /** Space between rows (default 8px). */
  rowGap?: number | string;
  itemPaddingX?: number | string;
  itemPaddingY?: number | string;
  itemHeight?: number | string;
  itemFontSize?: number | string;
  itemLineHeight?: number | string;
  sectionLabelTransform?: 'uppercase' | 'none' | 'capitalize';
  searchQuery?: string;
  elevation?: 'none' | 'low' | 'high';
  showIcons?: boolean;
  showBadges?: boolean;
  headless?: boolean;
  width?: string;
  minWidth?: string;
  maxWidth?: string;
  collapsedWidth?: string;
  storageKey?: string;
  autoSave?: boolean;
  onSelect?: (detail: SidebarSelectDetail) => void;
  onChange?: (detail: SidebarSelectDetail) => void;
  onToggle?: (collapsed: boolean) => void;
  onCollapseChange?: (collapsed: boolean) => void;
  onWidthChange?: (detail: { width: number; collapsedWidth: number; minWidth: number; maxWidth: number; source: string }) => void;
  onSearchChange?: (query: string) => void;
  /** layout="dual": a rail click opened another area (its value). The current page is unchanged. */
  onAreaChange?: (value: string) => void;
  /**
   * Fires before a link item (`href`) is followed. Call `detail.preventDefault()` to route in the
   * app instead of a full page load. Clicks that open a new tab are never intercepted.
   */
  onNavigate?: (detail: SidebarNavigateDetail) => void;
  /** `client` always keeps the page on link clicks (route from `onSelect`/`onNavigate`). */
  navigation?: 'native' | 'client';
};

type SidebarGroupProps = {
  title?: string;
  children?: React.ReactNode;
};

type SidebarItemProps = {
  value: string;
  label?: string;
  href?: string;
  target?: string;
  rel?: string;
  icon?: React.ReactNode | string;
  badge?: string;
  description?: string;
  section?: string;
  disabled?: boolean;
  active?: boolean;
  tone?: SidebarTone;
  children?: React.ReactNode;
};

type SidebarSlotProps = React.HTMLAttributes<HTMLDivElement> & {
  children?: React.ReactNode;
};

type SidebarSearchInputProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, 'size'> & {
  icon?: React.ReactNode;
};

const SIDEBAR_GROUP_MARKER = 'SidebarGroup';
const SIDEBAR_ITEM_MARKER = 'SidebarItem';

type SidebarMarkerComponent<P> = React.FC<P> & {
  __sidebarMarker?: string;
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function cssPropertyName(name: string): string {
  if (name.startsWith('--')) return name;
  return name.replace(/[A-Z]/g, (match) => `-${match.toLowerCase()}`);
}

function serializeStyleValue(style: React.CSSProperties): string {
  const parts: string[] = [];
  for (const [key, value] of Object.entries(style)) {
    if (value == null || value === '') continue;
    parts.push(`${cssPropertyName(key)}:${String(value)}`);
  }
  return parts.join(';');
}

function getAttributeName(propName: string): string {
  if (propName === 'className') return 'class';
  if (propName === 'htmlFor') return 'for';
  return propName;
}

function serializeReactNodeToHtml(node: React.ReactNode): string {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return escapeHtml(String(node));
  if (Array.isArray(node)) return node.map((child) => serializeReactNodeToHtml(child)).join('');
  if (!isValidElement<Record<string, unknown> & { children?: React.ReactNode }>(node)) return '';

  if (node.type === React.Fragment) {
    return serializeReactNodeToHtml(node.props.children);
  }

  if (typeof node.type === 'function') {
    const component = node.type as React.JSXElementConstructor<any>;
    const isClassComponent = Boolean((component as { prototype?: { isReactComponent?: unknown } }).prototype?.isReactComponent);
    if (isClassComponent) return '';
    try {
      return serializeReactNodeToHtml((component as (props: Record<string, unknown>) => React.ReactNode)(node.props));
    } catch {
      return '';
    }
  }

  if (typeof node.type !== 'string') return '';

  const tagName = node.type;
  const props = node.props as Record<string, unknown>;
  const attributes: string[] = [];
  let innerHtml: string | undefined;

  for (const [rawName, rawValue] of Object.entries(props)) {
    if (rawName === 'children') continue;
    if (rawName === 'dangerouslySetInnerHTML') {
      const value = rawValue as { __html?: string } | undefined;
      if (typeof value?.__html === 'string') innerHtml = value.__html;
      continue;
    }
    if (rawName === 'ref' || rawName === 'key') continue;
    if (rawName === 'suppressHydrationWarning' || rawName === 'suppressContentEditableWarning') continue;
    if (rawName.startsWith('on')) continue;
    if (rawValue == null || rawValue === false) continue;

    const attrName = getAttributeName(rawName);
    if (rawName === 'style' && typeof rawValue === 'object') {
      const cssText = serializeStyleValue(rawValue as React.CSSProperties);
      if (cssText) attributes.push(` style="${escapeHtml(cssText)}"`);
      continue;
    }
    if (rawValue === true) {
      attributes.push(` ${attrName}`);
      continue;
    }
    if (typeof rawValue === 'string' || typeof rawValue === 'number') {
      attributes.push(` ${attrName}="${escapeHtml(String(rawValue))}"`);
    }
  }

  const content = innerHtml ?? serializeReactNodeToHtml(props.children as React.ReactNode);
  if (!content && VOID_HTML_TAGS.has(tagName)) {
    return `<${tagName}${attributes.join('')}>`;
  }
  return `<${tagName}${attributes.join('')}>${content}</${tagName}>`;
}

function isSidebarMarker<P>(node: React.ReactNode, marker: string): node is React.ReactElement<P> {
  return isValidElement(node) && (node.type as SidebarMarkerComponent<P>).__sidebarMarker === marker;
}

function splitSidebarItemChildren(children: React.ReactNode): {
  submenuChildren: React.ReactNode[];
  contentChildren: React.ReactNode[];
} {
  const submenuChildren: React.ReactNode[] = [];
  const contentChildren: React.ReactNode[] = [];
  Children.forEach(children, (child) => {
    if (
      isSidebarMarker<SidebarGroupProps>(child, SIDEBAR_GROUP_MARKER) ||
      isSidebarMarker<SidebarItemProps>(child, SIDEBAR_ITEM_MARKER)
    ) {
      submenuChildren.push(child);
      return;
    }
    if (child != null && child !== false) contentChildren.push(child);
  });
  return { submenuChildren, contentChildren };
}

function splitSidebarIconAndContent(
  icon: React.ReactNode | string | undefined,
  contentChildren: React.ReactNode[]
): {
  iconHtml?: string;
  contentChildren: React.ReactNode[];
} {
  if (typeof icon === 'string') return { contentChildren };
  if (icon) return { iconHtml: serializeSidebarIcon(icon), contentChildren };
  const [first, ...rest] = contentChildren;
  if (
    isValidElement(first) &&
    ((typeof first.type !== 'string') || first.type === 'svg')
  ) {
    return {
      iconHtml: serializeSidebarIcon(first),
      contentChildren: rest
    };
  }
  return { contentChildren };
}

function flattenSidebarItems(children: React.ReactNode, inheritedSection = ''): SidebarItemInput[] {
  const result: SidebarItemInput[] = [];
  Children.forEach(children, (child) => {
    if (isSidebarMarker<SidebarGroupProps>(child, SIDEBAR_GROUP_MARKER)) {
      const nextSection = child.props.title || inheritedSection;
      result.push(...flattenSidebarItems(child.props.children, nextSection));
      return;
    }

    if (isSidebarMarker<SidebarItemProps>(child, SIDEBAR_ITEM_MARKER)) {
      const nextSection = child.props.section || inheritedSection;
      const icon = child.props.icon;
      const { submenuChildren, contentChildren } = splitSidebarItemChildren(child.props.children);
      const { iconHtml, contentChildren: itemContentChildren } = splitSidebarIconAndContent(icon, contentChildren);
      result.push({
        value: child.props.value,
        label: child.props.label,
        href: child.props.href,
        target: child.props.target,
        rel: child.props.rel,
        icon: typeof icon === 'string' ? icon : undefined,
        iconHtml,
        contentHtml: serializeSidebarContent(itemContentChildren),
        badge: child.props.badge,
        description: child.props.description,
        section: nextSection,
        disabled: child.props.disabled,
        active: child.props.active,
        tone: child.props.tone,
        children: flattenSidebarItems(submenuChildren, nextSection)
      });
    }
  });
  return result;
}

function serializeSidebarItems(items: SidebarItemInput[]): SidebarItemInput[] {
  return items.map((item) => ({
    ...item,
    icon: typeof item.icon === 'string' ? item.icon : undefined,
    iconHtml: item.iconHtml || serializeSidebarIcon(item.icon),
    contentHtml: item.contentHtml,
    children: item.children ? serializeSidebarItems(item.children) : undefined
  }));
}

function normalizeMetric(value: number | string | undefined): string | null {
  if (value == null || value === '') return null;
  return typeof value === 'number' ? `${value}px` : String(value);
}

/**
 * react-dom/server (about 120 KB gzipped) used to be imported statically to turn an icon element
 * into HTML, so every app with a Sidebar shipped the server renderer. Only icons the small
 * serializer below cannot handle (components that use hooks or context, such as
 * @editora/react-icons) need it: it is loaded the first time one is seen, and the sidebars on the
 * page render again when it arrives.
 */
type StaticRenderer = (node: React.ReactElement) => string;
let staticRenderer: StaticRenderer | null = null;
let staticRendererLoading = false;
const staticRendererListeners = new Set<() => void>();

function loadStaticRenderer(): void {
  if (staticRenderer || staticRendererLoading) return;
  staticRendererLoading = true;
  import('react-dom/server')
    .then((module) => {
      staticRenderer = module.renderToStaticMarkup;
      staticRendererListeners.forEach((listener) => listener());
    })
    .catch(() => {
      staticRendererLoading = false;
    });
}

function serializeSidebarIcon(icon: React.ReactNode | string | undefined): string | undefined {
  if (!icon || typeof icon === 'string') return undefined;
  if (!isValidElement(icon)) return undefined;
  const node = React.cloneElement(icon as React.ReactElement<any>, {
    width: (icon as React.ReactElement<any>).props.width ?? 18,
    height: (icon as React.ReactElement<any>).props.height ?? 18,
    'aria-hidden': true,
    focusable: 'false'
  });
  let html = serializeReactNodeToHtml(node);
  if (!html) {
    if (staticRenderer) html = staticRenderer(node);
    else loadStaticRenderer();
  }
  return html || undefined;
}

function serializeSidebarContent(children: React.ReactNode[]): string | undefined {
  if (!children.length) return undefined;
  const html = serializeReactNodeToHtml(<>{children}</>);
  return html || undefined;
}

function renderSidebarItems(children: React.ReactNode, inheritedSection = ''): React.ReactNode[] {
  return flattenSidebarItems(children, inheritedSection).map((item, index) => {
    const props: Record<string, unknown> = {
      slot: 'item',
      key: `${item.section || 'group'}:${item.value}:${index}`,
      'data-value': item.value,
      'data-label': item.label,
      'data-href': item.href || undefined,
      'data-target': item.target || undefined,
      'data-rel': item.rel || undefined,
      'data-section': item.section || undefined,
      'data-icon': item.icon || undefined,
      'data-icon-html': item.iconHtml || undefined,
      'data-content-html': item.contentHtml || undefined,
      'data-badge': item.badge || undefined,
      'data-description': item.description || undefined,
      'data-tone': item.tone && item.tone !== 'default' ? item.tone : undefined
    };

    if (item.disabled) props['data-disabled'] = '';
    if (item.active) props['data-active'] = '';
    if (item.children?.length) props['data-children'] = JSON.stringify(item.children);

    return React.createElement('div', props, item.label);
  });
}

const SidebarHeader: React.FC<SidebarSlotProps> = ({ children, ...rest }) => (
  <div slot="header" {...rest}>
    {children}
  </div>
);

const SidebarSearch: React.FC<SidebarSlotProps> = ({ children, ...rest }) => (
  <div slot="search" {...rest}>
    {children}
  </div>
);

const SidebarSearchInput: React.FC<SidebarSearchInputProps> = ({
  icon,
  style,
  placeholder = 'Search…',
  ...rest
}) => (
  <div
    slot="search"
    style={{
      display: 'grid',
      gridTemplateColumns: '16px minmax(0, 1fr)',
      alignItems: 'center',
      gap: 10,
      minHeight: 'var(--ui-control-height-3, 40px)',
      padding: '0 12px',
      borderRadius: 'var(--ui-control-radius-2, var(--ui-radius, 6px))',
      border: '1px solid color-mix(in srgb, var(--ui-color-border, #cbd5e1) 76%, transparent)',
      background: 'color-mix(in srgb, var(--ui-color-primary, #2563eb) 4%, var(--color-panel-solid, var(--ui-color-surface, #ffffff)))',
      color: 'var(--ui-color-muted, #526175)',
      boxSizing: 'border-box',
      ...style
    }}
  >
    <span
      aria-hidden="true"
      style={{
        display: 'inline-grid',
        placeItems: 'center',
        width: 16,
        height: 16,
        color: 'currentColor'
      }}
    >
      {icon || (
        <svg viewBox="0 0 16 16" width="16" height="16" fill="none" xmlns="http://www.w3.org/2000/svg">
          <circle cx="7" cy="7" r="4.75" stroke="currentColor" strokeWidth="1.5" />
          <path d="M10.5 10.5L14 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      )}
    </span>
    <input
      type="search"
      placeholder={placeholder}
      style={{
        width: '100%',
        minWidth: 0,
        border: 'none',
        outline: 'none',
        background: 'transparent',
        color: 'inherit',
        font: 'inherit',
        lineHeight: 'inherit'
      }}
      {...rest}
    />
  </div>
);

const SidebarPromo: React.FC<SidebarSlotProps> = ({ children, ...rest }) => (
  <div slot="promo" {...rest}>
    {children}
  </div>
);

const SidebarFooter: React.FC<SidebarSlotProps> = ({ children, ...rest }) => (
  <div slot="footer" {...rest}>
    {children}
  </div>
);

const SidebarRailStart: React.FC<SidebarSlotProps> = ({ children, ...rest }) => (
  <div slot="rail-start" {...rest}>
    {children}
  </div>
);

const SidebarRailEnd: React.FC<SidebarSlotProps> = ({ children, ...rest }) => (
  <div slot="rail-end" {...rest}>
    {children}
  </div>
);

const SidebarGroup: SidebarMarkerComponent<SidebarGroupProps> = ({ children }) => <>{children}</>;
SidebarGroup.__sidebarMarker = SIDEBAR_GROUP_MARKER;

const SidebarItem: SidebarMarkerComponent<SidebarItemProps> = () => null;
SidebarItem.__sidebarMarker = SIDEBAR_ITEM_MARKER;

const SidebarContent: React.FC<{ children?: React.ReactNode }> = ({ children }) => <>{renderSidebarItems(children)}</>;

const SidebarRoot = React.forwardRef<HTMLElement, SidebarProps>(function Sidebar(
  {
    children,
    collapsed,
    defaultCollapsed,
    collapsible,
    collapseButton,
    rail,
    layout,
    resizable,
    position,
    value,
    items,
    searchQuery,
    variant,
    size,
    density,
    tone,
    radius,
    itemRadius,
    itemGap,
    rowGap,
    itemPaddingX,
    itemPaddingY,
      itemHeight,
      itemFontSize,
      itemLineHeight,
      sectionLabelTransform,
      elevation,
    showIcons,
    showBadges,
    headless,
    width,
    minWidth,
    maxWidth,
    collapsedWidth,
    storageKey,
    autoSave,
    onSelect,
    onChange,
    onToggle,
    onCollapseChange,
    onWidthChange,
    onSearchChange,
    onAreaChange,
    onNavigate,
    navigation,
    ...rest
  },
  forwardedRef
) {
  // Render again when the on-demand icon renderer arrives (see loadStaticRenderer).
  const [iconRendererVersion, rerenderForIcons] = React.useReducer((count: number) => count + 1, 0);
  useEffect(() => {
    if (staticRenderer) return;
    staticRendererListeners.add(rerenderForIcons);
    return () => {
      staticRendererListeners.delete(rerenderForIcons);
    };
  }, []);
  const ref = useRef<HTMLElement | null>(null);

  useImperativeHandle(forwardedRef, () => ref.current as HTMLElement);

  useIsomorphicLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;

    const handleSelect = hostOnly((event: Event) => {
      const detail = (event as CustomEvent<SidebarSelectDetail>).detail;
      if (detail) onSelect?.(detail);
    });

    const handleChange = hostOnly((event: Event) => {
      const detail = (event as CustomEvent<SidebarSelectDetail>).detail;
      if (detail) onChange?.(detail);
    });

    const handleToggle = hostOnly((event: Event) => {
      const next = (event as CustomEvent<{ collapsed?: boolean }>).detail?.collapsed;
      if (typeof next === 'boolean') onToggle?.(next);
    });

    const handleCollapseChange = hostOnly((event: Event) => {
      const next = (event as CustomEvent<{ collapsed?: boolean }>).detail?.collapsed;
      if (typeof next === 'boolean') onCollapseChange?.(next);
    });

    const handleWidthChange = hostOnly((event: Event) => {
      const detail = (event as CustomEvent<{ width: number; collapsedWidth: number; minWidth: number; maxWidth: number; source: string }>).detail;
      if (detail) onWidthChange?.(detail);
    });

    const handleSearchChange = hostOnly((event: Event) => {
      const query = (event as CustomEvent<{ query?: string }>).detail?.query;
      if (typeof query === 'string') onSearchChange?.(query);
    });

    const handleAreaChange = hostOnly((event: Event) => {
      const next = (event as CustomEvent<{ value?: string }>).detail?.value;
      if (typeof next === 'string') onAreaChange?.(next);
    });

    el.addEventListener('select', handleSelect as EventListener);
    el.addEventListener('change', handleChange as EventListener);
    el.addEventListener('toggle', handleToggle as EventListener);
    el.addEventListener('collapse-change', handleCollapseChange as EventListener);
    el.addEventListener('width-change', handleWidthChange as EventListener);
    el.addEventListener('search-change', handleSearchChange as EventListener);
    el.addEventListener('area-change', handleAreaChange as EventListener);

    return () => {
      el.removeEventListener('select', handleSelect as EventListener);
      el.removeEventListener('change', handleChange as EventListener);
      el.removeEventListener('toggle', handleToggle as EventListener);
      el.removeEventListener('collapse-change', handleCollapseChange as EventListener);
      el.removeEventListener('width-change', handleWidthChange as EventListener);
      el.removeEventListener('search-change', handleSearchChange as EventListener);
      el.removeEventListener('area-change', handleAreaChange as EventListener);
    };
  }, [onSelect, onChange, onToggle, onCollapseChange, onWidthChange, onSearchChange, onAreaChange]);

  // Links: onNavigate, then a surrounding NavigationProvider (shared link contract).
  useNavigateBridge(ref, onNavigate as any, useNavigationContext());

  useIsomorphicLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;

    const syncAttr = (name: string, next: string | null) => {
      const current = el.getAttribute(name);
      if (next == null) {
        if (current != null) el.removeAttribute(name);
        return;
      }
      if (current !== next) el.setAttribute(name, next);
    };

    const syncBool = (name: string, enabled: boolean | undefined) => {
      if (enabled == null) return;
      if (enabled) syncAttr(name, '');
      else syncAttr(name, null);
    };

    syncBool('collapsed', collapsed);
    syncBool('collapsible', collapsible);
    syncBool('rail', rail);
    syncBool('resizable', resizable);
    syncBool('headless', headless);
    syncBool('auto-save', autoSave);

    syncAttr('position', position && position !== 'left' ? position : null);
    syncAttr('navigation', navigation === 'client' ? 'client' : null);
    syncAttr('value', value != null && value !== '' ? String(value) : null);
    syncAttr('search-query', typeof searchQuery === 'string' && searchQuery !== '' ? searchQuery : null);
    syncAttr('width', width || null);
    syncAttr('min-width', minWidth || null);
    syncAttr('max-width', maxWidth || null);
    syncAttr('collapsed-width', collapsedWidth || null);
    syncAttr('storage-key', storageKey || null);

    if (items && items.length) {
      try {
        syncAttr('items', JSON.stringify(serializeSidebarItems(items)));
      } catch {
        syncAttr('items', null);
      }
    } else {
      syncAttr('items', null);
    }

    syncAttr('variant', variant && variant !== 'surface' ? variant : null);
    syncAttr('layout', layout && layout !== 'list' ? layout : null);
    syncBool('collapse-button', collapseButton);
    syncAttr('size', size && size !== 'md' && size !== '2' ? size : null);
    syncAttr('density', density && density !== 'default' ? density : null);
    syncAttr('tone', tone && tone !== 'default' ? tone : null);
    syncAttr('radius', radius == null || radius === '' ? null : String(radius));
    syncAttr('item-radius', normalizeMetric(itemRadius));
    syncAttr('item-gap', normalizeMetric(itemGap));
    syncAttr('row-gap', normalizeMetric(rowGap));
    syncAttr('item-padding-x', normalizeMetric(itemPaddingX));
    syncAttr('item-padding-y', normalizeMetric(itemPaddingY));
    syncAttr('item-height', normalizeMetric(itemHeight));
    syncAttr('item-font-size', normalizeMetric(itemFontSize));
    syncAttr('item-line-height', normalizeMetric(itemLineHeight));
    syncAttr(
      'section-label-transform',
      sectionLabelTransform && sectionLabelTransform !== 'none' ? sectionLabelTransform : null
    );
    syncAttr('elevation', elevation && elevation !== 'low' ? elevation : null);

    if (typeof showIcons === 'boolean') syncAttr('show-icons', showIcons ? 'true' : 'false');
    else syncAttr('show-icons', null);

    if (typeof showBadges === 'boolean') syncAttr('show-badges', showBadges ? 'true' : 'false');
    else syncAttr('show-badges', null);
    flushElementRender(el);
  }, [
    iconRendererVersion,
    collapsed,
    collapsible,
    collapseButton,
    rail,
    layout,
    resizable,
    headless,
    autoSave,
    position,
    value,
    width,
    minWidth,
    maxWidth,
    collapsedWidth,
    storageKey,
    items,
    variant,
    size,
    density,
    tone,
    radius,
    itemRadius,
    itemGap,
    rowGap,
    itemPaddingX,
    itemPaddingY,
    itemHeight,
    itemFontSize,
    itemLineHeight,
    sectionLabelTransform,
    searchQuery,
    elevation,
    showIcons,
    showBadges,
    navigation
  ]);

  // Sidebar.Group / Sidebar.Item placed straight inside <Sidebar> used to be dropped (it rendered
  // "No matches found"); they only worked inside Sidebar.Content. Treat them the same way here.
  const resolvedChildren = Children.map(children, (child) =>
    isSidebarMarker(child, SIDEBAR_GROUP_MARKER) || isSidebarMarker(child, SIDEBAR_ITEM_MARKER)
      ? renderSidebarItems(child)
      : child
  );

  // defaultCollapsed is an initial attribute (so it is right in the first paint and on the server).
  // React never changes it again, so the element keeps whatever the user does afterwards.
  const startCollapsed = useRef(collapsed == null && !!defaultCollapsed).current;
  const initial = startCollapsed ? { collapsed: '' } : {};

  return createUIElement('ui-sidebar', { ref, ...initial, ...rest }, resolvedChildren);
});

SidebarRoot.displayName = 'Sidebar';
SidebarHeader.displayName = 'Sidebar.Header';
SidebarSearch.displayName = 'Sidebar.Search';
SidebarSearchInput.displayName = 'Sidebar.SearchInput';
SidebarContent.displayName = 'Sidebar.Content';
SidebarGroup.displayName = 'Sidebar.Group';
SidebarItem.displayName = 'Sidebar.Item';
SidebarPromo.displayName = 'Sidebar.Promo';
SidebarFooter.displayName = 'Sidebar.Footer';
SidebarRailStart.displayName = 'Sidebar.RailStart';
SidebarRailEnd.displayName = 'Sidebar.RailEnd';

export type {
  SidebarProps,
  SidebarGroupProps,
  SidebarItemProps,
  SidebarSlotProps,
  SidebarSearchInputProps,
  SidebarSelectDetail,
  SidebarTone
};

export {
  SidebarHeader,
  SidebarSearch,
  SidebarSearchInput,
  SidebarContent,
  SidebarGroup,
  SidebarItem,
  SidebarPromo,
  SidebarFooter,
  SidebarRailStart,
  SidebarRailEnd,
};

export const Sidebar = Object.assign(SidebarRoot, {
  Header: SidebarHeader,
  Search: SidebarSearch,
  SearchInput: SidebarSearchInput,
  Content: SidebarContent,
  Group: SidebarGroup,
  Item: SidebarItem,
  Promo: SidebarPromo,
  Footer: SidebarFooter,
  RailStart: SidebarRailStart,
  RailEnd: SidebarRailEnd,
});

export default Sidebar;
