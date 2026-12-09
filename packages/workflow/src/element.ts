import { WorkflowBuilder } from './builder';
import type {
  WorkflowIssue,
  WorkflowBuilderOptions,
  WorkflowGraph,
  WorkflowHeader,
  WorkflowLabels,
  WorkflowMode,
  WorkflowRun,
  WorkflowStepType,
  WorkflowTheme,
  WorkflowValue,
} from './types';

// Importing this module on a server must not fail: there is no HTMLElement there.
const Base = (typeof HTMLElement === 'undefined' ? class {} : HTMLElement) as typeof HTMLElement;

const ATTRIBUTE_OPTION: Record<string, keyof WorkflowBuilderOptions> = {
  theme: 'theme',
  mode: 'mode',
  readonly: 'readOnly',
  'no-palette': 'palette',
  'no-inspector': 'inspector',
  'no-minimap': 'minimap',
  'no-validation': 'validation',
  'error-handling': 'errorHandling',
  expressions: 'expressions',
};

const PROPS = ['value', 'stepTypes', 'run', 'header', 'labels', 'nodeSize', 'selected', 'issues', 'values', 'errorHandling', 'expressions'] as const;

/**
 * `<editora-workflow>`: the builder as an element. Set `value`, `stepTypes`, `run`, `header`, `labels`, `selected`,
 * `issues` and `values` as properties (`errorHandling` and `expressions` too: they reflect to their attributes); `theme`, `mode`, `readonly`, `no-palette`, `no-inspector`, `no-minimap`, `no-validation`, `error-handling` and `expressions` as
 * attributes. It sends `change`, `select`, `action` and `issues` events, each with the builder's detail.
 */
export class EditoraWorkflowElement extends Base {
  static get observedAttributes(): string[] {
    return Object.keys(ATTRIBUTE_OPTION);
  }

  private _builder: WorkflowBuilder | null = null;
  private _options: WorkflowBuilderOptions = {};

  connectedCallback(): void {
    // A property set before the element was defined shadows the accessor: move it into the options.
    for (const key of PROPS) {
      if (Object.prototype.hasOwnProperty.call(this, key)) {
        const value = (this as unknown as Record<string, unknown>)[key];
        delete (this as unknown as Record<string, unknown>)[key];
        (this as unknown as Record<string, unknown>)[key] = value;
      }
    }
    if (this._builder) return;
    this._builder = new WorkflowBuilder(this, { ...this._options, ...this.attributeOptions() });
    this._builder.on('change', (detail) => this.dispatchEvent(new CustomEvent('change', { detail })));
    this._builder.on('select', (detail) => this.dispatchEvent(new CustomEvent('select', { detail })));
    this._builder.on('issues', (detail) => this.dispatchEvent(new CustomEvent('issues', { detail })));
    // The first check ran while the builder was made, before anyone could listen.
    this.dispatchEvent(new CustomEvent('issues', { detail: { issues: this._builder.getIssues() } }));
    this._builder.on('action', (detail) => {
      // "Edit workflow" switches the builder to edit mode itself: keep the attribute in step.
      if (detail.action === 'edit' && this.getAttribute('mode') === 'run') this.setAttribute('mode', 'edit');
      this.dispatchEvent(new CustomEvent('action', { detail }));
    });
  }

  attributeChangedCallback(name: string, before: string | null, after: string | null): void {
    if (!this._builder || before === after) return;
    // Only the option this attribute sets: the others may have been set on the builder directly.
    const key = ATTRIBUTE_OPTION[name];
    if (key) this._builder.setOptions({ [key]: this.attributeOptions()[key] } as Partial<WorkflowBuilderOptions>);
  }

  private attributeOptions(): WorkflowBuilderOptions {
    const theme = this.getAttribute('theme');
    const mode = this.getAttribute('mode');
    return {
      theme: theme === 'dark' ? 'dark' : 'light',
      mode: mode === 'run' ? 'run' : 'edit',
      readOnly: this.hasAttribute('readonly'),
      palette: !this.hasAttribute('no-palette'),
      inspector: !this.hasAttribute('no-inspector'),
      minimap: !this.hasAttribute('no-minimap'),
      validation: !this.hasAttribute('no-validation'),
      errorHandling: this.hasAttribute('error-handling'),
      expressions: this.hasAttribute('expressions'),
    };
  }

