// Write or edit a blog post with the Editora rich text editor, <editora-editor>.
import { Component, CUSTOM_ELEMENTS_SCHEMA, computed, effect, inject, input, signal, untracked } from "@angular/core";
import { Router } from "@angular/router";
import "@editora/core/webcomponent";
import { deletePost, getPost, savePost, type PostStatus } from "../../api/posts";
import { ApiError, type FieldErrors } from "../../api/store";
import { Auth } from "../../lib/auth";
import { confirmDanger } from "../../lib/confirm";
import { injectFocusFirstError } from "../../lib/focus-error";
import { injectIsDark } from "../../lib/theme-state";

type Values = { title: string; body: string; status: PostStatus };

@Component({
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `
    @if (loadError()) {
      <ui-alert tone="danger" title="This post did not load" [attr.description]="loadError()"></ui-alert>
    } @else if (values(); as values) {
      <header class="page-head with-actions">
        <div>
          <h1>{{ id() ? "Edit post" : "New post" }}</h1>
          <p class="muted">{{ published() ? "Published on the blog." : "A draft: only people who can sign in see it." }}</p>
        </div>
        @if (published()) {
          <ui-button variant="secondary" [attr.href]="'/blog/' + saved()!.slug">
            <ui-icon slot="prefix" name="external-link" decorative></ui-icon> View on the blog
          </ui-button>
        }
      </header>

      @if (message(); as message) {
        <ui-alert [attr.tone]="message.tone" [attr.title]="message.text" dismissible (close)="message$.set(undefined)"></ui-alert>
      }

      <ui-card>
        <form class="stack" novalidate (submit)="submit($event)">
          <ui-input name="title" label="Title" required maxlength="140" [value]="values.title"
            [attr.data-error]="errors().title || null" [attr.validation]="errors().title ? 'error' : null"
            (input)="change({ title: valueOf($event) })"></ui-input>

          <div class="editor-field" [class.has-error]="errors().body">
            <span id="post-label" class="field-label">Post <span class="required" aria-hidden="true">*</span></span>
            <!-- The editor starts from data-initial-content once; after that it owns its content and reports each change. -->
            @for (key of [editorKey()]; track key) {
              <editora-editor
                [attr.theme]="dark() ? 'dark' : 'light'"
                [attr.toolbar-items]="toolbar"
                toolbar-sticky="true"
                placeholder="Write your post…"
                aria-labelledby="post-label"
                [attr.aria-describedby]="errors().body ? 'post-error' : null"
                [attr.aria-invalid]="errors().body ? 'true' : null"
                [attr.data-initial-content]="initialBody"
                (content-change)="change({ body: htmlOf($event) })"
              ></editora-editor>
            }
            @if (errors().body) {
              <p id="post-error" class="field-error">{{ errors().body }}</p>
            }
          </div>

          <ui-select name="status" label="Status" [value]="values.status" description="Published posts appear on the blog."
            (change)="change({ status: statusOf($event) })">
            <option value="draft">Draft</option>
            <option value="published">Published</option>
          </ui-select>

          <div class="form-actions">
            <ui-button type="submit" [attr.loading]="saving() ? '' : null">{{ id() ? "Save changes" : "Save post" }}</ui-button>
            <ui-button variant="ghost" href="/app/posts">Cancel</ui-button>
          </div>
        </form>
      </ui-card>

      @if (id()) {
        <ui-card>
          <div class="danger-zone">
            <div>
              <h2>Delete this post</h2>
              <p class="muted">It is removed from the blog and cannot be brought back.</p>
            </div>
            <ui-button variant="danger" (click)="remove()"><ui-icon slot="prefix" name="trash" decorative></ui-icon> Delete post</ui-button>
          </div>
        </ui-card>
      }
    } @else {
      <ui-skeleton count="8" aria-label="Loading the post"></ui-skeleton>
    }
  `,
})
export default class PostEditor {
  readonly id = input<string>();
  readonly dark = injectIsDark();
  // The bare editor loads text formatting, headings, quotes, lists, links, tables and undo, which is what
  // lib/sanitize.ts keeps: name another toolbar item here and add its tags there.
  readonly toolbar = "undo redo | heading | bold italic underline strikethrough | bullist numlist blockquote | link table | clearFormatting";

  readonly values = signal<Values | null>(null);
  readonly saved = signal<{ slug: string; status: PostStatus } | null>(null);
  readonly loadError = signal("");
  readonly errors = signal<FieldErrors>({});
  readonly message$ = signal<{ tone: "success" | "danger"; text: string } | undefined>(undefined);
  readonly message = this.message$.asReadonly();
  readonly saving = signal(false);
  readonly published = computed(() => this.saved()?.status === "published");
  /** A new editor for each post opened; saving a new post and moving to its address keeps the same one. */
  readonly editorKey = signal("");
  initialBody = "";

  readonly #auth = inject(Auth);
  readonly #router = inject(Router);
  readonly #focusFirstError = injectFocusFirstError();

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => void this.#load(id));
    });
  }

  async #load(id: string | undefined): Promise<void> {
    this.loadError.set("");
    if (!id) {
      this.#open({ title: "", body: "", status: "draft" }, null, "new");
      return;
    }
    if (this.values() && this.saved() && this.editorKey() === "new") return; // just saved a new post and moved to its address
    try {
      const post = await getPost(id);
      this.#open({ title: post.title, body: post.body, status: post.status }, { slug: post.slug, status: post.status }, id);
    } catch (problem) {
      this.loadError.set((problem as Error).message);
    }
  }

  #open(values: Values, saved: { slug: string; status: PostStatus } | null, key: string): void {
    this.initialBody = values.body;
    this.values.set(values);
    this.saved.set(saved);
    this.editorKey.set(key);
  }

  change(patch: Partial<Values>): void {
    this.values.update((current) => (current ? { ...current, ...patch } : current));
  }
  valueOf(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }
  statusOf(event: Event): PostStatus {
    return (event.target as HTMLSelectElement).value as PostStatus;
  }
  htmlOf(event: Event): string {
    return (event as CustomEvent<{ html: string }>).detail.html;
  }

  async submit(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    const values = this.values();
    if (!values) return;
    this.saving.set(true);
    this.errors.set({});
    this.message$.set(undefined);
    try {
      const post = await savePost(this.id() ?? null, values, this.#auth.user()?.name ?? "");
      this.saved.set({ slug: post.slug, status: post.status });
      this.message$.set({ tone: "success", text: post.status === "published" ? "Saved and published on the blog." : "Saved as a draft." });
      if (!this.id()) await this.#router.navigate(["/app/posts", post.id], { replaceUrl: true });
    } catch (problem) {
      if (problem instanceof ApiError) {
        this.errors.set(problem.fields);
        this.message$.set({ tone: "danger", text: problem.message });
        this.#focusFirstError(event.target as HTMLFormElement);
      } else this.message$.set({ tone: "danger", text: "The post was not saved. Try again." });
    } finally {
      this.saving.set(false);
    }
  }

  async remove(): Promise<void> {
    const id = this.id();
    const values = this.values();
    if (!id || !values) return;
    const sure = await confirmDanger(`Delete “${values.title}”?`, "The post is removed from the blog and cannot be brought back.", "Delete post");
    if (!sure) return;
    await deletePost(id);
    await this.#router.navigate(["/app/posts"], { state: { message: "The post was deleted." } });
  }
}
