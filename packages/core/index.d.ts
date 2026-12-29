export interface NodeSpec {
  [key: string]: unknown;
}

export interface Node {
  [key: string]: unknown;
}

export class Schema {
  constructor(nodes?: Record<string, NodeSpec>, marks?: Record<string, NodeSpec>);
}

export interface EditorSelection {
  start: number;
  end: number;
  isCollapsed: boolean;
}

export class EditorState {
  doc: unknown;
  selection: EditorSelection;
  schema?: Schema;
  static create(schema?: Schema): EditorState;
  apply(doc: unknown): EditorState;
}

export interface ToolbarItem {
  id?: string;
  label: string;
  /** The control's name when `label` is the text it shows rather than its name (a menu showing the current value). */
  ariaLabel?: string;
  command?: string;
  icon?: string;
  type?: "button" | "dropdown" | "input" | "inline-menu" | "separator" | "group";
  options?: Array<{ label: string; value: string }>;
  placeholder?: string;
  shortcut?: string;
  items?: ToolbarItem[];
}

export interface PluginContext {
  provider?: (props: { children: unknown }) => unknown;
  initialize?: () => void;
  destroy?: () => void;
  onEditorReady?: (editor: unknown) => void;
}

export type PluginMode = "local" | "api" | "hybrid";

export interface PluginConfig {
  mode?: PluginMode;
  apiUrl?: string;
  apiKey?: string;
  timeout?: number;
  fallbackToLocal?: boolean;
  retryAttempts?: number;
  offline?: {
    enabled?: boolean;
    cacheStrategy?: "memory" | "indexeddb" | "localstorage";
  };
  [key: string]: unknown;
}

export type PluginCommandResult =
  | EditorState
  | null
  | boolean
  | void
  | Promise<EditorState | null | boolean | void>;

export type PluginCommand = (...args: any[]) => PluginCommandResult;

export interface Plugin {
  name: string;
  nodes?: Record<string, NodeSpec>;
  marks?: Record<string, NodeSpec>;
  commands?: Record<string, PluginCommand>;
  toolbar?: ToolbarItem[];
  /**
   * Keyboard shortcuts, run by the editor while this plugin is loaded: `{ 'Mod-Shift-x': 'toggleStrikethrough' }`.
   * `Mod` is Cmd on a Mac and Ctrl elsewhere. See `KeymapBinding`.
   */
  keymap?: Record<string, KeymapBinding>;
  context?: PluginContext;
  config?: PluginConfig;
  /** Runs once each time an editor starts using the plugin. */
  init?: (...args: any[]) => void | Promise<void>;
  initialize?: (config?: PluginConfig) => void | Promise<void>;
  /**
   * Runs once for every `init`: when the editor is removed, before it is built again with other settings, or when it
   * stops using the plugin. Gets `{ editorElement }`, the editor that is going away. A plugin object can be shared by
   * several editors and used again afterwards, so undo only what was done for this editor.
   */
  destroy?: (...args: any[]) => void | Promise<void>;
  executeLocal?: (command: string, ...args: any[]) => unknown;
  executeAPI?: (command: string, ...args: any[]) => Promise<unknown>;
  executeHybrid?: (command: string, ...args: any[]) => Promise<unknown>;
}

export class PluginManager {
  plugins: Plugin[];
  register(plugin: Plugin, config?: PluginConfig): void;
  unregister(pluginName: string): void;
  getPlugin(name: string): Plugin | undefined;
  buildSchema(): Schema;
  getCommands(): Record<string, PluginCommand>;
  getToolbarItems(): ToolbarItem[];
}

export interface EditorOptions {
  element?: HTMLElement;
  toolbarElement?: HTMLElement;
  content?: string;
  plugins?: Plugin[];
  shortcuts?: boolean;
  enableToolbar?: boolean;
  [key: string]: unknown;
}

export class Editor {
  state: EditorState;
  pluginManager: PluginManager;
  constructor(pluginManagerOrOptions: PluginManager | EditorOptions);
  onChange(fn: (state: EditorState) => void): () => void;
  on(event: string, fn: (state: EditorState | string) => void): () => void;
  getElement(): HTMLElement | null;
  execCommand(name: string, value?: unknown): boolean;
  setContent(doc: Node | string): void;
  getContent(): Node | string;
  destroy(): void;
}

