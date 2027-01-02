import * as React from "react";
// The theme maths, presets, contrast checks and outputs are the docs site's theme builder model, copied in
// at build time (scripts/sync-theme-model.mjs), so the two builders always make the same themes.
import {
  CODE_FONTS,
  DEFAULTS,
  FONTS,
  NEUTRALS,
  PRESETS,
  applyPreset,
  checksFor,
  cssOutput,
  decodeSettings,
  encodeSettings,
  fixCheck,
  jsonOutput,
  reactOutput,
  tailwindOutput,
  tokensFor,
  type Accent,
  type Check,
  type Core,
  type Density,
  type FontSize,
  type Mode,
  type Neutral,
  type Settings,
  type Shadow,
} from "../themes-page/model.generated";
import { docs } from "../data/site";
import "../themes-page/themes.css";

const ThemePreview = React.lazy(() => import("../themes-page/ThemePreview"));

type Output = "css" | "react" | "tailwind" | "json";
const OUTPUTS: { id: Output; label: string; file: string }[] = [
  { id: "css", label: "CSS", file: "theme.css" },
  { id: "react", label: "React", file: "theme.tsx" },
  { id: "tailwind", label: "Tailwind", file: "tailwind.css" },
  { id: "json", label: "Settings", file: "theme.json" },
];

const ACCENTS: {
  id: Exclude<Accent, "custom">;
  label: string;
  swatch: string;
}[] = [
  { id: "blue", label: "Blue", swatch: "#0090ff" },
  { id: "green", label: "Green", swatch: "#30a46c" },
  { id: "amber", label: "Amber", swatch: "#ffc53d" },
  { id: "red", label: "Red", swatch: "#e5484d" },
  { id: "gray", label: "Gray", swatch: "#8d8d8d" },
];

