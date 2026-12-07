# ui

A one-page React app for running the simulation and looking at the results. It is a prototype: quick to change and expected to be replaced.

- **Settings** (`src/inputs/`): every default from the device models and the synthetic generators, as editable fields grouped by device, plus the tariff, the control strategy and the weather seed. `fields.ts` holds each setting's label, unit and accepted range.
- **Results** (`src/results/`): each press of Run adds a row to a table of runs, newest first. Click a row to chart it.
- **Charts** (`src/charts/`): for the selected run, a whole-home comparison with a gas boiler and petrol car (cost and carbon, split by fuel), then monthly electricity cost, energy and carbon. Drawn with Recharts, each with a table of the same numbers.

- **Benchmark** (`src/benchmark/`): runs four batches on fresh worker pools and lists their timings (start-up, batch time, runs per second, engine loop, input generation, accounting, cold first runs against warm ones, thread overhead, and speed-up against one worker). The rows can be downloaded as JSON, labelled with the browser and core count, so runs on different machines can be compared.

Runs never happen on the page's own thread. They go to the worker pool in `@rtn/worker`, which starts on the first run and stays warm. How long the charts take to reach the screen is shown separately from the simulation's own times.

## Running it

```sh
vp install
vp dev ui
```

Then open the address it prints, usually http://localhost:5173/.
