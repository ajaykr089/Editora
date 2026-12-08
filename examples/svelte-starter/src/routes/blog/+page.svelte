<script lang="ts">
  import { page } from "$app/state";
  import PublicPage from "#lib/components/PublicPage.svelte";
  import { format } from "#lib/api/orders.ts";
  import { excerpt } from "#lib/api/posts.ts";

  let { data } = $props();
  const query = $derived((page.url.searchParams.get("q") ?? "").trim());
</script>

<svelte:head><title>Blog · Acme</title></svelte:head>

<PublicPage>
  <section class="section wrap narrow">
    <p class="eyebrow">Blog</p>
    <h1 class="page-title">News and guides</h1>
    <p class="lede">Written in the admin area with the Editora editor.</p>
    {#if query}<p>Posts that mention “{query}”. <a href="/blog">Show all posts</a></p>{/if}

    {#await data.posts}
      <div aria-busy="true" aria-label="Loading posts" class="stack">
        <ui-skeleton count="3"></ui-skeleton>
      </div>
    {:then all}
      {@const q = query.toLowerCase()}
      {@const posts = all.filter((post) => !q || `${post.title} ${excerpt(post, 2000)}`.toLowerCase().includes(q))}
      {#if posts.length}
        <ul class="post-list">
          {#each posts as post (post.id)}
            <li>
              <article class="post-teaser">
                <p class="muted small">
                  <time datetime={post.publishedAt}>{format.date(post.publishedAt!)}</time> · {post.author}
                </p>
                <h2><a href={`/blog/${post.slug}`}>{post.title}</a></h2>
                <p>{excerpt(post)}</p>
              </article>
            </li>
          {/each}
        </ul>
      {:else}
        <ui-empty-state
          title={query ? "No posts match" : "No posts yet"}
          description={query ? "Try other words, or show all posts." : "Published posts appear here."}
        ></ui-empty-state>
      {/if}
    {:catch problem}
      <ui-empty-state title="The posts did not load" description={problem.message}></ui-empty-state>
    {/await}
  </section>
</PublicPage>