export interface KeyboardShortcut {
  key: string;
  ctrl?: boolean;
  alt?: boolean;
  shift?: boolean;
  meta?: boolean;
  command: string;
  params?: unknown;
  description?: string;
  preventDefault?: boolean;
  /** Runs instead of `command`; returning `false` means it did nothing, so the key is left to the browser. */
  run?: (event: KeyboardEvent) => boolean | void;
}

export interface KeyboardShortcutConfig {
  shortcuts?: KeyboardShortcut[];
  enabled?: boolean;
  customShortcuts?: Record<string, KeyboardShortcut>;
  /** The built-in list (Mod+B bold, ...). On by default; the editors turn it off and use plugin keymaps. */
  defaults?: boolean;
}

/**
 * A plugin keymap value: a command name, a command with its argument, or a function called with the key event and
 * the editor's context (`{ editorElement, contentElement }`) that returns `false` when it did nothing.
 */
export type KeymapBinding =
  | string
  | { command: string; params?: unknown }
  | ((event?: KeyboardEvent, ...args: any[]) => boolean | void | unknown);

export class KeyboardShortcutManager {
  constructor(config?: KeyboardShortcutConfig);
  registerShortcut(shortcut: KeyboardShortcut): void;
  unregisterShortcut(key: string): boolean;
  /**
   * Runs the shortcut for `event`. The key is blocked only when something ran: `canRun(command)` returning false,
   * or the handler or a keymap function returning `false`, leaves it to the browser. Handled events are left alone.
   */
  handleKeyDown(
    event: KeyboardEvent,
    commandHandler?: (command: string, params?: unknown) => boolean | void,
    canRun?: (command: string) => boolean,
  ): boolean;
  /** Parses a keymap key such as `Mod-Shift-Enter`, `Shift-Tab` or `F7`; null when it cannot. */
  parseKeymapKey(spec: string): Omit<KeyboardShortcut, 'command'> | null;
  /** Registers a plugin's keymap; its entries replace whatever was on the same keys. */
  registerKeymap(keymap: Record<string, KeymapBinding> | undefined, context?: unknown): void;
  /** Keeps Mod+B, Mod+I and Mod+U from the browser (which would format the text itself) until a keymap uses them. */
  blockNativeFormattingKeys(): void;
  /** Removes every shortcut. */
  clear(): void;
  enable(): void;
  disable(): void;
  isEnabled(): boolean;
  getAllShortcuts(): KeyboardShortcut[];
  getShortcutForCommand(command: string): KeyboardShortcut | undefined;
  getShortcutsHelp(): string;
}

export interface FloatingToolbarConfig {
  enabled?: boolean;
  items?: string;
  anchorToSelection?: boolean;
}

export class FloatingToolbar {
  constructor(config: FloatingToolbarConfig);
  create(parentElement: HTMLElement): HTMLElement;
  show(x: number, y: number): void;
  hide(): void;
  updatePosition(x: number, y: number): void;
  isVisible(): boolean;
  destroy(): void;
}

export interface StatusBarConfig {
  enabled?: boolean;
  position?: "top" | "bottom";
}

export interface StatusInfo {
  wordCount: number;
  charCount: number;
  lineCount: number;
  /** Shown after the cursor position, e.g. "Markdown". */
  language?: string;
  /** Extra "name: value" items shown after the counts. */
  custom?: Record<string, string>;
  cursorPosition?: { line: number; column: number };
  selectionInfo?: {
    startLine: number;
    startColumn: number;
    endLine: number;
    endColumn: number;
    selectedChars: number;
    selectedWords: number;
  };
}

export class StatusBar {
  constructor(config: StatusBarConfig);
  create(container: HTMLElement): void;
  update(info: Partial<StatusInfo>): void;
  destroy(): void;
}

export interface ToolbarConfig {
  items?: string;
  sticky?: boolean;
  position?: "top" | "bottom";
  floating?: boolean;
}

