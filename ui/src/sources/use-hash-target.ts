import { useEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router";

/**
 * Reach the place the address points to when it is not on the page yet. The
 * browser and the router look for it once, when the address changes. It may
 * be hidden by filters, which are then cleared, or be in a release that is
 * still loading.
 *
 * @param shown What the page shows, apart from what the address says: the
 * release, and the one it is compared with. Another one may have the place.
 * @param hiddenBy The names in the address of the filters that hide the place with this id.
 */
export function useHashTarget(shown: object, hiddenBy: (id: string) => readonly string[]): void {
  const location = useLocation();
  const navigate = useNavigate();
  /** The place last looked for and not found. */
  const missing = useRef<string>(undefined);
  useEffect(() => {
    const id = location.hash.slice(1);
    if (id === "") return;
    if (document.getElementById(id) === null) {
      missing.current = id;
      const filters = hiddenBy(id);
      if (filters.length > 0) {
        const params = new URLSearchParams(location.search);
        for (const filter of filters) params.delete(filter);
        void navigate({ search: params.toString(), hash: location.hash }, { replace: true });
      }
    } else if (missing.current === id) {
      missing.current = undefined;
      // By the browser, not the router, so that it marks the place as the target too.
      // Cleared first, as the entry would otherwise keep its key, and be scrolled back to
      // where it was before the place was there.
      window.history.replaceState(null, "");
      window.location.replace(location.hash);
    }
    // Only a new address or release can bring the place onto the page.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [location, shown]);
}
