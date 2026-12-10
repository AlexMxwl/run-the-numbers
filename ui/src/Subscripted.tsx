import { Fragment } from "react";

/**
 * Text with the 2 in CO2 set as a subscript: "kgCO2e" reads kgCO₂e. Units
 * stay plain strings everywhere else, so sorting, formatting and tests do
 * not need to know about markup.
 */
export function Subscripted({ text }: { readonly text: string }) {
  const parts = text.split("CO2");
  return (
    <>
      {parts.map((part, index) => (
        <Fragment key={index}>
          {index > 0 && (
            <>
              CO<sub>2</sub>
            </>
          )}
          {part}
        </Fragment>
      ))}
    </>
  );
}
