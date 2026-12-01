import { docs } from "../data/site";
import { Placeholder } from "./Placeholder";

export default function Themes() {
  return (
    <Placeholder
      eyebrow="Themes"
      title={
        <>
          Make it <mark>yours</mark>
        </>
      }
      lede="Pick a colour, a radius and a type scale, watch the components follow, and copy the CSS."
      phase="phase 4"
      plan={[
        "A token editor with a live component preview.",
        "Light and dark output you can copy as CSS variables.",
      ]}
      links={[{ label: "Theming guide", href: docs("guide/theming") }]}
    />
  );
}
