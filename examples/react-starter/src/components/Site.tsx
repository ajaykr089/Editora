// The public pages' header and footer, the logo, and the light/dark toggle.
import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { Button, Icon } from "@editora/ui-react";
import { isDark, onThemeChange, setTheme } from "../lib/theme";
import { useAuth } from "../lib/auth-context";

export function Brand({ to = "/" }: { to?: string }) {
  return (
    <Link className="brand" to={to} aria-label="Acme, home">
      <svg className="brand-mark" viewBox="0 0 32 32" aria-hidden="true" focusable="false">
        <rect width="32" height="32" rx="9" fill="var(--ui-color-primary)" />
        <path
          d="M9.5 22 16 9l6.5 13M12 17h8"
          fill="none"
          stroke="var(--ui-color-foreground-on-primary, #fff)"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span>Acme</span>
    </Link>
  );
}

export function useIsDark(): boolean {
  const [dark, setDark] = useState(isDark);
  useEffect(() => onThemeChange(() => setDark(isDark())), []);
  return dark;
}

export function ThemeToggle() {
  const dark = useIsDark();
  return (
    <Button
      variant="ghost"
      size="sm"
      aria-label={dark ? "Use the light theme" : "Use the dark theme"}
      onClick={() => setTheme(dark ? "light" : "dark")}
    >
      <Icon name={dark ? "sun" : "moon"} decorative />
    </Button>
  );
}

export function SiteHeader() {
  const { user } = useAuth();
  return (
    <header className="site-header">
      <div className="site-header-inner wrap">
        <Brand />
        <nav className="site-nav" aria-label="Main">
          <a href="/#features">Features</a>
          <a href="/#pricing">Pricing</a>
          <a href="/#faq">FAQ</a>
          <Link to="/blog">Blog</Link>
        </nav>
        <div className="site-actions">
          <ThemeToggle />
          {user ? (
            <Button href="/app" size="sm">Open the app</Button>
          ) : (
            <>
              <Button href="/sign-in" variant="ghost" size="sm">Sign in</Button>
              <Button href="/sign-up" size="sm">Get started</Button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="site-footer-inner wrap">
        <Brand />
        <nav aria-label="Footer">
          <a href="/#features">Features</a>
          <a href="/#pricing">Pricing</a>
          <Link to="/blog">Blog</Link>
          <Link to="/sign-in">Sign in</Link>
        </nav>
        <p className="muted">© 2026 Acme. A starter built with Editora.</p>
      </div>
    </footer>
  );
}

/** A public page: skip link, header, the page in <main>, footer. */
export function PublicPage({ children }: { children: ReactNode }) {
  return (
    <>
      <a className="skip-link" href="#main">Skip to content</a>
      <SiteHeader />
      <main id="main" tabIndex={-1}>
        {children}
      </main>
      <SiteFooter />
    </>
  );
}