  private set(key: keyof WorkflowBuilderOptions, value: unknown): void {
    (this._options as Record<string, unknown>)[key] = value;
    this._builder?.setOptions({ [key]: value } as Partial<WorkflowBuilderOptions>);
  }

  /** The builder behind the element, once it is connected. */
  get builder(): WorkflowBuilder | null {
    return this._builder;
  }

  get value(): WorkflowGraph {
    return this._builder ? this._builder.getValue() : this._options.value ?? { nodes: [], edges: [] };
  }
  set value(value: WorkflowGraph) {
    this._options.value = value;
    // Frameworks bind the value back after each change: giving it the graph it just reported must keep
    // undo history and the selection.
    if (this._builder && JSON.stringify(value) !== JSON.stringify(this._builder.getValue())) this._builder.setValue(value);
  }

  get stepTypes(): WorkflowStepType[] {
    return this._options.stepTypes ?? [];
  }
  set stepTypes(value: WorkflowStepType[]) {
    this.set('stepTypes', value);
  }

  get run(): WorkflowRun | null {
    return this._options.run ?? null;
  }
  set run(value: WorkflowRun | null) {
    this.set('run', value);
  }

  get header(): WorkflowHeader | false | undefined {
    return this._options.header;
  }
  set header(value: WorkflowHeader | false | undefined) {
    this.set('header', value);
  }

  get labels(): Partial<WorkflowLabels> | undefined {
    return this._options.labels;
  }
  set labels(value: Partial<WorkflowLabels> | undefined) {
    this.set('labels', value);
  }

  get nodeSize(): { width: number; height: number } | undefined {
    return this._options.nodeSize;
  }
  set nodeSize(value: { width: number; height: number } | undefined) {
    this.set('nodeSize', value);
  }

  /** Problems you found yourself (your server's checks), shown with the builder's own. */
  get issues(): WorkflowIssue[] | undefined {
    return this._options.issues;
  }
  set issues(value: WorkflowIssue[] | undefined) {
    this.set('issues', value);
  }

  /** Values your runner gives every step, for `{{ }}`: see the builder's `values` option. */
  get values(): WorkflowValue[] | undefined {
    return this._options.values;
  }
  set values(value: WorkflowValue[] | undefined) {
    this.set('values', value);
  }

  /** Give steps a "When this step fails" section. Reflects the `error-handling` attribute. */
  get errorHandling(): boolean {
    return this.hasAttribute('error-handling');
  }
  set errorHandling(on: boolean) {
    this.toggleAttribute('error-handling', !!on);
  }

  /** Offer `{{ values }}` in every text field. Reflects the `expressions` attribute. */
  get expressions(): boolean {
    return this.hasAttribute('expressions');
  }
  set expressions(on: boolean) {
    this.toggleAttribute('expressions', !!on);
  }

  /** The selected step: set it to open on a step, read it to see what the user picked. */
  get selected(): string | null {
    if (!this._builder) return this._options.selected ?? null;
    const selection = this._builder.getSelection();
    return selection?.kind === 'node' ? selection.id : null;
  }
  set selected(value: string | null) {
    this.set('selected', value);
  }

  get mode(): WorkflowMode {
    return this.getAttribute('mode') === 'run' ? 'run' : 'edit';
  }
  set mode(value: WorkflowMode) {
    this.setAttribute('mode', value);
  }

  get theme(): WorkflowTheme {
    return this.getAttribute('theme') === 'dark' ? 'dark' : 'light';
  }
  set theme(value: WorkflowTheme) {
    this.setAttribute('theme', value);
  }
}

/** Registers `<editora-workflow>` (or your own tag name) once. */
export function defineWorkflowElement(tagName = 'editora-workflow'): void {
  if (typeof customElements === 'undefined' || customElements.get(tagName)) return;
  customElements.define(tagName, tagName === 'editora-workflow' ? EditoraWorkflowElement : class extends EditoraWorkflowElement {});
}

declare global {
  interface HTMLElementTagNameMap {
    'editora-workflow': EditoraWorkflowElement;
  }
}
