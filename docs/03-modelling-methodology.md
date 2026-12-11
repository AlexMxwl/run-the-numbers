# 3. Modelling Methodology

## 3.1 Design Principles

A single methodology must serve [use cases](/docs/02-users-and-use-cases.md) that range from casual exploration to rigorous pre-purchase analysis; these design principles seek to shape a solution that can achieve this:

- **Useful on thin data, sharper on rich data.** A worthwhile answer can be reached from basic property information, and predictions get better as more detail is supplied. Why: Good input data won’t always be available at the point of use, but it shouldn't be a barrier to getting started. In practice: Prefer sensible defaults over required fields.

- **No hidden assumptions.** Every simplifying assumption can be seen, and where it matters, changed. Why: Trust depends on users knowing what a result rests on, and use cases that warrant deeper engagement need more granularity. In practice: Detail can live behind an "advanced" layer, but it shouldn't be absent.

- **Prompt results, full fidelity.** Results return quickly enough so that adjusting a parameter, comparing systems, or answering a complex optimisation question feels fluid. Why: Questions are answered comparatively, which means running the simulation multiple times with different configurations (e.g. battery sizing, dispatch settings, tariff schedules); a slow simulation engine makes this style of enquiry impractical. In practice: When model fidelity and speed appear to conflict, the solution should be architectural rather than a reduction in the model’s resolution.

- **Answers in terms people can think in.** Results are expressed in the monthly and annual timescales people use to budget, and in units of measurement that are familiar to them. Why: The output should answer the questions people actually ask, without further processing. In practice: Aggregated views and unit conversions should be effortless for the end user.

## 3.2 Simulation Approach

The natural candidate to answer these questions is a discrete time-series simulation, with a year divided into half-hour steps, matching the native granularity of metering and time-of-use electricity pricing. At each step, the model resolves the exchange of energy within the home, and across its boundary with the outside world. The simulation is driven by the household’s demand for energy, together with external conditions (e.g. the weather, and the price of grid electricity). Figure 1 shows how this resolves into three components: the drivers beyond the boundary, the hardware model within it, and the consumption pattern model that generates the demand.

![Home energy system model](/docs/figures/model.drawio.svg)

**Figure 1 - Structure of the simulation: external drivers (left), hardware model (centre), and consumption pattern model (right). Arrows indicate the direction(s) of energy flow. Dashed line indicates the system boundary. Dotted lines group factors that influence demand.**

### External Drivers

Three drivers arrive from outside the the home. Weather (principally outdoor temperature) governs both the heat lost from the building and the performance of the heat pump. Solar irradiance determines what the photovoltaic array can generate at each moment. The electricity grid provides three changing signals: the price of imported electricity, the price paid for exports, and the carbon intensity of each imported kilowatt-hour. The grid is not unlimited: the home can import only as much power as its supply's main fuse allows, and export only as much as the network operator permits, which is usually far less. Within those limits, the grid supplies or absorbs whatever the home needs.

### Hardware Model

Within the boundary sits the hardware and its connections, represented as a configurable assembly of devices: solar array, battery storage, electric vehicle, heat pump, hot water tank, and a catch-all entity to model the other electrical loads in the house. At each half-hour time step, the model computes the resulting flows: production, consumption, charging and discharging, conversion losses, and grid import or export. The thermal state of the building is also tracked, forming a feedback loop between heating demand and the outdoor temperature. System performance is non-linear: heat pump coefficient of performance varies with outdoor and flow temperature, solar panel output with cell temperature, and inverter efficiency with power level. These are behaviours that an annual-average calculation (e.g. in a spreadsheet) would smooth away, and which the half-hour simulation resolution exists to capture.

### Consumption Pattern Model

This model produces, for every time step, what the household needs and when. An electric vehicle contributes a large schedulable load, whose profile depends on when it is plugged in at home, how far it is driven, and how much energy arrives from other sources such as public charging. Household electricity consumption combines a steady base load from refrigeration, spiky loads from appliances and cooking, and smaller, diffuse loads from electronics and lighting. The human inputs to heating demand come from temperature preferences, hot water use, and occupancy (unoccupied periods suppress both thermal and electrical loads).

## 3.3. Data Inputs

A simulation is only as trustworthy as the data it runs on, yet requiring high-quality data could exclude many people who cannot readily supply it. The data architecture is therefore designed to degrade gracefully towards default values and fallback assumptions; these are intended to be surfaced to the user, so they can be replaced with better data as it becomes available.