function Radios<T extends string>({
  name,
  legend,
  value,
  options,
  onChange,
}: {
  name: string;
  legend: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <fieldset className="tb-group">
      <legend>{legend}</legend>
      <div className="tb-seg">
        {options.map((o) => (
          <label key={o.value}>
            <input
              type="radio"
              name={name}
              value={o.value}
              checked={value === o.value}
              onChange={() => onChange(o.value)}
            />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export default function Themes() {
  const [core, setCore] = React.useState<Core | null>(null);
  const [s, setS] = React.useState<Settings>(DEFAULTS);
  const [output, setOutput] = React.useState<Output>("css");
  const [view, setView] = React.useState<"both" | Mode>("both");
  const [status, setStatus] = React.useState("");

  React.useEffect(() => {
    let live = true;
    import("@editora/ui-core/runtime").then((c) => {
      if (live)
        setCore({
          createThemeTokens: c.createThemeTokens as Core["createThemeTokens"],
          themeToCss: c.themeToCss as Core["themeToCss"],
        });
    });
    // A shared link: /themes#theme=<settings>
    const match = /(?:^|[#&])theme=([^&]+)/.exec(window.location.hash);
    const shared = match ? decodeSettings(match[1]) : null;
    if (shared) setS(shared);
    return () => {
      live = false;
    };
  }, []);

  const tokens = React.useMemo(
    () =>
      core
        ? {
            light: tokensFor(core, s, "light"),
            dark: tokensFor(core, s, "dark"),
          }
        : null,
    [core, s],
  );
  const previewCss = React.useMemo(
    () =>
      core && tokens
        ? core.themeToCss(tokens.light, ".tb-preview.is-light") +
          core.themeToCss(tokens.dark, ".tb-preview.is-dark")
        : "",
    [core, tokens],
  );
  const checks = React.useMemo<Check[]>(
    () =>
      tokens
        ? [
            ...checksFor(tokens.light, "light"),
            ...checksFor(tokens.dark, "dark"),
          ]
        : [],
    [tokens],
  );
  const failing = checks.filter((c) => c.ratio != null && c.ratio < c.min);
  const code = React.useMemo(() => {
    if (!core) return "";
    if (output === "css") return cssOutput(core, s);
    if (output === "react") return reactOutput(core, s);
    if (output === "tailwind") return tailwindOutput();
    return jsonOutput(s);
  }, [core, s, output]);

  const set = <K extends keyof Settings>(key: K, value: Settings[K]) =>
    setS((prev) => ({ ...prev, [key]: value }));
  const say = (text: string) => {
    setStatus(text);
    window.setTimeout(() => setStatus(""), 2500);
  };
  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      say(`${what} copied`);
    } catch {
      say(
        `Could not copy the ${what.toLowerCase()}. Select it and copy instead.`,
      );
    }
  };
  const share = () => {
    const url = `${location.origin}${location.pathname}#theme=${encodeSettings(s)}`;
    history.replaceState(null, "", url);
    copy(url, "Link");
  };
  const fix = (check: Check) => {
    if (!tokens) return;
    const next = fixCheck(s, tokens, check);
    if (next) {
      setS(next);
      say(`Adjusted: ${check.label} (${check.mode})`);
    } else say("No simple fix for that one: pick another colour.");
  };

  const modes: Mode[] = view === "both" ? ["light", "dark"] : [view];

  return (
    <div className="frame themes">
      <header className="page-head">
        <span className="eyebrow">Themes</span>
        <h1>
          A theme builder to make it <mark>yours</mark>
        </h1>
        <p className="lede">
          Pick a colour, corners, density and type, and the components below
          follow in light and dark. Copy the CSS, or a link that opens this
          theme again.
        </p>
      </header>

      <div className="tb">
        <form
          className="tb-controls"
          onSubmit={(e) => e.preventDefault()}
          aria-label="Theme settings"
        >
          <fieldset className="tb-group">
            <legend>Start from</legend>
            <div className="tb-presets">
              {PRESETS.map((p) => (
                <button
                  key={p.name}
                  type="button"
                  onClick={() => setS(applyPreset(p.settings))}
                  title={p.description}
                >
                  {p.name}
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset className="tb-group">
            <legend>Accent</legend>
            <div className="tb-swatches">
              {ACCENTS.map((a) => (
                <label key={a.id} className="tb-swatch" title={a.label}>
                  <input
                    type="radio"
                    name="tb-accent"
                    value={a.id}
                    checked={s.accent === a.id}
                    onChange={() => set("accent", a.id)}
                  />
                  <span style={{ background: a.swatch }} aria-hidden />
                  <span className="visually-hidden">{a.label}</span>
                </label>
              ))}
              <label className="tb-brand">
                <input
                  type="radio"
                  name="tb-accent"
                  value="custom"
                  checked={s.accent === "custom"}
                  onChange={() => set("accent", "custom")}
                />
                <span>Brand</span>
                <input
                  id="tb-brand-colour"
                  type="color"
                  value={s.brand}
                  aria-label="Brand colour"
                  onChange={(e) =>
                    setS((prev) => ({
                      ...prev,
                      accent: "custom",
                      brand: e.target.value,
                      brandDark: null,
                    }))
                  }
                />
              </label>
            </div>
          </fieldset>

          <div className="tb-group">
            <label className="tb-label" htmlFor="tb-neutral">
              Neutrals
            </label>
            <select
              id="tb-neutral"
              value={s.neutral}
              onChange={(e) => set("neutral", e.target.value as Neutral)}
            >
              <option value="default">Default gray</option>
              {Object.entries(NEUTRALS).map(([id, n]) => (
                <option key={id} value={id}>
                  {n.label}
                </option>
              ))}
            </select>
          </div>

          <div className="tb-group">
            <label className="tb-label" htmlFor="tb-radius">
              Corner radius <output htmlFor="tb-radius">{s.radius}px</output>
            </label>
            <input
              id="tb-radius"
              type="range"
              min={0}
              max={24}
              value={s.radius}
              onChange={(e) => set("radius", Number(e.target.value))}
            />
          </div>

          <Radios<Shadow>
            name="tb-shadow"
            legend="Shadows"
            value={s.shadow}
            onChange={(v) => set("shadow", v)}
            options={[
              { value: "none", label: "None" },
              { value: "flat", label: "Flat" },
              { value: "soft", label: "Soft" },
              { value: "default", label: "Default" },
              { value: "strong", label: "Strong" },
            ]}
          />
          <Radios<Density>
            name="tb-density"
            legend="Density"
            value={s.density}
            onChange={(v) => set("density", v)}
            options={[
              { value: "compact", label: "Compact" },
              { value: "default", label: "Default" },
              { value: "comfortable", label: "Roomy" },
            ]}
          />

          <div className="tb-group tb-two">
            <div>
              <label className="tb-label" htmlFor="tb-font">
                Text font
              </label>
              <select
                id="tb-font"
                value={s.font}
                onChange={(e) => set("font", e.target.value)}
              >
                {Object.keys(FONTS).map((f) => (
                  <option key={f}>{f}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="tb-label" htmlFor="tb-heading-font">
                Headings
              </label>
              <select
                id="tb-heading-font"
                value={s.headingFont}
                onChange={(e) => set("headingFont", e.target.value)}
              >
                {Object.keys(FONTS).map((f) => (
                  <option key={f}>{f}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="tb-label" htmlFor="tb-code-font">
                Code
              </label>
              <select
                id="tb-code-font"
                value={s.codeFont}
                onChange={(e) => set("codeFont", e.target.value)}
              >
                {Object.keys(CODE_FONTS).map((f) => (
                  <option key={f}>{f}</option>
                ))}
              </select>
            </div>
          </div>
          <Radios<FontSize>
            name="tb-size"
            legend="Text size"
            value={s.fontSize}
            onChange={(v) => set("fontSize", v)}
            options={[
              { value: "sm", label: "Small" },
              { value: "md", label: "Medium" },
              { value: "lg", label: "Large" },
            ]}
          />

          <div className="tb-actions">
            <div className="tb-row">
              <button
                type="button"
                className="btn"
                onClick={() => setS(DEFAULTS)}
              >
                Reset
              </button>
              <button type="button" className="btn primary" onClick={share}>
                Copy a link to this theme
              </button>
            </div>
            <p className="tb-status" role="status">
              {status}
            </p>
          </div>
        </form>

        <div className="tb-main">
          <div className="tb-view" role="group" aria-label="Preview">
            {(["both", "light", "dark"] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                onClick={() => setView(v)}
              >
                {v === "both"
                  ? "Light and dark"
                  : v === "light"
                    ? "Light"
                    : "Dark"}
              </button>
            ))}
          </div>
          <style>{previewCss}</style>
          <div
            className={`tb-previews${modes.length === 1 ? " is-single" : ""}`}
          >
            {modes.map((m) => (
              <section
                key={m}
                className={`tb-preview is-${m}`}
                aria-label={`${m === "light" ? "Light" : "Dark"} preview`}
              >
                {core ? (
                  <React.Suspense
                    fallback={<div className="tb-wait" aria-hidden />}
                  >
                    <ThemePreview mode={m} />
                  </React.Suspense>
                ) : (
                  <div className="tb-wait" aria-hidden />
                )}
              </section>
            ))}
          </div>

          <section className="tb-checks" aria-labelledby="tb-checks-title">
            <h2 id="tb-checks-title">
              Contrast{" "}
              {checks.length
                ? failing.length
                  ? `· ${failing.length} to fix`
                  : "· all pass"
                : ""}
            </h2>
            <ul>
              {checks.map((c) => {
                const ok = c.ratio != null && c.ratio >= c.min;
                return (
                  <li key={`${c.mode}-${c.id}`} className={ok ? "ok" : "bad"}>
                    <span
                      className="tb-check-swatch"
                      style={{ background: c.bg, color: c.fg }}
                      aria-hidden
                    >
                      {/* Text checks show text; 3:1 checks are for icons, borders and focus, so show a mark. */}
                      {c.min >= 4.5 ? (
                        "Aa"
                      ) : (
                        <i
                          className="tb-check-mark"
                          style={{ background: c.fg }}
                        />
                      )}
                    </span>
                    <span className="tb-check-label">
                      {c.label} <small>{c.mode}</small>
                    </span>
                    <span className="tb-check-ratio">
                      {c.ratio ? `${c.ratio.toFixed(2)}:1` : "n/a"}{" "}
                      <small>needs {c.min}:1</small>
                    </span>
                    {!ok && c.fix ? (
                      <button type="button" onClick={() => fix(c)}>
                        Fix
                      </button>
                    ) : (
                      <span className="tb-check-state">
                        {ok ? "Pass" : "Fail"}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>

          <section className="tb-output" aria-labelledby="tb-output-title">
            <div className="tb-output-head">
              <h2 id="tb-output-title">Use it</h2>
              <div
                className="tb-output-tabs"
                role="tablist"
                aria-label="Output format"
              >
                {OUTPUTS.map((o, i) => (
                  <button
                    key={o.id}
                    id={`tb-out-${o.id}`}
                    type="button"
                    role="tab"
                    aria-selected={output === o.id}
                    aria-controls="tb-out-panel"
                    tabIndex={output === o.id ? 0 : -1}
                    onClick={() => setOutput(o.id)}
                    onKeyDown={(e) => {
                      const d =
                        e.key === "ArrowRight"
                          ? 1
                          : e.key === "ArrowLeft"
                            ? -1
                            : 0;
                      if (!d) return;
                      e.preventDefault();
                      const next =
                        OUTPUTS[(i + d + OUTPUTS.length) % OUTPUTS.length].id;
                      setOutput(next);
                      document.getElementById(`tb-out-${next}`)?.focus();
                    }}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="copy-btn"
                onClick={() =>
                  copy(code, OUTPUTS.find((o) => o.id === output)!.label)
                }
              >
                Copy
              </button>
            </div>
            <div
              id="tb-out-panel"
              role="tabpanel"
              aria-labelledby={`tb-out-${output}`}
              className="tb-code"
              tabIndex={0}
            >
              <pre>
                <code>{code || "Loading…"}</code>
              </pre>
            </div>
            <p className="tb-note">
              The same builder, with import, export and per-status colours, is
              in the <a href={docs("theming/theme-builder")}>theming docs</a>.
            </p>
          </section>
        </div>
      </div>

      <section className="tb-notes" aria-labelledby="tb-notes-title">
        <h2 id="tb-notes-title">How to build a theme that stays readable</h2>
        <ol>
          <li>
            <strong>Start from a preset</strong> that is close to what you want.
            It sets greys, corners, shadows and fonts that go together.
          </li>
          <li>
            <strong>Enter your brand colour</strong> and look at both previews.
            A colour that is strong on white is often dull on a dark page, and
            the other way round.
          </li>
          <li>
            <strong>Read the contrast list.</strong> Text needs 4.5:1 against its
            background. Focus rings and borders need 3:1. Where a pair fails,
            Fix moves the colour just far enough to pass.
          </li>
          <li>
            <strong>Copy the result.</strong> CSS works in any project, React
            sets up a theme provider, and Tailwind connects the same colours to
            utility classes. Settings is a file for your repository, so you can
            open the same theme again.
          </li>
        </ol>
        <h2>What the output is</h2>
        <p>
          A theme is a set of CSS variables. Editora&apos;s components and editor
          read them, and your own styles can too. Nothing is sent anywhere
          while you work: &ldquo;Copy a link&rdquo; puts the settings in the
          address itself, so a colleague opens exactly your theme.
        </p>
        <p>
          <a href="/guides/accessible-theme-colours/">
            Making one brand colour readable in light and dark
          </a>{" "}
          works through six colours with their measured contrast.
        </p>
      </section>
    </div>
  );
}
