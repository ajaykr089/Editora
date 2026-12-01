import * as React from "react";
import { CommandPalette } from "@editora/ui-react/CommandPalette";
import { searchIndex } from "../data/search";

type Props = { open: boolean; onClose: () => void };

export default function SearchPalette({ open, onClose }: Props) {
  const go = (href: string | undefined) => {
    if (!href) return;
    onClose();
    window.location.assign(href);
  };

  return (
    <CommandPalette
      className="search-palette"
      open={open}
      placeholder="Search pages, docs and packages"
      emptyText="Nothing matches. Try a component or package name."
      onOpenChange={({ open: next }) => {
        if (!next) onClose();
      }}
      onSelect={({ value }) => go(value)}
    >
      {searchIndex.map((entry) => (
        <CommandPalette.Item
          key={`${entry.group}:${entry.label}`}
          value={entry.href}
          // No `label` prop: ui-core's command list ignores keywords whenever an item has a label,
          // so the label goes into the keywords instead.
          keywords={[entry.label, entry.group, entry.hint, entry.keywords]
            .filter(Boolean)
            .join(" ")}
        >
          <span className="sp-item">
            <span className="sp-label">{entry.label}</span>
            <span className="sp-hint">{entry.hint ?? entry.group}</span>
          </span>
        </CommandPalette.Item>
      ))}
    </CommandPalette>
  );
}
