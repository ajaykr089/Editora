import { guides, guidePath, showDate } from "../guides";
import { ArrowRight } from "../shell/icons";
import "../guides/guides.css";

export default function Guides() {
  return (
    <div className="frame guide">
      <header className="page-head">
        <span className="eyebrow">Guides</span>
        <h1>What we learned building a text editor</h1>
        <p className="lede">
          Practical guides to rich text on the web: pasting, storage, browsers,
          accessibility, size and colour. They help with any editor, not only
          ours.
        </p>
      </header>
      <ul className="guide-list">
        {guides.map((g) => (
          <li key={g.slug}>
            <h2>
              <a href={guidePath(g.slug)}>
                {g.title} <ArrowRight />
              </a>
            </h2>
            <p>{g.description}</p>
            <p className="guide-by">
              <time dateTime={g.updated}>{showDate(g.updated)}</time>
              {` · ${g.minutes} minute read`}
            </p>
          </li>
        ))}
      </ul>
      <section className="guide-method" aria-labelledby="method">
        <h2 id="method">How these guides are made</h2>
        <p>
          Every result comes from a test we ran: in real browser engines, or
          with the open-source packages in this project. Each guide shows its
          test input or names its source, so you can repeat the test. Where a
          sample was made by hand, the guide says so.
        </p>
        <p>
          The guides mention our own tools where we used them. They also say
          when a plain text box, another format or a spreadsheet is the better
          choice. Looking for installation steps or the API instead? Those are in
          the <a href="https://docs.editorakit.dev/docs/intro">documentation</a>.
        </p>
      </section>
    </div>
  );
}
