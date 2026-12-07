<script setup lang="ts">
import { useRouter } from "vue-router";
import PublicPage from "./PublicPage.vue";

const router = useRouter();

function search(event: SubmitEvent) {
  const q = String(new FormData(event.target as HTMLFormElement).get("q") ?? "").trim();
  router.push(q ? { path: "/blog", query: { q } } : "/blog");
}
</script>

<!-- The 404 page, also shown for a blog address with no post. -->
<template>
  <PublicPage>
    <section class="section wrap narrow not-found">
      <p class="eyebrow">404</p>
      <h1 class="page-title">This page is not here</h1>
      <p class="lede">The address may be mistyped, or the page has moved. Search the blog or go somewhere else.</p>
      <form role="search" class="toolbar" @submit.prevent="search">
        <ui-input type="search" name="q" label="Search the blog" placeholder="A word from the post"></ui-input>
        <ui-button type="submit" variant="secondary">Search</ui-button>
      </form>
      <ul class="link-list">
        <li><RouterLink to="/">Home</RouterLink></li>
        <li><RouterLink to="/blog">Blog</RouterLink></li>
        <li><RouterLink to="/#pricing">Pricing</RouterLink></li>
        <li><RouterLink to="/sign-in">Sign in</RouterLink></li>
      </ul>
    </section>
  </PublicPage>
</template>