Equally important is transparency about the data that is used: every result should be published alongside an acknowledgement of the specific datasets employed, and of the known limitations and simplifying assumptions that accompany their use in this context. The initial scope covers the UK and Ireland, where suitable data sources are well established; the methodology is designed to extend to other regions in future. Not every data requirement can be anticipated here; further needs may be uncovered during detailed model development and user research.

**Table 2 - Data Inputs for the External Drivers**

| Input | Source | Details |
| --- | --- | --- |
| Property location | User | A street address may be supplied, but location data does not necessarily need to be that precise; it is only used to determine the relevant datasets to use for weather, electricity grid prices, and carbon intensity (outlined below). |
| Weather | External | Historic weather data time series including temperature and solar irradiance for the relevant location<sup>1</sup>. Ideally data from multiple years would be used to account for annual variability. |
| Grid import and export prices | External | Up-to-date, region-specific electricity tariffs, including fixed-window and half-hourly dynamic time-of-use tariffs<sup>2</sup>. These datasets will come from diverse sources so may have to be acquired and updated manually. |
| Grid carbon intensity | External | Carbon intensity time series (gCO<sub>2</sub>e/kWh) for the relevant region<sup>3</sup>. Where a source only reports CO<sub>2</sub>, its values are used as they are and the limitation is stated with the results. Great Britain comprises 14 electricity supply regions which vary significantly by energy source composition and their resulting emissions; this should be accounted for by the simulation. |

Notes for Table 2:

