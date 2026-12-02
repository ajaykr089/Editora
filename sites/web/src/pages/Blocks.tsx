import * as React from "react";
import { blocks, templates } from "../blocks-page/blocks-data";
import { GITHUB_URL, docs } from "../data/site";
import { CopyCommand } from "../shell/CopyCommand";
import { ArrowUpRight } from "../shell/icons";
import "../blocks-page/blocks.css";

const BlockRender = React.lazy(() => import("../blocks-page/BlockRender"));
const CodeView = React.lazy(() => import("../shell/CodeView"));
const SOURCE = `${GITHUB_URL}/blob/main/packages/ui-react/blocks`;

function LiveBlock({ id }: { id: string }) {
  const ref = React.useRef<HTMLDivElement>(null);
  const [near, setNear] = React.useState(false);
  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (!("IntersectionObserver" in window)) return setNear(true);
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setNear(true);
          io.disconnect();
        }
      },
      { rootMargin: "500px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={ref} className="bk-stage">
      {near ? (
        <React.Suspense fallback={<div className="bk-wait" aria-hidden />}>
          <BlockRender id={id} />
        </React.Suspense>
      ) : (
        <div className="bk-wait" aria-hidden />
      )}
    </div>
  );
}

/** A block's live preview and its source, one at a time. Full-page blocks only have the source. */
function BlockView({
  id,
  title,
  live,
}: {
  id: string;
  title: string;
  live: boolean;
}) {
  const [view, setView] = React.useState<"preview" | "code">(
    live ? "preview" : "code",
  );
  // The code view is a lazy chunk: render it only in the browser, never during the pre-render (a lazy
  // component there leaves an unfinished Suspense boundary that React reports when it hydrates).
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => setMounted(true), []);
  return (
    <div className="bk-view">
      {live ? (
        <div className="bk-switch" role="group" aria-label={`${title}: show`}>
          <button
            type="button"
            aria-pressed={view === "preview"}
            onClick={() => setView("preview")}
          >
            Preview
          </button>
          <button
            type="button"
            aria-pressed={view === "code"}
            onClick={() => setView("code")}
          >
            Code
          </button>
        </div>
      ) : null}
      {view === "preview" ? (
        <LiveBlock id={id} />
      ) : (
        <>
          {!live ? (
            <p className="bk-note">
              This block is a whole page with its own main landmark, so it is
              not previewed inside this one. Its source is below.
            </p>
          ) : null}
          {mounted ? (
            <React.Suspense fallback={<div className="bk-wait" aria-hidden />}>
              <CodeView
                filename={`${id}.tsx`}
                load={() =>
                  import("../blocks-page/block-sources").then((m) =>
                    m.blockSource(id),
                  )
                }
              />
            </React.Suspense>
          ) : (
            <div className="bk-wait" aria-hidden />
          )}
        </>
      )}
    </div>
  );
}

export default function Blocks() {
  return (
    <div className="frame blocks-page">
      <header className="page-head">
        <span className="eyebrow">Blocks</span>
        <h1>
          React blocks and templates you can <mark>copy</mark> in
        </h1>
        <p className="lede">
          {blocks.length} page sections built only from @editora/ui-react
          components. The CLI copies a block's source into your project, so it
          is yours to change; <code>editora diff</code> shows what changed
          upstream later.
        </p>
        <CopyCommand command="npx @editora/cli add block-login --copy" />
      </header>

      <nav className="bk-toc" aria-label="Blocks on this page">
        {blocks.map((b) => (
          <a key={b.id} href={`#${b.id}`}>
            {b.title}
          </a>
        ))}
        <a href="#templates">Templates</a>
      </nav>

      {blocks.map((b) => (
        <section
          key={b.id}
          id={b.id}
          className="bk"
          aria-labelledby={`${b.id}-title`}
        >
          <div className="bk-head">
            <div>
              <h2 id={`${b.id}-title`}>{b.title}</h2>
              <p>{b.description}</p>
            </div>
            <a className="bk-src" href={`${SOURCE}/${b.id}.tsx`}>
              Source <ArrowUpRight className="ext" />
            </a>
          </div>
          <BlockView id={b.id} title={b.title} live={b.live} />
          <CopyCommand command={`npx @editora/cli add ${b.id} --copy`} />
        </section>
      ))}

      <section
        id="templates"
        className="bk-templates"
        aria-labelledby="templates-title"
      >
        <div className="bk-head">
          <div>
            <h2 id="templates-title">Admin templates</h2>
            <p>
              Two complete admin apps built only with Editora, with sample data
              and no backend. Run them from the repository with{" "}
              <code>npm run dev --prefix examples/admin-templates</code>.
            </p>
          </div>
        </div>
        {templates.map((t) => (
          <article key={t.name} className="tpl">
            <div className="tpl-copy">
              <h3>{t.name}</h3>
              <p className="tpl-stack">{t.stack}</p>
              <p>{t.body}</p>
              <a
                className="text-link"
                href={`${GITHUB_URL}/tree/main/${t.source}`}
              >
                Browse the source <ArrowUpRight className="ext" />
              </a>
            </div>
            <div className="tpl-shots">
              {t.shots.map((s, i) => (
                <img
                  key={s.src}
                  src={s.src}
                  alt={s.alt}
                  width={1440}
                  height={900}
                  loading="lazy"
                  decoding="async"
                />
              ))}
            </div>
          </article>
        ))}
        <p className="bk-note">
          Screenshots taken from the templates running in this repository. Read
          more in the <a href={docs("ui-react/blocks")}>blocks guide</a>.
        </p>
      </section>
    </div>
  );
}
