import * as React from "react";
import { highlight } from "../shell/highlight";
import type { SiteMeta } from "../shell/Layout";
import { docs } from "../data/site";

// Renders the small part of Markdown the guides use: ## headings, paragraphs, lists, tables, fenced code, and
// bold, italic, code and links inside text. The guides are our own files, so this is not a general parser.

/** Fills in measured numbers and the docs address. Also used for the .md copies (scripts/ai-files.mjs). */
export function fillGuide(source: string, presets: SiteMeta["presets"]) {
  return source
    .replace(/\{\{(\w+)\.(count|kb)\}\}/g, (_, id: string, key: "count" | "kb") =>
      String(presets?.[id]?.[key] ?? "n/a"),
    )
    .replace(/\]\(docs:([^)]+)\)/g, (_, path: string) => `](${docs(path)})`);
}

export const slugify = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

export const headingsOf = (source: string) =>
  source
    .replace(/^```[\s\S]*?^```/gm, "")
    .split("\n")
    .filter((l) => l.startsWith("## "))
    .map((l) => l.slice(3));

function inline(text: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  const pattern =
    /`([^`]+)`|\*\*([\s\S]+?)\*\*|\*([^*]+)\*|\[([^\]]+)\]\(([^)]+)\)/g;
  let last = 0;
  for (const m of text.matchAll(pattern)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const key = m.index;
    if (m[1]) out.push(<code key={key}>{m[1]}</code>);
    else if (m[2]) out.push(<strong key={key}>{inline(m[2])}</strong>);
    else if (m[3]) out.push(<em key={key}>{m[3]}</em>);
    else
      out.push(
        <a key={key} href={m[5]}>
          {inline(m[4])}
        </a>,
      );
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

const cells = (row: string) =>
  row
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((c) => c.trim());

export function GuideBody({ source }: { source: string }) {
  const lines = source.trim().split("\n");
  const out: React.ReactNode[] = [];
  let section = "";
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const key = i;
    if (!line.trim()) {
      i++;
    } else if (line.startsWith("```")) {
      const code: string[] = [];
      for (i++; i < lines.length && !lines[i].startsWith("```"); i++)
        code.push(lines[i]);
      i++;
      out.push(
        // Focusable so the code can be scrolled with the keyboard.
        <pre key={key} className="cv-pre" tabIndex={0} role="region" aria-label={`Code: ${section}`}>
          <code>{highlight(code.join("\n"))}</code>
        </pre>,
      );
    } else if (line.startsWith("## ")) {
      section = line.slice(3);
      out.push(
        <h2 key={key} id={slugify(section)}>
          {inline(section)}
        </h2>,
      );
      i++;
    } else if (line.startsWith("|")) {
      const rows: string[][] = [];
      for (; i < lines.length && lines[i].startsWith("|"); i++)
        rows.push(cells(lines[i]));
      const [head, , ...body] = rows;
      out.push(
        <div key={key} className="guide-table" tabIndex={0} role="region" aria-label={`Table: ${section}`}>
          <table>
            <thead>
              <tr>
                {head.map((c) => (
                  <th key={c} scope="col">
                    {inline(c)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {body.map((row) => (
                <tr key={row[0]}>
                  {row.map((c, n) =>
                    n === 0 ? (
                      <th key={n} scope="row">
                        {inline(c)}
                      </th>
                    ) : (
                      <td key={n}>{inline(c)}</td>
                    ),
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
    } else if (/^(- |\d+\. )/.test(line)) {
      const marker = /^(- |\d+\. )/;
      const items: string[] = [];
      for (; i < lines.length && marker.test(lines[i]); i++)
        items.push(lines[i].replace(marker, ""));
      const List = line.startsWith("- ") ? "ul" : "ol";
      out.push(
        <List key={key}>
          {items.map((item) => (
            <li key={item}>{inline(item)}</li>
          ))}
        </List>,
      );
    } else {
      const text: string[] = [];
      for (; i < lines.length && lines[i].trim(); i++) text.push(lines[i]);
      out.push(<p key={key}>{inline(text.join(" "))}</p>);
    }
  }
  return <>{out}</>;
}
