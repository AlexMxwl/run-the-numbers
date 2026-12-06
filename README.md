# RunTheNumbers.Energy

RunTheNumbers.Energy is a simulation tool for modelling domestic energy systems. It allows users to create a digital twin of a proposed household energy system, including assets such as solar panels, electric vehicles, heating systems, and batteries.

The tool simulates demand, generation, storage, and the associated energy flows over time, taking into account factors such as tariffs, weather conditions, and occupancy patterns. Users can test different control strategies to optimise for objectives like minimising cost, minimising carbon emissions, or maximising independence from the grid. The tool also provides reporting features for analysing the performance of the energy system and comparing it to a baseline scenario, e.g. a household using fossil fuel systems.

The project is built using TypeScript and runs in the browser, with a web worker handling the computationally intensive simulation tasks to keep the user interface responsive. The architecture is designed to be modular and extensible, allowing for the addition of new asset types, control strategies, and data sources as needed.

## Documentation

- [Architecture](ARCHITECTURE.md) - an overview of the system's architecture and how the different components interact.
- [Domain Model](domain/DOMAIN.md) - a detailed description of the domain model, including the ubiquitous language and bounded contexts used in the project.

## Development

The repository is a pnpm workspace managed with [Vite+](https://viteplus.dev/) (`vp`):

| Package       | Folder    | Purpose                                                                         |
| ------------- | --------- | ------------------------------------------------------------------------------- |
| `@rtn/domain` | `domain/` | Pure simulation core: shared units and time, simulation, control and accounting |
| `@rtn/api`    | `api/`    | Providers of external conditions: weather, carbon intensity and tariffs         |
| `@rtn/worker` | `worker/` | Web worker scenario runner, message protocol and worker pool                    |
| `ui`          | `ui/`     | React app                                                                       |

Packages import each other from source (`workspace:*`), so there is no build step between them.

Each package keeps its source in `src/` and its tests in `test/`, mirroring the `src/` layout (for example, `api/src/synthetic/weather.ts` is tested by `api/test/synthetic/weather.test.ts`). Tests that cover several source files at once go in `test/integration/`, and shared test data lives in `test/test-conditions.ts`.

To import from a package's own `src/` folder, use the `#src/` prefix instead of a relative path that climbs up the tree, for example `import { simulate } from "#src/simulation/engine.ts";`. Each package maps `#src/*` to its own `src/` in the `imports` field of its `package.json` (Node subpath imports). Files in the same folder still use `./`, and other packages are imported by name, such as `@rtn/domain`.

```bash
vp install      # install dependencies
vp check        # format, lint and type check
vp test         # run unit and integration tests
vp dev ui       # start the UI dev server
vp build ui     # production build of the UI
vp run bench    # time the simulation engine in Node
```
