import { useEffect } from "react";

/** Sets the tab's title for this page. */
export function usePageTitle(title: string | undefined) {
  useEffect(() => {
    if (title) document.title = `${title} · Acme`;
  }, [title]);
}
