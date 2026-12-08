import { Router } from "express";
import { ORDER_STATUSES, STATUS_TONE, dashboard, findOrder, findOrders, format, setOrderStatus } from "../lib/data.js";
import { createPost, deletePost, excerpt, findPost, listPosts, updatePost } from "../lib/posts.js";
import { plainText } from "../lib/sanitize.js";
import { endSessionsFor, flash } from "../lib/session.js";
import { setPassword, updateUser, verifyUser } from "../lib/users.js";

// The sidebar's links: ui-sidebar takes them as JSON in its `items` attribute.
const NAV = [
  { value: "dashboard", label: "Dashboard", href: "/app", icon: "dashboard", section: "Overview" },
  { value: "orders", label: "Orders", href: "/app/orders", icon: "cart", section: "Store" },
  { value: "posts", label: "Blog posts", href: "/app/posts", icon: "file-text", section: "Content" },
  { value: "settings", label: "Settings", href: "/app/settings", icon: "settings", section: "Account" },
];

const MIN_PASSWORD = 10;
const POST_STATUSES = ["draft", "published"];

function requireUser(req, res, next) {
  if (res.locals.user) return next();
  res.redirect(`/sign-in?next=${encodeURIComponent(req.originalUrl)}`);
}

/** What a post form sent, trimmed and limited; the body is cleaned when it is stored. */
function postInput(body) {
  return {
    title: String(body.title ?? "").trim().slice(0, 120),
    body: String(body.body ?? "").slice(0, 200_000),
    status: POST_STATUSES.includes(body.status) ? body.status : "draft",
  };
}

function postErrors(values) {
  const errors = {};
  if (!values.title) errors.title = "Enter a title.";
  if (!plainText(values.body)) errors.body = "Write something in the post.";
  return errors;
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

  // Orders

  router.get("/orders", (req, res) => {
    const status = ORDER_STATUSES.includes(req.query.status) ? req.query.status : "all";
    const q = typeof req.query.q === "string" ? req.query.q.slice(0, 80) : "";
    const result = findOrders({ q, status, page: req.query.page });
    // ui-pagination builds each page's link from this template, keeping the search and filter.
    const params = new URLSearchParams({ ...(q && { q }), ...(status !== "all" && { status }) });
    const hrefTemplate = `/app/orders?${params.toString() ? `${params}&` : ""}page={page}`;
    res.render("app/orders", { title: "Orders", section: "orders", q, status, hrefTemplate, ...result });
  });

  router.get("/orders/:number", (req, res, next) => {
    const order = findOrder(req.params.number);
    if (!order) return next(); // the 404 page
    res.render("app/order", { title: `Order ${order.id}`, section: "orders", order, statuses: ORDER_STATUSES });
  });

  router.post("/orders/:number/status", (req, res, next) => {
    const order = findOrder(req.params.number);
    if (!order) return next();
    if (!setOrderStatus(order, req.body.status)) {
      flash(req, "Choose one of the statuses in the list.", "danger");
    } else {
      flash(req, `Order ${order.id} is now ${order.status}.`);
    }
    res.redirect(`/app/orders/${order.id.slice(1)}`);
  });

  // Blog posts

  router.get("/posts", (req, res) => {
    const posts = listPosts().map((post) => ({ ...post, excerpt: excerpt(post, 120) }));
    res.render("app/posts", { title: "Blog posts", section: "posts", posts });
  });

  router.get("/posts/new", (req, res) => {
    res.render("app/post-form", {
      title: "New post",
      section: "posts",
      post: null,
      values: { title: "", body: "", status: "draft" },
      errors: {},
    });
  });

  router.post("/posts", (req, res) => {
    const values = postInput(req.body);
    const errors = postErrors(values);
    if (Object.keys(errors).length) {
      return res.status(422).render("app/post-form", { title: "New post", section: "posts", post: null, values, errors });
    }
    const post = createPost({ ...values, author: res.locals.user.name });
    flash(req, post.status === "published" ? "Post published." : "Draft saved.");
    res.redirect(`/app/posts/${post.id}/edit`);
  });

  router.get("/posts/:id/edit", (req, res, next) => {
    const post = findPost(req.params.id);
    if (!post) return next();
    res.render("app/post-form", {
      title: `Edit “${post.title}”`,
      section: "posts",
      post,
      values: { title: post.title, body: post.body, status: post.status },
      errors: {},
    });
  });

  router.post("/posts/:id", (req, res, next) => {
    const post = findPost(req.params.id);
    if (!post) return next();
    const values = postInput(req.body);
    const errors = postErrors(values);
    if (Object.keys(errors).length) {
      return res
        .status(422)
        .render("app/post-form", { title: `Edit “${post.title}”`, section: "posts", post, values, errors });
    }
    const wasPublished = post.status === "published";
    updatePost(post.id, values);
    flash(req, post.status === "published" ? (wasPublished ? "Post updated." : "Post published.") : "Draft saved.");
    res.redirect(`/app/posts/${post.id}/edit`);
  });

  router.post("/posts/:id/delete", (req, res, next) => {
    const post = findPost(req.params.id);
    if (!post) return next();
    deletePost(post.id);
    flash(req, `“${post.title}” was deleted.`, "info");
    res.redirect("/app/posts");
  });

  // Settings

  const renderSettings = (res, { values, errors = {}, passwordErrors = {}, status = 200 }) => {
    res.status(status).render("app/settings", { title: "Settings", section: "settings", values, errors, passwordErrors });
  };
  const savedValues = (user) => ({ name: user.name, ...user.notifications });

  router.get("/settings", (req, res) => {
    renderSettings(res, { values: savedValues(res.locals.user) });
  });

  router.post("/settings", (req, res) => {
    const name = String(req.body.name ?? "").trim().slice(0, 80);
    // A switch that is off is left out of the form, like an unchecked checkbox.
    const notifications = { orders: Boolean(req.body.orders), weekly: Boolean(req.body.weekly) };
    if (!name) {
      return renderSettings(res, { values: { name, ...notifications }, errors: { name: "Enter your name." }, status: 422 });
    }
    updateUser(res.locals.user.id, { name, notifications });
    flash(req, "Settings saved.");
    res.redirect("/app/settings");
  });

  router.post("/settings/password", async (req, res, next) => {
    try {
      const { user } = res.locals;
      const current = String(req.body.current ?? "");
      const password = String(req.body.password ?? "");
      const passwordErrors = {};
      if (!current) passwordErrors.current = "Enter your current password.";
      else if (!(await verifyUser(user.email, current))) passwordErrors.current = "That is not your current password.";
      if (password.length < MIN_PASSWORD) passwordErrors.password = `Use at least ${MIN_PASSWORD} characters.`;
      else if (password === current) passwordErrors.password = "Choose a password you are not using now.";
      if (Object.keys(passwordErrors).length) {
        return renderSettings(res, { values: savedValues(user), passwordErrors, status: 422 });
      }
      await setPassword(user.id, password);
      // Every session signed in with the old password ends (another device, a stolen cookie); this one starts afresh.
      endSessionsFor(user.id);
      req.regenerateSession();
      req.session.userId = user.id;
      flash(req, "Password changed.");
      res.redirect("/app/settings");
    } catch (err) {
      next(err);
    }
  });

  return router;
}
