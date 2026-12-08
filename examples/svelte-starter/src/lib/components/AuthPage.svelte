<script lang="ts">
  import type { Snippet } from "svelte";
  import BrandLink from "./BrandLink.svelte";
  import ThemeToggle from "./ThemeToggle.svelte";

  let { children }: { children: Snippet } = $props();
</script>

<!-- The sign-in and sign-up pages: the logo, the card, and a way home. -->
<main id="main" tabindex="-1" class="auth-main">
  <div class="auth-top">
    <BrandLink />
    <ThemeToggle />
  </div>
  <ui-card class="auth-card">
    {@render children()}
  </ui-card>
</main>
