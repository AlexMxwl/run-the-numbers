import { type ReactNode, useId } from "react";
import { Glossed } from "#src/Glossed.tsx";
import type { BandedExportTariffParams, TimeOfUseBand, TimeOfUseTariffParams } from "@rtn/api";
import {
  batteryPricePounds,
  VAT_RATES,
  evPremium,
  gasUnitPrices,
  tripsPerYear,
  type BatteryCosts,
  type CarBought,
  type Cooker,
  type CookerEnergy,
  type ElectricVehicleCosts,
  type FuelPrices,
  type LifetimeCostParams,
  type VatRate,
  type ElectricVehicleParams,
  GRID_PATHWAYS,
  type GridPathway,
} from "@rtn/domain";
import { formatWholePounds } from "../format.ts";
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
  SOLAR_EMBODIED_FIELDS,
  BATTERY_FIELDS,
  BOILER_COST_FIELDS,
  BOILER_FIELDS,
  CHARGER_COST_FIELDS,
  COOKER_FIELDS,
  COOKING_COST_FIELDS,
  COOKING_EMBODIED_FIELDS,
  COOKING_SWITCH_FIELDS,
  ELECTRIFIED_COOKING_FIELDS,
  EV_PARITY_FIELDS,
  EV_PREMIUM_FALLS_FIELDS,
  EV_PRICE_FIELDS,
  EV_USED_FIELDS,
  EV_KEPT_FIELDS,
  EV_MILEAGE_CHARGE_FIELDS,
  HEAT_PUMP_COST_FIELDS,
  EV_GRANT_FIELDS,
  GAS_SUPPLY_FIELDS,
  PERIOD_FIELDS,
  EV_PREMIUM_TOGGLE_FIELDS,
  START_YEAR_FIELDS,
  SOLAR_COST_FIELDS,
  BUILDING_FIELDS,
  CARBON_FIELDS,
  BANDED_EXPORT_TARIFF_FIELDS,
  DYNAMIC_TARIFF_FIELDS,
  EV_SPEC_FIELDS,
  VEHICLE_USE_FIELDS,
  GRID_CONNECTION_FIELDS,
  FLAT_TARIFF_FIELDS,
  GAS_CARBON_FIELDS,
  GAS_PRICE_FIELDS,
  HEAT_PUMP_FIELDS,
  hotWaterFields,
  PETROL_CAR_FIELDS,
  PETROL_CARBON_FIELDS,
  PETROL_CAR_EMBODIED_FIELDS,
  CAR_LIFE_EMBODIED_FIELDS,
  PETROL_PRICE_FIELDS,
  SITE_FIELDS,
  SOLAR_FIELDS,
  TIME_OF_USE_TARIFF_FIELDS,
  WEATHER_FIELDS,
} from "./fields.ts";
import { type Inputs, MAX_WEATHER_YEARS } from "./inputs.ts";
import { WeekField } from "./WeekField.tsx";

function Group({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  return (
    <details className="group">
      <summary>
        <Glossed>{title}</Glossed>
      </summary>
      <div className="fields">{children}</div>
    </details>
  );
}

/** A run of related groups under a heading that folds them away, set apart by a line above. */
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
      <details>
        <summary>
          <h3 className="settings-heading">{title}</h3>
        </summary>
        {note !== undefined && (
          <p className="note">
            <Glossed>{note}</Glossed>
          </p>
        )}
        {children}
      </details>
    </section>
  );
}

const EV_PREMIUM_OFF =
  "The EV's extra cost over a petrol vehicle is left out. Turn on Include the extra cost of an EV, under Payback and Lifetime Savings, to count it.";

/** A small heading over a device's costs, below its own settings. */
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

const BOUGHT_OPTIONS: readonly { value: CarBought; label: string }[] = [
  { value: "new", label: "New" },
  { value: "used", label: "Used" },
];

const COOKER_OPTIONS: readonly { value: Cooker; label: string }[] = [
  { value: "electric", label: "Electric" },
  { value: "mixed", label: "Gas hob, electric oven" },
  { value: "gas", label: "Gas" },
];

