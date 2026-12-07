import type { TariffKind } from "@rtn/api";
import { STRATEGY_NAMES, TARIFF_NAMES } from "./names.ts";
import type { BatteryCoupling, DeviceSelection } from "@rtn/domain";
import type { StrategyName } from "@rtn/worker";
import type { ReactNode } from "react";
import { ParamFields } from "./ParamFields.tsx";
import {
  APPLIANCE_LOAD_FIELDS,
  BATTERY_FIELDS,
  BOILER_FIELDS,
  BUILDING_FIELDS,
  CARBON_FIELDS,
  DYNAMIC_TARIFF_FIELDS,
  EV_FIELDS,
  GRID_CONNECTION_FIELDS,
  FLAT_TARIFF_FIELDS,
  FUEL_CARBON_FIELDS,
  FUEL_PRICE_FIELDS,
  HEAT_PUMP_FIELDS,
  HOT_WATER_FIELDS,
  PETROL_CAR_FIELDS,
  SITE_FIELDS,
  SOLAR_FIELDS,
  TIME_OF_USE_TARIFF_FIELDS,
  WEATHER_FIELDS,
} from "./fields.ts";
import { type Inputs, withBatteryCoupling } from "./inputs.ts";

const DEVICE_NAMES: Record<keyof DeviceSelection, string> = {
  solar: "Solar panels",
  battery: "Battery",
  heatPump: "Heat pump",
  ev: "Electric vehicle",
};

