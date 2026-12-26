import { acronymParts } from "@rtn/data";
import { Children, Fragment, type ReactNode, createContext, use } from "react";

interface GlossedProps {
  /** The words to show. Markup among them is kept, but the words inside it are left alone. */
  readonly children: ReactNode;
  /** Acronyms already marked earlier in the same note, and so not marked again. Those in AlreadyMarked if not given. */
  readonly marked?: ReadonlySet<string>;
}

const NONE: ReadonlySet<string> = new Set();

/**
 * Acronyms marked earlier in the same part of a page, such as a setup's row,
 * and so not marked again by any Glossed inside.
 */
export const AlreadyMarked = createContext(NONE);

/**
 * Words as a page shows them: the 2 in CO2 set as a subscript, and the first
 * use of each acronym marked, so that AcronymTip can say what it stands for.
 * Later uses are left plain, as marking them all makes a note busy. Labels
 * and units stay plain strings everywhere else, so sorting, formatting and
 * tests do not need to know about markup.
 */
export function Glossed({ children, marked }: GlossedProps) {
  const already = use(AlreadyMarked);
  let before = marked ?? already;
  return Children.map(children, (child) => {
    if (typeof child !== "string") return child;
    const words = <Words text={child} marked={before} />;
    before = new Set([...before, ...acronymsIn(child)]);
    return words;
  });
}

/**
 * The acronyms marked before each of some texts shown one after another, then
 * those marked after them all.
 */
export function markedBefore(
  texts: readonly string[],
  already: ReadonlySet<string> = NONE,
): ReadonlySet<string>[] {
  const before = [already];
  for (const text of texts) before.push(new Set([...before.at(-1)!, ...acronymsIn(text)]));
  return before;
}

/** The acronyms in some text, by their keys. */
export function acronymsIn(text: string): Set<string> {
  return new Set(acronymParts(text).flatMap((part) => ("acronym" in part ? [part.acronym] : [])));
}

function Words({ text, marked }: { readonly text: string; readonly marked: ReadonlySet<string> }) {
  const parts = acronymParts(text);
  return parts.map((part, index) => {
    const first =
      "acronym" in part &&
      !marked.has(part.acronym) &&
      parts.findIndex((other) => "acronym" in other && other.acronym === part.acronym) === index;
    return first ? (
      <abbr key={index} data-acronym={part.acronym}>
        <Subscripted text={part.text} />
      </abbr>
    ) : (
      <Subscripted key={index} text={part.text} />
    );
  });
}

/** Text with the 2 in CO2 set as a subscript: "CO2e" reads CO₂e. */
export function Subscripted({ text }: { readonly text: string }) {
  return text.split("CO2").map((part, index) => (
    <Fragment key={index}>
      {index > 0 && (
        <>
          CO<sub>2</sub>
        </>
      )}
      {part}
    </Fragment>
  ));
}
