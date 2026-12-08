<script lang="ts">
  import { afterNavigate, goto } from "$app/navigation";
  import { installTheme } from "#lib/theme.ts";
  import "#lib/elements.ts";
  import "../app.css";

  let { children } = $props();

  // The theme's colours go in before anything renders, so there is no flash of the wrong theme.
  installTheme();

  // Editora's links (sidebar, pagination, link buttons, list items) send a cancelable `navigate` event before
  // the browser follows them. Taking it here sends every one of them through SvelteKit's router. A link to
  // this same page (a page number, a filter) keeps focus where it is.
  function onNavigate(event: Event) {
    const { href } = (event as CustomEvent<{ href: string }>).detail ?? {};
    if (!href) return;
    const url = new URL(href, location.href);
    if (url.origin !== location.origin) return;
    event.preventDefault();
    goto(url.pathname + url.search + url.hash, { reset: url.pathname !== location.pathname });
  }
  $effect(() => {
    document.addEventListener("navigate", onNavigate);
    return () => document.removeEventListener("navigate", onNavigate);
  });

  // After moving to another page, focus goes to its main region, so a screen reader starts reading the new
  // page and the keyboard starts from its top, as with a full page load.
  afterNavigate(({ from, to, type }) => {
    if (type === "enter" || !from || !to || from.url.pathname === to.url.pathname) return;
    requestAnimationFrame(() => document.querySelector<HTMLElement>("main")?.focus({ preventScroll: true }));
  });
</script>

{@render children()}