/** What the cooking settings mean for the gas supply of a home with a heat pump. */
function cookingNote({ electrifyCooking }: Inputs): string {
  return electrifyCooking
    ? "A setup with a heat pump pays for the switch and cooks with electricity. Without a heat pump, today's cooker stays."
    : "A setup with a heat pump then keeps its gas supply for cooking, and pays any gas standing charge.";
}

/** What the distance a year comes to on each day out, and whether the EV can go that far. */
function vehicleUseNote(ev: ElectricVehicleParams): string {
  const trips = tripsPerYear(ev.week);
  if (trips === 0)
    return "The vehicle never goes out, so no driving is counted, whatever the distance set.";
  const daysOut = ev.week.filter((day) => !day.homeAllDay).length;
  const tripKm = ev.kmPerYear / trips;
  const km = (value: number) => `${Math.round(value).toLocaleString("en-GB")} km`;
  const note = `Out ${daysOut} ${daysOut === 1 ? "day" : "days"} a week, driving about ${km(tripKm)} each time. Changing the days out shares the same yearly distance between them, for the EV and the petrol vehicle alike. An EV can charge whenever it is at home.`;
  const rangeKm = (ev.batteryKWh * ev.targetFraction) / ev.kWhPerKm;
  return tripKm <= rangeKm
    ? note
    : `${note} That is further than the ${km(rangeKm)} the EV can go on the charge it leaves with. Charging away from home is not counted, so its costs and emissions come out too low.`;
}

/** What the battery's prices work out to at the size set. */
function batteryPriceNote(costs: BatteryCosts, capacityKWh: number): string {
  const alone = formatWholePounds(batteryPricePounds(costs, capacityKWh));
  const together = formatWholePounds(batteryPricePounds(costs, capacityKWh, true));
  const price = `Before VAT, a ${capacityKWh} kWh battery costs ${alone} fitted`;
  return alone === together
    ? `${price}.`
    : `${price} on its own, or ${together} when fitted together with solar panels.`;
}

/** What the EV's settings work out to, over the equivalent petrol vehicle, now and when it is replaced. */
function premiumNote(ev: ElectricVehicleCosts): string {
  const first = firstPremiumNote(ev);
  if (!ev.premiumFalls) return first;
  const next = evPremium(ev, ev.lifetimeYears).premiumPounds;
  const more = next > 0 ? `${formatWholePounds(next)} more than` : "the same as";
  return `${first} When it is replaced, the next EV costs ${more} the petrol vehicle.`;
}

/** The same for the first EV alone. */
function firstPremiumNote(ev: ElectricVehicleCosts): string {
  const { premiumPounds, extraValueLostPounds } = evPremium(ev);
  const grant = ev.bought === "used" ? " No grant applies to a used vehicle." : "";
  if (premiumPounds === 0)
    return `Bought this way, the EV costs the same as the petrol vehicle: its faster depreciation has closed the gap.${grant}`;
  const left = -extraValueLostPounds;
  const sold =
    left > 0
      ? `${formatWholePounds(left)} of it is left when the EV is sold`
      : `${ev.premiumFalls ? "faster depreciation and falling prices wear" : "its faster depreciation wears"} that down to nothing by the time it is sold`;
  return `Bought this way, the EV costs ${formatWholePounds(premiumPounds)} more than the petrol vehicle, and ${sold}.${grant}`;
}

/** What scrapping the gas standing charge works out to, at the prices set. */
function gasStandingChargeNote(prices: FuelPrices): string {
  if (!prices.scrapGasStandingCharge)
    return "The standing charge is paid by any home with a gas supply, a heat pump home that keeps one included.";
  const yearlyPence = prices.gasStandingChargePencePerDay * 365;
  const risePence = gasUnitPrices(prices).pencePerKWh - prices.gasPencePerKWh;
  return `The UK Government plans to scrap the standing charge and move its cost onto the unit rate. Spread over a typical home's ${prices.typicalGasKWhPerYear.toLocaleString("en-GB")} kWh, ${formatWholePounds(yearlyPence / 100)} a year adds ${risePence.toFixed(2)}p to each kWh. A heat pump home that keeps its gas supply then pays only for the gas it burns.`;
}

