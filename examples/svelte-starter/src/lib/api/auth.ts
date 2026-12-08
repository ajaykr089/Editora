// Accounts and the signed-in session. In this starter they live in the browser, which is fine for a demo
// and wrong for a product: a real app checks passwords on its server and keeps the session in an
// HTTP-only cookie. Replace these functions with calls to your auth endpoints.
import { ApiError, latency, read, remove, write, type FieldErrors } from "./store.ts";

export type User = { id: string; name: string; email: string; notifyOrders: boolean; notifyProduct: boolean };
type StoredUser = User & { salt: string; hash: string };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const MIN_PASSWORD = 10;

const hex = (bytes: ArrayBuffer) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");

async function hashPassword(password: string, salt: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(salt), iterations: 100_000 },
    key,
    256,
  );
  return hex(bits);
}

// The demo account. Remove it in a real app.
const DEMO = {
  id: "u-demo",
  name: "Sana Lindqvist",
  email: "demo@example.com",
  notifyOrders: true,
  notifyProduct: false,
  salt: "demo-salt",
  // hashPassword("editora-demo", "demo-salt")
  hash: "",
};

async function users(): Promise<StoredUser[]> {
  const list = read<StoredUser[]>("users", () => []);
  if (!list.some((u) => u.id === DEMO.id)) {
    list.unshift({ ...DEMO, hash: await hashPassword("editora-demo", DEMO.salt) });
    write("users", list);
  }
  return list;
}

const publicUser = ({ salt: _salt, hash: _hash, ...user }: StoredUser): User => user;

/** The signed-in user, or null. */
export async function currentUser(): Promise<User | null> {
  const session = read<{ userId: string } | null>("session", () => null);
  if (!session) return null;
  const user = (await users()).find((u) => u.id === session.userId);
  return user ? publicUser(user) : null;
}

export async function signIn(email: string, password: string): Promise<User> {
  await latency(400);
  const user = (await users()).find((u) => u.email === email.trim().toLowerCase());
  // One message for both cases, so the form does not tell anyone which emails have an account.
  const fail = new ApiError("That email and password do not match an account.", 401);
  if (!user) {
    await hashPassword(password, "no-such-user"); // take as long as a wrong password
    throw fail;
  }
  if ((await hashPassword(password, user.salt)) !== user.hash) throw fail;
  write("session", { userId: user.id });
  return publicUser(user);
}

export async function signOut(): Promise<void> {
  await latency(100);
  remove("session");
}

export type SignUp = { name: string; email: string; password: string; terms: boolean };

const TOO_SHORT = `Use at least ${MIN_PASSWORD} characters.`;

export async function signUp({ name, email, password, terms }: SignUp): Promise<User> {
  await latency(400);
  const fields: FieldErrors = {};
  if (!name.trim()) fields.name = "Enter your name.";
  if (!EMAIL.test(email.trim())) fields.email = "Enter an email address like name@example.com.";
  if (password.length < MIN_PASSWORD) fields.password = TOO_SHORT;
  if (!terms) fields.terms = "Accept the terms to create an account.";
  const list = await users();
  const normalized = email.trim().toLowerCase();
  if (!fields.email && list.some((u) => u.email === normalized)) fields.email = "There is already an account with this email. Sign in instead.";
  if (Object.keys(fields).length) throw new ApiError("Check the highlighted fields.", 422, fields);

  const salt = crypto.randomUUID();
  const user: StoredUser = {
    id: crypto.randomUUID(),
    name: name.trim(),
    email: normalized,
    notifyOrders: true,
    notifyProduct: false,
    salt,
    hash: await hashPassword(password, salt),
  };
  write("users", [...list, user]);
  write("session", { userId: user.id });
  return publicUser(user);
}

export type Profile = Pick<User, "name" | "notifyOrders" | "notifyProduct">;

export async function updateProfile(changes: Profile): Promise<User> {
  await latency();
  const me = await currentUser();
  if (!me) throw new ApiError("Sign in again.", 401);
  if (!changes.name.trim()) throw new ApiError("Check the highlighted fields.", 422, { name: "Enter your name." });
  const list = await users();
  const user = list.find((u) => u.id === me.id)!;
  Object.assign(user, { ...changes, name: changes.name.trim() });
  write("users", list);
  return publicUser(user);
}

export async function changePassword(current: string, next: string): Promise<void> {
  await latency(400);
  const me = await currentUser();
  if (!me) throw new ApiError("Sign in again.", 401);
  const list = await users();
  const user = list.find((u) => u.id === me.id)!;
  const fields: FieldErrors = {};
  if ((await hashPassword(current, user.salt)) !== user.hash) fields.current = "That is not your current password.";
  if (next.length < MIN_PASSWORD) fields.next = `Use at least ${MIN_PASSWORD} characters.`;
  else if (next === current) fields.next = "Choose a password you are not using now.";
  if (Object.keys(fields).length) throw new ApiError("Check the highlighted fields.", 422, fields);
  user.salt = crypto.randomUUID();
  user.hash = await hashPassword(next, user.salt);
  write("users", list);
}
