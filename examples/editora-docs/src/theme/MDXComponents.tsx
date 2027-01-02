import React from "react";
import MDXComponents from "@theme-original/MDXComponents";
import AddWithCli from "@site/src/components/AddWithCli";

// Markdown tables that are wider than the page scroll sideways. A plain <table> cannot take focus, so
// keyboard users could not scroll it; the wrapper is a focusable region. Each region is named after the
// heading above it (regions on one page need different names), once the page is in the browser.
function Table(props: React.ComponentProps<"table">): JSX.Element {
  const ref = React.useRef<HTMLDivElement>(null);
  const [label, setLabel] = React.useState("Table");

  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const all = Array.from(document.querySelectorAll<HTMLElement>("article .table-scroll"));
    const index = all.indexOf(el) + 1;
    let node: Element | null = el;
    let heading = "";
    while (node && !heading) {
      let prev = node.previousElementSibling;
      while (prev && !/^H[1-6]$/.test(prev.tagName)) prev = prev.previousElementSibling;
      if (prev) heading = (prev.textContent || "").replace(/#$/, "").trim();
      node = node.parentElement;
      if (node?.tagName === "ARTICLE") break;
    }
    setLabel(heading ? `${heading}, table ${index}` : `Table ${index}`);
  }, []);

  return (
    <div ref={ref} className="table-scroll" role="region" aria-label={label} tabIndex={0}>
      <table {...props} />
    </div>
  );
}

// The boxes of a "- [ ]" list have no label of their own, so a screen reader would only say "checkbox".
function Input(props: React.ComponentProps<"input">): JSX.Element {
  const label = props.type === "checkbox" ? (props.checked ? "Done" : "Not done") : undefined;
  return <input aria-label={label} {...props} />;
}

export default { ...MDXComponents, table: Table, input: Input, AddWithCli };