export interface ToolbarButton {
  id?: string;
  label: string;
  /** The control's name when `label` is the text it shows rather than its name (a menu showing the current value). */
  ariaLabel?: string;
  command?: string;
  icon?: string;
  placeholder?: string;
  type?: "button" | "dropdown" | "input" | "separator" | "inline-menu" | "group";
  options?: Array<{ label: string; value: string }>;
  active?: boolean;
  disabled?: boolean;
  items?: ToolbarButton[];
}

export class ToolbarRenderer {
  constructor(config: ToolbarConfig, plugins: Plugin[], pluginLoader?: unknown);
  setCommandHandler(handler: (command: string, value?: unknown) => void): void;
  render(container: HTMLElement): void;
  updateButtonState(
    command: string,
    state: { active?: boolean; disabled?: boolean },
  ): void;
  destroy(): void;
}

export interface EditorEngineConfig {
  toolbar?: ToolbarConfig;
  statusBar?: StatusBarConfig;
  shortcuts?: KeyboardShortcutConfig;
}

export type CommandHandler = (...args: unknown[]) => unknown;

export class CommandRegistry {
  register(command: string, handler: CommandHandler): void;
  unregister(command: string): boolean;
  execute(command: string, ...args: unknown[]): unknown;
  has(command: string): boolean;
  clear(): void;
}

export class EditorEngine {
  constructor(element: HTMLElement, config?: EditorEngineConfig);
  init(): void;
  destroy(): void;
  getContent(): string;
  setContent(content: string): void;
  focus(): void;
  blur(): void;
}

export class DocumentModel {
  [key: string]: unknown;
}

export interface Selection {
  start: number;
  end: number;
}

export interface ConfigSource {
  [key: string]: unknown;
}

export interface EditorConfigDefaults {
  [key: string]: unknown;
}

export class ConfigResolver {
  constructor(defaults?: EditorConfigDefaults);
  resolve(...sources: Array<ConfigSource | undefined>): EditorConfigDefaults;
}

export interface PluginLoadConfig {
  [key: string]: unknown;
}

export class PluginLoader {
  constructor(config?: PluginLoadConfig);
  load(pluginName: string): Promise<Plugin | null>;
}

export interface ReactAdapterOptions {
  [key: string]: unknown;
}

export interface ReactEditorAPI {
  [key: string]: unknown;
}

export class ReactAdapter {
  constructor(options?: ReactAdapterOptions);
  mount(element: HTMLElement): void;
  unmount(): void;
}

export function createReactAdapter(options?: ReactAdapterOptions): ReactAdapter;

export interface VanillaAdapterOptions {
  [key: string]: unknown;
}

export class VanillaAdapter {
  constructor(options?: VanillaAdapterOptions);
  mount(element: HTMLElement): void;
  destroy(): void;
}

export interface EditorAPI {
  getHTML(): string;
  setHTML(html: string): void;
  execCommand(command: string, value?: unknown): void;
  focus(): void;
  blur(): void;
  destroy(): void;
}

export class RichTextEditorElement extends HTMLElement {
  readonly api?: EditorAPI;
  getHTML(): string;
  setHTML(html: string): void;
  setReadonly(readonly: boolean): void;
  getContent(): string;
  setContent(html: string): void;
  execCommand(name: string, ...args: unknown[]): boolean;

  // A form control, like <textarea>: with a `name`, its HTML is submitted with the surrounding <form>.
  static readonly formAssociated: true;
  /** The HTML, or '' when the editor is empty. Setting it is setContent(). */
  value: string;
  name: string;
  required: boolean;
  readonly form: HTMLFormElement | null;
  readonly validity: ValidityState | undefined;
  readonly validationMessage: string;
  readonly willValidate: boolean;
  checkValidity(): boolean;
  reportValidity(): boolean;
}

export function initWebComponent(): void;

/**
 * Sets the nonce of the page's Content-Security-Policy for the <style> elements Editora adds, for a policy without
 * 'unsafe-inline' for styles. Styles added before it was set are added again with it. `<editora-editor nonce="...">`,
 * the React `nonce` prop and a `<meta property="csp-nonce" nonce="...">` tag set it too.
 */
