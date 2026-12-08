<script lang="ts">
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import AuthPage from "#lib/components/AuthPage.svelte";
  import { MIN_PASSWORD } from "#lib/api/auth.ts";
  import { ApiError, type FieldErrors } from "#lib/api/store.ts";
  import { safeNext, signUp } from "#lib/auth.svelte.ts";
  import { focusFirstError } from "#lib/form-errors.ts";

  const nextParam = $derived(page.url.searchParams.get("next"));
  const next = $derived(safeNext(nextParam));
  const signInLink = $derived(nextParam ? `/sign-in?next=${encodeURIComponent(next)}` : "/sign-in");
  let error = $state("");
  let errors = $state<FieldErrors>({});
  let busy = $state(false);

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement;
    const data = new FormData(form);
    error = "";
    errors = {};
    busy = true;
    try {
      await signUp({
        name: String(data.get("name") ?? ""),
        email: String(data.get("email") ?? ""),
        password: String(data.get("password") ?? ""),
        terms: data.has("terms"),
      });
      await goto(next, { replace: true });
    } catch (problem) {
      if (problem instanceof ApiError) {
        errors = problem.fields ?? {};
        error = problem.message;
        void focusFirstError(form);
      } else error = "Something went wrong. Try again.";
    } finally {
      busy = false;
    }
  }
</script>

<svelte:head><title>Create your account · Acme</title></svelte:head>

<AuthPage>
  <div>
    <h1>Create your account</h1>
    <p class="muted">Free to start. No card needed.</p>
  </div>
  {#if error}<ui-alert tone="danger" title={error} role="alert"></ui-alert>{/if}
  <!-- novalidate: the server's messages, shown under each field, say what to fix. -->
  <form class="stack" novalidate onsubmit={submit}>
    <ui-input name="name" label="Name" autocomplete="name" required data-error={errors.name || undefined} validation={errors.name ? "error" : undefined}></ui-input>
    <ui-input name="email" type="email" label="Email" autocomplete="email" required data-error={errors.email || undefined} validation={errors.email ? "error" : undefined}></ui-input>
    <ui-password-field
      name="password"
      label="Password"
      autocomplete="new-password"
      required
      minlength={MIN_PASSWORD}
      description={`At least ${MIN_PASSWORD} characters.`}
      show-strength
      revealable
      data-error={errors.password || undefined}
      validation={errors.password ? "error" : undefined}
    ></ui-password-field>
    <div>
      <ui-checkbox name="terms" value="yes" required invalid={errors.terms ? true : undefined} aria-describedby={errors.terms ? "terms-error" : undefined}>
        I accept the <a href="/#faq">terms</a> and the <a href="/#faq">privacy policy</a>
      </ui-checkbox>
      {#if errors.terms}<p id="terms-error" class="field-error">{errors.terms}</p>{/if}
    </div>
    <ui-button type="submit" block loading={busy || undefined}>Create account</ui-button>
  </form>
  <p class="muted small">Already have an account? <a href={signInLink}>Sign in</a></p>
</AuthPage>
