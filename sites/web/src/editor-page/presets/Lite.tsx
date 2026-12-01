import * as lite from "@editora/plugins/lite";
import { PresetEditor, pluginNames } from "../PresetEditor";

// Every plugin in the lite entry, with its default options. The toolbar is left to the editor, which
// shows each plugin's buttons and folds what does not fit into a menu.
const plugins = Object.entries(lite)
  .filter(
    ([key, value]) => key.endsWith("Plugin") && typeof value === "function",
  )
  .map(([, factory]) => (factory as () => { name?: string })());

export const names = pluginNames(plugins);

export default function Lite(props: {
  value: string;
  onChange: (html: string) => void;
}) {
  return <PresetEditor plugins={plugins} {...props} />;
}
