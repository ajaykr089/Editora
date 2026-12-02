import * as React from "react";
import type { SiteMeta } from "./Layout";

export const SiteMetaContext = React.createContext<SiteMeta>({
  version: "",
  stars: null,
  editorKb: null,
});

export const useSiteMeta = () => React.useContext(SiteMetaContext);
