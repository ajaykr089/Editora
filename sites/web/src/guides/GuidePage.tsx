import { useSiteMeta } from "../shell/SiteMetaContext";
import { ArrowRight } from "../shell/icons";
import { guideBySlug, guidePath, showDate } from "./index";
import { GuideBody, fillGuide, headingsOf, slugify } from "./markdown";
import "../shell/code-view.css";
import "./guides.css";

export function GuidePage({ slug, source }: { slug: string; source: string }) {
  const meta = useSiteMeta();
  const guide = guideBySlug(slug);
  return (
    <article className="frame guide">
      <header className="page-head">
        <nav className="guide-crumb" aria-label="Breadcrumb">
          <a href="/guides/">Guides</a>
        </nav>
        <h1>{guide.title}</h1>
        <p className="guide-by">
          By <a href="/about/">the maintainer of Editora</a>
          {" · "}
          <time dateTime={guide.updated}>{showDate(guide.updated)}</time>
          {` · ${guide.minutes} minute read`}
        </p>
      </header>

      <div className="guide-layout">
        <nav className="guide-toc" aria-labelledby="guide-toc-title">
          <h2 id="guide-toc-title">On this page</h2>
          <ul>
            {headingsOf(source).map((h) => (
              <li key={h}>
                <a href={`#${slugify(h)}`}>{h}</a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="guide-body code-view-colors">
          <GuideBody source={fillGuide(source, meta.presets)} />
        </div>
      </div>

      <footer className="guide-end">
        <p>
          Found a mistake, or got a different result?{" "}
          <a href="https://github.com/ajaykr089/Editora/issues">Tell us on GitHub</a>,
          and we will test it again and correct the guide.
        </p>
        <h2>Read next</h2>
        <ul className="guide-list">
          {guide.next.map((s) => {
            const g = guideBySlug(s);
            return (
              <li key={s}>
                <a href={guidePath(s)}>
                  {g.title} <ArrowRight />
                </a>
                <p>{g.description}</p>
              </li>
            );
          })}
        </ul>
      </footer>
    </article>
  );
}
