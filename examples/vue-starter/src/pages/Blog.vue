<script setup lang="ts">
import { computed } from "vue";
import { useRoute } from "vue-router";
import PublicPage from "../components/PublicPage.vue";
import { excerpt, listPosts } from "../api/posts";
import { format } from "../api/orders";
import { useRequest } from "../lib/use-request";

const route = useRoute();
const query = computed(() => (typeof route.query.q === "string" ? route.query.q.trim() : ""));
const { data: all, error } = useRequest(() => listPosts("published"));
const posts = computed(() => {
  const q = query.value.toLowerCase();
  return all.value?.filter((post) => !q || `${post.title} ${excerpt(post, 2000)}`.toLowerCase().includes(q));
});
</script>

<template>
  <PublicPage>
    <section class="section wrap narrow">
      <p class="eyebrow">Blog</p>
      <h1 class="page-title">News and guides</h1>
      <p class="lede">Written in the admin area with the Editora editor.</p>
      <p v-if="query">Posts that mention “{{ query }}”. <RouterLink to="/blog">Show all posts</RouterLink></p>

      <ui-empty-state v-if="error" title="The posts did not load" :description="error.message"></ui-empty-state>
      <div v-else-if="!posts" aria-busy="true" aria-label="Loading posts" class="stack">
        <ui-skeleton count="3"></ui-skeleton>
      </div>
      <ul v-else-if="posts.length" class="post-list">
        <li v-for="post in posts" :key="post.id">
          <article class="post-teaser">
            <p class="muted small">
              <time :datetime="post.publishedAt!">{{ format.date(post.publishedAt!) }}</time> · {{ post.author }}
            </p>
            <h2><RouterLink :to="`/blog/${post.slug}`">{{ post.title }}</RouterLink></h2>
            <p>{{ excerpt(post) }}</p>
          </article>
        </li>
      </ul>
      <ui-empty-state
        v-else
        :title="query ? 'No posts match' : 'No posts yet'"
        :description="query ? 'Try other words, or show all posts.' : 'Published posts appear here.'"
      ></ui-empty-state>
    </section>
  </PublicPage>
</template>
