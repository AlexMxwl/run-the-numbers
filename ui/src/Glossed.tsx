import { acronymParts } from "@rtn/data";
import { Children, Fragment, type ReactNode } from "react";

interface GlossedProps {
  /** The words to show. Markup among them is kept, but the words inside it are left alone. */
  readonly children: ReactNode;
}

/**
 * Words as a page shows them: the 2 in CO2 set as a subscript, and each
 * acronym marked, so that AcronymTip can say what it stands for. Labels and
 * units stay plain strings everywhere else, so sorting, formatting and tests
 * do not need to know about markup.
 */
export function Glossed({ children }: GlossedProps) {
  return Children.map(children, (child) =>
    typeof child === "string" ? <Words text={child} /> : child,
  );
}

function Words({ text }: { readonly text: string }) {
  return acronymParts(text).map((part, index) =>
    "acronym" in part ? (
      <abbr key={index} data-acronym={part.acronym}>
        <Subscripted text={part.text} />
      </abbr>
    ) : (
      <Fragment key={index}>{part.text}</Fragment>
    ),
  );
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
