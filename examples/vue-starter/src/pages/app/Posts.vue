<script setup lang="ts">
import { ref } from "vue";
import { listPosts } from "../../api/posts";
import { format } from "../../api/orders";
import { useRequest } from "../../lib/use-request";

const { data: posts, error } = useRequest(() => listPosts());
// A message passed by the page we came from, such as "The post was deleted."
const message = ref<string | undefined>((history.state as { message?: string } | null)?.message);
</script>

<template>
  <header class="page-head with-actions">
    <div>
      <h1>Posts</h1>
      <p class="muted">Published posts appear on the blog; drafts stay here.</p>
    </div>
    <ui-button href="/app/posts/new"><ui-icon slot="prefix" name="plus" decorative></ui-icon> New post</ui-button>
  </header>
  <ui-alert v-if="message" tone="success" :title="message" dismissible @close="message = undefined"></ui-alert>
  <ui-card>
    <p v-if="error" role="alert">The posts did not load: {{ error.message }}</p>
    <ui-skeleton v-else-if="!posts" count="4" aria-label="Loading posts"></ui-skeleton>
    <ui-empty-state
      v-else-if="posts.length === 0"
      title="No posts yet"
      description="Write the first one; it stays a draft until you publish it."
    ></ui-empty-state>
    <div v-else class="table-scroll" role="region" aria-label="Posts" tabindex="0">
      <table class="lines">
        <thead>
          <tr>
            <th scope="col">Title</th>
            <th scope="col">Status</th>
            <th scope="col">Updated</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="post in posts" :key="post.id">
            <th scope="row"><RouterLink :to="`/app/posts/${post.id}`">{{ post.title }}</RouterLink></th>
            <td><ui-badge :tone="post.status === 'published' ? 'success' : 'neutral'">{{ post.status }}</ui-badge></td>
            <td>{{ format.date(post.updatedAt) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </ui-card>
</template>
