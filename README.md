# Run The Numbers

Run The Numbers is a simulation tool for modelling domestic energy systems. It allows users to create a digital twin of a proposed household energy system, including devices such as solar panels, electric vehicles, heating systems, and batteries.

The tool simulates demand, generation, storage, and the associated energy flows over time, taking into account factors such as tariffs, weather conditions, and occupancy patterns. Users can test different control strategies to optimise for objectives like minimising cost, minimising carbon emissions, or maximising independence from the grid. The tool also provides reporting features for analysing the performance of the energy system and comparing it to a baseline, e.g. a household using fossil fuel systems.

## Documentation

The design documents explain why this tool exists, who it is for, and how it works. They are written to be read in order, but each one stands on its own.

1. [Problem Statement](/docs/01-problem-statement.md): why home electrification decisions are hard to make, and what this project sets out to change.
2. [Users and Use Cases](/docs/02-users-and-use-cases.md): the people the tool is for, the questions they need it to answer, and the resulting approach taken by this project.
3. [Modelling Methodology](/docs/03-modelling-methodology.md): how a simulation of energy use over the course of a year answers those questions, and the data it needs.
4. [Domain Model](/docs/04-domain-model.md): the shared vocabulary used in the documentation, the user interface and the code, as well as units, sign conventions and rules.
5. [System Architecture](/docs/05-system-architecture.md): why the simulation runs in the browser, and how that keeps the tool fast, private, and cheap to operate.

## Development

The project is built using TypeScript and predominantly runs in the browser, with a web worker handling the computationally intensive simulation tasks to keep the user interface responsive. The architecture is designed to be modular and extensible, allowing for the addition of new devices, control strategies, and data sources as needed.

The repository is a pnpm workspace managed with [Vite+](https://viteplus.dev/) (`vp`):

| Package       | Folder                | Purpose                                                                          |
| ------------- | --------------------- | -------------------------------------------------------------------------------- |
| `@rtn/api`    | [`api/`](/api/)       | Provides external conditions, such as weather, carbon intensity and tariffs      |
| `@rtn/data`   | [`data/`](/data/)     | Default input values, their sources and assumptions, published as a JSON release |
| `@rtn/domain` | [`domain/`](/domain/) | Pure simulation core: shared units and time, simulation, control and accounting  |
| `ui`          | [`ui/`](/ui/)         | React app                                                                        |
| `@rtn/worker` | [`worker/`](/worker/) | Web worker scenario runner, message protocol and worker pool                     |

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
vp run data:release         # say what changed in data/values, and the next version
vp run data:release --bump  # record that release
```

Data releases have semantic versions, `MAJOR.MINOR.PATCH`, worked out by comparing `data/values` with the last release kept in `data/releases`:

- **Major:** a breaking change, such as a value or group taken away, or a unit or the shape of a value changed.
- **Minor:** something added, or a value, basis or citation changed.
- **Patch:** words only, such as notes, labels, statements and the details of sources.

While the data is a pre-release, at `0.x`, a breaking change goes up a minor step instead, so the version reaches `1.0.0` only when chosen, with `--bump=major`. `--bump=major` (or `minor`) raises the version at least that far, for a change the comparison cannot see, such as a value that now means something else. A release never changes once recorded, and the site serves every one at `data/v<version>.json`.

The **Dataset Release** list at the top of the page runs the simulation on any of them. Values an older release lacks come from the current one, and the page lists them. When a release renames a value or changes its form, add a conversion to `api/src/older-release.ts` so that older releases still use their own figure.

## Licence

Copyright (C) 2026 Alex Maxwell

Run The Numbers is free software: you can redistribute it and/or modify it under the terms of the [GNU Affero General Public License](/LICENSE) as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version (`AGPL-3.0-or-later`).

It is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the GNU Affero General Public License for more details.

The licence is chosen so that the way the tool reaches its conclusions stays open and can be checked by anyone. The AGPL requires anyone who runs a modified version of this code as a public service to offer its users the source of that modified version, so no hosted copy can quietly change the calculations.

### Name

The licence covers the code, not the name. "Run The Numbers" and runthenumbers.energy identify the official instance of this tool, maintained by the author. If you run a modified version, please give it a different name so that its results are not mistaken for those of the official tool.
