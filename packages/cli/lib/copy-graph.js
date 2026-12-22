/* The pure parts of copying: names, the import graph, where a file goes and how it is rewritten. No Node imports, so
 * the hosted MCP server (a Cloudflare Worker) uses the same code as `editora add --copy`. Paths are POSIX unless a
 * `path` module is passed (the CLI passes Node's, so Windows paths keep working).
 */

const posix = {
  sep: "/",
  join(...parts) {
    return posix.normalize(parts.filter((part) => part !== "").join("/"));
  },
  normalize(value) {
    const absolute = value.startsWith("/");
    const out = [];
    for (const part of value.split("/")) {
      if (!part || part === ".") continue;
      if (part === "..") {
        if (out.length && out[out.length - 1] !== "..") out.pop();
        else if (!absolute) out.push("..");
      } else out.push(part);
    }
    return (absolute ? "/" : "") + out.join("/") || (absolute ? "/" : ".");
  },
  dirname(value) {
    const index = value.lastIndexOf("/");
    return index < 0 ? "." : index === 0 ? "/" : value.slice(0, index);
  },
  relative(from, to) {
    const a = posix.normalize(from).split("/").filter(Boolean);
    const b = posix.normalize(to).split("/").filter(Boolean);
    let i = 0;
    while (i < a.length && i < b.length && a[i] === b[i]) i++;
    return [...a.slice(i).map(() => ".."), ...b.slice(i)].join("/");
  },
};

/** obj[key] only when obj has key itself: names come from users and AI tools, and "constructor" or "__proto__" must
 * not find Object.prototype. */
function own(obj, key) {
  return obj && Object.prototype.hasOwnProperty.call(obj, key) ? obj[key] : undefined;
}

function toPascal(name) {
  return String(name)
    .replace(/^ui-/, "")
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((part) => part[0].toUpperCase() + part.slice(1))
    .join("");
}

function toKebab(name) {
  return String(name)
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/([A-Z])([A-Z][a-z])/g, "$1-$2")
    .toLowerCase()
    .replace(/^ui-/, "");
}

/** The root files for a name: the React component (when React is wanted) and/or the custom element. */
function rootsFor(index, name, { react }) {
  const blockName = String(name).toLowerCase();
  const block = own(index.blocks, blockName);
  // A page block (block-login). A component whose name starts with block- (BlockControls) is not one.
  if (block) return { roots: [block.file], label: blockName, block: true };
  if (/^block-/.test(blockName) && !own(index.react, toPascal(name)) && !own(index.elements, `ui-${toKebab(name)}`)) {
    return { roots: [], label: blockName, block: true };
  }
  const pascal = toPascal(name);
  const kebab = toKebab(name);
  const roots = [];
  const reactFile = own(index.react, pascal);
  const elementFile = own(index.elements, `ui-${kebab}`);
  if (react && reactFile) roots.push(reactFile);
  else if (elementFile) roots.push(elementFile);
  else if (reactFile) roots.push(reactFile);
  return { roots, label: react && reactFile ? pascal : elementFile ? `ui-${kebab}` : pascal };
}

function closure(index, roots) {
  const seen = new Set();
  const queue = [...roots];
  while (queue.length) {
    const file = queue.shift();
    if (seen.has(file) || !own(index.files, file)) continue;
    seen.add(file);
    queue.push(...index.files[file].imports);
  }
  return [...seen].sort();
}

function destinationOf(file, dir, path = posix) {
  // ui-core/src/components/ui-button.ts -> <dir>/core/components/ui-button.ts
  // ui-react/blocks/block-login.tsx    -> <dir>/blocks/block-login.tsx
  // Any other registry's file keeps its own path:   components/Button.tsx -> <dir>/components/Button.tsx
  const [pkg, root, ...rest] = file.split("/");
  if (pkg === "ui-react" && root === "blocks") return path.join(dir, "blocks", ...rest);
  if (pkg === "ui-core" && root === "src") return path.join(dir, "core", ...rest);
  if (pkg === "ui-react" && root === "src") return path.join(dir, "react", ...rest);
  return path.join(dir, ...file.split("/"));
}

/** Rewrites one file for its new home: @editora/ui-core imports become relative, element names get the prefix. */
function transform(file, text, { dir, destination, tags, prefix, index, path = posix }) {
  let out = text;
  // 1. `@editora/ui-core/<entry>` (from React wrappers) -> a relative import of the copied file.
  out = out.replace(/(['"])@editora\/ui-core\/([a-z0-9-]+)\1/g, (match, quote, entry) => {
    const target = [`ui-core/src/standalone/${entry}.ts`, `ui-core/src/${entry}.ts`].find((candidate) => own(index.files, candidate));
    if (!target) return match;
    let rel = path.relative(path.dirname(destination), destinationOf(target, dir, path)).split(path.sep).join("/");
    rel = rel.replace(/\.tsx?$/, "");
    if (!rel.startsWith(".")) rel = `./${rel}`;
    return `${quote}${rel}${quote}`;
  });
  // 2. Element names. Module specifiers are set aside first: files stay named ui-*.ts, so their paths must not change.
  if (prefix !== "ui" && tags.length) {
    const held = [];
    out = out.replace(/(\bfrom\s*|\bimport\s*\(?\s*)(['"])([^'"\n]+)\2/g, (match) => {
      held.push(match);
      return `\u0000${held.length - 1}\u0000`;
    });
    const names = tags.map((tag) => tag.slice(3)).sort((a, b) => b.length - a.length).map((name) => name.replace(/[-]/g, "\\-"));
    const pattern = new RegExp(`(?<![\\w-])ui-(${names.join("|")})(?![\\w-])`, "g");
    out = out.replace(pattern, `${prefix}-$1`);
    out = out.replace(/\u0000(\d+)\u0000/g, (_, n) => held[Number(n)]);
  }
  return out;
}

module.exports = { own, posix, toPascal, toKebab, rootsFor, closure, destinationOf, transform };
