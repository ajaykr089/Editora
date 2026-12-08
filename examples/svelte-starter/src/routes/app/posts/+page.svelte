<script lang="ts">
  import { page } from "$app/state";
  import { format } from "#lib/api/orders.ts";

  let { data } = $props();
  // A message passed by the page we came from, such as "The post was deleted."
  let dismissed = $state(false);
  const message = $derived(dismissed ? undefined : page.state.message);
</script>

<svelte:head><title>Posts · Acme</title></svelte:head>

<header class="page-head with-actions">
  <div>
    <h1>Posts</h1>
    <p class="muted">Published posts appear on the blog; drafts stay here.</p>
  </div>
  <ui-button href="/app/posts/new"><ui-icon slot="prefix" name="plus" decorative></ui-icon> New post</ui-button>
</header>
{#if message}
  <ui-alert tone="success" title={message} dismissible onclose={() => (dismissed = true)}></ui-alert>
{/if}
<ui-card>
  {#await data.posts}
    <ui-skeleton count="4" aria-label="Loading posts"></ui-skeleton>
  {:then posts}
    {#if posts.length === 0}
      <ui-empty-state title="No posts yet" description="Write the first one; it stays a draft until you publish it."></ui-empty-state>
    {:else}
      <!-- A table wider than the screen scrolls here; tabindex lets a keyboard user scroll it. -->
      <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
      <div class="table-scroll" role="region" aria-label="Posts" tabindex="0">
        <table class="lines">
          <thead>
            <tr>
              <th scope="col">Title</th>
              <th scope="col">Status</th>
              <th scope="col">Updated</th>
            </tr>
          </thead>
          <tbody>
            {#each posts as post (post.id)}
              <tr>
                <th scope="row"><a href={`/app/posts/${post.id}`}>{post.title}</a></th>
                <td><ui-badge tone={post.status === "published" ? "success" : "neutral"}>{post.status}</ui-badge></td>
                <td>{format.date(post.updatedAt)}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/if}
  {:catch problem}
    <p role="alert">The posts did not load: {problem.message}</p>
  {/await}
</ui-card>