function VatChoice({
  value,
  onChange,
}: {
  readonly value: VatRate;
  readonly onChange: (value: VatRate) => void;
}) {
  return <Choice label="VAT" options={VAT_OPTIONS} value={value} onChange={onChange} />;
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
  const { cooking } = inputs.applianceLoad;
  const setCooking = (value: Partial<typeof cooking>) =>
    set("applianceLoad")({ ...inputs.applianceLoad, cooking: { ...cooking, ...value } });
  /** Change what one cooker uses. */
  const setCookerEnergy = (cooker: Cooker) => (value: Partial<CookerEnergy>) =>
    setCooking({
      energy: { ...cooking.energy, [cooker]: { ...cooking.energy[cooker], ...value } },
    });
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
        <Group title="Lights and Appliances">
          <ParamFields
            values={inputs.applianceLoad}
            specs={APPLIANCE_LOAD_FIELDS}
            onChange={set("applianceLoad")}
          />
          <p className="unit">
            Annual use includes the electricity of today&apos;s cooker, as a bill does.
          </p>
        </Group>
        <Group title="Cooking">
          <Choice
            label="Today's cooker"
            options={COOKER_OPTIONS}
            value={cooking.today}
            onChange={(today) => setCooking({ today })}
          />
          <ParamFields
            key={cooking.today}
            values={cooking.energy[cooking.today]}
            specs={COOKER_FIELDS[cooking.today]}
            onChange={setCookerEnergy(cooking.today)}
          />
          {cooking.today !== "electric" && (
            <>
              <ParamFields
                values={inputs}
                specs={COOKING_SWITCH_FIELDS}
                onChange={({ electrifyCooking }) => set("electrifyCooking")(electrifyCooking)}
              />
              <p className="unit">
                <Glossed>{cookingNote(inputs)}</Glossed>
              </p>
              {inputs.electrifyCooking && (
                <>
                  <ParamFields
                    values={cooking.energy.electric}
                    specs={ELECTRIFIED_COOKING_FIELDS}
                    onChange={setCookerEnergy("electric")}
                  />
                  <Costs>
                    <ParamFields
                      key={cooking.today}
                      values={costs.cooking}
                      specs={COOKING_COST_FIELDS[cooking.today]}
                      onChange={setCost("cooking")}
                    />
                  </Costs>
                  <Embodied>
                    <ParamFields
                      key={cooking.today}
                      values={embodied}
                      specs={COOKING_EMBODIED_FIELDS[cooking.today]}
                      onChange={setEmbodied}
                    />
                  </Embodied>
                </>
              )}
            </>
          )}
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
            <Glossed>
              Round trip as an AC-coupled battery with its own inverter. Run DC-coupled with solar,
              the same cells skip two conversions, which the solar inverter counts instead.
            </Glossed>
          </p>
          <ParamFields values={inputs.battery} specs={BATTERY_FIELDS} onChange={set("battery")} />
          <Costs>
            <ParamFields
              values={costs.battery}
              specs={BATTERY_COST_FIELDS}
              onChange={setCost("battery")}
            />
            <p className="unit">
              <Glossed>{batteryPriceNote(costs.battery, inputs.battery.capacityKWh)}</Glossed>
            </p>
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
          {inputs.disconnectGas &&
            !inputs.electrifyCooking &&
            cooking.energy[cooking.today].gasKWh > 0 && (
              <p className="unit">
                The supply stays while the home cooks with gas. Turn on Switch to electric cooking,
                under Cooking, to disconnect it.
              </p>
            )}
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
        <Group title="Gas Boiler (Baseline)">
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
          <p className="unit">
            <Glossed>{gasStandingChargeNote(inputs.fossil.prices)}</Glossed>
          </p>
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
            specs={hotWaterFields(inputs.hotWater.setpointC)}
            onChange={set("hotWater")}
          />
        </Group>
      </Section>

      <Section title="Vehicles">
        <Group title="Electric Vehicle Specifications">
          <ParamFields
            values={inputs.ev}
            specs={EV_SPEC_FIELDS}
            onChange={(ev) => set("ev")({ ...inputs.ev, ...ev })}
          />
          <Embodied>
            <p className="unit">
              <Glossed>
                Unlike its costs, the carbon of making the whole EV is counted, against the whole
                petrol vehicles it replaces. The battery&apos;s size is its usable capacity, set
                above.
              </Glossed>
            </p>
            <ParamFields values={embodied} specs={EV_EMBODIED_FIELDS} onChange={setEmbodied} />
          </Embodied>
        </Group>
        <Group title="Baseline Vehicle Specifications">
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
          <Embodied>
            <p className="unit">
              <Glossed>A comparable vehicle. Not bought by a home with an EV.</Glossed>
            </p>
            <ParamFields
              values={embodied}
              specs={PETROL_CAR_EMBODIED_FIELDS}
              onChange={setEmbodied}
            />
          </Embodied>
        </Group>
        <Group title="Vehicle Use">
          <ParamFields
            values={inputs.ev}
            specs={VEHICLE_USE_FIELDS}
            onChange={(ev) => set("ev")({ ...inputs.ev, ...ev })}
          />
          <WeekField week={inputs.ev.week} onChange={(week) => set("ev")({ ...inputs.ev, week })} />
          <p className="unit">
            <Glossed>{vehicleUseNote(inputs.ev)}</Glossed>
          </p>
          <Embodied>
            <p className="unit">
              A vehicle&apos;s carbon is shared between its owners: the household carries the share
              of its working life it uses, from the age it is bought at for the years it is kept
              (both under Relative Ownership Costs). Today&apos;s petrol vehicle is replaced once it
              has been kept that long.
            </p>
            <ParamFields
              values={embodied}
              specs={CAR_LIFE_EMBODIED_FIELDS}
              onChange={setEmbodied}
            />
          </Embodied>
        </Group>
        <Group title="Relative Ownership Costs">
          {costs.includeEvPremium ? (
            <>
              <p className="unit">
                <Glossed>
                  What the EV adds over the equivalent petrol vehicle, bought when the household
                  next replaces its vehicle.
                </Glossed>
              </p>
              <Choice
                label="Bought"
                options={BOUGHT_OPTIONS}
                value={costs.ev.bought}
                onChange={(bought) => setCost("ev")({ bought })}
              />
              <ParamFields values={costs.ev} specs={EV_PRICE_FIELDS} onChange={setCost("ev")} />
              <ParamFields
                values={costs.ev}
                specs={EV_PREMIUM_FALLS_FIELDS}
                onChange={setCost("ev")}
              />
              {costs.ev.premiumFalls && (
                <ParamFields values={costs.ev} specs={EV_PARITY_FIELDS} onChange={setCost("ev")} />
              )}
              {costs.ev.bought === "used" && (
                <ParamFields values={costs.ev} specs={EV_USED_FIELDS} onChange={setCost("ev")} />
              )}
              <ParamFields values={costs.ev} specs={EV_KEPT_FIELDS} onChange={setCost("ev")} />
              <p className="unit">
                <Glossed>{premiumNote(costs.ev)}</Glossed>
              </p>
              {costs.ev.bought === "new" && (
                <ParamFields values={costs.ev} specs={EV_GRANT_FIELDS} onChange={setCost("ev")} />
              )}
            </>
          ) : (
            <p className="unit">
              <Glossed>{EV_PREMIUM_OFF}</Glossed>
            </p>
          )}
          <ParamFields
            values={costs.ev}
            specs={EV_MILEAGE_CHARGE_FIELDS}
            onChange={setCost("ev")}
          />
          <ParamFields
            values={costs.charger}
            specs={CHARGER_COST_FIELDS}
            onChange={setCost("charger")}
          />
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
        <Group title="Economy 7 Tariff">
          <TimeOfUseBands
            tariff={inputs.economy7Tariff}
            onChange={(economy7Tariff) => onChange({ ...inputs, economy7Tariff })}
          />
        </Group>
        <Group title="Heat Pump Tariff">
          <p className="unit">For homes with a heat pump only.</p>
          <TimeOfUseBands
            tariff={inputs.heatPumpTariff}
            onChange={(heatPumpTariff) => onChange({ ...inputs, heatPumpTariff })}
          />
        </Group>
        <Group title="EV Tariff">
          <p className="unit">
            <Glossed>For homes with an EV only.</Glossed>
          </p>
          <TimeOfUseBands
            tariff={inputs.evTariff}
            onChange={(evTariff) => onChange({ ...inputs, evTariff })}
          />
        </Group>
        <Group title="Solar Tariff">
          <p className="unit">
            For homes with solar panels only. Export is paid by time of day too.
          </p>
          <BandedExportBands
            tariff={inputs.solarTariff}
            onChange={(solarTariff) => onChange({ ...inputs, solarTariff })}
          />
        </Group>
        <Group title="Dynamic Tariff">
          <p className="unit">For homes with a battery only.</p>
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
            values={inputs}
            specs={START_YEAR_FIELDS}
            onChange={(value) => onChange({ ...inputs, ...value })}
          />
          <GridPathwayField value={inputs.gridPathway} onChange={set("gridPathway")} />
          <ParamFields
            values={costs}
            specs={EV_PREMIUM_TOGGLE_FIELDS}
            onChange={(toggle) => set("costs")({ ...costs, ...toggle })}
          />
          <p className="unit">
            <Glossed>
              The EV's price premium over the equivalent petrol vehicle, less any grant, and the
              extra value it loses. The vehicles themselves, their finance, servicing and insurance
              are left to vehicle cost calculators. Off, an EV setup counts only its charger and the
              energy it saves, petrol and any mileage charge included.
            </Glossed>
          </p>
        </div>
        <p className="note">
          <Glossed>
            The grid's carbon follows the pathway chosen from the first year, scaling the carbon of
            the electricity imported each year; gas and petrol stay as they are. The pathways are
            NESO's{" "}
            <a href="https://www.neso.energy/publications/future-energy-scenarios-fes">
              Future Energy Scenarios 2025
            </a>
            , leaving out carbon removed by power stations with carbon capture.
          </Glossed>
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
    </div>
  );
}

