import type { Routes } from "@angular/router";
import { signedIn, signedOut } from "./lib/auth";

export const routes: Routes = [
  { path: "", title: "Orders and reports for small teams", loadComponent: () => import("./pages/landing") },
  { path: "blog", title: "Blog", loadComponent: () => import("./pages/blog") },
  { path: "blog/:slug", loadComponent: () => import("./pages/blog-post") },
  { path: "sign-in", title: "Sign in", canActivate: [signedOut], loadComponent: () => import("./pages/sign-in") },
  { path: "sign-up", title: "Create your account", canActivate: [signedOut], loadComponent: () => import("./pages/sign-up") },
  {
    path: "app",
    canActivate: [signedIn],
    loadComponent: () => import("./components/app-layout"),
    children: [
      { path: "", title: "Dashboard", loadComponent: () => import("./pages/app/dashboard") },
      { path: "orders", title: "Orders", loadComponent: () => import("./pages/app/orders") },
      { path: "orders/:id", title: "Order", loadComponent: () => import("./pages/app/order") },
      { path: "posts", title: "Posts", loadComponent: () => import("./pages/app/posts") },
      { path: "posts/new", title: "New post", loadComponent: () => import("./pages/app/post-editor") },
      { path: "posts/:id", title: "Edit post", loadComponent: () => import("./pages/app/post-editor") },
      { path: "workflow", title: "Workflow", loadComponent: () => import("./pages/app/workflow") },
      { path: "settings", title: "Settings", loadComponent: () => import("./pages/app/settings") },
    ],
  },
  { path: "**", title: "Page not found", loadComponent: () => import("./pages/not-found") },
];
