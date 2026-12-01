import { docs, STORYBOOK_URL } from "../data/site";
import { CopyCommand } from "../shell/CopyCommand";
import { ArrowRight } from "../shell/icons";

// Phase 1 keeps the home page to its opening statement so the shell can be reviewed.
// Phase 2 adds the live editor, proof strip, component mosaic and the rest of the page.
export default function Home() {
  return (
    <div className="frame">
      <section className="page-head home-head" aria-labelledby="home-title">
        <a className="announce" href={docs("whats-new")}>
          <b>New</b> PDF export with PDF/UA tagging <ArrowRight />
        </a>
        <h1 id="home-title">
          A rich text editor and UI kit you can <mark>see working</mark> before
          you install it.
        </h1>
        <p className="lede">
          A framework-agnostic editor with 40+ plugins, and more than 150 React
          components built on the same tokens. MIT licensed, typed, and small
          enough to ship.
        </p>
        <div className="actions">
          <a
            className="btn primary"
            href={docs("getting-started/installation")}
          >
            Get started <ArrowRight />
          </a>
          <a className="btn" href="/components">
            Browse components
          </a>
        </div>
        <CopyCommand command="npm i @editora/react @editora/plugins @editora/themes" />
        <p className="home-note">
          Looking for a specific story? Everything is in the{" "}
          <a href={STORYBOOK_URL}>Storybook playground</a>.
        </p>
      </section>
    </div>
  );
}
