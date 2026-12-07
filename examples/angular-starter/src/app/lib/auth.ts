// Who is signed in, shared by every page, and the route guards that use it.
import { Injectable, computed, inject, signal } from "@angular/core";
import { type CanActivateFn, Router } from "@angular/router";
import * as api from "../api/auth";
import type { SignUp, User } from "../api/auth";

@Injectable({ providedIn: "root" })
export class Auth {
  readonly #user = signal<User | null>(null);
  readonly user = this.#user.asReadonly();
  readonly firstName = computed(() => this.#user()?.name.split(" ")[0] ?? "");
  #ready: Promise<void> | null = null;

  /** Resolves once the stored session has been checked. */
  ready(): Promise<void> {
    this.#ready ??= api.currentUser().then((user) => this.#user.set(user));
    return this.#ready;
  }

  async signIn(email: string, password: string): Promise<User> {
    const user = await api.signIn(email, password);
    this.#user.set(user);
    return user;
  }

  async signUp(values: SignUp): Promise<User> {
    const user = await api.signUp(values);
    this.#user.set(user);
    return user;
  }

  async signOut(): Promise<void> {
    await api.signOut();
    this.#user.set(null);
  }

  /** Puts a changed user (after saving the profile) in place. */
  setUser(user: User): void {
    this.#user.set(user);
  }
}

/** Where to go after signing in: only ever a page of this app. */
export function safeNext(next: unknown, fallback = "/app"): string {
  return typeof next === "string" && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : fallback;
}

/** Signed-out visitors go to sign in, and come back here afterwards. */
// inject() works only before the first await, so both services are taken up front.
export const signedIn: CanActivateFn = async (_route, state) => {
  const auth = inject(Auth);
  const router = inject(Router);
  await auth.ready();
  return auth.user() ? true : router.createUrlTree(["/sign-in"], { queryParams: { next: state.url } });
};

/** Signed-in visitors skip the sign-in pages. */
export const signedOut: CanActivateFn = async () => {
  const auth = inject(Auth);
  const router = inject(Router);
  await auth.ready();
  return auth.user() ? router.createUrlTree(["/app"]) : true;
};
