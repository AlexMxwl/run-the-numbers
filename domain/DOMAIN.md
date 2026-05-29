# Domain Model for Run the Numbers

## Ubiquitous Language

- **Asset** - anything that produces, consumes, or stores energy e.g. solar panels, electric vehicles, heating systems, batteries.
- **Household** - contains one or more assets and is the aggregate root (i.e. primary unit of analysis) for energy consumption and production.
- **Demand** - the amount of energy consumed by an asset over a given time period.
- **Generation** - the amount of energy produced by an asset over a given time period.
- **Storage** - the amount of energy stored in an asset at a given time.
- **EnergyFlow** - a directed quantity of energy moving from one asset to another, or from an asset to the grid, or from the grid to an asset.
- **Interval** - a specific time period (e.g. 30 minutes) over which energy flows, demand, generation, and storage are measured and analysed.
- **Conditions** - the external factors that influence energy flows and asset performance, such as weather, and occupancy.
- **Tariff** - the pricing schedule for energy consumption and production, which may vary by time of day, season, or other factors.
- **ControlStrategy** - a set of rules or algorithms that determine how assets should operate to optimise for certain objectives (e.g. minimize cost, maximize self-consumption, reduce carbon footprint).


## Bounded Contexts

- **Simulation** - responsible for simulating the behaviour of the energy system under various scenarios. This deals with the physics and engineering.
- **Control** - responsible for making real-time decisions about how assets should operate to achieve optimal performance.
- **Accounting** - responsible for collating data for reports and visualizations of the energy system's performance and usage patterns.


## Simulation Loop
1. Read conditions for the current interval
1. Ask each generating asset what it produces under those conditions
1. Ask each consuming asset what it wants during that interval
1. The ControlStrategy decides how to allocate energy flows between assets and the grid to meet demand and optimise for its objectives
1. Update the state of each asset based on the energy flows that take place during the interval
1. Record the results for reporting and analysis