function Group({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  return (
    <details className="group">
      <summary>{title}</summary>
      <div className="fields">{children}</div>
    </details>
  );
}

interface InputsPanelProps {
  readonly inputs: Inputs;
  readonly onChange: (inputs: Inputs) => void;
}

export function InputsPanel({ inputs, onChange }: InputsPanelProps) {
  const set =
    <K extends keyof Inputs>(key: K) =>
    (value: Inputs[K]) =>
      onChange({ ...inputs, [key]: value });
  const { devices } = inputs;

  return (
    <div className="inputs">
      <div className="choices">
        <label>
          Tariff{" "}
          <select
            value={inputs.tariff}
            onChange={(event) => set("tariff")(event.target.value as TariffKind)}
          >
            {Object.entries(TARIFF_NAMES).map(([kind, name]) => (
              <option key={kind} value={kind}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Strategy{" "}
          <select
            value={inputs.strategy}
            onChange={(event) => set("strategy")(event.target.value as StrategyName)}
          >
            {Object.entries(STRATEGY_NAMES).map(([name, label]) => (
              <option key={name} value={name}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Weather seed{" "}
          <input
            type="number"
            required
            min={0}
            step={1}
            value={inputs.seed}
            onChange={(event) => {
              if (Number.isInteger(event.target.valueAsNumber))
                set("seed")(event.target.valueAsNumber);
            }}
          />
        </label>
      </div>

      <fieldset className="devices">
        <legend>Devices</legend>
        {(Object.keys(DEVICE_NAMES) as (keyof DeviceSelection)[]).map((device) => (
          <label key={device}>
            <input
              type="checkbox"
              checked={devices[device]}
              onChange={(event) => set("devices")({ ...devices, [device]: event.target.checked })}
            />{" "}
            {DEVICE_NAMES[device]}
          </label>
        ))}
        <label>
          Battery coupling{" "}
          <select
            value={inputs.batteryCoupling}
            disabled={!devices.battery}
            onChange={(event) =>
              onChange(withBatteryCoupling(inputs, event.target.value as BatteryCoupling))
            }
          >
            <option value="ac">AC, own inverter</option>
            <option value="dc">DC, shares the solar inverter</option>
          </select>
        </label>
      </fieldset>

      <Group title="Grid connection">
        <ParamFields values={inputs.grid} specs={GRID_CONNECTION_FIELDS} onChange={set("grid")} />
      </Group>
      <Group title="Everyday electricity use">
        <ParamFields
          values={inputs.applianceLoad}
          specs={APPLIANCE_LOAD_FIELDS}
          onChange={set("applianceLoad")}
        />
      </Group>
      {devices.solar && (
        <Group title="Solar panels and inverter">
          <ParamFields values={inputs.solar} specs={SOLAR_FIELDS} onChange={set("solar")} />
        </Group>
      )}
      {devices.battery && (
        <Group title={`Battery (${inputs.batteryCoupling.toUpperCase()} coupled)`}>
          <ParamFields values={inputs.battery} specs={BATTERY_FIELDS} onChange={set("battery")} />
        </Group>
      )}
      {devices.heatPump && (
        <>
          <Group title="Heat pump">
            <ParamFields
              values={inputs.heatPump}
              specs={HEAT_PUMP_FIELDS}
              onChange={set("heatPump")}
            />
          </Group>
          <Group title="Building">
            <ParamFields
              values={inputs.building}
              specs={BUILDING_FIELDS}
              onChange={set("building")}
            />
          </Group>
          <Group title="Hot water cylinder">
            <ParamFields
              values={inputs.hotWater}
              specs={HOT_WATER_FIELDS}
              onChange={set("hotWater")}
            />
          </Group>
        </>
      )}
      {devices.ev && (
        <Group title="Electric vehicle">
          <ParamFields values={inputs.ev} specs={EV_FIELDS} onChange={set("ev")} />
        </Group>
      )}
      <Group title={`${TARIFF_NAMES[inputs.tariff]} tariff`}>
        {inputs.tariff === "flat" && (
          <ParamFields
            values={inputs.flatTariff}
            specs={FLAT_TARIFF_FIELDS}
            onChange={set("flatTariff")}
          />
        )}
        {inputs.tariff === "time-of-use" && <TimeOfUseBands inputs={inputs} onChange={onChange} />}
        {inputs.tariff === "dynamic" && (
          <ParamFields
            values={inputs.dynamicTariff}
            specs={DYNAMIC_TARIFF_FIELDS}
            onChange={set("dynamicTariff")}
          />
        )}
      </Group>
      <Group title="Gas boiler and petrol car to compare with">
        <ParamFields
          values={inputs.fossil.boiler}
          specs={BOILER_FIELDS}
          onChange={(boiler) => set("fossil")({ ...inputs.fossil, boiler })}
        />
        <ParamFields
          values={inputs.fossil.car}
          specs={PETROL_CAR_FIELDS}
          onChange={(car) => set("fossil")({ ...inputs.fossil, car })}
        />
        <ParamFields
          values={inputs.fossil.prices}
          specs={FUEL_PRICE_FIELDS}
          onChange={(prices) => set("fossil")({ ...inputs.fossil, prices })}
        />
        <ParamFields
          values={inputs.fossil.carbon}
          specs={FUEL_CARBON_FIELDS}
          onChange={(carbon) => set("fossil")({ ...inputs.fossil, carbon })}
        />
      </Group>
      <Group title="Site and panel direction">
        <ParamFields values={inputs.site} specs={SITE_FIELDS} onChange={set("site")} />
      </Group>
      <Group title="Synthetic weather">
        <ParamFields values={inputs.weather} specs={WEATHER_FIELDS} onChange={set("weather")} />
      </Group>
      <Group title="Synthetic grid carbon">
        <ParamFields values={inputs.carbon} specs={CARBON_FIELDS} onChange={set("carbon")} />
      </Group>
    </div>
  );
}

/** One import price per rate band; the band start times stay as they are for now. */
function TimeOfUseBands({ inputs, onChange }: InputsPanelProps) {
  const tariff = inputs.timeOfUseTariff;
  return (
    <>
      {tariff.bands.map((band, bandIndex) => (
        <ParamFields
          key={band.start}
          values={{ pencePerKWh: band.pencePerKWh }}
          specs={{
            pencePerKWh: {
              kind: "number",
              label: `Import price from ${band.start}`,
              unit: "p/kWh",
              min: -50,
              max: 200,
            },
          }}
          onChange={({ pencePerKWh }) =>
            onChange({
              ...inputs,
              timeOfUseTariff: {
                ...tariff,
                bands: tariff.bands.map((other, otherIndex) =>
                  otherIndex === bandIndex ? { ...other, pencePerKWh } : other,
                ),
              },
            })
          }
        />
      ))}
      <ParamFields
        values={tariff}
        specs={TIME_OF_USE_TARIFF_FIELDS}
        onChange={(timeOfUseTariff) => onChange({ ...inputs, timeOfUseTariff })}
      />
    </>
  );
}
