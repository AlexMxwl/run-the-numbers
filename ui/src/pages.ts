/**
 * The paths of the site's pages other than the planner at the root. The
 * build writes a copy of index.html at each one, so a static host such as
 * GitHub Pages serves the app there instead of a 404, and the router then
 * shows the page.
 */
export const PAGE_PATHS = ["data-sources", "glossary"] as const;
