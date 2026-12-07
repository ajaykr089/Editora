import { Router } from "express";
import { format } from "../lib/data.js";
import { excerpt, findPublishedPost, listPosts } from "../lib/posts.js";
import { withScrollingTables } from "../lib/sanitize.js";

const PLANS = [
  {
    name: "Starter",
    price: "$0",
    period: "forever",
    blurb: "For trying it out and for small personal projects.",
    features: ["1 workspace", "Up to 100 orders a month", "Email support"],
    cta: "Start for free",
  },
  {
    name: "Growth",
    price: "$29",
    period: "per month",
    blurb: "For teams that sell every day and need reports.",
    features: ["5 workspaces", "Unlimited orders", "Sales reports and exports", "Priority support"],
    cta: "Start a 14-day trial",
    popular: true,
  },
  {
    name: "Scale",
    price: "$99",
    period: "per month",
    blurb: "For larger teams with roles, audit logs and SSO.",
    features: ["Unlimited workspaces", "Roles and permissions", "Audit log", "Single sign-on"],
    cta: "Talk to us",
  },
];

const FEATURES = [
  { icon: "dashboard", title: "One dashboard", body: "Revenue, orders and what needs attention, on one screen." },
  { icon: "cart", title: "Orders that are easy to find", body: "Search, filter by status and page through every order." },
  { icon: "users", title: "Made for teams", body: "Invite people, give them roles, and see who changed what." },
  { icon: "lock", title: "Secure by default", body: "Hashed passwords, CSRF-protected forms and HTTP-only cookies." },
  { icon: "chart-line", title: "Reports", body: "Charts that also show their data as a table, for every reader." },
  { icon: "settings", title: "Yours to change", body: "Plain Express and EJS: no framework to learn, nothing hidden." },
];

const FAQ = [
  {
    q: "Is this a framework?",
    a: "No. It is a plain Express app with EJS templates. The pages use Editora's UI web components, which work in any HTML, so there is no React and no build step.",
  },
  {
    q: "Where do I put my own data?",
    a: "Replace lib/data.js and lib/users.js with calls to your database. The routes and templates only use the functions those two files export.",
  },
  {
    q: "Does it work without JavaScript?",
    a: "The pages are rendered on the server and every form is a normal HTML form, so content and links work before the components load. The components add the finished look and interactions.",
  },
  {
    q: "Can I change the colours?",
    a: "Yes. lib/theme.js builds the light and dark theme from one accent colour; change it there and every page and component follows.",
  },
];

export function siteRoutes() {
  const router = Router();
  router.get("/", (req, res) => {
    res.render("index", {
      title: "Acme: orders and reports for small teams",
      description: "A landing page, sign-in and an admin area, built with Express, EJS and Editora UI web components.",
      plans: PLANS,
      features: FEATURES,
      faq: FAQ,
    });
  });

  // The blog shows published posts only; drafts stay in the admin area.
  router.get("/blog", (req, res) => {
    const posts = listPosts({ status: "published" }).map((post) => ({ ...post, excerpt: excerpt(post) }));
    res.render("blog", {
      title: "Blog",
      description: "News and guides from the Acme team.",
      posts,
      format,
    });
  });

  router.get("/blog/:slug", (req, res, next) => {
    const post = findPublishedPost(req.params.slug);
    if (!post) return next(); // the 404 page
    res.render("post", { title: post.title, description: excerpt(post, 160), post, format, withScrollingTables });
  });

  return router;
}
