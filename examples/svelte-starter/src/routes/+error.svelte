<script lang="ts">
  import { page } from "$app/state";
  import NotFoundContent from "#lib/components/NotFoundContent.svelte";
  import PublicPage from "#lib/components/PublicPage.svelte";
</script>

<svelte:head><title>{page.status === 404 ? "Page not found" : "Something went wrong"} · Acme</title></svelte:head>

{#if page.status === 404}
  <NotFoundContent />
{:else}
  <PublicPage>
    <section class="section wrap narrow not-found">
      <p class="eyebrow">{page.status}</p>
      <h1 class="page-title">Something went wrong</h1>
      <p class="lede">{page.error?.message}</p>
      <p><a href="/">Back to the home page</a></p>
    </section>
  </PublicPage>
{/if}
