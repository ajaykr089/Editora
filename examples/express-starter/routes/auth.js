import { Router } from "express";
import { flash } from "../lib/session.js";
import { DEMO, createUser, normalizeEmail, verifyUser } from "../lib/users.js";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD = 10;

/** Only follow ?next= to a page on this site, never to another one. */
const safeNext = (value) => (typeof value === "string" && /^\/(?!\/)[\w\-/?=&%.]*$/.test(value) ? value : "/app");

export function authRoutes() {
  const router = Router();

  router.get("/sign-in", (req, res) => {
    if (res.locals.user) return res.redirect("/app");
    res.render("sign-in", { title: "Sign in", values: {}, errors: {}, next: safeNext(req.query.next), demo: DEMO });
  });

  router.post("/sign-in", async (req, res, next) => {
    try {
      const values = { email: normalizeEmail(req.body.email) };
      // Empty fields get their own message; only a real attempt is checked against the accounts.
      const missing = {};
      if (!values.email) missing.email = "Enter your email address.";
      if (!req.body.password) missing.password = "Enter your password.";
      if (Object.keys(missing).length) {
        return res.status(422).render("sign-in", {
          title: "Sign in",
          values,
          errors: missing,
          next: safeNext(req.body.next),
          demo: DEMO,
        });
      }
      const user = await verifyUser(req.body.email, req.body.password);
      if (!user) {
        return res.status(401).render("sign-in", {
          title: "Sign in",
          values,
          // One message for both cases, so the form does not reveal which emails have accounts.
          errors: { password: "That email and password do not match an account." },
          next: safeNext(req.body.next),
          demo: DEMO,
        });
      }
      req.regenerateSession();
      req.session.userId = user.id;
      flash(req, `Welcome back, ${user.name.split(" ")[0]}.`);
      res.redirect(safeNext(req.body.next));
    } catch (err) {
      next(err);
    }
  });

  router.get("/sign-up", (req, res) => {
    if (res.locals.user) return res.redirect("/app");
    res.render("sign-up", { title: "Create an account", values: {}, errors: {} });
  });

  router.post("/sign-up", async (req, res, next) => {
    try {
      const values = { name: String(req.body.name ?? "").trim(), email: normalizeEmail(req.body.email) };
      const errors = {};
      if (!values.name) errors.name = "Enter your name.";
      if (!EMAIL.test(values.email)) errors.email = "Enter an email address like name@example.com.";
      if (String(req.body.password ?? "").length < MIN_PASSWORD)
        errors.password = `Use at least ${MIN_PASSWORD} characters.`;
      if (!req.body.terms) errors.terms = "Accept the terms to create an account.";

      let user = null;
      if (!Object.keys(errors).length) {
        user = await createUser({ name: values.name, email: values.email, password: req.body.password });
        if (!user) errors.email = "There is already an account with this email. Sign in instead.";
      }
      if (!user) return res.status(422).render("sign-up", { title: "Create an account", values, errors });

      req.regenerateSession();
      req.session.userId = user.id;
      flash(req, `Welcome, ${user.name.split(" ")[0]}. Your account is ready.`);
      res.redirect("/app");
    } catch (err) {
      next(err);
    }
  });

  router.post("/sign-out", (req, res) => {
    req.regenerateSession();
    flash(req, "You are signed out.", "info");
    res.redirect("/sign-in");
  });

  return router;
}
