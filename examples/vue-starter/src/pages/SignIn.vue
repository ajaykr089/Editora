<script setup lang="ts">
import { computed, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import AuthPage from "../components/AuthPage.vue";
import { ApiError } from "../api/store";
import { safeNext, signIn } from "../lib/auth";

const route = useRoute();
const router = useRouter();
const next = computed(() => safeNext(route.query.next));
const signUpLink = computed(() => (route.query.next ? `/sign-up?next=${encodeURIComponent(next.value)}` : "/sign-up"));
const error = ref("");
const busy = ref(false);

// Editora's fields are form controls: FormData reads them like native inputs, and the browser checks
// `required` and `type="email"` before this runs.
async function submit(event: SubmitEvent) {
  const data = new FormData(event.target as HTMLFormElement);
  error.value = "";
  busy.value = true;
  try {
    await signIn(String(data.get("email")), String(data.get("password")));
    await router.replace(next.value);
  } catch (problem) {
    error.value = problem instanceof ApiError ? problem.message : "Something went wrong. Try again.";
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <AuthPage>
    <div>
      <h1>Sign in</h1>
      <p class="muted">Welcome back. Sign in to see your orders.</p>
    </div>
    <ui-alert tone="info" variant="soft" title="Demo account">
      Sign in with <strong>demo@example.com</strong> and the password <strong>editora-demo</strong>.
    </ui-alert>
    <ui-alert v-if="error" tone="danger" :title="error" role="alert"></ui-alert>
    <form class="stack" @submit.prevent="submit">
      <ui-input name="email" type="email" label="Email" value="demo@example.com" autocomplete="email" required></ui-input>
      <ui-password-field name="password" label="Password" autocomplete="current-password" required revealable></ui-password-field>
      <ui-button type="submit" block :loading="busy || undefined">Sign in</ui-button>
    </form>
    <p class="muted small">No account yet? <RouterLink :to="signUpLink">Create one</RouterLink></p>
  </AuthPage>
</template>
