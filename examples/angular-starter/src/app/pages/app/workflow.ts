import { Component, CUSTOM_ELEMENTS_SCHEMA, effect, inject, resource, signal } from "@angular/core";
import { Router } from "@angular/router";
import "@editora/workflow"; // defines <editora-workflow>
import type { WorkflowActionDetail, WorkflowGraph, WorkflowRun } from "@editora/workflow";
import { listPosts } from "../../api/posts";
import { defaultWorkflow, getWorkflow, publishingStepTypes, runWorkflow, saveWorkflow } from "../../api/workflow";
import { injectIsDark } from "../../lib/theme-state";

/**
 * The publishing workflow: the checks a post goes through before it is published. Edit the steps on the
 * canvas, then test the workflow on one of the posts to see which path it takes and why.
 */
@Component({
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `
    <header class="page-head">
      <h1>Publishing workflow</h1>
      <p class="muted">
        The checks a post goes through before it is published. Drag steps in from the left, and test the workflow on a post.
      </p>
    </header>
    <div class="workflow-toolbar">
      <ui-select label="Test on" [value]="postId()" (change)="postId.set(valueOf($event))">
        @for (post of posts.value() ?? []; track post.id) {
          <option [value]="post.id">{{ post.title }}</option>
        }
      </ui-select>
      @if (run()) {
        <ui-button variant="secondary" (click)="run.set(null)">
          <ui-icon slot="prefix" name="pencil" decorative></ui-icon> Edit workflow
        </ui-button>
      }
      <ui-button [attr.disabled]="!graph() || !postId() || running() ? '' : null" (click)="testRun()">
        <ui-icon slot="prefix" name="play" decorative></ui-icon> {{ running() ? "Running…" : run() ? "Run again" : "Test run" }}
      </ui-button>
    </div>

    @if (run(); as run) {
      <ui-alert
        [attr.tone]="run.status?.tone === 'success' ? 'success' : 'warning'"
        [attr.title]="run.label + ': ' + run.status?.label"
        [attr.description]="run.meta + '. A test run checks the post and changes nothing.'"
      ></ui-alert>
    }

    @if (saved.error(); as error) {
      <p role="alert">The workflow did not load: {{ error.message }}</p>
    } @else if (!graph()) {
      <ui-skeleton count="6" aria-label="Loading the workflow"></ui-skeleton>
    } @else {
      <div class="workflow-frame">
        <!-- Data goes in as properties; theme and mode are attributes. -->
        <editora-workflow
          [value]="graph()"
          [stepTypes]="stepTypes"
          [run]="run()"
          [header]="false"
          [selected]="'a11y'"
          [attr.theme]="dark() ? 'dark' : 'light'"
          [attr.mode]="run() ? 'run' : 'edit'"
          (change)="onChange($event)"
          (action)="onAction($event)"
        ></editora-workflow>
      </div>
    }

    <footer class="workflow-foot muted">
      <span aria-live="polite">{{ status() }}</span>
      <ui-badge tone="neutral">{{ graph()?.nodes?.length ?? 0 }} steps</ui-badge>
      <ui-button variant="ghost" size="sm" (click)="startFromSample()">Start from the sample</ui-button>
    </footer>
  `,
})
export default class Workflow {
  readonly saved = resource({ loader: () => getWorkflow() });
  readonly posts = resource({ loader: () => listPosts() });
  readonly graph = signal<WorkflowGraph | undefined>(undefined);
  readonly run = signal<WorkflowRun | null>(null);
  readonly postId = signal("");
  readonly running = signal(false);
  readonly status = signal("");
  readonly dark = injectIsDark();
  readonly stepTypes = publishingStepTypes;
  readonly #router = inject(Router);
  #runs = 0;
  #timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    effect(() => {
      const value = this.saved.value();
      if (value && !this.graph()) this.graph.set(value);
    });
    effect(() => {
      const list = this.posts.value();
      if (list?.length && !this.postId()) this.postId.set(list[0].id);
    });
  }

  valueOf(event: Event): string {
    return (event.target as HTMLSelectElement).value;
  }

  // Save a moment after the last edit, like a document would.
  onChange(event: Event) {
    const next = (event as CustomEvent<{ graph: WorkflowGraph }>).detail.graph;
    this.graph.set(next);
    this.status.set("Saving…");
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => saveWorkflow(next).then(() => this.status.set("Saved")), 500);
  }

  async testRun() {
    const graph = this.graph();
    const post = this.posts.value()?.find((p) => p.id === this.postId());
    if (!graph || !post) return;
    this.running.set(true);
    try {
      this.run.set(await runWorkflow(graph, post, ++this.#runs));
    } finally {
      this.running.set(false);
    }
  }

  onAction(event: Event) {
    const { action } = (event as CustomEvent<WorkflowActionDetail>).detail;
    if (action === "edit") this.run.set(null);
    else if (action === "rerun" || action === "test-run" || action === "run-from") void this.testRun();
    else if (action === "output-action") void this.#router.navigate(["/app/posts", this.postId()]);
  }

  startFromSample() {
    const fresh = defaultWorkflow();
    this.run.set(null);
    this.graph.set(fresh);
    void saveWorkflow(fresh).then(() => this.status.set("Saved"));
  }
}
