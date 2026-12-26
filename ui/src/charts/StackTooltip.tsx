import type { ReactNode } from "react";
import type { Series } from "./ChartFrame.tsx";
import { Swatch } from "./Swatch.tsx";
import { TOOLTIP_PROPS } from "./chart-style.ts";

interface StackTooltipProps<Row extends object> {
  readonly active: boolean | undefined;
  readonly row: Row | undefined;
  /** The field that names the bar, such as the month. */
  readonly labelKey: keyof Row & string;
  /** The parts of the bar, from the bottom up. */
  readonly series: readonly Series<Row>[];
  readonly format: (value: number) => string;
  /** More lines of the list, under the total. */
  readonly children?: ReactNode;
}

/** A stacked bar's parts and their total. */
export function StackTooltip<Row extends object>({
  active,
  row,
  labelKey,
  series,
  format,
  children,
}: StackTooltipProps<Row>) {
  if (!active || row === undefined) return null;
  const total = series.reduce((sum, part) => sum + (row[part.key] as number), 0);
  return (
    <div className="spread-tooltip" style={TOOLTIP_PROPS.contentStyle}>
      <p className="spread-tooltip-label">{String(row[labelKey])}</p>
      <dl>
        {series.map((part) => (
          <div key={part.key}>
            <dt>
              <Swatch colour={part.colour} />
              {part.label}
            </dt>
            <dd>{format(row[part.key] as number)}</dd>
          </div>
        ))}
        <div className="tooltip-total">
          <dt>Total</dt>
          <dd>{format(total)}</dd>
        </div>
        {children}
      </dl>
    </div>
  );
}
