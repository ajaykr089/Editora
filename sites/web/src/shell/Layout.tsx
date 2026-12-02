import * as React from "react";
import { Footer } from "./Footer";
import { Header } from "./Header";

export type SiteMeta = {
  /** The @editora/core version the site is built with, or '' before it depends on the editor. */
  version: string;
  /** GitHub stars at build time, or null when the API could not be reached. */
  stars: number | null;
  /** Measured at build time: gzipped JS + CSS of the hero editor and its plugins. */
  editorKb: number | null;
  /** The editor playground's presets: plugin count and measured gzipped size, from the build. */
  presets?: Record<string, { count: number; kb: number | null }>;
};

type Props = Pick<SiteMeta, "version" | "stars"> & {
  path: string;
  children: React.ReactNode;
};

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