/** One price per rate band; the band start times stay as they are for now. */
function BandPrices({
  bands,
  label,
  min,
  onChange,
}: {
  readonly bands: readonly TimeOfUseBand[];
  /** "Import" or "Export". */
  readonly label: string;
  readonly min: number;
  readonly onChange: (bands: readonly TimeOfUseBand[]) => void;
}) {
  return bands.map((band, bandIndex) => (
    <ParamFields
      key={band.start}
      values={{ pencePerKWh: band.pencePerKWh }}
      specs={{
        pencePerKWh: {
          kind: "number",
          label: `${label} price from ${band.start}`,
          unit: "p/kWh",
          min,
          max: 200,
        },
      }}
      onChange={({ pencePerKWh }) =>
        onChange(
          bands.map((other, otherIndex) =>
            otherIndex === bandIndex ? { ...other, pencePerKWh } : other,
          ),
        )
      }
    />
  ));
}

/** A time-of-use tariff whose export is priced by time of day as well. */
function BandedExportBands({
  tariff,
  onChange,
}: {
  readonly tariff: BandedExportTariffParams;
  readonly onChange: (tariff: BandedExportTariffParams) => void;
}) {
  return (
    <>
      <BandPrices
        bands={tariff.bands}
        label="Import"
        min={-50}
        onChange={(bands) => onChange({ ...tariff, bands })}
      />
      <BandPrices
        bands={tariff.exportBands}
        label="Export"
        min={0}
        onChange={(exportBands) => onChange({ ...tariff, exportBands })}
      />
      <ParamFields
        values={tariff}
        specs={BANDED_EXPORT_TARIFF_FIELDS}
        onChange={(values) => onChange({ ...tariff, ...values })}
      />
    </>
  );
}

/** One import price per rate band, then the export price and standing charge. */
function TimeOfUseBands({
  tariff,
  onChange,
}: {
  readonly tariff: TimeOfUseTariffParams;
  readonly onChange: (tariff: TimeOfUseTariffParams) => void;
}) {
  return (
    <>
      <BandPrices
        bands={tariff.bands}
        label="Import"
        min={-50}
        onChange={(bands) => onChange({ ...tariff, bands })}
      />
      <ParamFields
        values={tariff}
        specs={TIME_OF_USE_TARIFF_FIELDS}
        onChange={(values) => onChange({ ...tariff, ...values })}
      />
    </>
  );
}
