// Blog posts kept in memory. Swap this file for your database: the routes only call the functions it
// exports. Bodies are stored as HTML that lib/sanitize.js has cleaned.
import { randomUUID } from "node:crypto";
import { cleanHtml, plainText } from "./sanitize.js";

const posts = new Map(); // id -> post

const slugify = (title) =>
  String(title)
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "post";

function uniqueSlug(title, exceptId) {
  const base = slugify(title);
  let slug = base;
  for (let n = 2; [...posts.values()].some((p) => p.slug === slug && p.id !== exceptId); n++) slug = `${base}-${n}`;
  return slug;
}

/** A short summary of a post's body, for lists. */
export function excerpt(post, length = 180) {
  const text = plainText(post.body);
  return text.length > length ? `${text.slice(0, length).replace(/\s+\S*$/, "")}…` : text;
}

const newestFirst = (a, b) => (b.publishedAt ?? b.updatedAt) - (a.publishedAt ?? a.updatedAt);

export function listPosts({ status = "all" } = {}) {
  return [...posts.values()].filter((p) => status === "all" || p.status === status).sort(newestFirst);
}

export const findPost = (id) => posts.get(id) ?? null;

export function findPublishedPost(slug) {
  return [...posts.values()].find((p) => p.slug === slug && p.status === "published") ?? null;
}

export function createPost({ title, body, status, author }, now = new Date()) {
  const post = {
    id: randomUUID(),
    slug: uniqueSlug(title),
    title: String(title).trim(),
    body: cleanHtml(body),
    status,
    author,
    createdAt: now,
    updatedAt: now,
    publishedAt: status === "published" ? now : null,
  };
  posts.set(post.id, post);
  return post;
}

export function updatePost(id, { title, body, status }, now = new Date()) {
  const post = posts.get(id);
  if (!post) return null;
  Object.assign(post, {
    title: String(title).trim(),
    slug: post.status === "published" ? post.slug : uniqueSlug(title, id), // a published address stays put
    body: cleanHtml(body),
    status,
    updatedAt: now,
    publishedAt: status === "published" ? post.publishedAt ?? now : null,
  });
  return post;
}

export const deletePost = (id) => posts.delete(id);

// A few posts to start with. Remove these in a real app.
const day = (iso) => new Date(`${iso}T09:00:00Z`);
createPost(
  {
    title: "Welcome to the Acme blog",
    status: "published",
    author: "Sana Lindqvist",
    body: `<p>This blog is part of the starter. Posts are written in the admin area with the
      <strong>Editora rich text editor</strong>, sent with a normal HTML form, and cleaned on the server before they are stored.</p>
      <h2>What you can do</h2>
      <ul><li>Write with headings, lists, quotes, links and tables.</li><li>Keep a post as a draft until it is ready.</li><li>Publish it, and it appears here.</li></ul>
      <blockquote><p>Plain Express, plain forms, and an editor that takes part in them like a textarea.</p></blockquote>`,
  },
  day("2026-11-24"),
);
createPost(
  {
    title: "Five reports every small shop should read weekly",
    status: "published",
    author: "Sana Lindqvist",
    body: `<p>Numbers only help when somebody looks at them. These five take ten minutes on a Monday morning.</p>
      <ol><li><strong>Revenue against last week</strong>, to spot a slow week early.</li><li><strong>Pending orders</strong> older than two days.</li>
      <li><strong>Refunds</strong>, and their reasons.</li><li><strong>Best-selling products</strong>, to keep them in stock.</li>
      <li><strong>Where orders come from</strong>: web, mobile or marketplaces.</li></ol>
      <table><thead><tr><th>Report</th><th>Where to find it</th></tr></thead>
      <tbody><tr><td>Revenue</td><td>Dashboard</td></tr><tr><td>Pending orders</td><td>Orders, status Pending</td></tr></tbody></table>`,
  },
  day("2026-11-28"),
);
createPost(
  {
    title: "Draft: our plans for next year",
    status: "draft",
    author: "Sana Lindqvist",
    body: "<p>Drafts are only visible in the admin area. Edit this one, set it to Published and it shows on the blog.</p>",
  },
  day("2026-12-01"),
);
