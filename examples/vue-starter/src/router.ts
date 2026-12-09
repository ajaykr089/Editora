import { nextTick } from "vue";
import { createRouter, createWebHistory } from "vue-router";
import { auth, authReady } from "./lib/auth";

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: "/", component: () => import("./pages/Landing.vue"), meta: { title: "Orders and reports for small teams" } },
    { path: "/blog", component: () => import("./pages/Blog.vue"), meta: { title: "Blog" } },
    { path: "/blog/:slug", component: () => import("./pages/BlogPost.vue"), props: true },
    { path: "/sign-in", component: () => import("./pages/SignIn.vue"), meta: { title: "Sign in", guestOnly: true } },
    { path: "/sign-up", component: () => import("./pages/SignUp.vue"), meta: { title: "Create your account", guestOnly: true } },
    {
      path: "/app",
      component: () => import("./components/AppLayout.vue"),
      meta: { requiresAuth: true },
      children: [
        { path: "", component: () => import("./pages/app/Dashboard.vue"), meta: { title: "Dashboard" } },
        { path: "orders", component: () => import("./pages/app/Orders.vue"), meta: { title: "Orders" } },
        { path: "orders/:id", component: () => import("./pages/app/Order.vue"), props: true },
        { path: "posts", component: () => import("./pages/app/Posts.vue"), meta: { title: "Posts" } },
        { path: "posts/new", component: () => import("./pages/app/PostEditor.vue"), meta: { title: "New post" } },
        { path: "posts/:id", component: () => import("./pages/app/PostEditor.vue"), props: true, meta: { title: "Edit post" } },
        { path: "workflow", component: () => import("./pages/app/Workflow.vue"), meta: { title: "Workflow" } },
        { path: "settings", component: () => import("./pages/app/Settings.vue"), meta: { title: "Settings" } },
      ],
    },
    { path: "/:rest(.*)*", component: () => import("./pages/NotFound.vue"), meta: { title: "Page not found" } },
  ],
  scrollBehavior: (to, _from, saved) => saved ?? (to.hash ? { el: to.hash } : { top: 0 }),
});

// Signed-out visitors go to sign in, and come back here afterwards; signed-in ones skip the sign-in pages.
router.beforeEach(async (to) => {
  await authReady();
  if (to.meta.requiresAuth && !auth.user) return { path: "/sign-in", query: { next: to.fullPath } };
  if (to.meta.guestOnly && auth.user) return { path: "/app" };
});

// After moving to another page, focus goes to its main region, so a screen reader starts reading the new
// page and the keyboard starts from its top, as with a full page load.
let first = true;
router.afterEach((to, from) => {
  if (typeof to.meta.title === "string") document.title = `${to.meta.title} · Acme`;
  if (first) {
    first = false;
    return;
  }
  if (to.path === from.path) return; // only the query changed: a filter, not a new page
  nextTick(() => requestAnimationFrame(() => document.querySelector<HTMLElement>("main")?.focus({ preventScroll: true })));
});
