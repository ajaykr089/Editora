// Who is signed in, shared by every page. The router's guard (src/router.ts) waits for the first check.
import { reactive, readonly } from "vue";
import * as api from "../api/auth";
import type { SignUp, User } from "../api/auth";

const state = reactive<{ user: User | null; ready: boolean }>({ user: null, ready: false });
let first: Promise<void> | null = null;

export const auth = readonly(state);

/** Resolves once the stored session has been checked. */
export function authReady(): Promise<void> {
  first ??= api.currentUser().then((user) => {
    state.user = user;
    state.ready = true;
  });
  return first;
}

export async function signIn(email: string, password: string): Promise<User> {
  state.user = await api.signIn(email, password);
  return state.user;
}

export async function signUp(values: SignUp): Promise<User> {
  state.user = await api.signUp(values);
  return state.user;
}

export async function signOut(): Promise<void> {
  await api.signOut();
  state.user = null;
}

/** Puts a changed user (after saving the profile) in place. */
export function setUser(user: User): void {
  state.user = user;
}

/** Where to go after signing in: only ever a page of this app. */
export function safeNext(next: unknown, fallback = "/app"): string {
  return typeof next === "string" && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : fallback;
}
