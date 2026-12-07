<script setup lang="ts">
import { onBeforeUnmount, onMounted } from "vue";
import { useRouter } from "vue-router";

const router = useRouter();

// Editora's links (sidebar, pagination, link buttons, list items) send a cancelable `navigate` event before
// the browser follows them. Taking it here sends every one of them through Vue Router, for the whole app.
function onNavigate(event: Event) {
  const { href } = (event as CustomEvent<{ href: string }>).detail ?? {};
  if (!href) return;
  const url = new URL(href, location.href);
  if (url.origin !== location.origin) return;
  event.preventDefault();
  router.push(url.pathname + url.search + url.hash);
}
onMounted(() => document.addEventListener("navigate", onNavigate));
onBeforeUnmount(() => document.removeEventListener("navigate", onNavigate));
</script>

<template>
  <RouterView />
</template>
