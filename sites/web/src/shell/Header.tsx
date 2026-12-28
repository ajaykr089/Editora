import * as React from "react";
import { GITHUB_URL, mainNav } from "../data/site";
import {
  ArrowUpRight,
  CloseIcon,
  EditoraMark,
  GitHubIcon,
  MenuIcon,
} from "./icons";
import { Search } from "./Search";
import { ThemeToggle } from "./ThemeToggle";

type Props = {
  path: string;
  version: string;
  stars: number | null;
};

// path comes normalized (no trailing slash); nav hrefs end in a slash.
const isCurrent = (path: string, href: string) => {
  const target = href.replace(/\/+$/, "") || "/";
  return target === "/"
    ? path === "/"
    : path === target || path.startsWith(`${target}/`);
};

// A small count reads as a warning, not proof, so the header shows it only from this many stars.
const MIN_STARS_SHOWN = 50;

const formatStars = (n: number) =>
  n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k` : String(n);

export function Header({ path, version, stars }: Props) {
  const [menuOpen, setMenuOpen] = React.useState(false);
  const menuButton = React.useRef<HTMLButtonElement>(null);
  const menuRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!menuOpen) return;
    const first = menuRef.current?.querySelector("a");
    first?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        menuButton.current?.focus();
      }
    };
    const wide = window.matchMedia("(min-width: 1021px)");
    const onWide = () => wide.matches && setMenuOpen(false);
    document.addEventListener("keydown", onKey);
    wide.addEventListener("change", onWide);
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      wide.removeEventListener("change", onWide);
      document.documentElement.style.overflow = "";
    };
  }, [menuOpen]);

  return (
    <>
      <header className="site-header">
        <div className="frame">
          <a className="brand" href="/" aria-label="Editora home">
            <EditoraMark />
            <span>Editora</span>
            {version ? <span className="ver">v{version}</span> : null}
          </a>

          <nav className="nav-main" aria-label="Main">
            {mainNav.map((item) => (
              <a
                key={item.label}
                href={item.href}
                aria-current={
                  !item.external && isCurrent(path, item.href)
                    ? "page"
                    : undefined
                }
              >
                {item.label}
                {item.external && item.label === "Playground" ? (
                  <ArrowUpRight className="ext" />
                ) : null}
              </a>
            ))}
          </nav>

          <div className="header-actions">
            <Search />
            <a
              className="gh-link"
              href={GITHUB_URL}
              aria-label={stars ? `GitHub, ${stars} stars` : "GitHub"}
            >
              <GitHubIcon />
              {stars && stars >= MIN_STARS_SHOWN ? (
                <span className="count">{formatStars(stars)}</span>
              ) : null}
            </a>
            <ThemeToggle />
            <button
              ref={menuButton}
              type="button"
              className="icon-btn menu-btn"
              aria-expanded={menuOpen}
              aria-controls="mobile-menu"
              aria-label="Menu"
              onClick={() => setMenuOpen((v) => !v)}
            >
              {menuOpen ? <CloseIcon /> : <MenuIcon />}
            </button>
          </div>
        </div>
      </header>

      {/* Outside <header>: its backdrop-filter would make it the containing block for this fixed panel. */}
      <div
        id="mobile-menu"
        ref={menuRef}
        className="mobile-menu"
        hidden={!menuOpen}
      >
        <nav aria-label="Main">
          {mainNav.map((item) => (
            <a
              key={item.label}
              href={item.href}
              aria-current={
                !item.external && isCurrent(path, item.href)
                  ? "page"
                  : undefined
              }
              onClick={() => setMenuOpen(false)}
            >
              <span>{item.label}</span>
              {item.external ? <ArrowUpRight className="ext" /> : null}
            </a>
          ))}
          <a href={GITHUB_URL}>
            <span>GitHub</span>
            <ArrowUpRight className="ext" />
          </a>
        </nav>
      </div>
    </>
  );
}
