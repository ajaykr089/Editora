<script lang="ts">
  // Write or edit a blog post with the Editora rich text editor, <editora-editor>.
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import "@editora/core/webcomponent";
  import "@editora/core/webcomponent.css";
  import { deletePost, savePost, type Post, type PostStatus } from "#lib/api/posts.ts";
  import { ApiError, type FieldErrors } from "#lib/api/store.ts";
  import { auth } from "#lib/auth.svelte.ts";
  import { confirmDanger } from "#lib/confirm.ts";
  import { focusFirstError } from "#lib/form-errors.ts";
  import { darkTheme } from "#lib/theme-state.svelte.ts";

  /** The post to edit; none for a new one. */
  let { post }: { post?: Post } = $props();
  const dark = darkTheme();

  // The bare editor loads text formatting, headings, quotes, lists, links, tables and undo, which is what
  // src/lib/sanitize.ts keeps: name another toolbar item here and add its tags there.
  const TOOLBAR = "undo redo | heading | bold italic underline strikethrough | bullist numlist blockquote | link table | clearFormatting";

  // The page gives a new `post` for each address; the form starts from it and then keeps its own values.
  // svelte-ignore state_referenced_locally
  const start = post;
  const id = start?.id;
  let values = $state({ title: start?.title ?? "", body: start?.body ?? "", status: start?.status ?? ("draft" as PostStatus) });
  let saved = $state(start ? { slug: start.slug, status: start.status } : null);
  let errors = $state<FieldErrors>({});
  // A new post that was just saved arrives here at its own address, with the message from the save.
  let message = $state<{ tone: "success" | "danger"; text: string } | undefined>(
    page.state.message ? { tone: "success", text: page.state.message } : undefined,
  );
  let saving = $state(false);

  const valueOf = (event: Event) => (event.target as HTMLInputElement).value;

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement;
    saving = true;
    errors = {};
    message = undefined;
    try {
      const result = await savePost(id ?? null, values, auth.user?.name ?? "");
      const text = result.status === "published" ? "Saved and published on the blog." : "Saved as a draft.";
      if (!id) {
        await goto(`/app/posts/${result.id}`, { replace: true, state: { message: text } });
        return;
      }
      saved = { slug: result.slug, status: result.status };
      message = { tone: "success", text };
    } catch (problem) {
      if (problem instanceof ApiError) {
        errors = problem.fields;
        message = { tone: "danger", text: problem.message };
        void focusFirstError(form);
      } else message = { tone: "danger", text: "The post was not saved. Try again." };
    } finally {
      saving = false;
    }
  }

  async function remove() {
    if (!id) return;
    const sure = await confirmDanger(`Delete “${values.title}”?`, "The post is removed from the blog and cannot be brought back.", "Delete post");
    if (!sure) return;
    await deletePost(id);
    await goto("/app/posts", { state: { message: "The post was deleted." } });
  }

  const published = $derived(saved?.status === "published");
</script>

<svelte:head><title>{id ? "Edit post" : "New post"} · Acme</title></svelte:head>

<header class="page-head with-actions">
  <div>
    <h1>{id ? "Edit post" : "New post"}</h1>
    <p class="muted">{published ? "Published on the blog." : "A draft: only people who can sign in see it."}</p>
  </div>
  {#if published && saved}
    <ui-button variant="secondary" href={`/blog/${saved.slug}`}>
      <ui-icon slot="prefix" name="external-link" decorative></ui-icon> View on the blog
    </ui-button>
  {/if}
</header>

{#if message}
  <ui-alert tone={message.tone} title={message.text} dismissible onclose={() => (message = undefined)}></ui-alert>
{/if}

<ui-card>
  <form class="stack" novalidate onsubmit={submit}>
    <ui-input
      name="title"
      label="Title"
      required
      maxlength="140"
      value={values.title}
      data-error={errors.title || undefined}
      validation={errors.title ? "error" : undefined}
      oninput={(event: Event) => (values.title = valueOf(event))}
    ></ui-input>

    <div class={["editor-field", { "has-error": errors.body }]}>
      <span id="post-label" class="field-label">Post <span class="required" aria-hidden="true">*</span></span>
      <!-- The editor starts from data-initial-content once; after that it owns its content and reports each change. -->
      <editora-editor
        theme={dark.current ? "dark" : "light"}
        toolbar-items={TOOLBAR}
        toolbar-sticky="true"
        placeholder="Write your post…"
        aria-labelledby="post-label"
        aria-describedby={errors.body ? "post-error" : undefined}
        aria-invalid={errors.body ? "true" : undefined}
        data-initial-content={start?.body ?? ""}
        oncontent-change={(event: CustomEvent<{ html: string }>) => (values.body = event.detail.html)}
      ></editora-editor>
      {#if errors.body}<p id="post-error" class="field-error">{errors.body}</p>{/if}
    </div>

    <ui-select
      name="status"
      label="Status"
      value={values.status}
      description="Published posts appear on the blog."
      onchange={(event: Event) => (values.status = valueOf(event) as PostStatus)}
    >
      <option value="draft">Draft</option>
      <option value="published">Published</option>
    </ui-select>

    <div class="form-actions">
      <ui-button type="submit" loading={saving || undefined}>{id ? "Save changes" : "Save post"}</ui-button>
      <ui-button variant="ghost" href="/app/posts">Cancel</ui-button>
    </div>
  </form>
</ui-card>

{#if id}
  <ui-card>
    <div class="danger-zone">
      <div>
        <h2>Delete this post</h2>
        <p class="muted">It is removed from the blog and cannot be brought back.</p>
      </div>
      <!-- ui-button renders a real <button>, so it is focusable and works with Enter and Space. -->
      <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
      <ui-button variant="danger" onclick={remove}><ui-icon slot="prefix" name="trash" decorative></ui-icon> Delete post</ui-button>
    </div>
  </ui-card>
{/if}
