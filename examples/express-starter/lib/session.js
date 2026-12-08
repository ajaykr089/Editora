// A small cookie session kept in memory, with a CSRF token for every form. Enough for a starter and
// for local development; in production put sessions in a shared store (Redis, your database) so
// they survive restarts and work across several server processes.
import { randomBytes, timingSafeEqual } from "node:crypto";

const COOKIE = "sid";
const IDLE_MS = 8 * 60 * 60 * 1000; // a session ends after 8 hours without a request
const store = new Map(); // session id -> { data, seen }

const newId = () => randomBytes(32).toString("base64url");

function readCookies(header = "") {
  const out = {};
  for (const part of header.split(";")) {
    const at = part.indexOf("=");
    if (at > 0) out[part.slice(0, at).trim()] = decodeURIComponent(part.slice(at + 1).trim());
  }
  return out;
}

function sameText(a, b) {
  const x = Buffer.from(String(a ?? ""));
  const y = Buffer.from(String(b ?? ""));
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Adds req.session (a plain object), req.regenerateSession() and res.locals.csrf. */
export function sessions({ secure = false } = {}) {
  const setCookie = (res, id) => {
    // Replace the session cookie already on this response (after a regenerate), rather than sending two.
    const others = [].concat(res.getHeader("Set-Cookie") ?? []).filter((c) => !String(c).startsWith(`${COOKIE}=`));
    res.setHeader("Set-Cookie", others);
    res.cookie(COOKIE, id, { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge: IDLE_MS });
  };

  return (req, res, next) => {
    req.cookies = readCookies(req.headers.cookie);
    let id = req.cookies[COOKIE];
    let entry = id && store.get(id);
    if (!entry || Date.now() - entry.seen > IDLE_MS) {
      if (id) store.delete(id);
      id = newId();
      entry = { data: { csrf: newId() }, seen: Date.now() };
      store.set(id, entry);
    }
    entry.seen = Date.now();
    setCookie(res, id);
    req.session = entry.data;

    // A new id after signing in or out, so an id someone planted before sign-in is worth nothing.
    req.regenerateSession = () => {
      store.delete(id);
      id = newId();
      entry = { data: { csrf: newId() }, seen: Date.now() };
      store.set(id, entry);
      req.session = entry.data;
      res.locals.csrf = entry.data.csrf;
      setCookie(res, id);
    };

    res.locals.csrf = req.session.csrf;
    next();
  };
}

/** Ends every session signed in as this user, for example after a password change. */
export function endSessionsFor(userId) {
  for (const [id, entry] of store) if (entry.data.userId === userId) store.delete(id);
}

/** Rejects a POST whose form did not carry this session's CSRF token. */
export function csrfCheck(req, res, next) {
  if (req.method !== "POST") return next();
  if (sameText(req.body?._csrf, req.session.csrf)) return next();
  res.status(403).render("error", {
    title: "Form expired",
    code: 403,
    message: "This form expired or came from another site. Go back, reload the page and try again.",
  });
}

/** One-time messages shown on the next page (after a redirect). */
export function flash(req, message, tone = "success") {
  req.session.flash = { message, tone };
}

export function takeFlash(req) {
  const value = req.session.flash;
  delete req.session.flash;
  return value ?? null;
}

// Forget sessions nobody has used for a while.
setInterval(() => {
  const now = Date.now();
  for (const [id, entry] of store) if (now - entry.seen > IDLE_MS) store.delete(id);
}, 10 * 60 * 1000).unref();
