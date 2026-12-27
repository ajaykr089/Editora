import * as React from "react";
import { CopyCommand } from "../shell/CopyCommand";
import { ArrowRight } from "../shell/icons";
import { accents, radii, showcaseTabs, type ShowcaseId } from "./showcase-data";

const ShowcasePanel = React.lazy(() => import("./ShowcasePanels"));

/**
 * Four real ui-react blocks behind a tab bar, with an accent and corner switch that re-themes them
 * live. The tab bar and frame are pre-rendered; the blocks load when the section comes near the viewport.
 */
export function Showcase() {
  const [active, setActive] = React.useState<ShowcaseId>("dashboard");
  const [accent, setAccent] = React.useState(accents[0].id);
  const [radius, setRadius] = React.useState(radii[1].id);
  const [near, setNear] = React.useState(false);
  const section = React.useRef<HTMLElement>(null);
  const tabRefs = React.useRef<Array<HTMLButtonElement | null>>([]);

  React.useEffect(() => {
    const el = section.current;
    if (!el) return;
    if (!("IntersectionObserver" in window)) {
      setNear(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setNear(true);
          io.disconnect();
        }
      },
      { rootMargin: "600px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const tab = showcaseTabs.find((t) => t.id === active)!;
  const a = accents.find((x) => x.id === accent)!;
  const r = radii.find((x) => x.id === radius)!;
  const frameStyle = {
    "--ui-color-primary": a.primary,
    "--ui-color-primary-hover": a.hover,
    "--ui-color-foreground-on-primary": a.onPrimary,
    ...(a.text ? { "--ui-color-accent-text": a.text } : {}),
    "--ui-radius": r.value,
  } as React.CSSProperties;

  const onTabKey = (event: React.KeyboardEvent, index: number) => {
    const last = showcaseTabs.length - 1;
    const next =
      event.key === "ArrowRight"
        ? index === last
          ? 0
          : index + 1
        : event.key === "ArrowLeft"
          ? index === 0
            ? last
            : index - 1
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? last
              : -1;
    if (next < 0) return;
    event.preventDefault();
    setActive(showcaseTabs[next].id);
    tabRefs.current[next]?.focus();
  };

  return (
    <section
      ref={section}
      className="home-section showcase"
      aria-labelledby="showcase-title"
    >
      <div className="section-head">
        <div className="section-title">
          <span className="eyebrow">UI kit</span>
          <h2 id="showcase-title">
            Real components, <mark>not screenshots</mark>
          </h2>
        </div>
        <div className="section-intro">
          <p className="lede">
            Every block below is made only of <code>@editora/ui-react</code>{" "}
            components and runs on this page. Change the accent or the corners
            and they follow, the way your own theme would.
          </p>
          <a className="text-link" href="/blocks/">
            All blocks <ArrowRight />
          </a>
        </div>
      </div>

      <div className="sc-bar">
        <div className="sc-tabs" role="tablist" aria-label="Example blocks">
          {showcaseTabs.map((t, i) => (
            <button
              key={t.id}
              ref={(el) => {
                tabRefs.current[i] = el;
              }}
              type="button"
              role="tab"
              id={`sc-tab-${t.id}`}
              aria-selected={t.id === active}
              aria-controls="sc-panel"
              tabIndex={t.id === active ? 0 : -1}
              onClick={() => setActive(t.id)}
              onKeyDown={(e) => onTabKey(e, i)}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="sc-controls">
          <fieldset className="sc-swatches">
            <legend>Accent</legend>
            {accents.map((x) => (
              <label key={x.id} className="swatch" title={x.label}>
                <input
                  type="radio"
                  name="sc-accent"
                  value={x.id}
                  checked={accent === x.id}
                  onChange={() => setAccent(x.id)}
                />
                <span style={{ background: x.primary }} aria-hidden />
                <span className="visually-hidden">{x.label}</span>
              </label>
            ))}
          </fieldset>
          <fieldset className="sc-radius">
            <legend>Corners</legend>
            {radii.map((x) => (
              <label key={x.id}>
                <input
                  type="radio"
                  name="sc-radius"
                  value={x.id}
                  checked={radius === x.id}
                  onChange={() => setRadius(x.id)}
                />
                <span>{x.label}</span>
              </label>
            ))}
          </fieldset>
        </div>
      </div>

      <div className="sc-frame" style={frameStyle}>
        <div
          id="sc-panel"
          className="sc-panel"
          role="tabpanel"
          aria-labelledby={`sc-tab-${tab.id}`}
          // The blocks keep their own heading levels; the panel itself is not a tab stop.
        >
          {near ? (
            <React.Suspense fallback={<PanelSkeleton />}>
              <div key={tab.id} className="sc-enter">
                <ShowcasePanel id={tab.id} />
              </div>
            </React.Suspense>
          ) : (
            <PanelSkeleton />
          )}
        </div>
      </div>

      <div className="sc-foot">
        <p>
          <b>{tab.label}</b> uses {tab.uses}. Copy it, and it is yours to edit:
        </p>
        <CopyCommand command={`npx @editora/cli add ${tab.block} --copy`} />
      </div>
    </section>
  );
}

function PanelSkeleton() {
  return (
    <div className="sc-skeleton" aria-hidden>
      <span className="sk w40" />
      <div className="sk-row">
        <span className="sk card" />
        <span className="sk card" />
        <span className="sk card" />
        <span className="sk card" />
      </div>
      <div className="sk-row">
        <span className="sk tall" />
        <span className="sk tall" />
      </div>
    </div>
  );
}
