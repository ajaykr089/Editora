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
import { PresetEditor, pluginNames } from "../PresetEditor";

// The same 11 plugins as the editor on the home page.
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

export const names = pluginNames(plugins);

export default function Essentials(props: {
  value: string;
  onChange: (html: string) => void;
}) {
  return <PresetEditor plugins={plugins} toolbar={toolbar} {...props} />;
}
