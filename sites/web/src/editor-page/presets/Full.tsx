import * as all from "@editora/plugins";
import { PresetEditor, pluginNames } from "../PresetEditor";

// Every plugin in the package except real-time collaboration, which needs a sync server to talk to.
const plugins = Object.entries(all)
  .filter(
    ([key, value]) =>
      key.endsWith("Plugin") &&
      key !== "CollaborationPlugin" &&
      typeof value === "function",
  )
  .map(([, factory]) => (factory as () => { name?: string })());

export const names = pluginNames(plugins);

export default function Full(props: {
  value: string;
  onChange: (html: string) => void;
}) {
  return <PresetEditor plugins={plugins} {...props} />;
}
