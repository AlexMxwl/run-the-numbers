import { Fragment, useState } from "react";
import { Charts } from "#src/charts/Charts.tsx";
import { formatPence, formatWhole } from "#src/format.ts";
import type { Inputs } from "#src/inputs/inputs.ts";
import { STRATEGY_NAMES, TARIFF_NAMES } from "#src/inputs/names.ts";
import { rankingKey } from "./permutations.ts";
import { recordDrawn, startStep } from "./render-cost.ts";
import {
  type Objective,
  type RankedRow,
  type Sort,
  type SortKey,
  bestPerDeviceSet,
  firstDirection,
  rebaseComparison,
  sortRows,
  isBaseline,
} from "./ranking.ts";
import type { Ranking } from "./use-ranking.ts";
import { Subscripted } from "#src/Subscripted.tsx";

type Show = "all" | Objective;

interface Column {
  readonly key: SortKey;
  readonly label: string;
  readonly number?: boolean;
  readonly cell: (row: RankedRow) => string;
  /** For a saving: whether this row's value is a gain or a loss. */
  readonly tone?: (row: RankedRow) => number;
}

/**
 * Green above zero, red below. Savings are shown to the penny and the
 * kilogram, so anything that rounds to zero stays plain.
 */
function toneClass(value: number): string | undefined {
  if (value >= 0.5) return "gain";
  if (value <= -0.5) return "loss";
  return undefined;
}

const COLUMNS: readonly Column[] = [
  {
    key: "deviceSet",
    label: "Devices",
    cell: (row) => (isBaseline(row) ? "Baseline" : row.variant.deviceSet.label),
  },
  { key: "tariff", label: "Tariff", cell: (row) => TARIFF_NAMES[row.variant.tariff] },
  {
    key: "strategy",
    label: "Strategy",
    cell: (row) => (row.variant.strategy === null ? "–" : STRATEGY_NAMES[row.variant.strategy]),
  },
  {
    key: "totalCostPence",
    label: "Total cost per year",
    number: true,
    cell: (row) => formatPence(row.totalCostPence),
  },
  {
    key: "savingPence",
    label: "Saving per year",
    number: true,
    cell: (row) => formatPence(row.savingPence),
    tone: (row) => row.savingPence,
  },
  {
    key: "totalCarbonKg",
    label: "Carbon per year, kgCO2e",
    number: true,
    cell: (row) => formatWhole(row.totalCarbonKg),
  },
  {
    key: "carbonSavedKg",
    label: "Carbon saved, kgCO2e",
    number: true,
    cell: (row) => formatWhole(row.carbonSavedKg),
    tone: (row) => row.carbonSavedKg,
  },
  {
    key: "gridIntensityGPerKWh",
    label: "Grid import intensity, gCO2e/kWh",
    number: true,
    cell: (row) =>
      row.gridIntensityGPerKWh === null ? "–" : formatWhole(row.gridIntensityGPerKWh),
  },
  {
    key: "electricityCostPence",
    label: "Electricity cost per year",
    number: true,
    cell: (row) => formatPence(row.electricityCostPence),
  },
  {
    key: "gridImportKWh",
    label: "Grid import, kWh",
    number: true,
    cell: (row) => formatWhole(row.gridImportKWh),
  },
];

interface RankingPanelProps {
  readonly ranking: Ranking;
  /** The settings as they are now, to say when the rows are out of date. */
  readonly inputs: Inputs;
}

/**
 * Every setup for the household, ranked in a table that sorts by any
 * column. A row opens to show that setup's charts; several can be open.
 */
