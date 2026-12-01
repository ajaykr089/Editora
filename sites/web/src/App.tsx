import type * as React from "react";
import { Layout, type SiteMeta } from "./shell/Layout";

type Props = { path: string; meta: SiteMeta; Page: React.ComponentType };

export function App({ path, meta, Page }: Props) {
  return (
    <Layout path={path} version={meta.version} stars={meta.stars}>
      <Page />
    </Layout>
  );
}
