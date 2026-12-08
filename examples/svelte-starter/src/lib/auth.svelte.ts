// Who is signed in, shared by every page. The layouts' load functions wait for the first check.
import * as api from "./api/auth.ts";
import type { SignUp, User } from "./api/auth.ts";

const state = $state<{ user: User | null; ready: boolean }>({ user: null, ready: false });
let first: Promise<void> | null = null;

/** Read-only: change it with the functions below. */
export const auth = {
  get user() {
    return state.user;
  },
  get ready() {
    return state.ready;
  },
};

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
