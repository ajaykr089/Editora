// The code shown for a live example: taken from previews.tsx itself, so it is always the code that
// renders the tile. The site's own layout classes become plain styles and the imports are rebuilt, so
// the snippet works when pasted into an app.
import raw from "./previews.tsx?raw";

const uiNames = (
  /import \{([^}]*)\} from "@editora\/ui-react"/.exec(raw)?.[1] ?? ""
)
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const LAYOUT: Record<string, string> = {
  "pv-row":
    'style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}',
  "pv-stack": 'style={{ display: "grid", gap: 10 }}',
  "pv-line":
    'style={{ display: "flex", justifyContent: "space-between", gap: 12 }}',
};

export function sourceFor(name: string): string {
  const start = raw.indexOf(`function ${name}Preview(`);
  if (start < 0) return "";
  const end = raw.indexOf("\n}\n", start);
  const body = raw
    .slice(start, end + 2)
    .replace(`function ${name}Preview(`, `export function ${name}Example(`)
    .replace(/className="(pv-[a-z]+)"/g, (m, c: string) => LAYOUT[c] ?? m)
    // Notes in the site's source are for its maintainers, not part of the example.
    .split("\n")
    .filter((line) => !/^\s*\/\//.test(line))
    .join("\n");
  const used = uiNames.filter((n) => new RegExp(`<${n}[\\s/>.]`).test(body));
  const imports = [
    ...(/\bReact\./.test(body) ? ['import * as React from "react";'] : []),
    `import { ${used.join(", ")} } from "@editora/ui-react";`,
  ];
  return `${imports.join("\n")}\n\n${body}\n`;
}
