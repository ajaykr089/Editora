<script lang="ts">
  import type { Snippet } from "svelte";
  import { auth } from "#lib/auth.svelte.ts";
  import BrandLink from "./BrandLink.svelte";
  import ThemeToggle from "./ThemeToggle.svelte";

  let { children }: { children: Snippet } = $props();
</script>

<a class="skip-link" href="#main">Skip to content</a>
<header class="site-header">
  <div class="site-header-inner wrap">
    <BrandLink />
    <nav class="site-nav" aria-label="Main">
      <a href="/#features">Features</a>
      <a href="/#pricing">Pricing</a>
      <a href="/#faq">FAQ</a>
      <a href="/blog">Blog</a>
    </nav>
    <div class="site-actions">
      <ThemeToggle />
      {#if auth.user}
        <ui-button href="/app" size="sm">Open the app</ui-button>
      {:else}
        <ui-button href="/sign-in" variant="ghost" size="sm">Sign in</ui-button>
        <ui-button href="/sign-up" size="sm">Get started</ui-button>
      {/if}
    </div>
  </div>
</header>
<main id="main" tabindex="-1">
  {@render children()}
</main>
<footer class="site-footer">
  <div class="site-footer-inner wrap">
    <BrandLink />
    <nav aria-label="Footer">
      <a href="/#features">Features</a>
      <a href="/#pricing">Pricing</a>
      <a href="/blog">Blog</a>
      <a href="/sign-in">Sign in</a>
    </nav>
    <p class="muted">© 2026 Acme. A starter built with Editora.</p>
  </div>
</footer>
