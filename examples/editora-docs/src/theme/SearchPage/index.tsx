/**
 * Wraps the theme's SearchPage to keep it out of search results. The search page has no content of its own, and the search plugin
 * writes its own noindex as a "property", which search engines do not read.
 */
import React from "react";
import SearchPage from "@theme-original/SearchPage";
import NoIndex from "../../components/NoIndex";

export default function SearchPageWrapper(props: Record<string, unknown>): JSX.Element {
  return (
    <>
      <SearchPage {...props} />
      <NoIndex />
    </>
  );
}
