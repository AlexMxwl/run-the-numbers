import { type ReactNode, useId } from "react";
import type { TimeOfUseTariffParams } from "@rtn/api";
import {
  VAT_RATES,
  type CarCosts,
  type CarPurchase,
  type LifetimeCostParams,
  type VatRate,
  GRID_PATHWAYS,
  type GridPathway,
} from "@rtn/domain";
import { Choice } from "./Choice.tsx";
import { GRID_PATHWAY_NAMES } from "./names.ts";
import { ParamFields } from "./ParamFields.tsx";
import {
  APPLIANCE_LOAD_FIELDS,
  BATTERY_COST_FIELDS,
  BATTERY_EMBODIED_FIELDS,
  BOILER_EMBODIED_FIELDS,
  EV_EMBODIED_FIELDS,
  HEAT_PUMP_EMBODIED_FIELDS,
  PETROL_CAR_EMBODIED_FIELDS,
  SOLAR_EMBODIED_FIELDS,
  BATTERY_FIELDS,
  BOILER_COST_FIELDS,
  BOILER_FIELDS,
  CHARGER_COST_FIELDS,
  CAR_CASH_FIELDS,
  CAR_FINANCE_FIELDS,
  CAR_LIFETIME_FIELDS,
  CAR_RUNNING_FIELDS,
  EV_MILEAGE_CHARGE_FIELDS,
  HEAT_PUMP_COST_FIELDS,
  EV_GRANT_FIELDS,
  GAS_SUPPLY_FIELDS,
  PERIOD_FIELDS,
  VEHICLE_COSTS_FIELDS,
  START_YEAR_FIELDS,
  SOLAR_COST_FIELDS,
  BUILDING_FIELDS,
  CARBON_FIELDS,
  DYNAMIC_TARIFF_FIELDS,
  EV_FIELDS,
  GRID_CONNECTION_FIELDS,
  FLAT_TARIFF_FIELDS,
  GAS_CARBON_FIELDS,
  GAS_PRICE_FIELDS,
  HEAT_PUMP_FIELDS,
  HOT_WATER_FIELDS,
  PETROL_CAR_AGE_FIELDS,
  PETROL_CAR_FIELDS,
  PETROL_CARBON_FIELDS,
  PETROL_PRICE_FIELDS,
  SITE_FIELDS,
  SOLAR_FIELDS,
  TIME_OF_USE_TARIFF_FIELDS,
  WEATHER_FIELDS,
} from "./fields.ts";
import { type Inputs, MAX_WEATHER_YEARS } from "./inputs.ts";

