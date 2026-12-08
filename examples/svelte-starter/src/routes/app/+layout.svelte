<script lang="ts">
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import "#lib/app-elements.ts";
  import BrandLink from "#lib/components/BrandLink.svelte";
  import ThemeToggle from "#lib/components/ThemeToggle.svelte";
  import { auth, signOut } from "#lib/auth.svelte.ts";

  let { children } = $props();

  // The sidebar's links: ui-sidebar takes them as JSON in its `items` attribute, and its links send the
  // `navigate` event that the root layout hands to the router.
  const NAV = [
    { value: "dashboard", label: "Dashboard", href: "/app", icon: "dashboard", section: "Overview" },
    { value: "orders", label: "Orders", href: "/app/orders", icon: "cart", section: "Store" },
    { value: "posts", label: "Posts", href: "/app/posts", icon: "file-text", section: "Store" },
    { value: "settings", label: "Settings", href: "/app/settings", icon: "settings", section: "Account" },
  ];
  const items = JSON.stringify(NAV);

  // The entry for this address: the longest one it starts with, so /app/orders/1101 is under Orders.
  const current = $derived(
    [...NAV]
      .sort((a, b) => b.href.length - a.href.length)
      .find((entry) => page.url.pathname === entry.href || page.url.pathname.startsWith(`${entry.href}/`))?.value ?? "dashboard",
  );
  const initials = $derived(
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
    await goto("/sign-in", { replace: true });
  }
</script>

<a class="skip-link" href="#main">Skip to content</a>
<ui-layout variant="shell" sidebar-label="App">
  <ui-app-header slot="header" bordered show-menu-button="narrow">
    <div slot="start"><BrandLink href="/app" /></div>
    <div slot="end" class="app-actions">
      <ui-button href="/" variant="ghost" size="sm">View the site</ui-button>
      <ThemeToggle />
      {#if auth.user}
        <ui-avatar initials={initials} size="sm" variant="soft" alt={auth.user.name}></ui-avatar>
      {/if}
      <!-- ui-button renders a real <button>, so it is focusable and works with Enter and Space. -->
      <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
      <ui-button variant="ghost" size="sm" onclick={leave}>
        <ui-icon slot="prefix" name="logout" decorative></ui-icon>Sign out
      </ui-button>
    </div>
  </ui-app-header>
  <ui-sidebar slot="sidebar" variant="minimal" aria-label="App" value={current} {items}></ui-sidebar>
  <main slot="content" id="main" tabindex="-1" class="app-content">
    <div class="app-page">
      {@render children()}
    </div>
  </main>
</ui-layout>
