import { Router } from "express";
import { STATUS_TONE, dashboard, findOrders, format } from "../lib/data.js";
import { flash } from "../lib/session.js";
import { updateUser } from "../lib/users.js";

// The sidebar's links: ui-sidebar takes them as JSON in its `items` attribute.
const NAV = [
  { value: "dashboard", label: "Dashboard", href: "/app", icon: "dashboard", section: "Overview" },
  { value: "orders", label: "Orders", href: "/app/orders", icon: "cart", section: "Store" },
  { value: "settings", label: "Settings", href: "/app/settings", icon: "settings", section: "Account" },
];

function requireUser(req, res, next) {
  if (res.locals.user) return next();
  res.redirect(`/sign-in?next=${encodeURIComponent(req.originalUrl)}`);
}

export function appRoutes() {
  const router = Router();
  router.use(requireUser);
  router.use((req, res, next) => {
    res.locals.nav = NAV;
    res.locals.format = format;
    res.locals.statusTone = STATUS_TONE;
    next();
  });

  router.get("/", (req, res) => {
    res.render("app/dashboard", { title: "Dashboard", section: "dashboard", ...dashboard() });
  });

  router.get("/orders", (req, res) => {
    const status = ["paid", "pending", "refunded", "failed"].includes(req.query.status) ? req.query.status : "all";
    const q = typeof req.query.q === "string" ? req.query.q.slice(0, 80) : "";
    const result = findOrders({ q, status, page: req.query.page });
    // ui-pagination builds each page's link from this template, keeping the search and filter.
    const params = new URLSearchParams({ ...(q && { q }), ...(status !== "all" && { status }) });
    const hrefTemplate = `/app/orders?${params.toString() ? `${params}&` : ""}page={page}`;
    res.render("app/orders", { title: "Orders", section: "orders", q, status, hrefTemplate, ...result });
  });

  router.get("/settings", (req, res) => {
    const { user } = res.locals;
    res.render("app/settings", {
      title: "Settings",
      section: "settings",
      values: { name: user.name, ...user.notifications },
      errors: {},
    });
  });

  router.post("/settings", (req, res) => {
    const name = String(req.body.name ?? "").trim().slice(0, 80);
    // A switch that is off is left out of the form, like an unchecked checkbox.
    const notifications = { orders: Boolean(req.body.orders), weekly: Boolean(req.body.weekly) };
    if (!name) {
      return res.status(422).render("app/settings", {
        title: "Settings",
        section: "settings",
        values: { name, ...notifications },
        errors: { name: "Enter your name." },
      });
    }
    updateUser(res.locals.user.id, { name, notifications });
    flash(req, "Settings saved.");
    res.redirect("/app/settings");
  });

  return router;
}
