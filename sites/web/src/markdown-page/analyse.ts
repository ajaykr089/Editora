// Reads a markdown document line by line for the side panel: its outline, a few counts, and mistakes that
// render without an error (a link that goes nowhere, a code fence that swallows the rest of the page).
// It is not a markdown parser. Code, front matter and comments are blanked first, so nothing in them counts.

export type Heading = {
  level: number;
  text: string;
  /** 0-based line in the document. */
  line: number;
  /** The anchor GitHub gives the heading. */
  slug: string;
};

export type Problem = { line: number; message: string };

export type Analysis = {
  headings: Heading[];
  problems: Problem[];
  words: number;
  minutes: number;
  links: number;
  images: number;
};

const WORDS_PER_MINUTE = 220;

const blank = (s: string) => " ".repeat(s.length);

/** The text a reader sees: link text without its address, no emphasis marks, no tags. */
export function plainText(markdown: string): string {
  return markdown
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[\^[^\]]+\]/g, "")
    .replace(/\[([^\]]*)\](?:\([^)]*\)|\[[^\]]*\])/g, "$1")
    .replace(/<\/?[a-z][^>]*>/gi, "")
    .replace(/(\*\*|__|~~|\*|`+)/g, "")
    .replace(/(^|\s)_([^_]+)_(?=\s|$|[.,;:!?])/g, "$1$2")
    .replace(/\\([\\`*_{}[\]()#+.!~$|-])/g, "$1")
    .trim();
}

/** Makes heading anchors the way GitHub does, numbering repeats. */
export function createSlugger() {
  const seen = new Map<string, number>();
  return (text: string): string => {
    const base = text
      .toLowerCase()
      .trim()
      .replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, "")
      .replace(/\s/g, "-");
    let slug = base;
    let n = seen.get(base) ?? 0;
    while (n > 0 && seen.has(`${base}-${n}`)) n += 1;
    if (seen.has(base)) {
      n = Math.max(n, 1);
      slug = `${base}-${n}`;
      seen.set(slug, 1);
      seen.set(base, n + 1);
    } else {
      seen.set(base, 1);
    }
    return slug;
  };
}

type Scan = {
  /** Every line, with code, front matter and comments replaced by spaces. */
  lines: string[];
  /** The line of a code fence that is never closed. */
  openFence: number | null;
};

