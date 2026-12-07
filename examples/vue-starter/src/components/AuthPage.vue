<script setup lang="ts">
import BrandLink from "./BrandLink.vue";
import ThemeToggle from "./ThemeToggle.vue";
</script>

<!-- The sign-in and sign-up pages: the logo, the card, and a way home. -->
<template>
  <main id="main" tabindex="-1" class="auth-main">
    <div class="auth-top">
      <BrandLink />
      <ThemeToggle />
    </div>
    <ui-card class="auth-card">
      <slot />
    </ui-card>
  </main>
</template>
