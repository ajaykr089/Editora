<script setup lang="ts">
import { computed, reactive, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import AuthPage from "../components/AuthPage.vue";
import { MIN_PASSWORD } from "../api/auth";
import { ApiError, type FieldErrors } from "../api/store";
import { safeNext, signUp } from "../lib/auth";
import { clearErrors, focusFirstError } from "../lib/form-errors";

const route = useRoute();
const router = useRouter();
const next = computed(() => safeNext(route.query.next));
const signInLink = computed(() => (route.query.next ? `/sign-in?next=${encodeURIComponent(next.value)}` : "/sign-in"));
const error = ref("");
const errors = reactive<FieldErrors>({});
const busy = ref(false);

async function submit(event: SubmitEvent) {
  const form = event.target as HTMLFormElement;
  const data = new FormData(form);
  error.value = "";
  clearErrors(errors);
  busy.value = true;
  try {
    await signUp({
      name: String(data.get("name") ?? ""),
      email: String(data.get("email") ?? ""),
      password: String(data.get("password") ?? ""),
      terms: data.has("terms"),
    });
    await router.replace(next.value);
  } catch (problem) {
    if (problem instanceof ApiError) {
      Object.assign(errors, problem.fields);
      error.value = problem.message;
      void focusFirstError(form);
    } else error.value = "Something went wrong. Try again.";
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <AuthPage>
    <div>
      <h1>Create your account</h1>
      <p class="muted">Free to start. No card needed.</p>
    </div>
    <ui-alert v-if="error" tone="danger" :title="error" role="alert"></ui-alert>
    <!-- novalidate: the server's messages, shown under each field, say what to fix. -->
    <form class="stack" novalidate @submit.prevent="submit">
      <ui-input name="name" label="Name" autocomplete="name" required :data-error="errors.name || undefined" :validation="errors.name ? 'error' : undefined"></ui-input>
      <ui-input name="email" type="email" label="Email" autocomplete="email" required :data-error="errors.email || undefined" :validation="errors.email ? 'error' : undefined"></ui-input>
      <ui-password-field
        name="password"
        label="Password"
        autocomplete="new-password"
        required
        :minlength="MIN_PASSWORD"
        :description="`At least ${MIN_PASSWORD} characters.`"
        show-strength
        revealable
        :data-error="errors.password || undefined"
        :validation="errors.password ? 'error' : undefined"
      ></ui-password-field>
      <div>
        <ui-checkbox name="terms" value="yes" required :invalid="errors.terms ? '' : undefined" :aria-describedby="errors.terms ? 'terms-error' : undefined">
          I accept the <RouterLink to="/#faq">terms</RouterLink> and the <RouterLink to="/#faq">privacy policy</RouterLink>
        </ui-checkbox>
        <p v-if="errors.terms" id="terms-error" class="field-error">{{ errors.terms }}</p>
      </div>
      <ui-button type="submit" block :loading="busy || undefined">Create account</ui-button>
    </form>
    <p class="muted small">Already have an account? <RouterLink :to="signInLink">Sign in</RouterLink></p>
  </AuthPage>
</template>
