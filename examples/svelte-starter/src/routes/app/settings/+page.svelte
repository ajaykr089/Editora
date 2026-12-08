<script lang="ts">
  import { changePassword, MIN_PASSWORD, updateProfile } from "#lib/api/auth.ts";
  import { ApiError, resetSampleData, type FieldErrors } from "#lib/api/store.ts";
  import { auth, setUser } from "#lib/auth.svelte.ts";
  import { focusFirstError } from "#lib/form-errors.ts";

  type Message = { tone: "success" | "danger"; text: string };

  let profileErrors = $state<FieldErrors>({});
  let profileMessage = $state<Message>();
  let profileSaving = $state(false);

  // The Editora fields are form controls, so FormData reads them like native inputs. A switch that is
  // off sends nothing, like a checkbox.
  async function saveProfile(event: SubmitEvent) {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement;
    const data = new FormData(form);
    profileSaving = true;
    profileErrors = {};
    profileMessage = undefined;
    try {
      setUser(
        await updateProfile({
          name: String(data.get("name") ?? ""),
          notifyOrders: data.has("notifyOrders"),
          notifyProduct: data.has("notifyProduct"),
        }),
      );
      profileMessage = { tone: "success", text: "Settings saved." };
    } catch (problem) {
      if (problem instanceof ApiError) {
        profileErrors = problem.fields;
        void focusFirstError(form);
      }
      profileMessage = { tone: "danger", text: problem instanceof Error ? problem.message : "Not saved. Try again." };
    } finally {
      profileSaving = false;
    }
  }

  let passwordErrors = $state<FieldErrors>({});
  let passwordMessage = $state<Message>();
  let passwordSaving = $state(false);

  async function savePassword(event: SubmitEvent) {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement;
    const data = new FormData(form);
    passwordSaving = true;
    passwordErrors = {};
    passwordMessage = undefined;
    try {
      await changePassword(String(data.get("current") ?? ""), String(data.get("next") ?? ""));
      form.reset();
      passwordMessage = { tone: "success", text: "Password changed." };
    } catch (problem) {
      if (problem instanceof ApiError) {
        passwordErrors = problem.fields;
        void focusFirstError(form);
      }
      passwordMessage = { tone: "danger", text: problem instanceof Error ? problem.message : "Not changed. Try again." };
    } finally {
      passwordSaving = false;
    }
  }

  function reset() {
    resetSampleData();
    location.assign("/sign-in");
  }
</script>

<svelte:head><title>Settings · Acme</title></svelte:head>

<header class="page-head">
  <h1>Settings</h1>
  <p class="muted">Your profile, your email notifications and your password.</p>
</header>

{#if auth.user}
  <ui-card class="narrow-card">
    <h2 class="card-title">Profile</h2>
    <form class="stack" novalidate onsubmit={saveProfile}>
      {#if profileMessage}
        <ui-alert tone={profileMessage.tone} title={profileMessage.text} dismissible onclose={() => (profileMessage = undefined)}></ui-alert>
      {/if}
      <ui-input
        name="name"
        label="Name"
        required
        value={auth.user.name}
        autocomplete="name"
        data-error={profileErrors.name || undefined}
        validation={profileErrors.name ? "error" : undefined}
      ></ui-input>
      <ui-input
        name="email"
        type="email"
        label="Email"
        value={auth.user.email}
        readonly
        description="Contact support to change the email you sign in with."
      ></ui-input>
      <fieldset class="switches">
        <legend>Email me about</legend>
        <ui-switch name="notifyOrders" value="yes" checked={auth.user.notifyOrders || undefined} label="New and refunded orders"></ui-switch>
        <ui-switch name="notifyProduct" value="yes" checked={auth.user.notifyProduct || undefined} label="Product news"></ui-switch>
      </fieldset>
      <div class="form-actions">
        <ui-button type="submit" loading={profileSaving || undefined}>Save settings</ui-button>
      </div>
    </form>
  </ui-card>
{/if}

<ui-card class="narrow-card">
  <h2 class="card-title">Password</h2>
  <form class="stack" novalidate onsubmit={savePassword}>
    {#if passwordMessage}
      <ui-alert tone={passwordMessage.tone} title={passwordMessage.text} dismissible onclose={() => (passwordMessage = undefined)}></ui-alert>
    {/if}
    <ui-password-field
      name="current"
      label="Current password"
      autocomplete="current-password"
      required
      revealable
      data-error={passwordErrors.current || undefined}
      validation={passwordErrors.current ? "error" : undefined}
    ></ui-password-field>
    <ui-password-field
      name="next"
      label="New password"
      autocomplete="new-password"
      required
      minlength={MIN_PASSWORD}
      description={`At least ${MIN_PASSWORD} characters.`}
      show-strength
      revealable
      data-error={passwordErrors.next || undefined}
      validation={passwordErrors.next ? "error" : undefined}
    ></ui-password-field>
    <div class="form-actions">
      <ui-button type="submit" loading={passwordSaving || undefined}>Change password</ui-button>
    </div>
  </form>
</ui-card>

<ui-card class="narrow-card">
  <h2 class="card-title">Sample data</h2>
  <p class="muted">
    This starter keeps its data in your browser. Put the sample orders, posts and accounts back as they were; you will be
    signed out.
  </p>
  <div class="form-actions">
    <!-- ui-button renders a real <button>, so it is focusable and works with Enter and Space. -->
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
    <ui-button variant="secondary" onclick={reset}>Reset the sample data</ui-button>
  </div>
</ui-card>
