import { Link } from "react-router";
import { usePageTitle } from "./use-page-title.ts";

/** A path the site has no page for, such as a mistyped or out-of-date link. */
export function NotFound() {
  usePageTitle("Page not found");
  return (
    <main className="page">
      <h1>Page not found</h1>
      <p className="note">
        There is no page at this address. <Link to="/">Go to the home page</Link>.
      </p>
    </main>
  );
}
