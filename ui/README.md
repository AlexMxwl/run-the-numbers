# ui

A one-page React app for running the simulation and looking at the results. It is a prototype: quick to change and expected to be replaced.

- **Devices to consider** (`src/inputs/DevicePicker.tsx`): toggles for solar panels, a battery, a heat pump and an electric vehicle, and the Run button. Every combination of the picked devices is run, with the baseline (no devices, flat tariff) always included.
- **Settings** (`src/inputs/`): every default from the device models and the synthetic generators, as editable fields grouped by device, plus the weather seed. `fields.ts` holds each setting's label, unit and accepted range.
- **Ranking** (`src/ranking/`): every combination of the picked devices on every tariff and control strategy, in a table that sorts by any column. A row opens to show that setup's charts.
- **Charts** (`src/charts/`): a whole-home comparison with a gas boiler and petrol car (cost and carbon, split by fuel), then monthly electricity cost, energy and carbon. Drawn with Recharts, each with a table of the same numbers.
- **Performance data** (`src/preferences/`, `src/ranking/PerformancePanel.tsx`): off by default. When on, it shows a worker count control, the last ranking's timing, and how long opened rows took to draw their charts.

Runs never happen on the page's own thread. They go to the worker pool in `@rtn/worker`, which starts on the first run and stays warm. To time the engine itself, run `vp run bench` from the repository root.

## Running it

```sh
vp install
vp dev ui
```

Then open the address it prints, usually http://localhost:5173/.
