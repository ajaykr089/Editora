// The publishing workflow: the checks a post goes through before it is published, edited with
// @editora/workflow. Like the rest of src/api it keeps its data in localStorage; runWorkflow() runs the
// checks in the browser. On a real backend, store the graph with your other settings and run it on the
// server when a post is submitted, so nobody can skip it.
import type { WorkflowGraph, WorkflowNode, WorkflowRun, WorkflowRunStep, WorkflowStepType } from "@editora/workflow";
import type { Post } from "./posts";
import { latency, read, write } from "./store";

/** What the palette offers. Each type's `fields` become its settings, stored in the step's `config`. */
export const publishingStepTypes: WorkflowStepType[] = [
  {
    type: "post-submitted",
    label: "Post submitted",
    group: "Triggers",
    kind: "trigger",
    icon: "bolt",
    tone: "amber",
    description: "Trigger · on submit",
    outputs: [
      { name: "post.title", type: "text" },
      { name: "post.body", type: "html" },
    ],
  },
  {
    type: "check-title",
    label: "Check the title",
    group: "Checks",
    icon: "pen",
    tone: "blue",
    description: "Length and wording",
    fields: [
      { kind: "number", key: "min", label: "Shortest title (characters)", min: 1, default: 10 },
      { kind: "number", key: "max", label: "Longest title (characters)", min: 10, default: 70 },
    ],
  },
  {
    type: "check-length",
    label: "Check the length",
    group: "Checks",
    icon: "file",
    tone: "blue",
    description: "Enough words to publish",
    fields: [{ kind: "number", key: "minWords", label: "Fewest words", min: 1, default: 60 }],
    outputs: [{ name: "post.words", type: "number" }],
  },
  {
    type: "check-accessibility",
    label: "Accessibility check",
    group: "Checks",
    icon: "accessibility",
    tone: "blue",
    description: "Alt text, links, headings",
    fields: [
      {
        kind: "switches",
        label: "Rules",
        items: [
          { key: "alt", label: "Images have alt text", default: true },
          { key: "links", label: "Links say where they go", default: true },
          { key: "headings", label: "Headings do not skip a level", default: true },
        ],
      },
    ],
    outputs: [{ name: "a11y.issues", type: "list" }],
  },
  {
    type: "has-issues",
    label: "Any issues?",
    group: "Logic",
    kind: "condition",
    icon: "branch",
    tone: "purple",
    description: "Any check above failed",
  },
  {
    type: "request-changes",
    label: "Request changes",
    group: "Actions",
    icon: "undo",
    tone: "red",
    description: "Back to the author as a draft",
  },
  {
    type: "publish",
    label: "Publish the post",
    group: "Actions",
    icon: "upload",
    tone: "green",
    description: "Show it on the blog",
  },
  {
    type: "notify",
    label: "Email the author",
    group: "Actions",
    icon: "mail",
    tone: "green",
    description: "Tell them what happened",
    fields: [{ kind: "text", key: "subject", label: "Subject", default: "Your post was reviewed" }],
  },
];

export function defaultWorkflow(): WorkflowGraph {
  return {
    nodes: [
      { id: "submitted", type: "post-submitted", x: 148, y: 48 },
      { id: "title", type: "check-title", x: 148, y: 160 },
      { id: "length", type: "check-length", x: 148, y: 272 },
      { id: "a11y", type: "check-accessibility", x: 148, y: 384 },
      { id: "issues", type: "has-issues", x: 148, y: 496 },
      { id: "changes", type: "request-changes", x: 460, y: 496 },
      { id: "publish", type: "publish", x: 148, y: 608 },
      { id: "notify", type: "notify", x: 460, y: 608 },
    ],
    edges: [
      { id: "e1", from: "submitted", to: "title" },
      { id: "e2", from: "title", to: "length" },
      { id: "e3", from: "length", to: "a11y" },
      { id: "e4", from: "a11y", to: "issues" },
      { id: "e5", from: "issues", to: "changes", label: "Yes", tone: "danger" },
      { id: "e6", from: "issues", to: "publish", label: "No", tone: "success" },
      { id: "e7", from: "changes", to: "notify" },
      { id: "e8", from: "publish", to: "notify" },
    ],
  };
}

export async function getWorkflow(): Promise<WorkflowGraph> {
  await latency();
  return read("workflow", defaultWorkflow);
}

export async function saveWorkflow(graph: WorkflowGraph): Promise<void> {
  await latency(120);
  write("workflow", graph);
}

type Finding = { title: string; detail?: string };
type StepResult = Omit<WorkflowRunStep, "startedAt" | "duration"> & { findings?: number; branch?: "Yes" | "No" };

const words = (text: string) => text.split(/\s+/).filter(Boolean).length;

