import { useEffect } from "react";

const SITE_TITLE = "Run The Numbers";

/** Names the page in the browser tab while it shows, then gives the site's own title back. */
export function usePageTitle(title: string) {
  useEffect(() => {
    document.title = `${title} · ${SITE_TITLE}`;
    return () => {
      document.title = SITE_TITLE;
    };
  }, [title]);
}
