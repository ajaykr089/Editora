import { docs, STORYBOOK_URL } from "../data/site";
import { Placeholder } from "./Placeholder";

export default function Components() {
  return (
    <Placeholder
      eyebrow="Components"
      title={
        <>
          Every component, <mark>live</mark>
        </>
      }
      lede="More than 150 React components and their web component twins: forms, data tables, charts, scheduling, overlays and layout."
      phase="phase 3"
      plan={[
        "A gallery generated from components.json, with a live preview of each component.",
        "Filter by category and search by name.",
        "Each card links to its docs page and its Storybook story, and shows its editora add command.",
      ]}
      links={[
        { label: "Read the UI docs", href: docs("ui-react") },
        { label: "Open Storybook", href: STORYBOOK_URL },
      ]}
    />
  );
}
