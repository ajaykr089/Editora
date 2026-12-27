import { DOCS_URL, footerColumns } from "../data/site";
import { CopyCommand } from "./CopyCommand";
import { EditoraMark } from "./icons";

export function Footer({ version }: { version: string }) {
  return (
    <footer className="site-footer">
      <div className="frame">
        <div className="footer-grid">
          <div className="footer-about">
            <a className="brand" href="/" aria-label="Editora home">
              <EditoraMark />
              <span>Editora</span>
            </a>
            <p>
              A rich text editor and a UI kit for React and the web, built as
              one system. Free and MIT licensed.
            </p>
            <p className="footer-start">Start a new app with it:</p>
            <CopyCommand command="npm create editora@latest" />
          </div>
          {footerColumns.map((col) => (
            <div className="footer-col" key={col.title}>
              <h2>{col.title}</h2>
              <ul>
                {col.links.map((link) => (
                  <li key={link.label}>
                    <a href={link.href}>{link.label}</a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="footer-base">
          <span>MIT licensed.{version ? ` Editora core ${version}.` : ""}</span>
          <span>
            Docs at <a href={DOCS_URL}>{DOCS_URL.replace(/^https:\/\//, "")}</a>
          </span>
          {/* Shown and handled by public/consent.js, where analytics can run. */}
          <button type="button" data-cookie-settings>
            Cookie settings
          </button>
        </div>
      </div>
    </footer>
  );
}
