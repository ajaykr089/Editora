<script lang="ts">
  import { goto } from "$app/navigation";
  import PublicPage from "./PublicPage.svelte";

  function search(event: SubmitEvent) {
    event.preventDefault();
    const q = String(new FormData(event.currentTarget as HTMLFormElement).get("q") ?? "").trim();
    goto(q ? `/blog?q=${encodeURIComponent(q)}` : "/blog");
  }
</script>

<!-- The 404 page, also shown for a blog address with no post. -->
<PublicPage>
  <section class="section wrap narrow not-found">
    <p class="eyebrow">404</p>
    <h1 class="page-title">This page is not here</h1>
    <p class="lede">The address may be mistyped, or the page has moved. Search the blog or go somewhere else.</p>
    <form role="search" class="toolbar" onsubmit={search}>
      <ui-input type="search" name="q" label="Search the blog" placeholder="A word from the post"></ui-input>
      <ui-button type="submit" variant="secondary">Search</ui-button>
    </form>
    <ul class="link-list">
      <li><a href="/">Home</a></li>
      <li><a href="/blog">Blog</a></li>
      <li><a href="/#pricing">Pricing</a></li>
      <li><a href="/sign-in">Sign in</a></li>
    </ul>
  </section>
</PublicPage>
