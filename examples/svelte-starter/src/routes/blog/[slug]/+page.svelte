<script lang="ts">
  import PublicPage from "#lib/components/PublicPage.svelte";
  import { format } from "#lib/api/orders.ts";
  import { forDisplay } from "#lib/sanitize.ts";

  let { data } = $props();
  // forDisplay cleans the stored HTML again before it goes into the page.
  const body = $derived(forDisplay(data.post.body));
</script>

<svelte:head><title>{data.post.title} · Acme</title></svelte:head>

<PublicPage>
  <article class="section wrap narrow">
    <p>
      <a href="/blog" class="back-link"><ui-icon name="arrow-left" size="16" decorative></ui-icon> All posts</a>
    </p>
    <h1 class="page-title">{data.post.title}</h1>
    <p class="muted small">
      <time datetime={data.post.publishedAt}>{format.date(data.post.publishedAt!)}</time> · {data.post.author}
    </p>
    <div class="prose">{@html body}</div>
  </article>
</PublicPage>
