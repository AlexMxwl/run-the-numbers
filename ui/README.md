# ui

A one-page React app for running the simulation and looking at the results. It is a prototype: quick to change and expected to be replaced.

- **Settings** (`src/inputs/`): every default from the device models and the synthetic generators, as editable fields grouped by device, plus the tariff, the control strategy and the weather seed. `fields.ts` holds each setting's label, unit and accepted range.
- **Results** (`src/results/`): each press of Run adds a row to a table of runs, newest first. Click a row to chart it.
- **Charts** (`src/charts/`): monthly cost, energy and carbon for the selected run, drawn with Recharts, each with a table of the same numbers.

Runs never happen on the page's own thread. They go to the worker pool in `@rtn/worker`, which starts on the first run and stays warm.

`pool-check.html` is a temporary page that times the pool at several sizes. The benchmark panel will replace it.

## Running it

```sh
vp install
vp dev ui
```

Then open the address it prints, usually http://localhost:5173/.
