import type { Defaults } from "@rtn/api";
import { type Location, Link, Outlet, ScrollRestoration, useMatch } from "react-router";
import { Glossed } from "./Glossed.tsx";
import { AcronymTip } from "./glossary/AcronymTip.tsx";
import { App, sourceUrl } from "./App.tsx";

interface LayoutProps {
  readonly defaults: Defaults;
}

/**
 * What every page shares: the prototype notice and the footer. The planner
 * stays mounted while another page shows, only hidden, so a run carries on
 * and its settings and results are still there on the way back.
 */
export function Layout({ defaults }: LayoutProps) {
  const planner = useMatch({ path: "/", end: true }) !== null;
  return (
    <>
      <PrototypeBanner />
      <div hidden={!planner}>
        <App defaults={defaults} />
      </div>
      {!planner && <Outlet />}
      <footer className="site-footer">
        Open source under{" "}
        <a href={`${sourceUrl}/blob/main/LICENSE`}>
          <Glossed>AGPL-3.0</Glossed>
        </a>{" "}
        · <a href={sourceUrl}>View source</a> ·{" "}
        <Link to="/data-sources">Data sources and assumptions</Link> ·{" "}
        <Link to="/glossary">Glossary</Link>
      </footer>
      <AcronymTip />
      <ScrollRestoration getKey={scrollKey} />
    </>
  );
}

/**
 * Which saved scroll position a page goes back to. The planner has one, as
 * it is the same page whichever way it is reached. Any other page has one for
 * each entry in the history, by its key: see keyHistoryEntries.
 */
export function scrollKey(location: Location): string {
  return location.pathname === "/" ? "/" : `${location.pathname}#${location.key}`;
}

/** Says, above everything else, that results are not yet advice for a real home. */
function PrototypeBanner() {
  return (
    <aside className="prototype-banner" aria-label="About this prototype">
      <p>
        <strong>Early prototype.</strong> The appearance of this application may change
        significantly as different interface design concepts are trialled. This version is for
        testing the simulation engine against synthetic weather, tariff and grid carbon data, so its
        results are not advice for a real home. To learn how it works, read the{" "}
        <a href={`${sourceUrl}/blob/main/docs/03-modelling-methodology.md`}>
          modelling methodology
        </a>{" "}
        and the{" "}
        <a href={`${sourceUrl}/blob/main/docs/05-system-architecture.md`}>system architecture</a>.
      </p>
    </aside>
  );
}
