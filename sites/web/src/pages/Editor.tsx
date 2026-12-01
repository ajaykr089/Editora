import { docs } from "../data/site";
import { Placeholder } from "./Placeholder";

export default function Editor() {
  return (
    <Placeholder
      eyebrow="Editor"
      title={
        <>
          Try the editor <mark>before</mark> you install it
        </>
      }
      lede="Switch between the lite, full and enterprise plugin presets and see the bundle size change with them."
      phase="phase 4"
      plan={[
        "A live editor with a preset switcher and a plugin list you can toggle.",
        "Measured bundle size for each preset.",
        "Track changes, comments, find and replace, and markdown shortcuts in one document.",
      ]}
      links={[
        { label: "Quick start", href: docs("getting-started/quick-start") },
        { label: "Browse plugins", href: docs("packages/plugins") },
      ]}
    />
  );
}
