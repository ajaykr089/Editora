// Blog posts. Bodies are HTML from the rich text editor, cleaned by cleanHtml before they are stored.
// Your server must clean them too: anyone can send it HTML without using this page.
import { cleanHtml, plainText } from "../sanitize.ts";
import { ApiError, latency, read, write, type FieldErrors } from "./store.ts";

export type PostStatus = "draft" | "published";
export type Post = {
  id: string;
  slug: string;
  title: string;
  /** Cleaned HTML */
  body: string;
  status: PostStatus;
  author: string;
  updatedAt: string;
  publishedAt: string | null;
};
export type PostInput = { title: string; body: string; status: PostStatus };

const slugify = (title: string) =>
  title
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "post";

function samplePosts(): Post[] {
  const post = (id: string, title: string, status: PostStatus, day: string, body: string): Post => ({
    id,
    slug: slugify(title),
    title,
    body: cleanHtml(body),
    status,
    author: "Sana Lindqvist",
    updatedAt: `${day}T09:00:00.000Z`,
    publishedAt: status === "published" ? `${day}T09:00:00.000Z` : null,
  });
  return [
    post(
      "p-plans",
      "Draft: our plans for next year",
      "draft",
      "2026-12-01",
      "<p>Drafts are only visible in the admin area. Edit this one, set it to Published and it shows on the blog.</p>",
    ),
    post(
      "p-reports",
      "Five reports every small shop should read weekly",
      "published",
      "2026-11-28",
      `<p>Numbers only help when somebody looks at them. These five take ten minutes on a Monday morning.</p>
      <ol><li><strong>Revenue against last week</strong>, to spot a slow week early.</li><li><strong>Pending orders</strong> older than two days.</li>
      <li><strong>Refunds</strong>, and their reasons.</li><li><strong>Best-selling products</strong>, to keep them in stock.</li>
      <li><strong>Where orders come from</strong>: web, mobile or marketplaces.</li></ol>
      <table><thead><tr><th>Report</th><th>Where to find it</th></tr></thead>
      <tbody><tr><td>Revenue</td><td>Dashboard</td></tr><tr><td>Pending orders</td><td>Orders, status Pending</td></tr></tbody></table>`,
    ),
    post(
      "p-welcome",
      "Welcome to the Acme blog",
      "published",
      "2026-11-24",
      `<p>This blog is part of the starter. Posts are written in the admin area with the
      <strong>Editora rich text editor</strong> and cleaned before they are stored.</p>
      <h2>What you can do</h2>
      <ul><li>Write with headings, lists, quotes, links and tables.</li><li>Keep a post as a draft until it is ready.</li><li>Publish it, and it appears here.</li></ul>
      <blockquote><p>An editor that works like any other form field.</p></blockquote>`,
    ),
  ];
}

const all = () => read("posts", samplePosts);
const newestFirst = (a: Post, b: Post) => (b.publishedAt ?? b.updatedAt).localeCompare(a.publishedAt ?? a.updatedAt);

/** A short summary of a post's body, for lists. */
export function excerpt(post: Post, length = 180): string {
  const text = plainText(post.body);
  return text.length > length ? `${text.slice(0, length).replace(/\s+\S*$/, "")}…` : text;
}

export async function listPosts(status: PostStatus | "all" = "all"): Promise<Post[]> {
  await latency();
  return all().filter((p) => status === "all" || p.status === status).sort(newestFirst);
}

export async function getPost(id: string): Promise<Post> {
  await latency();
  const post = all().find((p) => p.id === id);
  if (!post) throw new ApiError("There is no post with that id.", 404);
  return post;
}

export async function getPublishedPost(slug: string): Promise<Post> {
  await latency();
  const post = all().find((p) => p.slug === slug && p.status === "published");
  if (!post) throw new ApiError("There is no post at this address.", 404);
  return post;
}

function validate({ title, body, status }: PostInput): FieldErrors {
  const fields: FieldErrors = {};
  if (!title.trim()) fields.title = "Give the post a title.";
  else if (title.trim().length > 140) fields.title = "Keep the title under 140 characters.";
  if (!plainText(cleanHtml(body))) fields.body = "Write something before saving.";
  if (status !== "draft" && status !== "published") fields.status = "Pick Draft or Published.";
  return fields;
}

function uniqueSlug(posts: Post[], title: string, exceptId?: string): string {
  const base = slugify(title);
  let slug = base;
  for (let n = 2; posts.some((p) => p.slug === slug && p.id !== exceptId); n++) slug = `${base}-${n}`;
  return slug;
}

export async function savePost(id: string | null, input: PostInput, author: string): Promise<Post> {
  await latency();
  const fields = validate(input);
  if (Object.keys(fields).length) throw new ApiError("Check the highlighted fields.", 422, fields);
  const posts = all();
  const now = new Date().toISOString();
  const title = input.title.trim();
  const body = cleanHtml(input.body);
  let post = id ? posts.find((p) => p.id === id) : undefined;
  if (id && !post) throw new ApiError("There is no post with that id.", 404);
  if (post) {
    Object.assign(post, {
      title,
      body,
      // A published post keeps its address, so links to it keep working.
      slug: post.status === "published" ? post.slug : uniqueSlug(posts, title, post.id),
      status: input.status,
      updatedAt: now,
      publishedAt: input.status === "published" ? (post.publishedAt ?? now) : null,
    });
  } else {
    post = {
      id: crypto.randomUUID(),
      slug: uniqueSlug(posts, title),
      title,
      body,
      status: input.status,
      author,
      updatedAt: now,
      publishedAt: input.status === "published" ? now : null,
    };
    posts.push(post);
  }
  write("posts", posts);
  return post;
}

export async function deletePost(id: string): Promise<void> {
  await latency();
  write(
    "posts",
    all().filter((p) => p.id !== id),
  );
}
