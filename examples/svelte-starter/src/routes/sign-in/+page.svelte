<script lang="ts">
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import AuthPage from "#lib/components/AuthPage.svelte";
  import { ApiError } from "#lib/api/store.ts";
  import { safeNext, signIn } from "#lib/auth.svelte.ts";

  const nextParam = $derived(page.url.searchParams.get("next"));
  const next = $derived(safeNext(nextParam));
  const signUpLink = $derived(nextParam ? `/sign-up?next=${encodeURIComponent(next)}` : "/sign-up");
  let error = $state("");
  let busy = $state(false);

  // Editora's fields are form controls: FormData reads them like native inputs, and the browser checks
  // `required` and `type="email"` before this runs.
  async function submit(event: SubmitEvent) {
    event.preventDefault();
    const data = new FormData(event.currentTarget as HTMLFormElement);
    error = "";
    busy = true;
    try {
      await signIn(String(data.get("email")), String(data.get("password")));
      await goto(next, { replace: true });
    } catch (problem) {
      error = problem instanceof ApiError ? problem.message : "Something went wrong. Try again.";
    } finally {
      busy = false;
    }
  }
</script>

<svelte:head><title>Sign in · Acme</title></svelte:head>

<AuthPage>
  <div>
    <h1>Sign in</h1>
    <p class="muted">Welcome back. Sign in to see your orders.</p>
  </div>
  <ui-alert tone="info" variant="soft" title="Demo account">
    Sign in with <strong>demo@example.com</strong> and the password <strong>editora-demo</strong>.
  </ui-alert>
  {#if error}<ui-alert tone="danger" title={error} role="alert"></ui-alert>{/if}
  <form class="stack" onsubmit={submit}>
    <ui-input name="email" type="email" label="Email" value="demo@example.com" autocomplete="email" required></ui-input>
    <ui-password-field name="password" label="Password" autocomplete="current-password" required revealable></ui-password-field>
    <ui-button type="submit" block loading={busy || undefined}>Sign in</ui-button>
  </form>
  <p class="muted small">No account yet? <a href={signUpLink}>Create one</a></p>
</AuthPage>
