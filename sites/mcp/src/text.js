/* Text helpers shared by the docs index build (scripts/build.mjs) and the Worker's search. */

const STOP = new Set(
  "a an and are as at be but by can do does for from has have how i if in into is it its of on or so that the their then there these this to too use used using was we what when where which while who why will with you your".split(" "),
);

/** One word as the index keeps it: lowercase, simple plurals folded (components -> component, libraries -> library). */
export function stem(word) {
  if (word.length > 4 && word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (word.length > 3 && word.endsWith("s") && !word.endsWith("ss") && !word.endsWith("us")) return word.slice(0, -1);
  return word;
}

/** The index terms of a text. CamelCase names give their parts and the whole (DatePicker -> date, picker, datepicker). */
export function terms(text) {
  const out = [];
  for (const raw of String(text).match(/[A-Za-z0-9][A-Za-z0-9]*/g) || []) {
    const lower = raw.toLowerCase();
    const parts = raw.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/([A-Z])([A-Z][a-z])/g, "$1 $2").toLowerCase().split(" ");
    for (const word of parts.length > 1 ? [lower, ...parts] : [lower]) {
      if (word.length < 2 || STOP.has(word) || /^\d+$/.test(word)) continue;
      out.push(stem(word));
    }
  }
  return out;
}

/** Front matter (simple `key: value` lines) and the body after it. */
export function frontMatter(text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text);
  if (!match) return { data: {}, body: text };
  const data = {};
  for (const line of match[1].split(/\r?\n/)) {
    const pair = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(line);
    if (pair) data[pair[1]] = pair[2].trim().replace(/^(['"])(.*)\1$/, "$2");
  }
  return { data, body: text.slice(match[0].length) };
}

/** A docs page as Markdown for an assistant: no front matter, MDX comments or MDX import/export lines. */
export function cleanMarkdown(text) {
  const { body } = frontMatter(text);
  let fenced = false;
  const lines = [];
  for (const line of body.replace(/\{\/\*[\s\S]*?\*\/\}\n?/g, "").split("\n")) {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    if (!fenced && /^(import|export)\s.+(from\s+['"].+['"]|;)\s*$/.test(line)) continue;
    lines.push(line);
  }
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}
