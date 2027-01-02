/** A small square in a series' colour, as in the legend: striped for a hatched series. */
export function Swatch({
  colour,
  hatched = false,
}: {
  readonly colour: string;
  readonly hatched?: boolean;
}) {
  return (
    <span
      className={hatched ? "swatch hatched" : "swatch"}
      style={{ backgroundColor: colour }}
      aria-hidden="true"
    />
  );
}