1. [The Open Weather Map API](https://openweathermap.org/api?filter=historical#collections) is a paid option for obtaining historic weather data. Alternatively, the [ECMWF reanalysis datasets](https://www.ecmwf.int/en/forecasts/datasets/browse-reanalysis-datasets) could be downloaded for free and used to provide the required time-series data after some pre-processing.
2. [Agile Octopus](https://agile.octopushome.net/historical-data) is a half-hourly variable tariff that tracks wholesale costs, and the historic data for each electricity supply region for Great Britain is free to download as a CSV.
3. [Carbon Intensity API](https://www.carbonintensity.org.uk/) provides half-hourly carbon intensity forecasts and historic actuals for each electricity supply region in Great Britain, and is free.
   [Electricity Maps API](https://app.electricitymaps.com/api) provides electricity grid carbon intensity data for many regions worldwide and is paid; this looks like the best data source to use for Northern Ireland and the Republic of Ireland.

**Table 3 - Data Inputs for the Hardware Model**

| Input | Source | Details |
| --- | --- | --- |
| Property constraints | User | Determines which devices can be included in the modelled system. Feasibility checks: a suitable surface for solar panels (roof or ground); outdoor space for a heat pump’s external unit; indoor space for a hot water cylinder; a parking location reachable by a charging cable. |
| Grid connection | User; defaults can be modified | The limits on importing from, and exporting to, the grid. Import is limited by the main fuse rating (commonly 60 A to 100 A); export by what the network operator allows (in Great Britain, 3.68 kW per phase without prior approval under G98, or an agreed limit under G99). Defaults to an 80 A supply and the G98 export limit. |
| Current equipment | User | Establishes the baseline against which electrification options are compared. Required: the current heating system energy source (electricity, gas, oil, or solid fuel) and its approximate age or type. Cooking fuel (electricity or gas) is also recorded. |
| Device performance specifications | External; can be modified by the user | Default specifications for each generic device type, at typical discrete capacities. Drawn from published data; replaceable with a specific product’s figures where known. |
| Estimated captial costs | External; can be modified by the user | Indicative prices for each device and installation, to support amortised cost comparisons between systems. These cannot be accurate to a specific property, but serve to rank options by relative cost; a user holding actual quotations can replace the defaults. |
| Embedded emissions | External; can by modified by the user | Estimates of typical manufacturing emissions for each device type, drawn from published sources where available. These are necessarily uncertain, so the values and their assumptions should be surfaced where they can be edited to explore sensitivity. |

**Table 4 - Data Inputs for the Consumption Pattern Model**

| Input | Source | Details |
| --- | --- | --- |
| Current energy consumption | User | For electricity and gas, this can be supplied as monthly or annual bills (default assumption is that these are at price cap prices), monthly or annual energy consumption (kWh), or smart meter readings if available<sup>1</sup>. Heating oil consumption should be supplied in litres (volatile prices make bills an unreliable indicator of energy delivered). Energy consumption from solid fuel would be estimated from mass supplied and type. |
| Occupancy | User | The number of people typically living in the household, and periods of time when the building is unoccupied (using less energy), e.g. when people are at work or education, or on holiday. This drives several derived estimates for energy demand. |
| Electrical demand | Derived; can be modified by the user | Estimated from user-supplied consumption data. Where heating shares the same meter, the total cannot be attributed directly. Instead, a default electrical demand profile (based on the number of occupants) is used, and the heating demand is subsequently derived as the residual of the metered total<sup>2</sup>. The default electrical demand profile can be refined through optional questionnaire responses covering the household’s habits. |
| Cooking demand | Derived; can be modified by the user | Derived from a default “energy per meal cooked” value and an assumed number of home-cooked meals (rather than occupancy). An optional questionnaire input (e.g. “how many hot meals are prepared at home per week?”) can replace the assumption with the user’s own figure. |
| Hot water demand | Derived; can be modified by the user | Derived from a default value for average hot water use per person per day, multiplied by the number of occupants. An optional questionnaire replaces the assumption with human-relatable inputs, e.g. “typical shower length in minutes”, and “showers per week”. Demand is distributed evenly across the year, except for gaps specified in the occupancy profile (e.g. holidays). |
| Space heating demand | Derived; can be modified by the user | Take the total energy supplied by the heating fuel (gas, oil, solid fuel, or electricity) and subtract every demand that fuel also serves, e.g. hot water, cooking. Whatever remains is attributed to space heating, and distributed across the year in proportion to the weather profile. Heating energy consumption is treated as a proxy measurement of the building’s heat loss. Optional user inputs sharpen this estimate: heating months, typical heating schedule, and thermostat temperature. |
| Driving patterns | User, facilitated by external data | The user describes each vehicle in use by the household (either by providing a registration<sup>3</sup>, or make and model) and specifies how it is used: time spent at home, typical driving distance, and the number of long journeys per year<sup>4</sup>. For each vehicle, a replacement electric vehicle can be selected or suggested, and its relevant specifications automatically added to the hardware model<sup>5</sup>. |

Notes for Table 4:

1. There is an [API for Octopus Energy customers](https://developer.oegb-kraken.energy/guides/rest/api-endpoints/) to access their smart meter data. Similar integrations may be possible with other suppliers.
2. Space heating is derived as the residual rather than estimated directly because it carries the greatest uncertainty of all the demand components, varying substantially with each building’s heat loss.
3. The [DVLA Vehicle Enquiry Service API](https://developer-portal.driver-vehicle-licensing.api.gov.uk/apis/vehicle-enquiry-service/vehicle-enquiry-service-description.html) could be used as a way to automatically fetch relevant specifications for vehicles currently owned by the user.
4. The number of “long” journeys per year (i.e. a round trip that could exceed the range of an electric vehicle on a full battery) is intended as a proxy measurement to estimate reliance on public charging.
5. The [EV Database data export API](https://ev-database.org/data-services-api) could be used to obtain relevant electric vehicle specifications for the simulation.

## 3.4 Data Outputs

The simulation records a snapshot of the state of every part of the system at the end of each half-hour time step. These snapshots are output as arrays of numbers and cross-referenced against an array of timestamps, from which the behaviour of any component can be reconstructed, aggregated, and summarised. Because the record is complete and uniformly structured, the same dataset can be post-processed to address a wide range of use cases, not limited to the ones identified in [Section 2](/docs/02-users-and-use-cases.md).

Each array is called a channel. Table 5 lists them all. Energy channels are totals over the half-hour step, and are measured on the home's AC wiring unless marked otherwise: DC is on the panel side of the inverter, heat is thermal energy rather than electricity, and loss is energy that leaves the system as waste heat. State channels are readings at the end of the step.

**Table 5 - Data Outputs: the channels recorded at every time step**

| Group | Channel | Meaning | Unit | Measured |
| --- | --- | --- | --- | --- |
| Solar | `solarGeneratedKWh` | Energy made by the panels, before the inverter | kWh | DC |
| Solar | `solarKWh` | Solar energy delivered to the home's wiring | kWh | AC |
| Solar | `solarToBatteryKWh` | Solar energy sent straight into a DC-coupled battery (always 0 for an AC-coupled one) | kWh | DC |
| Solar | `solarClippedKWh` | Panel energy wasted because the inverter was at its limit | kWh | DC |
| Solar | `solarCurtailedKWh` | Panel energy not used because exporting it would exceed the export limit | kWh | DC |
| Loads | `applianceLoadKWh` | Electricity used by lights, appliances and everything else that is not heating or the EV | kWh | AC |
| Loads | `heatingKWh` | Heat pump electricity for space heating | kWh | AC |
| Loads | `hotWaterKWh` | Heat pump electricity for hot water: required reheating plus any early top-up | kWh | AC |
| Loads | `legionellaKWh` | Immersion heater electricity for legionella cycles | kWh | AC |
| Loads | `heatDeliveredKWh` | Heat delivered by the heat pump, space heating plus hot water | kWh | Heat |
| Loads | `evChargeKWh` | Electricity drawn by the EV charger | kWh | AC |
| Storage | `batteryChargeKWh` | Energy the battery takes from the home's wiring | kWh | AC |
| Storage | `batteryDischargeKWh` | Energy the battery gives back to the home's wiring | kWh | AC |
| Grid | `gridImportKWh` | Electricity imported from the grid | kWh | AC |
| Grid | `gridExportKWh` | Electricity exported to the grid | kWh | AC |
| Grid | `gridImportOverLimitKWh` | Import above the import limit, needed to meet fixed loads that alone exceed it | kWh | AC |
| Losses | `conversionLossKWh` | Energy lost converting between DC and AC in the solar or hybrid inverter | kWh | Loss |
| Losses | `batteryLossKWh` | Energy lost inside the battery (including its own inverter, if AC-coupled) | kWh | Loss |
| Losses | `evChargingLossKWh` | Energy drawn by the charger but not stored in the car's battery | kWh | Loss |
| States | `batteryStoredKWh` | Energy stored in the battery | kWh | State |
| States | `evStoredKWh` | Energy stored in the EV's battery | kWh | State |
| States | `hotWaterStoredKWh` | Heat stored in the hot water tank, above mains water temperature | kWh | State |
| States | `indoorTemperatureC` | Indoor air temperature | °C | State |

### Payback and Lifetime Savings

The simulation covers one year. To show what a setup is worth over the life of its devices, that year's saving against the baseline (a gas boiler and petrol car on the flat tariff) is repeated over a comparison period, 20 years by default, and set against what the devices cost. This is worked out from the results, so changing a price needs no new run.

- **Upfront cost** is what is paid on day one: each device's installed price with the chosen VAT rate (0%, 5% or 20%), less the heat pump grant when it applies. An EV bought on finance counts its deposit; its monthly payments follow over the term.
- **Costs avoided.** A home with a heat pump no longer buys gas boilers, and one with an EV no longer buys petrol cars. Both are credited when they would have been bought: on day one, and again each time one would have worn out. The petrol car can be bought outright or on finance, like the EV, so the two can be compared on the same terms.
- **Replacements.** A device that wears out within the period is bought again at today's price, without the grant. A heat pump has its own, lower replacement price, since only the unit changes: the pipework, radiators, cylinder and design are already done. The solar inverter is replaced between panel replacements. Whatever life is left in any device at the end of the period is credited back, in proportion to its price.
- **Payback** is when the running total of savings less spending on the first purchases climbs back to zero for the last time, to the month. Later replacements are left out, as they are paid for from savings already made. "Never" means the setup does not save; "Over N years" means the period ends first.
- **Net saving** over the period counts everything: savings, purchases, replacements, finance payments and the life left at the end.

For simplicity in this first version, money is not discounted (a pound in year 20 counts the same as one today), the yearly saving rises only by an optional energy price rise, and panels and batteries do not degrade.

**Self-sufficiency** is the share of the electricity used by the home and its EV that did not come from the grid: one minus imports over use. **Self-consumption** is that electricity in kWh, use minus imports. Both are measured from imports so that they read the same however a battery is wired: solar stored in a DC-coupled battery never reaches the home's wiring as solar, only later as battery discharge. A battery's losses, and any energy it takes from the grid, raise imports, so the score errs low rather than high. It counts electricity only: a home that still burns gas is not credited or penalised for it.

## 3.5 Validation

A model that purports to counter misinformation must itself be demonstrably trustworthy. Validation proceeds on three fronts:

- Benchmarking simulated consumption and cost against real billing data.
- Sensitivity analysis on the shakiest assumptions, so that outputs can be presented as ranges with the influential variables named.
- Comparison against published studies where available, e.g. the work done by [Energy House Labs](https://energyhouselabs.salford.ac.uk/) at the University of Salford.

[Next: 4. Domain Model](/docs/04-domain-model.md)
