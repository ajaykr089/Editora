import * as React from "react";
import { Footer } from "./Footer";
import { Header } from "./Header";

export type SiteMeta = {
  /** The @editora/core version the site is built with, or '' before it depends on the editor. */
  version: string;
  /** GitHub stars at build time, or null when the API could not be reached. */
  stars: number | null;
};

type Props = SiteMeta & { path: string; children: React.ReactNode };

export function Layout({ path, version, stars, children }: Props) {
  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <Header path={path} version={version} stars={stars} />
      <main id="main" tabIndex={-1}>
        {children}
      </main>
      <Footer version={version} />
    </>
  );
}
