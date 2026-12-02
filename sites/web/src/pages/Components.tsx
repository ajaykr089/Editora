import data from "../data/components.generated.json";
import { docs, STORYBOOK_URL } from "../data/site";
import { ArrowUpRight } from "../shell/icons";
import { ComponentIndex, LivePreviews } from "../components-page/Gallery";
import "../components-page/gallery.css";

export default function Components() {
  return (
    <div className="frame gallery">
      <header className="page-head">
        <span className="eyebrow">
          Components · @editora/ui-react {data.uiReactVersion}
        </span>
        <h1>
          {data.count} React UI components, <mark>live</mark>
        </h1>
        <p className="lede">
          {data.count} React components, each also available as a web component
          from @editora/ui-core. Add one with the CLI, or import it from the
          package.
        </p>
        <div className="actions">
          <a className="btn primary" href={docs("ui-react")}>
            Read the UI docs
          </a>
          <a className="btn" href={STORYBOOK_URL}>
            Open Storybook <ArrowUpRight />
          </a>
        </div>
      </header>
      <LivePreviews />
      <ComponentIndex />
    </div>
  );
}
