<script setup lang="ts">
import { setTheme } from "../lib/theme";
import { useIsDark } from "../lib/theme-state";

const dark = useIsDark();
</script>

<template>
  <ui-button
    variant="ghost"
    size="sm"
    :aria-label="dark ? 'Use the light theme' : 'Use the dark theme'"
    @click="setTheme(dark ? 'light' : 'dark')"
  >
    <ui-icon :name="dark ? 'sun' : 'moon'" decorative></ui-icon>
  </ui-button>
</template>