export function RankingPanel({ ranking, inputs }: RankingPanelProps) {
  const { rows, results, rankedKey, running, done, total, error, setSteps } = ranking;
  /** The rows open to show their charts, with when each was opened. */
  const [open, setOpen] = useState<ReadonlyMap<string, number>>(new Map());
  const [sort, setSort] = useState<Sort>({ key: "totalCostPence", direction: "ascending" });
  const [show, setShow] = useState<Show>("all");
  // A new ranking closes every row.
  const [shownResults, setShownResults] = useState(results);
  if (shownResults !== results) {
    setShownResults(results);
    setOpen(new Map());
  }

  const stale = rankedKey !== undefined && rankedKey !== rankingKey(inputs);
  const shown = sortRows(show === "all" ? rows : bestPerDeviceSet(rows, show), sort);
  const baselineRow = rows.find(isBaseline);
  const baseline =
    baselineRow === undefined ? undefined : results.get(baselineRow.variant.id)?.comparison?.system;

  /**
   * Open rows, timed as one step from `requestedAt`: the click's own time
   * stamp, so the time includes React's work as well as the browser's.
   */
  function openRows(ids: readonly string[], action: string, requestedAt: number) {
    const closed = ids.filter((id) => !open.has(id));
    if (closed.length === 0) return;
    setOpen(new Map([...open, ...closed.map((id) => [id, requestedAt] as const)]));
    setSteps((earlier) => [
      startStep(requestedAt, action, closed.length, open.size + closed.length),
      ...earlier,
    ]);
  }

  function toggle(row: RankedRow, rank: number, requestedAt: number) {
    if (open.has(row.variant.id)) {
      const rest = new Map(open);
      rest.delete(row.variant.id);
      setOpen(rest);
    } else {
      openRows([row.variant.id], `Opened rank ${rank}`, requestedAt);
    }
  }

  function drawn(requestedAt: number, drawnMs: number) {
    const pageElements = document.getElementsByTagName("*").length;
    setSteps((earlier) => recordDrawn(earlier, requestedAt, drawnMs, pageElements));
  }

  function sortBy(key: SortKey) {
    setSort((current) =>
      current.key === key
        ? { key, direction: current.direction === "ascending" ? "descending" : "ascending" }
        : { key, direction: firstDirection(key) },
    );
  }

  return (
    <section className="output ranking" aria-label="Results">
      <h2>Results</h2>

      {running && (
        <p className="progress">
          <progress value={done} max={total} /> Running {done} of {total}…
        </p>
      )}
      {error !== undefined && (
        <p className="problem" role="alert">
          The runs failed: {error}
        </p>
      )}
      {stale && !running && (
        <p className="note" role="status">
          The settings have changed since these runs. Press Run to update them.
        </p>
      )}
      {rows.length === 0 && !running && <p className="empty">Press Run to view results.</p>}
      {rows.length > 0 && (
        <>
          <div className="ranking-controls">
            <label>
              Show{" "}
              <select value={show} onChange={(event) => setShow(event.target.value as Show)}>
                <option value="all">every setup</option>
                <option value="cost">
                  the cheapest tariff and strategy for each set of devices
                </option>
                <option value="carbon">
                  the lowest-carbon tariff and strategy for each set of devices
                </option>
              </select>
            </label>
            <button type="button" onClick={() => setOpen(new Map())} disabled={open.size === 0}>
              Hide all charts
            </button>
          </div>
          <p className="note full-width">
            Click a column heading to sort by it, and again to reverse. Click a row, or its Charts
            button, to see that setup&apos;s charts. Several can be open at once.
          </p>
          <div className="table-scroll">
            <table className="results ranking-table">
              <thead>
                <tr>
                  <th scope="col">
                    <span className="visually-hidden">Charts</span>
                  </th>
                  <th scope="col" className="number">
                    Rank
                  </th>
                  {COLUMNS.map((column) => {
                    const active = sort.key === column.key;
                    return (
                      <th
                        key={column.key}
                        scope="col"
                        className={column.number ? "number" : undefined}
                        aria-sort={active ? sort.direction : "none"}
                      >
                        <button type="button" className="sort" onClick={() => sortBy(column.key)}>
                          <Subscripted text={column.label} />
                          <span aria-hidden="true" className="sort-mark">
                            {active
                              ? sort.direction === "ascending"
                                ? "\u00a0▲"
                                : "\u00a0▼"
                              : "\u00a0⇅"}
                          </span>
                        </button>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {shown.map((row, index) => {
                  const requestedAt = open.get(row.variant.id);
                  const isOpen = requestedAt !== undefined;
                  const result = results.get(row.variant.id);
                  const detailId = `charts-${row.variant.id}`;
                  return (
                    <Fragment key={row.variant.id}>
                      <tr
                        className={[
                          // The baseline: every other setup is compared with it.
                          isBaseline(row) ? "baseline" : "",
                          isOpen ? "open" : "",
                        ].join(" ")}
                        onClick={(event) => toggle(row, index + 1, event.timeStamp)}
                      >
                        <td>
                          <button
                            type="button"
                            className="expand"
                            aria-expanded={isOpen}
                            aria-controls={isOpen ? detailId : undefined}
                            // No handler of its own: the click reaches the row, which toggles.
                          >
                            <span aria-hidden="true" className="expand-icon">
                              ▶
                            </span>
                            {isOpen ? "Hide" : "Charts"}
                          </button>
                        </td>
                        <td className="number">{index + 1}</td>
                        {COLUMNS.map((column) => (
                          <td
                            key={column.key}
                            className={
                              [
                                column.number ? "number" : "",
                                column.tone === undefined
                                  ? ""
                                  : (toneClass(column.tone(row)) ?? ""),
                              ]
                                .join(" ")
                                .trim() || undefined
                            }
                          >
                            {column.cell(row)}
                          </td>
                        ))}
                      </tr>
                      {isOpen && result !== undefined && (
                        <tr className="row-detail" id={detailId}>
                          <td colSpan={COLUMNS.length + 2}>
                            <Charts
                              accounts={result.accounts}
                              comparison={
                                result.comparison === undefined || baseline === undefined
                                  ? result.comparison
                                  : rebaseComparison(result.comparison, baseline)
                              }
                              requestedAt={requestedAt}
                              // Logged in the performance panel at the foot of the page instead.
                              showTimings={false}
                              onDrawn={(drawnMs) => drawn(requestedAt, drawnMs)}
                            />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
