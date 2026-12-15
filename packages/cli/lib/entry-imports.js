/* `--write`: adds the stylesheet imports a name needs to the app's entry file (src/main.tsx, app/layout.tsx...), the
 * one edit the CLI otherwise leaves to you. It only ever adds `import '<stylesheet>';` lines that are not in the file
 * yet, after the file's last import (after the directives such as "use client" when there is no import), and leaves
 * everything else as it was. Running it twice changes nothing the second time.
 */
const fs = require("fs");
const path = require("path");

// The end of an import statement: its module specifier, then an optional semicolon.
const IMPORT_END = /(['"])[^'"\n]+\1\s*;?\s*(\/\/.*)?$/;
const DIRECTIVE = /^\s*(['"])use [a-z ]+\1\s*;?\s*$/;

function quoteStyle(text) {
  const match = /^\s*import\b[^\n]*?(['"])[^'"\n]+\1/m.exec(text);
  return match ? match[1] : "'";
}

function semicolons(text) {
  const imports = text.match(/^\s*import\b[^\n]*$/gm) || [];
  if (imports.length === 0) return true;
  return imports.some((line) => /;\s*(\/\/.*)?$/.test(line));
}

/** Where new import lines go: the index of the line after the last top-level import (or directive). */
function insertionLine(lines) {
  let after = 0;
  let inImport = false;
  let sawCode = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    if (inImport) {
      if (IMPORT_END.test(trimmed)) {
        inImport = false;
        after = i + 1;
      }
      continue;
    }
    if (/^import\b/.test(trimmed) && !/^import\s*\(/.test(trimmed)) {
      if (sawCode) break;
      if (IMPORT_END.test(trimmed) && !/\{[^}]*$/.test(trimmed)) after = i + 1;
      else inImport = true;
      continue;
    }
    if (DIRECTIVE.test(trimmed) && !sawCode) {
      after = Math.max(after, i + 1);
      continue;
    }
    if (trimmed === "" || trimmed.startsWith("//") || trimmed.startsWith("/*") || trimmed.startsWith("*") || trimmed.startsWith("*/")) continue;
    sawCode = true;
  }
  return after;
}

/**
 * Plans (and unless dryRun, makes) the edit. Returns { file, added: string[], skipped: string[], reason? }.
 * reason is set when nothing could be written: no entry file found, or a kind of file it does not edit.
 */
function writeStyleImports({ projectDir, entry, styles, dryRun = false }) {
  if (!entry) return { file: null, added: [], skipped: styles, reason: "no entry file found" };
  const file = path.join(projectDir, entry);
  if (!fs.existsSync(file)) return { file: entry, added: [], skipped: styles, reason: `${entry} does not exist` };
  if (!/\.(m?[jt]sx?|astro)$/.test(entry)) return { file: entry, added: [], skipped: styles, reason: `${entry} is not a script` };

  const text = fs.readFileSync(file, "utf8");
  const missing = styles.filter((style) => !new RegExp(`(['"])${style.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}\\1`).test(text));
  const skipped = styles.filter((style) => !missing.includes(style));
  if (missing.length === 0) return { file: entry, added: [], skipped };

  const newline = text.includes("\r\n") ? "\r\n" : "\n";
  let lines = text.split(/\r?\n/);
  let offset = 0;
  if (entry.endsWith(".astro")) {
    // Imports go in the frontmatter, between the --- fences; a file without one gets one.
    if (lines[0].trim() !== "---") lines = ["---", "---", ...lines];
    const close = lines.indexOf("---", 1);
    const body = lines.slice(1, close);
    offset = 1 + insertionLine(body);
  } else {
    offset = insertionLine(lines);
  }
  // Before the app's own stylesheet (import './index.css'), so the app's CSS still comes last and wins.
  const region = lines.slice(entry.endsWith(".astro") ? 1 : 0, offset);
  const ownCss = region.findIndex((line) => /^\s*import\s+(['"])\.{1,2}\/[^'"]+\.(css|scss|sass|less)\1/.test(line));
  if (ownCss >= 0) offset = (entry.endsWith(".astro") ? 1 : 0) + ownCss;
  const quote = quoteStyle(text);
  const semi = semicolons(text) ? ";" : "";
  const added = missing.map((style) => `import ${quote}${style}${quote}${semi}`);
  lines.splice(offset, 0, ...added);
  if (!dryRun) fs.writeFileSync(file, lines.join(newline));
  return { file: entry, added, skipped };
}

module.exports = { writeStyleImports, insertionLine };
