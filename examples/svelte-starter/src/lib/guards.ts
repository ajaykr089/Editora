import { redirect } from "@sveltejs/kit";
import { auth, authReady } from "./auth.svelte.ts";

/** For the sign-in pages: someone already signed in goes to the app. */
export async function guestOnly(): Promise<void> {
  await authReady();
  if (auth.user) redirect(307, "/app");
}

/** For the signed-in area: a visitor goes to sign in, and comes back to this address afterwards. */
export async function requireUser(url: URL): Promise<void> {
  await authReady();
  if (!auth.user) redirect(307, `/sign-in?next=${encodeURIComponent(url.pathname + url.search)}`);
}
