import * as React from "react";
import { EditoraEditor } from "@editora/react";
import {
  BlockquotePlugin,
  BoldPlugin,
  HeadingPlugin,
  HistoryPlugin,
  ItalicPlugin,
  LinkPlugin,
  ListPlugin,
  StrikethroughPlugin,
  UnderlinePlugin,
} from "@editora/plugins/lite";
import { FindReplacePlugin } from "@editora/plugins/find-replace";
import { MarkdownShortcutsPlugin } from "@editora/plugins/markdown-shortcuts";
import "@editora/themes/themes/default.css";
import "@editora/plugins/styles.css";
import "./live-editor.css";
import { heroEditorHtml } from "./doc";

// Created once, outside the component, so the editor is not rebuilt on every render.
const plugins = [
  HeadingPlugin(),
  BoldPlugin(),
  ItalicPlugin(),
  UnderlinePlugin(),
  StrikethroughPlugin(),
  ListPlugin(),
  BlockquotePlugin(),
  LinkPlugin(),
  HistoryPlugin(),
  FindReplacePlugin(),
  MarkdownShortcutsPlugin(),
];

const toolbar = {
  items: [
    "undo",
    "redo",
    "heading",
    "bold",
    "italic",
    "underline",
    "strikethrough",
    "link",
    "bullist",
    "numlist",
    "blockquote",
    "findreplace",
  ],
};

type Props = { focusOnMount: boolean };

/** The real editor, loaded after the page is interactive. Its plugins are what the size figure measures. */
export default function LiveEditor({ focusOnMount }: Props) {
  const wrap = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!focusOnMount) return;
    // Wait for the content area, then put the caret at the end of the document.
    let tries = 0;
    const id = window.setInterval(() => {
      const area = wrap.current?.querySelector<HTMLElement>(
        '[contenteditable="true"]',
      );
      if (area || ++tries > 40) window.clearInterval(id);
      if (!area) return;
      area.focus();
      const range = document.createRange();
      range.selectNodeContents(area);
      range.collapse(false);
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);
    }, 25);
    return () => window.clearInterval(id);
  }, [focusOnMount]);

  return (
    <div ref={wrap} className="live-editor">
      <EditoraEditor
        defaultValue={heroEditorHtml()}
        plugins={plugins}
        toolbar={toolbar}
        placeholder="Start writing…"
      />
    </div>
  );
}
