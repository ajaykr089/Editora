import type * as React from "react";
import { Layout, type SiteMeta } from "./shell/Layout";
import { SiteMetaContext } from "./shell/SiteMetaContext";

type Props = { path: string; meta: SiteMeta; Page: React.ComponentType };

export function App({ path, meta, Page }: Props) {
  return (
    <SiteMetaContext.Provider value={meta}>
      <Layout path={path} version={meta.version} stars={meta.stars}>
        <Page />
      </Layout>
    </SiteMetaContext.Provider>
  );
}
