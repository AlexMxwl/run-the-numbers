import type { ReleaseArchive } from "@rtn/api";
import type { Dataset } from "@rtn/data";
import type { RouteObject } from "react-router";
import { GlossaryPage } from "./glossary/GlossaryPage.tsx";
import { Layout } from "./Layout.tsx";
import { NotFound } from "./NotFound.tsx";
import { SourcesPage } from "./sources/SourcesPage.tsx";

/**
 * The site's pages. The planner at the root is drawn by the layout itself,
 * so it keeps running behind the others; every other path in PAGE_PATHS
 * has a route here.
 */
export function appRoutes(dataset: Dataset, releases: ReleaseArchive): RouteObject[] {
  return [
    {
      path: "/",
      element: <Layout current={dataset} releases={releases} />,
      children: [
        { index: true, element: null },
        { path: "data-sources", element: <SourcesPage current={dataset} releases={releases} /> },
        { path: "glossary", element: <GlossaryPage /> },
        { path: "*", element: <NotFound /> },
      ],
    },
  ];
}