function accessibilityFindings(body: string, rules: Record<string, unknown>): Finding[] {
  const doc = new DOMParser().parseFromString(body, "text/html");
  const found: Finding[] = [];
  if (rules["alt"] !== false) {
    doc.querySelectorAll("img").forEach((img, i) => {
      if (!img.getAttribute("alt")?.trim()) found.push({ title: "Image has no alt text", detail: `image ${i + 1} · ${img.getAttribute("src") ?? ""}` });
    });
  }
  if (rules["links"] !== false) {
    doc.querySelectorAll("a").forEach((a) => {
      const text = (a.textContent ?? "").trim().toLowerCase();
      if (!text || ["click here", "here", "read more", "more", "link"].includes(text)) {
        found.push({ title: "Link text is not descriptive", detail: `“${a.textContent?.trim() || "(empty)"}” · ${a.getAttribute("href") ?? ""}` });
      }
    });
  }
  if (rules["headings"] !== false) {
    let last = 1;
    doc.querySelectorAll("h1, h2, h3, h4, h5, h6").forEach((heading) => {
      const level = Number(heading.tagName[1]);
      if (level > last + 1) found.push({ title: `Heading level skipped (h${last} → h${level})`, detail: `“${heading.textContent?.trim()}”` });
      last = level;
    });
  }
  return found;
}

/** What one step does to the post. Actions only say what they would do: this is a test run. */
function runStep(node: WorkflowNode, post: Post, issuesSoFar: number): StepResult {
  const config = node.config ?? {};
  const text = new DOMParser().parseFromString(post.body, "text/html").body.textContent ?? "";
  switch (node.type) {
    case "post-submitted":
      return { status: "success", summary: "Trigger", logs: [`Ran on “${post.title}”`], output: { data: { title: post.title, status: post.status } } };
    case "check-title": {
      const min = Number(config["min"] ?? 10);
      const max = Number(config["max"] ?? 70);
      const n = post.title.trim().length;
      const ok = n >= min && n <= max;
      return {
        status: ok ? "success" : "warning",
        summary: `${n} characters`,
        statusLabel: ok ? "Ran" : n < min ? "Too short" : "Too long",
        findings: ok ? 0 : 1,
        output: ok ? { note: "The title is a good length." } : { items: [{ title: n < min ? `Title is shorter than ${min} characters` : `Title is longer than ${max} characters`, detail: post.title }] },
      };
    }
    case "check-length": {
      const minWords = Number(config["minWords"] ?? 60);
      const n = words(text);
      const ok = n >= minWords;
      return {
        status: ok ? "success" : "warning",
        summary: `${n} words`,
        statusLabel: ok ? "Ran" : "Too short",
        findings: ok ? 0 : 1,
        output: ok ? { note: `${n} words, at least ${minWords} needed.`, data: { words: n } } : { items: [{ title: `Only ${n} words`, detail: `at least ${minWords} needed` }], data: { words: n } },
      };
    }
    case "check-accessibility": {
      const found = accessibilityFindings(post.body, config);
      return {
        status: found.length ? "warning" : "success",
        summary: found.length ? `${found.length} issue${found.length === 1 ? "" : "s"}` : "No issues",
        statusLabel: found.length ? `${found.length} issue${found.length === 1 ? "" : "s"}` : "Ran",
        findings: found.length,
        output: found.length ? { items: found, action: "Open the post" } : { note: "No accessibility issues found." },
      };
    }
    case "has-issues":
      return { status: "success", summary: issuesSoFar ? "Took path Yes" : "Took path No", statusLabel: issuesSoFar ? "Yes" : "No", branch: issuesSoFar ? "Yes" : "No" };
    case "request-changes":
      return { status: "success", summary: "Would move to draft", logs: ["Test run: the post was not changed"] };
    case "publish":
      return { status: "success", summary: "Would publish", logs: ["Test run: the post was not changed"] };
    case "notify":
      return { status: "success", summary: "Would email", logs: [`Subject: ${String(config["subject"] ?? "Your post was reviewed")}`, "Test run: no email was sent"] };
    default:
      return { status: "skipped", summary: "Unknown step" };
  }
}

/**
 * Runs the workflow on a post, step by step from the trigger: each step once, and at a decision the line
 * labelled with its answer. Steps it never reaches are left out, so the run view shows them as skipped.
 */
export async function runWorkflow(graph: WorkflowGraph, post: Post, runNumber: number): Promise<WorkflowRun> {
  const start = performance.now();
  const steps: Record<string, WorkflowRunStep> = {};
  const targets = new Set(graph.edges.map((e) => e.to));
  const queue = graph.nodes.filter((n) => !targets.has(n.id) || n.type === "post-submitted").map((n) => n.id);
  let issues = 0;
  while (queue.length) {
    const id = queue.shift()!;
    if (steps[id]) continue;
    const node = graph.nodes.find((n) => n.id === id);
    if (!node) continue;
    const startedAt = Math.round(performance.now() - start);
    await latency(40 + Math.round(Math.random() * 160)); // like a request
    const { findings = 0, branch, ...result } = runStep(node, post, issues);
    issues += findings;
    steps[id] = { ...result, startedAt, duration: Math.round(performance.now() - start) - startedAt };
    const out = graph.edges.filter((e) => e.from === id);
    const next = branch ? out.filter((e) => (e.label ?? "").toLowerCase() === branch.toLowerCase()) : out;
    queue.push(...(branch && !next.length ? out.slice(branch === "Yes" ? 0 : 1, branch === "Yes" ? 1 : 2) : next).map((e) => e.to));
  }
  const duration = Math.round(performance.now() - start);
  return {
    id: String(runNumber),
    label: `Test run #${runNumber}`,
    status: issues ? { label: "Changes requested", tone: "warning" } : { label: "Ready to publish", tone: "success" },
    meta: `“${post.title}” · ${(duration / 1000).toFixed(1)} s`,
    duration,
    steps,
  };
}
