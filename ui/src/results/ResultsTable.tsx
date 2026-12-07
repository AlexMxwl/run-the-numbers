import { formatMs, formatPence, formatWhole } from "#src/format.ts";
import type { Run } from "./runs.ts";

interface ResultsTableProps {
  readonly runs: readonly Run[];
  readonly selectedId: string | undefined;
  readonly onSelect: (id: string) => void;
}

/** Every run made on this page, newest first. Click a row to chart it. */
export function ResultsTable({ runs, selectedId, onSelect }: ResultsTableProps) {
  return (
    <table className="results">
      <thead>
        <tr>
          <th scope="col">Run</th>
          <th scope="col">Household</th>
          <th scope="col">Tariff</th>
          <th scope="col">Strategy</th>
          <th scope="col" className="number">
            Net cost a year
          </th>
          <th scope="col" className="number">
            Saving against gas and petrol
          </th>
          <th scope="col" className="number">
            Grid import, kWh
          </th>
          <th scope="col" className="number">
            Solar, kWh
          </th>
          <th scope="col" className="number">
            Carbon, kgCO2e
          </th>
          <th scope="col" className="number">
            Engine time
          </th>
        </tr>
      </thead>
      <tbody>
        {runs.map((run) => {
          const { annual } = run.outcome.result.accounts;
          const { comparison } = run.outcome.result;
          const selected = run.id === selectedId;
          return (
            <tr
              key={run.id}
              className={selected ? "selected" : undefined}
              aria-selected={selected}
              tabIndex={0}
              onClick={() => onSelect(run.id)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  onSelect(run.id);
                }
              }}
            >
              <td>{run.number}</td>
              <td>{run.household}</td>
              <td>{run.tariff}</td>
              <td>{run.strategy}</td>
              <td className="number">{formatPence(annual.netCostPence)}</td>
              <td className="number">
                {comparison === undefined ? "–" : formatPence(comparison.savingPence)}
              </td>
              <td className="number">{formatWhole(annual.gridImportKWh)}</td>
              <td className="number">{formatWhole(annual.solarKWh)}</td>
              <td className="number">{formatWhole(annual.carbonKg)}</td>
              <td className="number">{formatMs(run.outcome.result.timings.simulateMs)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
