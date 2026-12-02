import * as React from "react";
import { EditoraEditor } from "@editora/react";
import "@editora/themes/themes/default.css";
import "@editora/plugins/styles.css";
import "../home/live-editor.css";

type Plugin = { name?: string };

type Props = {
  plugins: Plugin[];
  value: string;
  onChange: (html: string) => void;
  toolbar?: { items: string[] };
};

/** One editor instance for a preset. Each preset module passes its own plugins; the page keeps the HTML. */
export function PresetEditor({ plugins, value, onChange, toolbar }: Props) {
  // The editor is uncontrolled here: it starts from the page's HTML and reports changes back.
  const [initial] = React.useState(value);
  return (
    <div className="live-editor pg-editor">
      <EditoraEditor
        defaultValue={initial}
        onChange={onChange}
        plugins={plugins as never}
        toolbar={toolbar as never}
        placeholder="Start writing…"
      />
    </div>
  );
}

/** Plugin names, without the ones registered twice under another export name. */
export function pluginNames(plugins: Plugin[]): string[] {
  return [
    ...new Set(plugins.map((p) => p.name).filter((n): n is string => !!n)),
  ].sort();
}
