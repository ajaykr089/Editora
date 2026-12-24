import React from "react";
import Link from "@docusaurus/Link";
import { useDoc, useDocsVersion } from "@docusaurus/plugin-content-docs/client";
import { allComponents, relatedPages } from "./pages";
import styles from "./styles.module.css";

/** Under a component's guide: links to its props. Under its props: a link to the guide. */
export function RelatedComponentPages(): JSX.Element | null {
  const { metadata } = useDoc();
  const { docs } = useDocsVersion();
  const related = relatedPages(docs, metadata.id);
  if (!related) return null;
  return (
    <div className={`markdown ${styles.related}`}>
      <p>
        {related.kind === "api" ? "All props: " : "Guide and examples: "}
        {related.links.map((link, i) => (
          <React.Fragment key={link.to}>
            {i > 0 && ", "}
            <Link to={link.to}>{link.label}</Link>
          </React.Fragment>
        ))}
      </p>
    </div>
  );
}

/** Every @editora/ui-react component, linked to its guide and its props. */
export default function ComponentIndex(): JSX.Element {
  const { docs } = useDocsVersion();
  return (
    <ul className={styles.index}>
      {allComponents(docs).map(({ name, guide, api }) => (
        <li key={`${name}${api ?? guide}`}>
          <Link to={(guide ?? api)!}>{name}</Link>
          {guide && api && (
            <Link to={api} className={styles.api}>
              <span className={styles.hidden}>{name} </span>API
            </Link>
          )}
        </li>
      ))}
    </ul>
  );
}