function Group({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  return (
    <details className="group">
      <summary>{title}</summary>
      <div className="fields">{children}</div>
    </details>
  );
}

/** A run of related groups under a heading, set apart by a line above. */
function Section({
  title,
  note,
  children,
}: {
  readonly title: string;
  readonly note?: string;
  readonly children: ReactNode;
}) {
  return (
    <section className="settings-section" aria-label={title}>
      <h3 className="settings-heading">{title}</h3>
      {note !== undefined && <p className="note">{note}</p>}
      {children}
    </section>
  );
}

/** A small heading over a device's costs, below its own settings. */
const VEHICLE_COSTS_OFF =
  "The cars themselves are left out. Turn on Include the cost of the cars, under Payback and Lifetime Savings, to count them.";

function Costs({ children }: { readonly children: ReactNode }) {
  return (
    <>
      <h4 className="fields-heading">Costs</h4>
      {children}
    </>
  );
}

/** A small heading over the carbon of making a device, below its costs. */
function Embodied({ children }: { readonly children: ReactNode }) {
  return (
    <>
      <h4 className="fields-heading">Embodied Carbon</h4>
      {children}
    </>
  );
}

const VAT_OPTIONS: readonly { value: VatRate; label: string }[] = VAT_RATES.map((rate) => ({
  value: rate,
  label: `${rate * 100}%`,
}));

function VatChoice({
  value,
  onChange,
}: {
  readonly value: VatRate;
  readonly onChange: (value: VatRate) => void;
}) {
  return <Choice label="VAT" options={VAT_OPTIONS} value={value} onChange={onChange} />;
}

const PURCHASE_OPTIONS: readonly { value: CarPurchase; label: string }[] = [
  { value: "cash", label: "Outright" },
  { value: "finance", label: "On finance" },
];

/** A car's price, its finance (deposit, payments, term) if bought that way, how long it is kept, how fast it loses value and what it costs to run. */
function CarCostFields({
  car,
  onChange,
}: {
  readonly car: CarCosts;
  readonly onChange: (car: Partial<CarCosts>) => void;
}) {
  return (
    <>
      <Choice
        label="Bought"
        options={PURCHASE_OPTIONS}
        value={car.purchase}
        onChange={(purchase) => onChange({ purchase })}
      />
      <ParamFields values={car} specs={CAR_CASH_FIELDS} onChange={onChange} />
      {car.purchase === "finance" && (
        <ParamFields values={car} specs={CAR_FINANCE_FIELDS} onChange={onChange} />
      )}
      <ParamFields values={car} specs={CAR_LIFETIME_FIELDS} onChange={onChange} />
      <ParamFields values={car} specs={CAR_RUNNING_FIELDS} onChange={onChange} />
    </>
  );
}

/** Which way the grid's carbon intensity goes over the years compared. */
function GridPathwayField({
  value,
  onChange,
}: {
  readonly value: GridPathway;
  readonly onChange: (value: GridPathway) => void;
}) {
  const id = useId();
  return (
    <div className="field field-wide">
      <label htmlFor={id}>Grid carbon pathway</label>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value as GridPathway)}
      >
        {GRID_PATHWAYS.map((pathway) => (
          <option key={pathway} value={pathway}>
            {GRID_PATHWAY_NAMES[pathway]}
          </option>
        ))}
      </select>
    </div>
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
  const { costs, embodied } = inputs;
  /** Change part of one device's costs. */
  const setCost =
    <K extends keyof LifetimeCostParams>(key: K) =>
    (value: Partial<LifetimeCostParams[K]>) =>
      set("costs")({ ...costs, [key]: { ...(costs[key] as object), ...value } });
  const setEmbodied = (value: Partial<typeof embodied>) =>
    set("embodied")({ ...embodied, ...value });

  return (
    <div className="inputs">
      <h2 className="settings-title">Settings</h2>
      <p className="note">
        Every tariff and control strategy is run for the devices picked above. Configure each device
        and the home it serves below; these settings are used in every system combination.
      </p>

      <Section title="Household">
        <Group title="Everyday Electricity Use">
          <ParamFields
            values={inputs.applianceLoad}
            specs={APPLIANCE_LOAD_FIELDS}
            onChange={set("applianceLoad")}
          />
        </Group>
      </Section>

      <Section title="Solar and Battery">
        <Group title="Solar Panels and Inverter">
          <ParamFields values={inputs.solar} specs={SOLAR_FIELDS} onChange={set("solar")} />
          <Costs>
            <ParamFields
              values={costs.solar}
              specs={SOLAR_COST_FIELDS}
              onChange={setCost("solar")}
            />
            <VatChoice
              value={costs.solar.vatRate}
              onChange={(vatRate) => setCost("solar")({ vatRate })}
            />
          </Costs>
          <Embodied>
            <ParamFields values={embodied} specs={SOLAR_EMBODIED_FIELDS} onChange={setEmbodied} />
          </Embodied>
        </Group>
        <Group title="Site and Panel Direction">
          <ParamFields values={inputs.site} specs={SITE_FIELDS} onChange={set("site")} />
        </Group>
        <Group title="Battery">
          <p className="unit">
            Round trip as an AC-coupled battery with its own inverter. Run DC-coupled with solar,
            the same cells skip two conversions, which the solar inverter counts instead.
          </p>
          <ParamFields values={inputs.battery} specs={BATTERY_FIELDS} onChange={set("battery")} />
          <Costs>
            <ParamFields
              values={costs.battery}
              specs={BATTERY_COST_FIELDS}
              onChange={setCost("battery")}
            />
            <VatChoice
              value={costs.battery.vatRate}
              onChange={(vatRate) => setCost("battery")({ vatRate })}
            />
          </Costs>
          <Embodied>
            <ParamFields values={embodied} specs={BATTERY_EMBODIED_FIELDS} onChange={setEmbodied} />
          </Embodied>
        </Group>
      </Section>

      <Section title="Heating">
        <Group title="Heat Pump">
          <ParamFields
            values={inputs.heatPump}
            specs={HEAT_PUMP_FIELDS}
            onChange={set("heatPump")}
          />
          <ParamFields
            values={inputs}
            specs={GAS_SUPPLY_FIELDS}
            onChange={({ disconnectGas }) => set("disconnectGas")(disconnectGas)}
          />
          <Costs>
            <ParamFields
              values={costs.heatPump}
              specs={HEAT_PUMP_COST_FIELDS}
              onChange={setCost("heatPump")}
            />
            <VatChoice
              value={costs.heatPump.vatRate}
              onChange={(vatRate) => setCost("heatPump")({ vatRate })}
            />
          </Costs>
          <Embodied>
            <ParamFields
              values={embodied}
              specs={HEAT_PUMP_EMBODIED_FIELDS}
              onChange={setEmbodied}
            />
          </Embodied>
        </Group>
        <Group title="Building">
          <ParamFields
            values={inputs.building}
            specs={BUILDING_FIELDS}
            onChange={set("building")}
          />
        </Group>
        <Group title="Hot Water Cylinder">
          <ParamFields
            values={inputs.hotWater}
            specs={HOT_WATER_FIELDS}
            onChange={set("hotWater")}
          />
        </Group>
      </Section>

      <Section title="Electric Vehicle">
        <Group title="Electric Vehicle">
          <ParamFields values={inputs.ev} specs={EV_FIELDS} onChange={set("ev")} />
          <Costs>
            {costs.includeVehicleCosts ? (
              <>
                <CarCostFields car={costs.ev} onChange={setCost("ev")} />
                <ParamFields values={costs.ev} specs={EV_GRANT_FIELDS} onChange={setCost("ev")} />
                <ParamFields
                  values={costs.ev}
                  specs={EV_MILEAGE_CHARGE_FIELDS}
                  onChange={setCost("ev")}
                />
              </>
            ) : (
              <p className="unit">{VEHICLE_COSTS_OFF}</p>
            )}
            <ParamFields
              values={costs.charger}
              specs={CHARGER_COST_FIELDS}
              onChange={setCost("charger")}
            />
          </Costs>
          <Embodied>
            <p className="unit">
              The car battery&apos;s size is its capacity, set above. A car&apos;s carbon is shared
              between its owners: the household carries the share of its working life it uses, from
              the age it was bought at for the years it is kept.
            </p>
            <ParamFields values={embodied} specs={EV_EMBODIED_FIELDS} onChange={setEmbodied} />
          </Embodied>
        </Group>
      </Section>

      <Section title="Electricity Tariffs">
        <Group title="Flat Tariff">
          <ParamFields
            values={inputs.flatTariff}
            specs={FLAT_TARIFF_FIELDS}
            onChange={set("flatTariff")}
          />
        </Group>
        <Group title="Time of Use Tariff">
          <TimeOfUseBands
            tariff={inputs.timeOfUseTariff}
            onChange={(timeOfUseTariff) => onChange({ ...inputs, timeOfUseTariff })}
          />
        </Group>
        <Group title="EV Time of Use Tariff">
          <p className="unit">For homes with an EV only.</p>
          <TimeOfUseBands
            tariff={inputs.evTimeOfUseTariff}
            onChange={(evTimeOfUseTariff) => onChange({ ...inputs, evTimeOfUseTariff })}
          />
        </Group>
        <Group title="Dynamic Tariff">
          <ParamFields
            values={inputs.dynamicTariff}
            specs={DYNAMIC_TARIFF_FIELDS}
            onChange={set("dynamicTariff")}
          />
        </Group>
      </Section>

      <Section
        title="Payback and Lifetime Savings"
        note="Each setup's yearly saving is repeated over these years, against what its devices cost to buy and replace. Prices are in each device's Costs. Everything is in today's money: later years are discounted at the discount rate, so a pound saved in year 20 counts for less than one spent today. Set it to 0% to count every pound the same. Each setup's yearly carbon is counted over the same years, with the grid's part following the pathway below, and with the carbon of making and replacing its devices, from each device's Embodied Carbon. Carbon is not discounted."
      >
        <div className="fields">
          <ParamFields
            values={costs}
            specs={PERIOD_FIELDS}
            onChange={(period) => set("costs")({ ...costs, ...period })}
          />
          <ParamFields
            values={costs}
            specs={VEHICLE_COSTS_FIELDS}
            onChange={(vehicle) => set("costs")({ ...costs, ...vehicle })}
          />
          <p className="unit">
            The price of each car, its finance, resale value, servicing, insurance and tax. Off, an
            EV setup counts only its charger and the energy it saves, petrol included.
          </p>
          <GridPathwayField value={inputs.gridPathway} onChange={set("gridPathway")} />
          <ParamFields
            values={inputs}
            specs={START_YEAR_FIELDS}
            onChange={(value) => onChange({ ...inputs, ...value })}
          />
        </div>
        <p className="note">
          The grid's carbon follows the pathway chosen from the first year, scaling the carbon of
          the electricity imported each year; gas and petrol stay as they are. The pathways are
          NESO's{" "}
          <a href="https://www.neso.energy/publications/future-energy-scenarios-fes">
            Future Energy Scenarios 2025
          </a>
          , leaving out carbon removed by power stations with carbon capture.
        </p>
      </Section>

      <Section
        title="Weather and Grid"
        note="Every setup runs once for each year of weather, each year from its own seed, counting on from the first. The table and charts show the average year."
      >
        <div className="fields">
          <div className="field">
            <label htmlFor="weather-years">Weather years</label>
            <input
              id="weather-years"
              type="number"
              required
              min={1}
              max={MAX_WEATHER_YEARS}
              step={1}
              value={inputs.weatherYears}
              onChange={(event) => {
                const years = event.target.valueAsNumber;
                if (Number.isInteger(years) && years >= 1 && years <= MAX_WEATHER_YEARS)
                  set("weatherYears")(years);
              }}
            />
            <span className="unit" />
          </div>
          <div className="field">
            <label htmlFor="weather-seed">First weather seed</label>
            <input
              id="weather-seed"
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
            <span className="unit" />
          </div>
        </div>
        <Group title="Synthetic Weather">
          <ParamFields values={inputs.weather} specs={WEATHER_FIELDS} onChange={set("weather")} />
        </Group>
        <Group title="Synthetic Grid Carbon">
          <ParamFields values={inputs.carbon} specs={CARBON_FIELDS} onChange={set("carbon")} />
        </Group>
        <Group title="Grid Connection">
          <ParamFields values={inputs.grid} specs={GRID_CONNECTION_FIELDS} onChange={set("grid")} />
        </Group>
      </Section>

      <Section title="Baseline (Fossil Fuels)">
        <Group title="Gas Boiler">
          <ParamFields
            values={inputs.fossil.boiler}
            specs={BOILER_FIELDS}
            onChange={(boiler) => set("fossil")({ ...inputs.fossil, boiler })}
          />
          <ParamFields
            values={inputs.fossil.prices}
            specs={GAS_PRICE_FIELDS}
            onChange={(gas) =>
              set("fossil")({ ...inputs.fossil, prices: { ...inputs.fossil.prices, ...gas } })
            }
          />
          <ParamFields
            values={inputs.fossil.carbon}
            specs={GAS_CARBON_FIELDS}
            onChange={(gas) =>
              set("fossil")({ ...inputs.fossil, carbon: { ...inputs.fossil.carbon, ...gas } })
            }
          />
          <Costs>
            <p className="unit">Not bought by a home with a heat pump.</p>
            <ParamFields
              values={costs.avoided}
              specs={BOILER_COST_FIELDS}
              onChange={setCost("avoided")}
            />
          </Costs>
          <Embodied>
            <ParamFields values={embodied} specs={BOILER_EMBODIED_FIELDS} onChange={setEmbodied} />
          </Embodied>
        </Group>
        <Group title="Internal Combustion Engine Vehicle">
          <ParamFields
            values={inputs.fossil.car}
            specs={PETROL_CAR_FIELDS}
            onChange={(car) => set("fossil")({ ...inputs.fossil, car })}
          />
          <ParamFields
            values={inputs.fossil.prices}
            specs={PETROL_PRICE_FIELDS}
            onChange={(petrol) =>
              set("fossil")({ ...inputs.fossil, prices: { ...inputs.fossil.prices, ...petrol } })
            }
          />
          <ParamFields
            values={inputs.fossil.carbon}
            specs={PETROL_CARBON_FIELDS}
            onChange={(petrol) =>
              set("fossil")({ ...inputs.fossil, carbon: { ...inputs.fossil.carbon, ...petrol } })
            }
          />
          <Costs>
            {costs.includeVehicleCosts ? (
              <>
                <p className="unit">A comparable car. Not bought by a home with an EV.</p>
                <CarCostFields
                  car={costs.avoided.petrolCar}
                  onChange={(petrolCar) =>
                    setCost("avoided")({ petrolCar: { ...costs.avoided.petrolCar, ...petrolCar } })
                  }
                />
                <ParamFields
                  values={costs.avoided}
                  specs={PETROL_CAR_AGE_FIELDS}
                  onChange={setCost("avoided")}
                />
              </>
            ) : (
              <p className="unit">{VEHICLE_COSTS_OFF}</p>
            )}
          </Costs>
          <Embodied>
            <ParamFields
              values={embodied}
              specs={PETROL_CAR_EMBODIED_FIELDS}
              onChange={setEmbodied}
            />
          </Embodied>
        </Group>
      </Section>
    </div>
  );
}

/** One import price per rate band; the band start times stay as they are for now. */
function TimeOfUseBands({
  tariff,
  onChange,
}: {
  readonly tariff: TimeOfUseTariffParams;
  readonly onChange: (tariff: TimeOfUseTariffParams) => void;
}) {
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
              ...tariff,
              bands: tariff.bands.map((other, otherIndex) =>
                otherIndex === bandIndex ? { ...other, pencePerKWh } : other,
              ),
            })
          }
        />
      ))}
      <ParamFields
        values={tariff}
        specs={TIME_OF_USE_TARIFF_FIELDS}
        onChange={(values) => onChange({ ...tariff, ...values })}
      />
    </>
  );
}
