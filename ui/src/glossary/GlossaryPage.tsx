import { ACRONYMS } from "@rtn/data";
import { Glossed, Subscripted, acronymsIn } from "../Glossed.tsx";
import { usePageTitle } from "../use-page-title.ts";
import { definition } from "./definition.ts";

const ENTRIES = Object.entries(ACRONYMS)
  .map(([key, acronym]) => [key, definition(acronym)] as const)
  .sort(([a], [b]) => a.localeCompare(b, "en-GB"));

/** Every acronym the site uses, in alphabetical order, and what each stands for. */
export function GlossaryPage() {
  usePageTitle("Glossary");
  return (
    <main className="glossary-page">
      <header className="docs-header">
        <h1>Glossary</h1>
        <p className="lead">
          What each acronym on this site stands for. Where one is underlined with dots, here or on
          another page, you can point at it, or tap it, to see its definition there.
        </p>
      </header>
      <section className="panel" aria-label="Acronyms">
        <dl className="glossary">
          {ENTRIES.map(([key, { meaning, explanation }]) => (
            <div key={key}>
              <dt>
                <Subscripted text={key} />
              </dt>
              <dd>
                <strong>
                  <Glossed marked={new Set([key])}>{meaning}</Glossed>
                </strong>
                {explanation && (
                  <p>
                    <Glossed marked={acronymsIn(`${key} ${meaning}`)}>{explanation}</Glossed>
                  </p>
                )}
              </dd>
            </div>
          ))}
        </dl>
      </section>
    </main>
  );
}
