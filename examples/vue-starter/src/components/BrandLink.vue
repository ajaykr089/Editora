<script setup lang="ts">
defineProps<{ to?: string }>();
</script>

<template>
  <RouterLink class="brand" :to="to ?? '/'" aria-label="Acme, home">
    <svg class="brand-mark" viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <rect width="32" height="32" rx="9" fill="var(--ui-color-primary)" />
      <path
        d="M9.5 22 16 9l6.5 13M12 17h8"
        fill="none"
        stroke="var(--ui-color-foreground-on-primary, #fff)"
        stroke-width="2.6"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    </svg>
    <span>Acme</span>
  </RouterLink>
</template>
