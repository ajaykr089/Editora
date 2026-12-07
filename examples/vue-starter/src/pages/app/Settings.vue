<script setup lang="ts">
import { reactive, ref } from "vue";
import { changePassword, MIN_PASSWORD, updateProfile } from "../../api/auth";
import { ApiError, resetSampleData, type FieldErrors } from "../../api/store";
import { auth, setUser } from "../../lib/auth";
import { clearErrors, focusFirstError } from "../../lib/form-errors";

type Message = { tone: "success" | "danger"; text: string };

const profileErrors = reactive<FieldErrors>({});
const profileMessage = ref<Message>();
const profileSaving = ref(false);

// The Editora fields are form controls, so FormData reads them like native inputs. A switch that is
// off sends nothing, like a checkbox.
async function saveProfile(event: SubmitEvent) {
  const form = event.target as HTMLFormElement;
  const data = new FormData(form);
  profileSaving.value = true;
  clearErrors(profileErrors);
  profileMessage.value = undefined;
  try {
    setUser(
      await updateProfile({
        name: String(data.get("name") ?? ""),
        notifyOrders: data.has("notifyOrders"),
        notifyProduct: data.has("notifyProduct"),
      }),
    );
    profileMessage.value = { tone: "success", text: "Settings saved." };
  } catch (problem) {
    if (problem instanceof ApiError) {
      Object.assign(profileErrors, problem.fields);
      void focusFirstError(form);
    }
    profileMessage.value = { tone: "danger", text: problem instanceof Error ? problem.message : "Not saved. Try again." };
  } finally {
    profileSaving.value = false;
  }
}

const passwordErrors = reactive<FieldErrors>({});
const passwordMessage = ref<Message>();
const passwordSaving = ref(false);

async function savePassword(event: SubmitEvent) {
  const form = event.target as HTMLFormElement;
  const data = new FormData(form);
  passwordSaving.value = true;
  clearErrors(passwordErrors);
  passwordMessage.value = undefined;
  try {
    await changePassword(String(data.get("current") ?? ""), String(data.get("next") ?? ""));
    form.reset();
    passwordMessage.value = { tone: "success", text: "Password changed." };
  } catch (problem) {
    if (problem instanceof ApiError) {
      Object.assign(passwordErrors, problem.fields);
      void focusFirstError(form);
    }
    passwordMessage.value = { tone: "danger", text: problem instanceof Error ? problem.message : "Not changed. Try again." };
  } finally {
    passwordSaving.value = false;
  }
}

function reset() {
  resetSampleData();
  location.assign("/sign-in");
}
</script>

<template>
  <header class="page-head">
    <h1>Settings</h1>
    <p class="muted">Your profile, your email notifications and your password.</p>
  </header>

  <ui-card v-if="auth.user" class="narrow-card">
    <h2 class="card-title">Profile</h2>
    <form class="stack" novalidate @submit.prevent="saveProfile">
      <ui-alert v-if="profileMessage" :tone="profileMessage.tone" :title="profileMessage.text" dismissible @close="profileMessage = undefined"></ui-alert>
      <ui-input
        name="name"
        label="Name"
        required
        :value="auth.user.name"
        autocomplete="name"
        :data-error="profileErrors.name || undefined"
        :validation="profileErrors.name ? 'error' : undefined"
      ></ui-input>
      <ui-input
        name="email"
        type="email"
        label="Email"
        :value="auth.user.email"
        readonly
        description="Contact support to change the email you sign in with."
      ></ui-input>
      <fieldset class="switches">
        <legend>Email me about</legend>
        <ui-switch name="notifyOrders" value="yes" :checked="auth.user.notifyOrders || undefined" label="New and refunded orders"></ui-switch>
        <ui-switch name="notifyProduct" value="yes" :checked="auth.user.notifyProduct || undefined" label="Product news"></ui-switch>
      </fieldset>
      <div class="form-actions">
        <ui-button type="submit" :loading="profileSaving || undefined">Save settings</ui-button>
      </div>
    </form>
  </ui-card>

  <ui-card class="narrow-card">
    <h2 class="card-title">Password</h2>
    <form class="stack" novalidate @submit.prevent="savePassword">
      <ui-alert v-if="passwordMessage" :tone="passwordMessage.tone" :title="passwordMessage.text" dismissible @close="passwordMessage = undefined"></ui-alert>
      <ui-password-field
        name="current"
        label="Current password"
        autocomplete="current-password"
        required
        revealable
        :data-error="passwordErrors.current || undefined"
        :validation="passwordErrors.current ? 'error' : undefined"
      ></ui-password-field>
      <ui-password-field
        name="next"
        label="New password"
        autocomplete="new-password"
        required
        :minlength="MIN_PASSWORD"
        :description="`At least ${MIN_PASSWORD} characters.`"
        show-strength
        revealable
        :data-error="passwordErrors.next || undefined"
        :validation="passwordErrors.next ? 'error' : undefined"
      ></ui-password-field>
      <div class="form-actions">
        <ui-button type="submit" :loading="passwordSaving || undefined">Change password</ui-button>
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
      <ui-button variant="secondary" @click="reset">Reset the sample data</ui-button>
    </div>
  </ui-card>
</template>
