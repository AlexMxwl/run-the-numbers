# RunTheNumbers.Energy

RunTheNumbers.Energy is a simulation tool for modelling domestic energy systems. It allows users to create a digital twin of a proposed household energy system, including assets such as solar panels, electric vehicles, heating systems, and batteries. 

The tool simulates demand, generation, storage, and the associated energy flows over time, taking into account factors such as tariffs, weather conditions, and occupancy patterns. Users can test different control strategies to optimise for objectives like minimising cost, minimising carbon emissions, or maximising independence from the grid. The tool also provides reporting features for analysing the performance of the energy system and comparing it to a baseline scenario, e.g. a household using fossil fuel systems.

The project is built using TypeScript and runs in the browser, with a web worker handling the computationally intensive simulation tasks to keep the user interface responsive. The architecture is designed to be modular and extensible, allowing for the addition of new asset types, control strategies, and data sources as needed.

## Documentation
- [Architecture](src/ARCHITECTURE.md) - an overview of the system's architecture and how the different components interact.
- [Domain Model](src/domain/DOMAIN.md) - a detailed description of the domain model, including the ubiquitous language and bounded contexts used in the project.