function scan(text: string): Scan {
  const lines = text.split("\n");
  let openFence: number | null = null;
  let start = 0;

  // Front matter: a block between two --- lines at the very start, whose first line looks like YAML.
  if (/^---[ \t]*$/.test(lines[0] ?? "")) {
    const end = lines.findIndex(
      (l, i) => i > 0 && /^(---|\.\.\.)[ \t]*$/.test(l),
    );
    const first = lines.slice(1, end).find((l) => l.trim() !== "");
    if (end > 0 && first && /^\s*(#|-\s|["']?[\w.-]+["']?\s*:)/.test(first)) {
      for (let i = 0; i <= end; i += 1) lines[i] = "";
      start = end + 1;
    }
  }

  let fence: { char: string; size: number; line: number } | null = null;
  let comment = false;
  let previousBlank = true;
  let inList = false;
  let indentedCode = false;
  for (let i = start; i < lines.length; i += 1) {
    let line = lines[i];
    if (fence) {
      const close = /^[\s>]*(`{3,}|~{3,})\s*$/.exec(line);
      lines[i] = "";
      if (close && close[1][0] === fence.char && close[1].length >= fence.size)
        fence = null;
      continue;
    }
    if (comment) {
      const end = line.indexOf("-->");
      if (end === -1) {
        lines[i] = "";
        continue;
      }
      line = blank(line.slice(0, end + 3)) + line.slice(end + 3);
      comment = false;
    }

    const isBlank = line.trim() === "";
    const indented = /^( {4,}|\t)/.test(line);
    if (!isBlank && !indented)
      inList =
        /^\s*([-*+]|\d+[.)])\s/.test(line) || (inList && /^\s/.test(line));
    indentedCode =
      !isBlank && indented && !inList && (previousBlank || indentedCode);
    previousBlank = isBlank;
    if (indentedCode) {
      lines[i] = "";
      continue;
    }

    const open = /^[\s>]*(?:(?:[-*+]|\d+[.)])\s+)?(`{3,}|~{3,})(.*)$/.exec(
      line,
    );
    if (open && !(open[1][0] === "`" && open[2].includes("`"))) {
      fence = { char: open[1][0], size: open[1].length, line: i };
      lines[i] = "";
      continue;
    }

    line = line
      .replace(/(`+)(?!`)(.*?[^`])\1(?!`)/g, blank)
      .replace(/<!--.*?-->/g, blank);
    const start2 = line.indexOf("<!--");
    if (start2 !== -1) {
      line = line.slice(0, start2);
      comment = true;
    }
    lines[i] = line;
  }
  if (fence) openFence = fence.line;
  return { lines, openFence };
}

const cells = (row: string) =>
  row
    .trim()
    .replace(/^\|/, "")
    .replace(/(^|[^\\])\|$/, "$1")
    .split(/(?<!\\)\|/).length;

const key = (label: string) => label.trim().toLowerCase().replace(/\s+/g, " ");

const countWords = (text: string) => {
  // Languages written without spaces have no words to split on; count their characters instead.
  const cjk =
    text.match(
      /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/gu,
    )?.length ?? 0;
  const rest = text
    .replace(
      /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/gu,
      " ",
    )
    .match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}'’_-]*/gu)?.length;
  return cjk + (rest ?? 0);
};

export function analyse(text: string): Analysis {
  const source = text.split("\n");
  const { lines, openFence } = scan(text);
  const headings: Heading[] = [];
  const problems: Problem[] = [];
  const slugOf = createSlugger();
  const report = (line: number, message: string) =>
    problems.push({ line, message });

  const addHeading = (level: number, line: number, raw: string) => {
    const label = plainText(raw);
    if (!label && !/!\[/.test(raw)) {
      report(line, "This heading is empty.");
      return;
    }
    const previous = headings[headings.length - 1];
    if (previous && level > previous.level + 1)
      report(line, `Heading level jumps from H${previous.level} to H${level}.`);
    if (level === 1 && headings.some((h) => h.level === 1))
      report(line, "A second H1. A page usually has one.");
    headings.push({
      level,
      text: label || "Image",
      line,
      slug: slugOf(label),
    });
  };

  // Definitions can come after their use, so collect them first.
  const references = new Set<string>();
  const notes = new Map<string, number>();
  lines.forEach((line, i) => {
    const note = /^ {0,3}\[\^([^\]]+)\]:/.exec(line);
    if (note) notes.set(key(note[1]), i);
    else {
      const ref = /^ {0,3}\[([^\]^][^\]]*)\]:\s*\S/.exec(line);
      if (ref) references.add(key(ref[1]));
    }
  });

  let links = 0;
  let images = 0;
  const usedNotes = new Set<string>();
  const anchors: { line: number; target: string }[] = [];
  let tableColumns = 0;

  lines.forEach((line, i) => {
    // Headings use the original line, so `code` in one still shows in the outline.
    const atx = /^ {0,3}(#{1,6})(?:[ \t]+(.*))?$/.exec(line);
    if (atx) {
      const raw = /^ {0,3}#{1,6}(?:[ \t]+(.*))?$/.exec(source[i]);
      addHeading(
        atx[1].length,
        i,
        (raw?.[1] ?? "").replace(/(^|[ \t]+)#+[ \t]*$/, ""),
      );
    } else if (/^ {0,3}(#{2,6}[^#\s]|#\p{Lu}\p{L}*\s)/u.test(line)) {
      report(i, "Add a space after # to make this a heading.");
    } else if (/^ {0,3}(=+|-+)[ \t]*$/.test(line) && i > 0) {
      const above = lines[i - 1];
      if (
        above.trim() !== "" &&
        !/^ {0,3}(#{1,6}\s|>|[-*+]\s|\d+[.)]\s|\|)/.test(above) &&
        !/^\s{4,}/.test(above) &&
        !(tableColumns > 0)
      )
        addHeading(line.trim()[0] === "=" ? 1 : 2, i - 1, source[i - 1]);
    }

    // Tables: the row of dashes starts one, and every row should have as many cells as its header.
    if (
      /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(line) &&
      line.includes("|") &&
      (lines[i - 1] ?? "").includes("|")
    ) {
      tableColumns = cells(line);
      if (cells(source[i - 1]) !== tableColumns)
        report(
          i,
          "The table header and the row of dashes have different numbers of columns, so this is not shown as a table.",
        );
    } else if (tableColumns > 0) {
      if (!line.trim() || !line.includes("|")) tableColumns = 0;
      else if (cells(line) > tableColumns)
        report(
          i,
          `This row has ${cells(line)} cells and its table has ${tableColumns} columns, so the extra cells are not shown.`,
        );
    }

    for (const m of line.matchAll(
      /(!?)\[((?:[^[\]]|\[[^\]]*\])*)\]\(\s*(<[^>]*>|[^()\s]*(?:\([^()]*\)[^()\s]*)*)(?:\s+["'(][^)]*)?\s*\)/g,
    )) {
      const target = m[3].replace(/^<|>$/g, "");
      // An image inside a link's text ([![alt](src)](url)) is part of that match, so look inside it too.
      const inner = [...m[2].matchAll(/!\[([^\]]*)\]/g)];
      images += inner.length;
      if (inner.some((x) => !x[1].trim()))
        report(i, "This image has no description (alt text).");
      if (m[1]) {
        images += 1;
        if (!m[2].trim())
          report(i, "This image has no description (alt text).");
        if (!target) report(i, "This image has no address.");
      } else {
        links += 1;
        if (!target) report(i, "This link has no address.");
        else if (!m[2].trim()) report(i, "This link has no text.");
        if (target.startsWith("#") && target.length > 1)
          anchors.push({ line: i, target: target.slice(1) });
      }
    }

    if (!/^ {0,3}\[[^\]]+\]:/.test(line))
      for (const m of line.matchAll(/!?\[([^\]]+)\]\[([^\]]*)\]/g)) {
        const label = m[2] || m[1];
        links += 1;
        if (!references.has(key(label)))
          report(i, `No address is defined for the reference [${label}].`);
      }

    for (const m of line.matchAll(/\[\^([^\]\s]+)\](?!:)/g)) {
      usedNotes.add(key(m[1]));
      if (!notes.has(key(m[1])))
        report(i, `The footnote [^${m[1]}] has no note.`);
    }
  });

  for (const [label, line] of notes)
    if (!usedNotes.has(label))
      report(line, `Nothing refers to the footnote [^${label}].`);

  const slugs = new Set(headings.map((h) => h.slug));
  const ownIds = new Set(
    [...text.matchAll(/\s(?:id|name)=["']([^"']+)["']/g)].map((m) => m[1]),
  );
  for (const { line, target } of anchors) {
    let id = target;
    try {
      id = decodeURIComponent(target);
    } catch {
      // Not valid percent-encoding: compare it as written.
    }
    if (!slugs.has(id) && !ownIds.has(id))
      report(line, `No heading matches the link #${id}.`);
  }

  if (openFence !== null)
    report(
      openFence,
      "This code block is never closed, so everything after it is shown as code.",
    );

  problems.sort((a, b) => a.line - b.line);
  const words = countWords(lines.map(plainText).join("\n"));
  return {
    headings,
    problems,
    words,
    minutes:
      words === 0 ? 0 : Math.max(1, Math.round(words / WORDS_PER_MINUTE)),
    links,
    images,
  };
}

/** A nested list of links to the headings, leaving out the H1 (the page's own title). */
export function contentsList(headings: Heading[]): string {
  const listed = headings.filter((h) => h.level > 1);
  const top = Math.min(...listed.map((h) => h.level));
  return listed
    .map(
      (h) =>
        `${"  ".repeat(h.level - top)}- [${h.text.replace(/([[\]\\])/g, "\\$1")}](#${h.slug})`,
    )
    .join("\n");
}
