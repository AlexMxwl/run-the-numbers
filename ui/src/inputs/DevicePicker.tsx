import type { DeviceSelection } from "@rtn/domain";
import { deviceSets, hasBattery, variants, weatherYearCount } from "#src/ranking/permutations.ts";

const DEVICES: readonly { readonly key: keyof DeviceSelection; readonly label: string }[] = [
  { key: "solar", label: "Solar panels" },
  { key: "battery", label: "Battery" },
  { key: "heatPump", label: "Heat pump" },
  { key: "ev", label: "Electric vehicle" },
];

interface DevicePickerProps {
  readonly devices: DeviceSelection;
  readonly onChange: (devices: DeviceSelection) => void;
  /** The id of the settings form, which the Run button submits so the browser checks it first. */
  readonly form: string;
  readonly running: boolean;
  /** How many years of weather each setup runs in. */
  readonly weatherYears: number;
  /** How many battery sizes a setup with a battery may be tried at. */
  readonly batterySizes: number;
}

/** "1 run", "2 runs". */
function count(n: number, noun: string): string {
  return `${n} ${noun}${n === 1 ? "" : "s"}`;
}

/**
 * The devices to consider, and the button that runs them. Every combination
 * of the picked ones is run, along with the baseline: today's home with none
 * of them, on the flat tariff. Each setup runs once per year of weather, so
 * the count of runs is setups times years: the same count the performance
 * panel shows. A setup with a battery may run once for each size tried, so
 * with a battery on offer the most it can take is shown too; the search for
 * the best size usually stops well short of it. It is performance data, so
 * it is shown in that red for now.
 */
export function DevicePicker({
  devices,
  onChange,
  form,
  running,
  weatherYears,
  batterySizes,
}: DevicePickerProps) {
  const sets = deviceSets(devices).length;
  const setups = variants(devices).length;
  const years = weatherYearCount(weatherYears);
  const runs = setups * years;
  const withBattery = variants(devices).filter(hasBattery).length;
  const most = (setups + withBattery * (batterySizes - 1)) * years;
  return (
    <section className="device-picker" aria-label="Devices to consider">
      <span className="device-picker-label">Devices to Consider</span>
      <div className="device-buttons">
        {DEVICES.map(({ key, label }) => (
          <button
            key={key}
            type="button"
            className="device-toggle"
            aria-pressed={devices[key]}
            onClick={() => onChange({ ...devices, [key]: !devices[key] })}
          >
            <span aria-hidden="true" className="tick">
              {devices[key] ? "✓" : "+"}
            </span>
            {label}
          </button>
        ))}
      </div>
      <div className="run">
        <span className="device-picker-count">
          {`${count(sets, "system combination")}: ${count(setups, "setup")} × ` +
            `${count(years, "weather year")} = ${count(runs, "run")}` +
            (most > runs ? `, up to ${count(most, "run")} with battery sizes` : "")}
        </span>
        <button type="submit" form={form} className="run-button" disabled={running}>
          {/* Both labels take the same space, so the button keeps its size while it runs. */}
          <span className="run-label" aria-hidden={running}>
            Run
          </span>
          <span className="run-label" aria-hidden={!running}>
            Running…
          </span>
        </button>
      </div>
    </section>
  );
}