export function setStyleNonce(nonce: string | null | undefined): void;
/** The nonce Editora's styles carry, if any. */
export function getStyleNonce(): string | undefined;
/**
 * Copies the styles Editora adds to the page's head into the shadow root `node` is in (if any), now and as more
 * are added. Editors do this themselves; returns the function that stops it.
 */
export function shareStylesWithRootOf(node: globalThis.Node | null | undefined): () => void;
export function createEditor(options: unknown): VanillaAdapter;
export function createPluginManager(): PluginManager;

export function getCursorPosition(
  contentElement: HTMLElement,
  range: Range,
): { line: number; column: number };

export function getTextOffset(
  rootElement: HTMLElement,
  node: globalThis.Node,
  offset: number,
): number;

/** The text of a document, with a line end between its paragraphs, list items and table cells. */
export function getContentText(contentElement: HTMLElement): string;
export function countLines(contentElement: HTMLElement): number;
export function calculateTextStats(text: string): { words: number; chars: number };
export function getSelectionInfo(
  range: Range,
  cursorPosition: { line: number; column: number },
  endPosition?: { line: number; column: number },
): {
  startLine: number;
  startColumn: number;
  endLine: number;
  endColumn: number;
  selectedChars: number;
  selectedWords: number;
};

export interface SanitizationConfig {
  allowedTags?: string[];
  allowedAttributes?: Record<string, string[]>;
  sanitize?: boolean;
}

export interface SecurityConfig {
  sanitizeOnPaste?: boolean;
  sanitizeOnInput?: boolean;
}

export function sanitizeHTML(
  html: string,
  contentConfig?: SanitizationConfig,
  securityConfig?: SecurityConfig,
): string;
export function sanitizePastedHTML(
  html: string,
  contentConfig?: SanitizationConfig,
  securityConfig?: SecurityConfig,
): string;
export function sanitizeInputHTML(
  html: string,
  contentConfig?: SanitizationConfig,
  securityConfig?: SecurityConfig,
  /**
   * Tags a specific, already-trusted mutation (e.g. the embed-iframe dialog) may keep
   * even though the default allowlist excludes them. Never applied to pasted content.
   */
  additionalAllowedTags?: string[],
): string;

/**
 * Removes editing-only elements plugins place inside the editable element (the table plugin's
 * resize handles, plus the `position: relative` anchor style they add to cells) from editor HTML.
 * Applied automatically to onChange / content-change / getContent / autosave output.
 */
export function stripEditorUiArtifacts(html: string): string;
/** `el.innerHTML` without editing-only artifacts. */
export function getCleanEditorHTML(el: Element | null | undefined): string;

/**
 * Joining two blocks, Chromium and WebKit write the styles the moved text inherits onto it
 * (`<span style="font-size: …">`), so it keeps the look of the block it came from. Call `rememberInlineStyles`
 * on `beforeinput` for an input type matching `JOIN_INPUT_TYPE`, with that type, and `removeJoinStyles` with its
 * result on `input`: the styles that edit wrote are removed when they change nothing or only keep the look of
 * the old block. Styles set on the text itself stay.
 */
export const JOIN_INPUT_TYPE: RegExp;
/** The `style` attribute of each element in the blocks an edit can change, from before it. */
export type InlineStyles = WeakMap<Element, string | null>;
export function rememberInlineStyles(root: HTMLElement, inputType?: string): InlineStyles;
/** Returns true when it changed the content. The selection stays on the same characters. */
export function removeJoinStyles(root: HTMLElement, before: InlineStyles | null): boolean;

/**
 * Firefox deletes text when it joins two blocks of different kinds (a paragraph with bold text into the heading above
 * it). Call this on `beforeinput`, after noting the content for the history: in Firefox, such a join is made without
 * losing anything, and a deletion made this way sends its own `input` event. Does nothing in other browsers.
 */
export function keepTextInFirefoxJoin(root: HTMLElement, event: InputEvent): void;
/** The same for a selection that `execCommand` is about to replace. Call it right before. */
export function joinSelectedBlocks(root: HTMLElement): void;
