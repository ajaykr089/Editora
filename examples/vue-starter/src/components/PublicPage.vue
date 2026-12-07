<script setup lang="ts">
import { auth } from "../lib/auth";
import BrandLink from "./BrandLink.vue";
import ThemeToggle from "./ThemeToggle.vue";
</script>

<template>
  <a class="skip-link" href="#main">Skip to content</a>
  <header class="site-header">
    <div class="site-header-inner wrap">
      <BrandLink />
      <nav class="site-nav" aria-label="Main">
        <RouterLink to="/#features">Features</RouterLink>
        <RouterLink to="/#pricing">Pricing</RouterLink>
        <RouterLink to="/#faq">FAQ</RouterLink>
        <RouterLink to="/blog">Blog</RouterLink>
      </nav>
      <div class="site-actions">
        <ThemeToggle />
        <ui-button v-if="auth.user" href="/app" size="sm">Open the app</ui-button>
        <template v-else>
          <ui-button href="/sign-in" variant="ghost" size="sm">Sign in</ui-button>
          <ui-button href="/sign-up" size="sm">Get started</ui-button>
        </template>
      </div>
    </div>
  </header>
  <main id="main" tabindex="-1">
    <slot />
  </main>
  <footer class="site-footer">
    <div class="site-footer-inner wrap">
      <BrandLink />
      <nav aria-label="Footer">
        <RouterLink to="/#features">Features</RouterLink>
        <RouterLink to="/#pricing">Pricing</RouterLink>
        <RouterLink to="/blog">Blog</RouterLink>
        <RouterLink to="/sign-in">Sign in</RouterLink>
      </nav>
      <p class="muted">© 2026 Acme. A starter built with Editora.</p>
    </div>
  </footer>
</template>
