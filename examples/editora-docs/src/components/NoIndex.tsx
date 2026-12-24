/**
 * Keeps a page out of search results. The site-wide robots and googlebot tags in docusaurus.config.ts say
 * "index"; a tag with the same name set here, further down the tree, replaces them on this page.
 */
import React from "react";
import Head from "@docusaurus/Head";

export default function NoIndex(): JSX.Element {
  return (
    <Head>
      <meta name="robots" content="noindex, follow" />
      <meta name="googlebot" content="noindex, follow" />
    </Head>
  );
}
