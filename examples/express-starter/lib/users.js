// Users kept in memory, with passwords hashed by scrypt. Swap this file for your database: the rest
// of the app only calls createUser, verifyUser, findUser, updateUser and setPassword.
import { randomBytes, randomUUID, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCallback);
const users = new Map(); // email -> user

async function hash(password, salt = randomBytes(16)) {
  const key = await scrypt(password, salt, 64);
  return { salt: salt.toString("base64"), hash: key.toString("base64") };
}

export const normalizeEmail = (email) => String(email ?? "").trim().toLowerCase();

export async function createUser({ name, email, password }) {
  const key = normalizeEmail(email);
  if (users.has(key)) return null;
  const user = {
    id: randomUUID(),
    name: String(name).trim(),
    email: key,
    ...(await hash(password)),
    createdAt: new Date(),
    notifications: { orders: true, weekly: false },
  };
  users.set(key, user);
  return user;
}

export async function verifyUser(email, password) {
  const user = users.get(normalizeEmail(email));
  // Hash even when there is no such user, so the response time does not reveal which emails exist.
  const salt = user ? Buffer.from(user.salt, "base64") : randomBytes(16);
  const { hash: attempt } = await hash(String(password ?? ""), salt);
  if (!user) return null;
  const a = Buffer.from(attempt, "base64");
  const b = Buffer.from(user.hash, "base64");
  return a.length === b.length && timingSafeEqual(a, b) ? user : null;
}

export function findUser(id) {
  for (const user of users.values()) if (user.id === id) return user;
  return null;
}

/** Replaces a user's password (the caller has checked the current one with verifyUser). */
export async function setPassword(id, password) {
  const user = findUser(id);
  if (user) Object.assign(user, await hash(password));
  return user;
}

export function updateUser(id, changes) {
  const user = findUser(id);
  if (user) Object.assign(user, changes);
  return user;
}

/** A user to try the starter with. Remove this in a real app. */
export const DEMO = { name: "Sana Lindqvist", email: "demo@example.com", password: "editora-demo" };
await createUser(DEMO);
