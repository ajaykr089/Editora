/**
 * Wraps the theme's DocItem/Content: a component's guide and its props page link to each other.
 * Without this the props pages were only linked from the side menu.
 */
import React from "react";
import Content from "@theme-original/DocItem/Content";
import { RelatedComponentPages } from "../../../components/ComponentPages";

export default function DocItemContentWrapper(props: { children: React.ReactNode }): JSX.Element {
  return (
    <>
      <Content {...props} />
      <RelatedComponentPages />
    </>
  );
}
