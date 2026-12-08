<script lang="ts">
  import { page } from "$app/state";
</script>

<!-- An address in the signed-in area with nothing at it (an order or post that does not exist): shown inside the app's layout. -->
<svelte:head><title>{page.status === 404 ? "Not found" : "Something went wrong"} · Acme</title></svelte:head>

<h1>{page.status === 404 ? "Not found" : "Something went wrong"}</h1>
<p class="muted">{page.error?.message}</p>
<p><a href="/app">Back to the dashboard</a></p>
