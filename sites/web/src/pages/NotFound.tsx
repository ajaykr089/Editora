import { ArrowRight } from "../shell/icons";

export default function NotFound() {
  return (
    <div className="frame">
      <div className="page-head">
        <span className="eyebrow">404</span>
        <h1>
          This page was <span className="del-word">moved</span>{" "}
          <mark>or never existed</mark>
        </h1>
        <p className="lede">
          Search with ⌘K or Ctrl+K, or start from the home page.
        </p>
        <div className="actions">
          <a className="btn primary" href="/">
            Go to the home page <ArrowRight />
          </a>
        </div>
      </div>
    </div>
  );
}
