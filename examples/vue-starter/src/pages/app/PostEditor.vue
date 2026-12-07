<script setup lang="ts">
// Write or edit a blog post with the Editora rich text editor, <editora-editor>.
import { computed, reactive, ref, watch } from "vue";
import { useRouter } from "vue-router";
import "@editora/core/webcomponent";
import "@editora/core/webcomponent.css";
import { deletePost, getPost, savePost, type PostStatus } from "../../api/posts";
import { ApiError, type FieldErrors } from "../../api/store";
import { auth } from "../../lib/auth";
import { confirmDanger } from "../../lib/confirm";
import { clearErrors, focusFirstError } from "../../lib/form-errors";
import { useIsDark } from "../../lib/theme-state";
import { setTitle } from "../../lib/use-request";

const props = defineProps<{ id?: string }>();
const router = useRouter();
const dark = useIsDark();

// The bare editor loads text formatting, headings, quotes, lists, links, tables and undo, which is what
// src/lib/sanitize.ts keeps: name another toolbar item here and add its tags there.
const TOOLBAR = "undo redo | heading | bold italic underline strikethrough | bullist numlist blockquote | link table | clearFormatting";

type Values = { title: string; body: string; status: PostStatus };
const values = ref<Values | null>(null);
const saved = ref<{ slug: string; status: PostStatus } | null>(null);
const loadError = ref("");
const errors = reactive<FieldErrors>({});
const message = ref<{ tone: "success" | "danger"; text: string }>();
const saving = ref(false);

watch(
  () => props.id,
  async (id) => {
    setTitle(id ? "Edit post" : "New post");
    loadError.value = "";
    if (!id) {
      values.value = { title: "", body: "", status: "draft" };
      saved.value = null;
      return;
    }
    if (values.value && saved.value) return; // just saved a new post and moved to its address
    try {
      const post = await getPost(id);
      values.value = { title: post.title, body: post.body, status: post.status };
      saved.value = { slug: post.slug, status: post.status };
    } catch (problem) {
      loadError.value = (problem as Error).message;
    }
  },
  { immediate: true },
);

const valueOf = (event: Event) => (event.target as HTMLInputElement).value;

async function submit(event: Event) {
  if (!values.value) return;
  const form = event.target as HTMLFormElement;
  saving.value = true;
  clearErrors(errors);
  message.value = undefined;
  try {
    const post = await savePost(props.id ?? null, values.value, auth.user?.name ?? "");
    saved.value = { slug: post.slug, status: post.status };
    message.value = { tone: "success", text: post.status === "published" ? "Saved and published on the blog." : "Saved as a draft." };
    if (!props.id) await router.replace(`/app/posts/${post.id}`);
  } catch (problem) {
    if (problem instanceof ApiError) {
      Object.assign(errors, problem.fields);
      message.value = { tone: "danger", text: problem.message };
      void focusFirstError(form);
    } else message.value = { tone: "danger", text: "The post was not saved. Try again." };
  } finally {
    saving.value = false;
  }
}

async function remove() {
  if (!props.id || !values.value) return;
  const sure = await confirmDanger(
    `Delete “${values.value.title}”?`,
    "The post is removed from the blog and cannot be brought back.",
    "Delete post",
  );
  if (!sure) return;
  await deletePost(props.id);
  await router.push({ path: "/app/posts", state: { message: "The post was deleted." } });
}

const published = computed(() => saved.value?.status === "published");
</script>

<template>
  <ui-alert v-if="loadError" tone="danger" title="This post did not load" :description="loadError"></ui-alert>
  <ui-skeleton v-else-if="!values" count="8" aria-label="Loading the post"></ui-skeleton>
  <template v-else>
    <header class="page-head with-actions">
      <div>
        <h1>{{ id ? "Edit post" : "New post" }}</h1>
        <p class="muted">{{ published ? "Published on the blog." : "A draft: only people who can sign in see it." }}</p>
      </div>
      <ui-button v-if="published" variant="secondary" :href="`/blog/${saved!.slug}`">
        <ui-icon slot="prefix" name="external-link" decorative></ui-icon> View on the blog
      </ui-button>
    </header>

    <ui-alert v-if="message" :tone="message.tone" :title="message.text" dismissible @close="message = undefined"></ui-alert>

    <ui-card>
      <form class="stack" novalidate @submit.prevent="submit">
        <ui-input
          name="title"
          label="Title"
          required
          maxlength="140"
          :value="values.title"
          :data-error="errors.title || undefined"
          :validation="errors.title ? 'error' : undefined"
          @input="values.title = valueOf($event)"
        ></ui-input>

        <div :class="['editor-field', { 'has-error': errors.body }]">
          <span id="post-label" class="field-label">Post <span class="required" aria-hidden="true">*</span></span>
          <!-- The editor starts from data-initial-content once; after that it owns its content and reports each change. -->
          <editora-editor
            :key="id ?? 'new'"
            :theme="dark ? 'dark' : 'light'"
            :toolbar-items="TOOLBAR"
            toolbar-sticky="true"
            placeholder="Write your post…"
            aria-labelledby="post-label"
            :aria-describedby="errors.body ? 'post-error' : undefined"
            :aria-invalid="errors.body ? 'true' : undefined"
            :data-initial-content="values.body"
            @content-change="values.body = ($event as CustomEvent<{ html: string }>).detail.html"
          ></editora-editor>
          <p v-if="errors.body" id="post-error" class="field-error">{{ errors.body }}</p>
        </div>

        <ui-select
          name="status"
          label="Status"
          :value="values.status"
          description="Published posts appear on the blog."
          @change="values.status = valueOf($event) as PostStatus"
        >
          <option value="draft">Draft</option>
          <option value="published">Published</option>
        </ui-select>

        <div class="form-actions">
          <ui-button type="submit" :loading="saving || undefined">{{ id ? "Save changes" : "Save post" }}</ui-button>
          <ui-button variant="ghost" href="/app/posts">Cancel</ui-button>
        </div>
      </form>
    </ui-card>

    <ui-card v-if="id">
      <div class="danger-zone">
        <div>
          <h2>Delete this post</h2>
          <p class="muted">It is removed from the blog and cannot be brought back.</p>
        </div>
        <ui-button variant="danger" @click="remove"><ui-icon slot="prefix" name="trash" decorative></ui-icon> Delete post</ui-button>
      </div>
    </ui-card>
  </template>
</template>
