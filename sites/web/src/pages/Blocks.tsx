import { docs } from "../data/site";
import { Placeholder } from "./Placeholder";

export default function Blocks() {
  return (
    <Placeholder
      eyebrow="Blocks"
      title={
        <>
          Sections you can <mark>copy</mark> in
        </>
      }
      lede="Ready-made page sections and two full admin templates, Copperline and Larkspur, built only from Editora components."
      phase="phase 3"
      plan={[
        "Live previews of each block with a copy-code button.",
        "The Copperline and Larkspur templates, with screenshots taken from their real builds.",
      ]}
      links={[{ label: "Read the blocks docs", href: docs("ui-react/blocks") }]}
    />
  );
}
