import React from "react";
import Link from "@docusaurus/Link";
import Tabs from "@theme/Tabs";
import TabItem from "@theme/TabItem";
import CodeBlock from "@theme/CodeBlock";
import styles from "./styles.module.css";

const REGISTRY = "https://editora-ecosystem.netlify.app/r";

type Props = { name: string; copy?: string };

/** How to get a component: the three commands, in tabs that remember the reader's choice across pages. */
export default function AddWithCli({ name, copy }: Props): React.JSX.Element {
  const canCopy = copy === "true";
  return (
    <section className={styles.box} aria-label="Add it to your project">
      <Tabs groupId="editora-add" queryString={false} lazy={false}>
        <TabItem value="install" label="Install" default>
          <CodeBlock language="bash">{`npx @editora/cli add ${name}`}</CodeBlock>
          <p className={styles.note}>
            Installs <code>@editora/ui-react</code> with your package manager and prints the import.{" "}
            <Link to="/docs/reference/cli">The CLI</Link>
          </p>
        </TabItem>
        {canCopy && (
          <TabItem value="copy" label="Copy the source">
            <CodeBlock language="bash">{`npx @editora/cli add ${name} --copy`}</CodeBlock>
            <p className={styles.note}>
              Writes the component and what it imports into <code>src/components/editora</code>, for you to own and edit.
            </p>
          </TabItem>
        )}
        {canCopy && (
          <TabItem value="shadcn" label="shadcn">
            <CodeBlock language="bash">{`npx shadcn@latest add ${REGISTRY}/${name}.json`}</CodeBlock>
            <p className={styles.note}>
              The same source through the shadcn CLI. <Link to="/docs/reference/shadcn">The registry</Link>
            </p>
          </TabItem>
        )}
      </Tabs>
    </section>
  );
}
