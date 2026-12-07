<script setup lang="ts">
import { computed, watchEffect } from "vue";
import PublicPage from "../components/PublicPage.vue";
import NotFoundContent from "../components/NotFoundContent.vue";
import { getPublishedPost } from "../api/posts";
import { format } from "../api/orders";
import { forDisplay } from "../lib/sanitize";
import { setTitle, useRequest } from "../lib/use-request";

const props = defineProps<{ slug: string }>();
const { data: post, error } = useRequest(() => getPublishedPost(props.slug), [() => props.slug]);
// forDisplay cleans the stored HTML again before it goes into the page.
const body = computed(() => (post.value ? forDisplay(post.value.body) : ""));
watchEffect(() => {
  if (post.value) setTitle(post.value.title);
  else if (error.value) setTitle("Post not found");
});
</script>

<template>
  <NotFoundContent v-if="error" />
  <PublicPage v-else>
    <article class="section wrap narrow">
      <p>
        <RouterLink to="/blog" class="back-link"><ui-icon name="arrow-left" size="16" decorative></ui-icon> All posts</RouterLink>
      </p>
      <template v-if="post">
        <h1 class="page-title">{{ post.title }}</h1>
        <p class="muted small">
          <time :datetime="post.publishedAt!">{{ format.date(post.publishedAt!) }}</time> · {{ post.author }}
        </p>
        <div class="prose" v-html="body"></div>
      </template>
      <div v-else aria-busy="true" aria-label="Loading the post" class="stack">
        <ui-skeleton count="4"></ui-skeleton>
      </div>
    </article>
  </PublicPage>
</template>
