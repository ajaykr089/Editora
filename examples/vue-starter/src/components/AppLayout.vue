<script setup lang="ts">
import { computed } from "vue";
import { useRoute, useRouter } from "vue-router";
import "../app-elements";
import BrandLink from "./BrandLink.vue";
import ThemeToggle from "./ThemeToggle.vue";
import { auth, signOut } from "../lib/auth";

// The sidebar's links: ui-sidebar takes them as JSON in its `items` attribute, and its links send the
// `navigate` event that App.vue hands to the router.
const NAV = [
  { value: "dashboard", label: "Dashboard", href: "/app", icon: "dashboard", section: "Overview" },
  { value: "orders", label: "Orders", href: "/app/orders", icon: "cart", section: "Store" },
  { value: "posts", label: "Posts", href: "/app/posts", icon: "file-text", section: "Store" },
  { value: "workflow", label: "Workflow", href: "/app/workflow", icon: "workflow", section: "Store" },
  { value: "settings", label: "Settings", href: "/app/settings", icon: "settings", section: "Account" },
];
const items = JSON.stringify(NAV);

const route = useRoute();
const router = useRouter();
// The entry for this address: the longest one it starts with, so /app/orders/1101 is under Orders.
const current = computed(
  () =>
    [...NAV]
      .sort((a, b) => b.href.length - a.href.length)
      .find((entry) => route.path === entry.href || route.path.startsWith(`${entry.href}/`))?.value ?? "dashboard",
);
const initials = computed(() =>
  (auth.user?.name ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .slice(0, 2)
    .join("")
    .toUpperCase(),
);

async function leave() {
  await signOut();
  await router.replace("/sign-in");
}
</script>

<template>
  <a class="skip-link" href="#main">Skip to content</a>
  <ui-layout variant="shell" sidebar-label="App">
    <ui-app-header slot="header" bordered show-menu-button="narrow">
      <div slot="start"><BrandLink to="/app" /></div>
      <div slot="end" class="app-actions">
        <ui-button href="/" variant="ghost" size="sm">View the site</ui-button>
        <ThemeToggle />
        <ui-avatar v-if="auth.user" :initials="initials" size="sm" variant="soft" :alt="auth.user.name"></ui-avatar>
        <ui-button variant="ghost" size="sm" @click="leave">
          <ui-icon slot="prefix" name="logout" decorative></ui-icon>Sign out
        </ui-button>
      </div>
    </ui-app-header>
    <ui-sidebar slot="sidebar" variant="minimal" aria-label="App" :value="current" :items="items"></ui-sidebar>
    <main slot="content" id="main" tabindex="-1" class="app-content">
      <div class="app-page">
        <RouterView />
      </div>
    </main>
  </ui-layout>
</template>
