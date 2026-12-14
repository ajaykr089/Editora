/**
 * Puts an "Add it" box (src/components/AddWithCli) under the title of every @editora/ui-react component page, guide
 * and API reference alike, so each page says how to get the component: install, copy the source, or the shadcn CLI.
 * The page's file name is the component's CLI name (docs/ui-react/interactive/radio-group.md -> radio-group);
 * pages whose name the CLI does not know get nothing.
 */
import path from "path";
import { cliNames } from "./cliNames";

type Node = { type: string; depth?: number; children?: Node[]; [key: string]: unknown };

export default function addWithCli() {
  const names = cliNames();
  return (tree: Node, file: { path?: string; history?: string[] }) => {
    const source = file.path || (file.history && file.history[file.history.length - 1]) || "";
    const normalized = source.split(path.sep).join("/");
    if (!/\/docs\/ui-react\//.test(normalized) || /\/versioned_docs\//.test(normalized)) return;
    const entry = names.get(path.basename(normalized).replace(/\.mdx?$/, ""));
    if (!entry || !tree.children) return;
    // Docusaurus wraps the page's H1 in a <header> JSX element before user plugins run (mdx-loader's contentTitle).
    const isTitle = (node: Node) => node.type === "heading" && node.depth === 1;
    const title = tree.children.findIndex(
      (node) =>
        isTitle(node) || (node.type === "mdxJsxFlowElement" && node.name === "header" && (node.children || []).some(isTitle)),
    );
    if (title < 0) return;
    const attribute = (name: string, value: string) => ({ type: "mdxJsxAttribute", name, value });
    tree.children.splice(title + 1, 0, {
      type: "mdxJsxFlowElement",
      name: "AddWithCli",
      attributes: [attribute("name", entry.name), ...(entry.copy ? [attribute("copy", "true")] : [])],
      children: [],
    });
  };
}
