# 4. Domain Model

This chapter defines the language used to describe the simulation. The same words appear in these documents, in the user interface and in the code, so that each term means one thing wherever it is read. Terms in **bold** are defined in Table 4.1. Most of the chapter is reference material, to be looked up rather than read from start to finish:

- [4.1 Simulation Loop](#41-simulation-loop) gives a short overview of how a simulation runs, in the terms defined here.

- [4.2 Definitions](#42-definitions): every term, in alphabetical order, with the names the code uses for it.

- [4.3 Bounded Contexts](#43-bounded-contexts): the parts the model is divided into, and their responsibilities.

- [4.4 Units and Sign Conventions](#44-units-and-sign-conventions): the unit of every quantity, and how the direction of a flow is expressed.

- [4.5 Invariants](#45-invariants): the rules that every simulation run obeys.

## 4.1 Simulation Loop

A simulation run takes a **Household**, a year of **Conditions** and a **Control Strategy**, and steps through the year one **Step** (half an hour) at a time. Each step follows the same sequence:

1. Read **Conditions** for the current **Step**.
1. Ask the **Solar Array** what it generates under those **Conditions**.
1. Ask each consuming **Device** what it needs during that **Step**: the **Appliance Load**, and the **Heat Pump** for the **Hot Water Tank** and **Building**. Together these are the **Fixed Load**.
1. The **Control Strategy** decides the **Flexible Load**: how much to charge the **Electric Vehicle**, how much to charge or discharge the **Battery**, how much **Hot Water Top-up** to give, and how much to **Pre-heat** the **Building**.
1. Keep the **Step** within the **Grid Connection**: above the **Export Limit**, the **Battery** stops discharging into the grid and then solar is curtailed; above the **Import Limit**, battery charging from the grid gives way, then **Hot Water Top-up**, **Pre-heat** and EV charging.
1. Update the state of each **Device** within its limits. **Grid Import** or **Grid Export** is whatever balances the **Step**.
1. Record every **Channel** in the **Simulation Record** for reporting and analysis.

Once every step has run, the Accounting context rolls the **Simulation Record** up into monthly and annual **Period Totals**.

## 4.2 Definitions

**Table 4.1 - Definitions**

| Term | Definition | In code |
| --- | --- | --- |
| **Accounts** | The **Period Totals** for one **Run**: one per month (starting in January) and one for the year. | `Accounts` |
| **Appliance Load** | Electricity used by everything that is not space heating, hot water or the **Electric Vehicle**: lights, appliances, electronics, and cooking where the **Cooker** is electric. Its annual figure is the home's today, so it includes what today's **Cooker** uses. | `ApplianceLoad`, `ApplianceLoadParams`, `applianceLoadKWh` |
| **Avoided Cost** | A purchase a **System** makes unnecessary, credited when the **Baseline** would have made it: a gas boiler for a home with a **Heat Pump**. Credited each time the avoided boiler would have worn out: the first when today's would have, given its age. | `AvoidedCosts`, `boilerAgeYears`, `"boiler"` |
| **Baseline** | The same home run the way most UK homes run today: grid electricity for the **Appliance Load**, a gas boiler for space heating and hot water, today's **Cooker**, a petrol vehicle for the same weekday driving, and no solar or battery. When no EV is being considered, driving is left out of the **Baseline** and every **System** alike, so no petrol is counted. It is the "before" picture that a **System** is compared with. | `BaselineConfig`, `FossilParams`, `BoilerParams`, `PetrolCarParams` |
| **Baseline Comparison** | The **Whole-home Totals** of the **Baseline** and of the **System** for one year, with the **Saving** and **Carbon Saved** between them. | `BaselineComparison`, `compareWithBaseline` |
| **Battery** | A stationary home battery. It stores electricity between steps, within its usable capacity and above its **Reserve**. | `Battery`, `BatteryParams` |
| **Battery Coupling** | How a **Battery** connects to the home. _AC-coupled_: it has its own inverter and connects to the home's AC wiring. _DC-coupled_: it shares a **Hybrid Inverter** with the **Solar Array** and sits on the panels' DC side, so solar charges it without conversion. | `BatteryCoupling` (`"ac"`, `"dc"`) |
| **Battery Export** | The part of **Grid Export** in a **Step** beyond what the solar panels sent to the home's AC wiring in it, and so sold by the **Battery**, whether solar or the grid had filled it. The rest is solar exported. | `batteryExportKWh` |
| **Battery Loss** | Energy lost inside a **Battery** between its **Terminals** and its cells, when charging and when discharging. For an AC-coupled battery it includes the battery's own inverter; for a DC-coupled battery it covers the cells alone. | `batteryLossKWh` |
| **Battery Price** | What a **Battery** costs fitted: a fixed part that any battery costs to fit, whatever its size (labour, the inverter, surveys and paperwork), plus a price for each kWh of capacity, less a saving when it is fitted in the same job as solar panels. | `BatteryCosts`, `fixedPounds`, `perKWhPounds`, `withSolarSavingPounds`, `batteryPricePounds` |
| **Battery Size Search** | How a ranking finds each setup's best **Battery** size. Sizes go up in whole steps of one module (2.5 kWh by default), from one step to the largest allowed. Every setup with a battery is run at the smallest size first, then one step larger in each round, and stops once two sizes in a row have done worse than its best on both **Net Saving** and **Lifetime Carbon**, or at the largest size. Net saving rises less with each step while the **Battery Price** rises evenly, so past its peak it keeps falling; likewise lifetime carbon past its low point, as **Embodied Carbon** rises evenly with size. The ranking shows each such setup at its _best-value size_ (highest net saving) and, where it differs, its _lowest-carbon size_ (least lifetime carbon). The search runs in the first year of weather only (the sizing's _search years_, 1 by default); the setups the ranking shows, each without a battery and each battery setup at its best sizes, then run in every other year, so only they are averaged over all the years. A battery's power grows with its modules, up to its own limit. | `BatterySizing`, `batterySizes`, `sizedBattery`, `rankInRounds`, `searchYearCount`, `mostRuns`, `nextSizes`, `SizeCurve`, `withBatterySizes` |
| **Building** | The thermal model of the home: heat loss, thermal mass and thermostat setpoints (day and night). It tracks the indoor temperature and asks for the heat needed to reach the setpoint. Above the setpoint it asks for none, so a home warmed by **Pre-heat** coasts until it cools back down. | `Building`, `BuildingParams`, `indoorTemperatureC` |
| **Carbon Intensity** | The emissions per kWh of electricity imported from the grid, in a given **Step**, in gCO₂e/kWh. Where a data source only reports CO₂, its values are used as they are and that limitation is stated with the results. | `carbonGPerKWh` |
| **Carbon Payback** | When the running **Lifetime Reduction** of a **System**, counting the **Embodied Carbon** of its devices and their **Replacements**, climbs back to zero for the last time, to the month: when the carbon saved in use has made up for the carbon of making the devices, for good. Not discounted. | `LifecycleCarbon.paybackYears`, `yearlyReductionKg` |
| **Carbon Saved** | **Baseline** carbon minus **System** carbon over a year. Positive means the system emits less. | `carbonSavedKg` |
| **Channel** | One named series in a **Simulation Record**, with one value per **Step**, such as `gridImportKWh`. | `Channel`, `CHANNELS` |
| **Clipping** | Solar energy wasted because the inverter is already at its AC power limit. A **Hybrid Inverter** may send it to a DC-coupled **Battery** instead. Not to be confused with **Curtailment**, which is set by the **Export Limit** rather than the inverter. | `solarClippedKWh`, `storesClippedSolar` |
| **Comparison Period** | The years over which **Lifetime Costs** and **Lifecycle Carbon** are counted, 20 by default. The year's **Saving** is repeated over it, rising each year by the energy price rise above inflation. Everything is in today's money and discounted at the **Discount Rate**. | `periodYears`, `energyPriceRise` |
| **Conditions** | Everything that arrives from outside the household boundary for one simulated year: outdoor temperature, solar irradiance, **Carbon Intensity**, and the **Tariff** (import price, export price, **Standing Charge**). Occupancy is not part of Conditions: it is expressed in device schedules, such as EV departure times and thermostat setpoints. | `Conditions` |
| **Conditions Provider** | A source of **Conditions** for a request (year, location, panel orientation, **Tariff Kind**). Synthetic generators provide them now; real weather, tariff and carbon intensity data sources will provide them later. | `ConditionsProvider`, `ConditionsRequest` |
| **Control Strategy** | A set of rules that decides the **Flexible Load** in each **Step**. _Self-consumption_: use solar first, then the battery, then the grid. _Time of use_: fill the battery, charge the EV, top up the hot water and **Pre-heat** the home in the cheapest quarter of each day's half-hours (or, where a tariff's cheap rate lasts less than a quarter of the day, in its cheapest rate alone). Between cheap windows, hold enough battery charge for the home's estimated demand in more expensive half-hours ahead, and sell the rest at the day's best export price when that beats the next cheap import price after the battery's round-trip losses. | `ControlStrategy`, `SelfConsumptionStrategy`, `TimeOfUseStrategy`, `StrategyName` |
| **Conversion Loss** | Energy lost converting DC to AC, or AC to DC, in the solar inverter or **Hybrid Inverter**. An AC-coupled battery's own conversion losses are inside its **Round-trip Efficiency**, not here. | `conversionLossKWh` |
| **Cooker** | What the home cooks on: _electric_ (oven and hob), _mixed_ (electric oven, gas hob) or _gas_ (oven and hob). A **System** can switch to an electric one, which removes the gas it burned and adds to the **Appliance Load**. The switch pays for a new electric hob, and a new electric oven if today's burns gas, and counts their **Embodied Carbon**, once. It gives the same heat to the **Building** either way. | `Cooker`, `CookingParams`, `electricCooking` |
| **COP (Coefficient of Performance)** | Heat delivered by the **Heat Pump** per unit of electricity used. It falls as the outdoor air gets colder and as the flow temperature rises, so it is lower for hot water than for space heating. | `spaceCop`, `hotWaterCop` |
| **Curtailment** | Solar energy the panels could have delivered but that is not used, because exporting it would exceed the **Export Limit**. Measured on the DC side, like **Clipping**. | `solarCurtailedKWh` |
| **Discount Rate** | How much less money is worth for each year it is paid or received later, in real terms: 3% by default, HM Treasury's Green Book rate for the first 30 years. Every amount in the **Lifetime Costs** is discounted back to today by it, month by month. 0% counts every pound the same. | `discountRate` |
| **Device** | Anything in the household that produces, consumes or stores energy or heat: **Appliance Load**, **Battery**, **Building**, **Electric Vehicle**, **Heat Pump**, **Hot Water Tank** and **Solar Array**. | `simulation/devices/` |
| **Dispatch** | A **Control Strategy**'s decision for one **Step**: how much to charge the **Electric Vehicle**, how much to charge the **Battery** from solar and from the grid, how much to discharge it, how much **Hot Water Top-up** to give, and how much to **Pre-heat** the **Building**. | `Dispatch` |
| **Dispatch Input** | What a **Control Strategy** knows when it decides one **Step**: the step and **Slot**, available solar, the **Fixed Load**, each flexible device's limits, the energy the **Battery** holds above its reserve and its round-trip efficiency, the EV's remaining need and time until departure, the room for a **Hot Water Top-up** and for **Pre-heat**, and the **Import Limit** and **Export Limit**. | `DispatchInput` |
| **Electric Vehicle (EV)** | A vehicle with a weekday commute. It is plugged in whenever it is at home, and charges towards a target share of its capacity before the next departure. Each trip's energy comes off its battery when it returns. | `ElectricVehicle`, `ElectricVehicleParams`, `evChargeKWh` |
| **Embodied Carbon** | The carbon of making a device, from published life-cycle assessments and editable for each device. Scaled by size where that makes sense: per kWp for solar, per kWh of capacity for a **Battery** and for an **Electric Vehicle**'s own battery (on top of the vehicle without it), and per unit for a **Heat Pump**, charger, replacement inverter, electric hob, electric oven, gas boiler and petrol vehicle. Whole vehicles are counted, unlike the **EV Premium**: the first petrol vehicle the **Baseline** buys comes when today's has been kept as long as a vehicle is kept, given its age. Counted on the same timeline as **Lifetime Costs**: when a device is bought and again at each **Replacement**. Unlike the costs, no **Life Left** is credited at the end: a longer or shorter **Comparison Period** shows what that life is worth, and no year's emissions are below zero. A vehicle's is shared between its owners: the household carries the share of the vehicle's working life (16 years by default) it uses, from the age it was bought at for the years it is kept, so a second-hand vehicle carries less and new and used vehicles are treated alike. | `EmbodiedCarbonParams`, `DEFAULT_EMBODIED_CARBON`, `DeviceSizes`, `carShare`, `carWorkingLifeYears`, `todaysCarAgeYears` |
| **End-use Energy** | Energy measured where it is put to use rather than as fuel, so every setup of a home needs the same: electricity for appliances, the heat the home needs for space heating and hot water (what the **Baseline**'s gas boiler delivers), and driving as the kilometres times the **Electric Vehicle**'s energy per km, whichever car does it. Driving is left out when no EV is considered. Not primary energy, which would count the fuel burned upstream and so favour neither fairly. | `EndUse`, `EnergyUse` |
| **Energy Flow** | A directed quantity of energy in one **Step**, between **Devices**, the home's wiring and the grid. Each flow is recorded as its own **Channel**. | `*KWh` channels |
| **EV Charging Loss** | Energy drawn from the wall by the **Electric Vehicle**'s charger but not stored in the vehicle's battery. | `evChargingLossKWh` |
| **EV Import** | The **Electric Vehicle**'s part of **Grid Import**. In each **Step**, everything drawing power, a charging **Battery** included, shares the import in proportion to what it draws. Its cost and carbon are those of the **Steps** it was imported in, and are what a vehicle's electricity counts as in figures for transport. The **Standing Charge** and export credit stay with everyday electricity, as does grid electricity that goes through a **Battery**. | `evImportKWh`, `evImportCostPence`, `evImportCarbonKg` |
| **EV Premium** | What choosing an **Electric Vehicle** adds over the equivalent petrol vehicle, bought when the household next replaces its vehicle. Worked out from both vehicles' list prices new and the share of value each loses a year: the premium is the gap in their values at the age bought (the list prices for a new vehicle), and what is left of it when sold is got back. EVs lose value faster, which wears the premium down until the two vehicles are worth the same, and no further: an EV is never taken to be worth less than the petrol vehicle. A new EV takes the **Grant** off the first; a used one gets no grant, but costs less, down to the petrol vehicle's price. Paid again each time the vehicle is replaced, at the same age. By default it shrinks: the gap between the two new prices closes in a straight line until they cost the same, after a set number of years, and used EVs fall in value with it. The vehicles themselves, their finance and their other running costs are outside the comparison. Can be left out, so an EV setup counts only its charger and the energy it saves. | `ElectricVehicleCosts`, `evPremium`, `CarBought`, `pricePounds`, `petrolPricePounds`, `depreciationRate`, `petrolDepreciationRate`, `premiumFalls`, `priceParityAfterYears`, `ageWhenBoughtYears`, `includeEvPremium`, `"ev"`, `"evValueLost"` |
| **Extreme Spell** | A run of unusual weather in a synthetic year: a _heat wave_ (summer, several days in the high 20s to high 30s °C, with clear skies), a _cold snap_ (late November to early March, days near freezing and frosty nights) or a _dull spell_ (one to three weeks with much less sunshine). How many come in a year, when, how long and how strong they are all follow from the weather seed, and are sized against Met Office records so that some years are realistically better or worse to run than others. | `ExtremeSpell`, `ExtremeParams`, `scheduleExtremes` |
| **Export Limit** | The most power the home may send to the grid, set by the network operator. In Great Britain a single-phase installation may export up to 3.68 kW (16 A) without prior approval, under Engineering Recommendation G98; more needs approval under G99, and is often capped by an export-limiting inverter. Usually much lower than the **Import Limit**. 0 means no export is allowed. | `exportKW` |
| **Fixed Load** | **Load** that must be met in the **Step** it arises: the **Appliance Load**, the **Heat Pump**'s electricity for space heating and **Required Reheat**, and the **Legionella Cycle**, which runs at a set time. | `fixedLoadKWh` |
| **Flexible Load** | **Load** whose timing a **Control Strategy** decides: **Electric Vehicle** charging, **Battery** charging, **Hot Water Top-up** and **Pre-heat**. | `Dispatch` |
| **Fuel Use** | A year's amount, cost and carbon for one fuel: electricity, gas or petrol. | `FuelUse` |
| **Generation** | Energy produced by the **Solar Array**. _Generated_ is the DC output of the panels; _solar_ is what reaches the home's AC wiring after the inverter. | `solarGeneratedKWh` (DC), `solarKWh` (AC) |
| **Grant** | UK Government money towards a device, credited on day one for the first one bought, never its **Replacements**, and for a vehicle only when bought new: the Boiler Upgrade Scheme for a **Heat Pump** (£7,500), and the Electric Car Grant for an **Electric Vehicle** (£1,500 by default, up to £3,750). The car grant is a discount at the point of sale, so it comes off the **EV Premium**. | `grantApplied`, `grantPounds`, `"grant"`, `"evGrant"` |
| **Grid Connection** | The home's connection to the grid, described by its **Import Limit** and **Export Limit**. Within them, the grid supplies or absorbs whatever balances each **Step**. | `GridConnectionParams`, `HouseholdConfig.grid` |
| **Grid Pathway** | How the grid's **Carbon Intensity** changes year by year over the **Comparison Period**, as a factor on the simulated year's grid carbon: the intensity in each year over the intensity in the first. One of NESO's Future Energy Scenarios 2025 pathways (Holistic Transition, Electric Engagement, Hydrogen Evolution, Falling Behind, which is the default), or today's grid throughout. Uses NESO's intensity of generation excluding removals by bioenergy with carbon capture, which are not the household's to claim. Every **Step** in a year is scaled alike, and years past 2050 keep 2050's intensity. | `GridPathway`, `gridCarbonFactors`, `GRID_PATHWAY_INTENSITY`, `startYear` |
| **Grid Export** | Electricity sent to the grid in a **Step**: whatever surplus is left once every flow in the home is settled, up to the **Export Limit**. | `gridExportKWh` |
| **Grid Import** | Electricity drawn from the grid in a **Step**: whatever shortfall is left once every flow in the home is settled, up to the **Import Limit**. | `gridImportKWh` |
| **Heat Import** | The part of **Grid Import** for space heating and hot water, the **Immersion Heater** included, shared out and costed as **EV Import** is. With any gas the home burns, for cooking too, and the gas **Standing Charge**, it is what figures for heating count. | `heatImportKWh`, `heatImportCostPence`, `heatImportCarbonKg` |
| **Heat Pump** | An air-source heat pump that serves both space heating and hot water, up to its maximum heat output. It serves one circuit at a time, switching between them with a diverter valve: within a **Step** it reheats the **Hot Water Tank** first, and heats the **Building** for the rest of the step. | `HeatPump`, `HeatPumpParams`, `heatingKWh`, `hotWaterKWh`, `heatDeliveredKWh` |
| **Heating** | The **Heat Pump** together with the **Building** it heats and the **Hot Water Tank** it reheats. A **Household** has all three or none of them. | `HeatingParams` |
| **Hot Water Tank** | The hot water cylinder. Daily use and standing losses draw heat from it. It is heated in three ways: **Required Reheat** and **Hot Water Top-up** by the **Heat Pump**, and the **Legionella Cycle** by the **Immersion Heater**. | `HotWaterTank`, `HotWaterParams`, `hotWaterStoredKWh` |
| **Hot Water Top-up** | Heating the **Hot Water Tank** early, before it needs a **Required Reheat**, for example with spare solar or in cheap hours. A **Flexible Load**: the **Control Strategy** decides it, using only the **Heat Pump** capacity left after required reheating and space heating. | `hotWaterChargeKWh`, `hotWaterMaxChargeKWh` |
| **Household** | The energy system being simulated, and the primary unit of analysis: a **Grid Connection** and an **Appliance Load**, plus any of **Solar Array**, **Battery**, **Heating** and **Electric Vehicle**. A device that is absent is not installed. | `HouseholdConfig`, `DeviceSelection` |
| **Hybrid Inverter** | The solar inverter when a DC-coupled **Battery** shares it. It turns DC into AC for solar and battery discharge, and works in reverse (as a rectifier) to charge the battery from the grid. Its AC power limit is shared by everything that passes through it. | `inverterKW`, `inverterEfficiency`, `rectifierEfficiency` |
| **Immersion Heater** | An electric element in the **Hot Water Tank** that turns all its electricity into heat. Used for the **Legionella Cycle**, because a heat pump reaches the required temperature poorly. | `immersionKW` |
| **Import Limit** | The most power the home can draw from the grid, set by the rating of the supply's main fuse (commonly 60 A to 100 A on a single phase, or about 14 kW to 23 kW). | `importKW` |
| **Import Over Limit** | Grid import above the **Import Limit**, needed because the **Fixed Load** alone exceeds it. **Flexible Load** always gives way first, so this is only above 0 when the connection is too small for the household. In reality it would blow the main fuse, so it signals a problem to fix rather than a normal operating state. | `gridImportOverLimitKWh` |
| **Legionella Cycle** | Raising the whole **Hot Water Tank** to a pasteurisation temperature (60 °C by default) once every interval (7 days by default), to control legionella bacteria. The **Heat Pump** first fills the tank to its setpoint, then the **Immersion Heater** adds the final boost. It always starts at the same time of day (03:00 by default), when little hot water is used, and runs to the end. No **Control Strategy** can move it, so it is **Fixed Load**. | `legionellaKWh`, `legionellaStartSlot`, `legionellaTemperatureC`, `legionellaIntervalDays` |
| **Lifecycle Carbon** | A **System**'s carbon over the **Comparison Period**: its **Embodied Carbon** and its year's carbon repeated, against the **Baseline**'s, giving **Upfront Carbon**, **Lifetime Carbon**, **Lifetime Reduction** and **Carbon Payback**. A **System** without a **Heat Pump** still buys gas boilers as today's wears out, and one without an **Electric Vehicle** still buys petrol vehicles as today's is replaced, so their **Embodied Carbon** stays in its total. Unlike the **EV Premium**, both whole vehicles are counted. Gas and petrol emit the same each year; the carbon of the electricity imported follows the **Grid Pathway**. Worked out from a **Run**'s results, so changing a figure needs no new run.  Each year's emissions are also given for the **System** and the **Baseline** on their own, line by line, for the emissions chart. | `LifecycleCarbon`, `lifecycleCarbon`, `CarbonBreakdown`, `yearlyEmissions`, `EmissionsBreakdown` |
| **Lifetime Carbon** | **Embodied Carbon** plus operational carbon over the **Comparison Period**, for a **System** or for the **Baseline**, whose own replacement boilers and petrol vehicles are counted. | `lifetimeKg`, `baselineLifetimeKg` |
| **Lifetime Costs** | What a **System** costs and saves over the **Comparison Period**, month by month: device purchases and **Replacements**, the **EV Premium**, **Avoided Costs**, the **Grants**, the **Saving**, any EV mileage charge, and **Life Left** at the end. Worked out from a **Run**'s results, so changing a price needs no new run. | `LifetimeCosts`, `LifetimeCostParams`, `lifetimeCosts` |
| **Lifetime Reduction** | **Baseline** **Lifetime Carbon** minus **System** **Lifetime Carbon**, in kgCO₂e and as a share of the Baseline's. Positive means the system emits less over its life. | `reductionKg`, `reductionShare` |
| **Life Left** | The share of a device's life remaining at the end of the **Comparison Period**, credited back in proportion to its price. Not credited for **Embodied Carbon**. | `"leftOver"` |
| **Load** | Energy a **Device** consumes in a **Step**. It is either a **Fixed Load** or a **Flexible Load**. | `*KWh` channels |
| **Loss** | Energy that leaves the system as waste heat in a conversion, rather than being used or stored. The electrical losses are **Battery Loss**, **Conversion Loss** and **EV Charging Loss**; **Clipping** and **Curtailment** are energy the panels could have made but did not deliver. | `*LossKWh` channels |
| **Net Cost** | Import cost plus **Standing Charge**, minus export credit, over a period. | `netCostPence` |
| **Net Saving** | The running position at the end of the **Comparison Period**: every saving and credit less every purchase and **Replacement**, each discounted at the **Discount Rate**. Its net present value. | `netSavingPounds` |
| **Payback** | When the discounted running position, counting replacements and the life left at the end as the **Net Saving** does, climbs back to zero for the last time, to the month. Never paid back when the **Net Saving** is below zero. _Immediate_ when nothing is spent; _Never_ when the **System** does not save. | `paybackYears` |
| **Pre-heat** | Heating the **Building** above its setpoint, up to the top of its _comfort band_, to store heat in its thermal mass, for example in cheap hours or with spare solar, so it can coast through more expensive hours. The band's top is the highest setpoint in the next three hours plus the most pre-heating allowed (1 °C by default), so the home can warm up for the morning but is not heated above its night setpoint all night. Offered only when the home would need heating at that setpoint. Running warmer loses more heat, which the **Building**'s model counts. A **Flexible Load**: it uses only **Heat Pump** capacity left after **Required Reheat**, space heating and any **Hot Water Top-up**. | `preHeatKWh`, `preHeatMaxKWh`, `maxPreHeatC`, `heatingKWh` |
| **Price Band** | A part of a **Tariff**'s import or export prices, with the **Grid Import** or **Grid Export** in it and what it cost or earned in each month. A **Tariff** with a few set prices has a band for each. A dynamic one, whose price changes every half-hour, has three, _low_, _medium_ and _high_, which split the range from the year's lowest price to its highest into equal thirds. Where there is one price there are no bands. | `PriceBand`, `importBands`, `exportBands` |
| **Period Totals** | Energy, cost and carbon totals for one month or one year of a **Run**. | `PeriodTotals` |
| **Replacement** | Buying a device again when it wears out within the **Comparison Period**, at today's price and without the grant. A **Heat Pump** has its own, lower replacement price; the solar inverter is replaced between panel replacements. | `replacementPounds`, `inverterReplacementPounds` |
| **Required Reheat** | Reheating the **Hot Water Tank** by the **Heat Pump** once its average temperature falls below the reheat temperature, until it is full again. It is **Fixed Load**, so hot water stays available whatever the strategy does. | `reheatBelowTemperatureC`, `hotWaterKWh` |
| **Reserve** | The share of a **Battery**'s capacity that is kept back and never discharged. | `reserveFraction` |
| **Round-trip Efficiency** | The share of energy a **Battery** gives back at its **Terminals** for each unit it takes in. Losses are split evenly between charging and discharging (the _one-way efficiency_ is its square root). For an AC-coupled battery it includes the battery's own inverter; for a DC-coupled battery it covers the cells alone. | `roundTripEfficiency`, `oneWayEfficiency` |
| **Run** | One simulation of a **Household** over a year of **Conditions** with one **Control Strategy**, together with its **Accounts**. | `runScenario`, `RunResult` |
| **Saving** | **Baseline** cost minus **System** cost over a year. Positive means the system is cheaper. | `savingPence` |
| **Scenario** | A request for one **Run**: a **Household**, a **Control Strategy**, and how to obtain its **Conditions** (a request and a seed). | `Scenario` |
| **Self-consumed Solar** | Solar energy that reached the home's AC wiring and was used there or stored, rather than exported. Solar stored in a DC-coupled **Battery** never reaches the AC wiring as solar, so it is not counted here; see **Self-supplied Electricity**. | `selfConsumedSolarKWh` |
| **Self-sufficiency** | The share of the household's **End-use Energy** that its own solar supplied, directly or through the **Battery**: electricity for appliances, heat for heating and hot water, and driving, together. Gas and petrol supply none of it. A **Heat Pump**'s heat counts with the **Solar Share** of the electricity that drove it, step by step, so heat taken from the outside air is only the home's own when solar powered the heat pump; an **Electric Vehicle**'s driving counts in the share of its charging. | `selfSufficiency`, `EndUse`, `withEndUse` |
| **Self-supplied Electricity** | Electricity used by the home and its **Electric Vehicle** that the home's own solar supplied, directly or through a **Battery** however it is coupled: each **Step**'s use times its **Solar Share**, kept for appliances, heating and the EV separately. Battery charge from the grid stays the grid's when it comes back out. | `selfSuppliedKWh`, `applianceSelfSuppliedKWh`, `heatingSelfSuppliedKWh`, `evSelfSuppliedKWh` |
| **Solar Share** | The share of a **Step**'s load the home's own solar supplied, the same for every load in it. Solar serves the loads first, then the **Battery**'s discharge, then the grid; spare solar charges the battery before the grid does. The battery's stored energy above its **Reserve** carries the solar share it was charged with, so it gives back solar and grid charge in proportion. | `solarShareOfLoads` |
| **Simulation Record** | The complete half-hourly record of a **Run**: one series per **Channel**, from which any component's behaviour can be reconstructed and aggregated. | `SimulationRecord` |
| **Slot** | A half-hour of the day, numbered from 0 (00:00) to 47 (23:30). Daily schedules, such as EV departure and thermostat setpoints, are given in slots. | `slot`, `departureSlot`, `dayStartSlot` |
| **Solar Array** | The solar panels. They produce DC energy, which falls as the cells heat up. | `SolarArray`, `SolarParams` |
| **Solar Supplied** | What the solar panels gave the home: solar (AC), and solar sent straight into a DC-coupled **Battery** (DC). Less the solar exported, it is the solar used at home. With **Grid Import**, that is what the home used, plus **Battery Export**, the losses in storing electricity, and any rise in the **State of Charge**. | `solarSuppliedKWh` |
| **Standing Charge** | A fixed charge for each day the home has a supply connection, independent of energy used. The gas one can be scrapped, as the UK Government plans, though it is kept by default until it is: a year of it is then spread over a typical home's 9,500 kWh and added to the gas unit rate, so a home that burns less gas than a typical one pays less and one that burns more pays more. Gas and petrol prices do not change what any device does, so a **Run** keeps the fuel it burned month by month and is priced again when they change, with no new run. | `standingChargePencePerDay`, `gasStandingChargePencePerDay`, `scrapGasStandingCharge`, `gasUnitPrices`, `TYPICAL_GAS_KWH_PER_YEAR`, `repriceComparison` |
| **State of Charge** | The energy stored in a **Battery** or **Electric Vehicle** at a given moment. | `stateOfChargeKWh`, `batteryStoredKWh`, `evStoredKWh` |
| **Step** | One fixed 30-minute period of the simulated year, numbered from 0 at 00:00 UTC on 1 January. Energy flows, generation, load and state are resolved and recorded once per step. | `step`, `STEP_MINUTES`, `stepsInYear` |
| **System** | The **Household**'s own configuration in a **Baseline Comparison**, including gas and petrol for anything it does not electrify. A heat pump home keeps its gas supply, and pays its **Standing Charge**, unless it is disconnected. | `BaselineComparison.system`, `disconnectGas` |
| **Tariff** | The prices of grid electricity in each **Step**: import price, export price and **Standing Charge**. It arrives as part of the **Conditions**. | `importPencePerKWh`, `exportPencePerKWh` |
| **Tariff Eligibility** | Which **Tariff Kinds** a **Household** can take, by the devices it has. _Flat_ and _Economy 7_ are open to any home. _Heat Pump_ needs a **Heat Pump**, _EV_ an **Electric Vehicle**, _Solar_ a **Solar Array**, and _Dynamic_ a **Battery**. A ranking runs each set of devices only on the tariffs it can take. | `canTakeTariff`, `TARIFF_REQUIRES` |
| **Tariff Kind** | The shape of a **Tariff**. _Flat_: one price all day. _Economy 7_: a cheap night rate for seven hours and a day rate the rest of the time. _Heat Pump_: cheap windows in the early morning, afternoon and late evening, and an expensive early-evening peak (after Cosy Octopus). _EV_: a long cheap overnight window (after Intelligent Octopus Go). _Solar_: cheap overnight, expensive early-evening peak, with export also paid by time of day (after Octopus Flux). _Dynamic_: a price that changes every half-hour. | `TariffKind` (`"flat"`, `"economy-7"`, `"heat-pump"`, `"ev"`, `"solar"`, `"dynamic"`) |
| **Terminals** | The point at which a **Battery**'s flows are measured: AC for an AC-coupled battery, DC for a DC-coupled one. | |
| **Upfront Carbon** | The **Embodied Carbon** of the devices a **System** buys on day one, an **Electric Vehicle** included. None for the **Baseline**, whose boiler and petrol vehicle already exist. | `upfrontKg` |
| **Upfront Cost** | What is paid on day one: each device's installed price with its VAT rate (0%, 5% or 20%), less any **Grant** that applies. A **Battery**'s price is a fixed part plus a part for each kWh of its capacity, less a saving when it is fitted together with a **Solar Array**. An **Electric Vehicle** counts its **EV Premium**. | `upfrontPounds`, `batteryPricePounds`, `netUpfrontPounds`, `VatRate` |
| **Whole-home Totals** | A year's cost and carbon across every fuel the home uses: electricity, gas and petrol. | `WholeHomeTotals` |

## 4.3 Bounded Contexts

**Table 4.2 - Bounded Contexts**

| Bounded Context | Description | In code |
| --- | --- | --- |
| **Accounting** | Rolls the half-hourly **Simulation Record** up into monthly and annual energy, cost and carbon. | `domain/src/accounting` |
| **Baseline Comparison** | Compares a **System** with the fossil-fuel **Baseline** for the same home, across every fuel. | `domain/src/baseline` |
| **Conditions** | Obtains the **Conditions** for a simulated year and location, from synthetic generators now and external data sources later. | `api/src` |
| **Control** | Decides the **Flexible Load** in each **Step** to meet a strategy's objective. It is called by the Simulation in every step. | `domain/src/control` |
| **Economics** | Sets a **Run**'s **Saving** against what its devices cost over the **Comparison Period**, giving **Upfront Cost**, **Payback** and **Net Saving**, and its carbon against the **Embodied Carbon** of its devices, giving **Upfront Carbon**, **Lifetime Carbon**, **Lifetime Reduction** and **Carbon Payback**. | `domain/src/economics` |
| **Shared Kernel** | The time model, unit conversions and the **Conditions** type that every context relies on. | `domain/src/shared` |
| **Simulation** | Simulates the behaviour of the household's devices step by step. This deals with the physics and engineering. | `domain/src/simulation` |

## 4.4 Units and Sign Conventions

**Table 4.3 - Units**

| Quantity | Unit | Name suffix in code | Example |
| --- | --- | --- | --- |
| Distance | km | `Km` | `weekdayKm` |
| Efficiencies, shares and fractions | 0 to 1 | `Efficiency`, `Fraction` | `reserveFraction` |
| Emissions | kgCO₂e | `Kg` | `carbonKg` |
| Energy | kWh per **Step** (unless the name says otherwise, e.g. `annualKWh`, `dailyUseKWh`) | `KWh` | `gridImportKWh` |
| Energy stored as heat per degree | kWh/K | `KWhPerK` | `thermalMassKWhPerK` |
| Grid carbon intensity | gCO₂e/kWh | `GPerKWh` | `carbonGPerKWh` |
| Heat loss | W/K | `WPerK` | `heatLossWPerK` |
| Interval | days | `Days` | `legionellaIntervalDays` |
| Money | pence (GBP) | `Pence` | `netCostPence` |
| Power | kW | `KW` | `inverterKW`, `chargerKW`, `importKW` |
| Price | pence/kWh, pence/litre or pence/day | `PencePerKWh`, `PencePerLitre`, `PencePerDay` | `importPencePerKWh` |
| Solar irradiance | W/m² on the plane of the panels | `Wm2` | `irradianceWm2` |
| Temperature | °C (converted to kelvin only where physics requires absolute temperature) | `C` | `indoorTemperatureC` |
| Thermal power | kW of heat | `ThermalKW` | `maxThermalKW` |
| Time | **Step** index from 0, 30 minutes long; 17,520 steps in a common year and 17,568 in a leap year | | `step` |
| Time of day | half-hour **Slot**, 0 to 47 | `Slot` | `departureSlot` |

Note: every emission figure is CO₂-equivalent (CO₂e), so that grid electricity, gas, petrol and embodied emissions can be added together.

**Sign and measurement conventions**

- **Flows are never negative.** Direction is carried by paired names rather than by a sign: import and export, charge and discharge. A step never records both halves of a pair.
- **Savings are positive when the System is better.** **Saving** and **Carbon Saved** are both Baseline minus System.
- **Energy is measured on the home's AC wiring** unless the name says otherwise. The DC-side channels are `solarGeneratedKWh`, `solarToBatteryKWh` and `solarClippedKWh`. **Battery** flows are measured at its **Terminals**, and recorded on the AC side as `batteryChargeKWh` and `batteryDischargeKWh`.
- **Control Strategies work in AC terms throughout.** The Simulation converts their decisions into DC flows and **Conversion Losses**.
- **EV energy is measured at the wall.** `evChargeKWh` is what the charger draws, before charging losses.
- **States are recorded at the end of each Step**, and flows are totals over the step. Energy in a step is power × 0.5 h.
- **Time is in UTC**, starting at 00:00 on 1 January. Clock changes are ignored, so every day has 48 steps.
- **A value that does not apply is zero**, except indoor temperature, which is `NaN` when the household has no **Heating**.
- **The temperature coefficient of the solar panels is negative**, because output falls as the cells heat up.

## 4.5 Invariants

These rules hold for every **Run**. Most are enforced by the engine rather than left to the **Control Strategy**.

**Table 4.4 - Invariants: Energy balance**

| Rule | Description |
| --- | --- |
| **AC balance** | Energy balances on the home's AC wiring in every **Step**: solar (AC) + battery discharge + grid import = appliance load + heat pump electricity + EV charge + battery charge (AC side) + grid export. *There is no loss term because every flow is measured on the wiring: each **Device**'s losses happen on its own side of that point, and are covered by the device balance.* |
| **Device balance** | Every **Device**'s energy balances in every **Step**: energy in = energy out + change in stored energy + **Loss**. For the **Battery**: energy in at its **Terminals** = energy out at its terminals + change in **State of Charge** + **Battery Loss**. For the **Electric Vehicle**: EV charge = change in State of Charge (while plugged in) + **EV Charging Loss**. For a **Hybrid Inverter**: energy in = energy out + **Conversion Loss**. |
| **Grid balances the step** | **Grid Import** and **Grid Export** are never decided by a **Control Strategy**: they are whatever is left once every other flow is settled. |
| **No simultaneous import and export** | A **Step** never both imports and exports. |
| **Export within limit** | **Grid Export** never exceeds the **Export Limit**. Above it, the **Battery** stops discharging into the grid first, and then solar is curtailed. |
| **Import within limit** | **Grid Import** never exceeds the **Import Limit**, except by the **Import Over Limit**. Above it, battery charging from the grid gives way first, and then EV charging. **Fixed Load** is always met. |
| **Solar accounted for** | The panels' DC output = solar sent straight to a DC-coupled **Battery** + solar reaching the inverter + **Clipping** + **Curtailment**. |

**Table 4.5 - Invariants: Devices**

| Rule | Description |
| --- | --- |
| **Battery within bounds** | A **Battery**'s **State of Charge** stays between its **Reserve** and its capacity. |
| **Battery one direction per step** | A **Battery** never charges and discharges in the same **Step**. |
| **Battery charges from solar first** | A **Battery** charges from solar first, then from the grid with whatever room is left. |
| **Power limits** | No **Device** exceeds its power limit in a **Step**. The engine keeps every **Dispatch** decision within the limits it gave the strategy. |
| **DC battery needs solar** | A DC-coupled **Battery** requires a **Solar Array**, because it shares the solar inverter. A **Household** without one is rejected. |
| **Shared inverter limit** | Everything passing through a **Hybrid Inverter** shares its power limit: solar output and battery discharge together never exceed the inverter's rating. |
| **EV charges only at home** | An **Electric Vehicle** only charges while it is plugged in at home, and never beyond its target. |
| **One circuit at a time** | The **Heat Pump** serves either the **Hot Water Tank** or the **Building**, never both at once. Within a **Step**, the time spent on each adds up to no more than the step (equivalently, the heat delivered to both never exceeds its maximum output over the step), and hot water takes priority. |
| **Hot water always available** | A **Required Reheat** is **Fixed Load**: once the **Hot Water Tank** falls below its reheat threshold, the **Heat Pump** reheats it to full whatever the **Control Strategy** decides. |
| **Top-up uses spare capacity** | A **Hot Water Top-up** only uses **Heat Pump** capacity left after **Required Reheat** and space heating, and never fills the tank beyond its setpoint. |
| **Pre-heat within the comfort band** | **Pre-heat** never heats the **Building** above the top of its comfort band, and uses only spare **Heat Pump** capacity. |
| **Legionella cycle on time** | A **Legionella Cycle** starts once in every interval, always at its set time, whatever the strategy. The **Immersion Heater** only runs once the **Heat Pump** has filled the tank to its setpoint. The **Immersion Heater** never exceeds its power. |
| **Heating is all or nothing** | A **Household** has **Heating** as a whole or not at all: **Heat Pump**, **Building** and **Hot Water Tank** together. |

**Table 4.6 - Invariants: Time and records**

| Rule | Description |
| --- | --- |
| **One value per step** | Every **Conditions** series and every **Channel** has exactly one value per **Step** of the simulated year. |
| **Complete record** | Every **Channel** is written in every **Step**, and every electrical **Loss** is recorded, so any electrical result, including where every kWh went, can be rebuilt from the **Simulation Record** alone. Thermal flows (the **Building**'s heat loss and the **Hot Water Tank**'s draw and standing loss) and the energy used by driving are not recorded yet. |

**Table 4.7 - Invariants: Accounting and comparison**

| Rule | Description |
| --- | --- |
| **Net cost** | **Net Cost** = import cost + **Standing Charge** − export credit. |
| **Annual is the sum of months** | Annual totals are the sum of the monthly totals. |
| **Same home** | The **Baseline** and the **System** serve the same home: the same **Appliance Load** and meals (a **Cooker** switched to electric changes only the energy for cooking), the same heat demand (the same **Building** and **Hot Water Tank** models) and the same weekday driving. Only the fuels, their conversion efficiency, their price and their carbon differ. The one exception is **Pre-heat**: a heat pump may run the home a little warmer to heat it more cheaply, and pays for the extra heat lost; the **Baseline**'s boiler holds the setpoint. |

[Next: 5. System Architecture](/docs/05-system-architecture.md)
