## Architecture

```mermaid
flowchart TB
    subgraph main["Main thread"]
        UI["src/ui<br/><i>input forms to inform energy demand and occupancy patterns, display of simulation progress, display of results charts</i>"]
    end

    subgraph worker_layer["Worker boundary"]
        WORKER["src/worker<br/><i>scenario runner, protocol, client</i>"]
    end

    subgraph worker_thread["Worker thread"]
        subgraph domain["src/domain"]
            CONTROL["control<br/><i>dispatch decisions</i>"]
            SIMULATION["simulation<br/><i>household aggregate<br/>assets, energy flows, events</i>"]
            ACCOUNTING["accounting<br/><i>energy consumption, energy production, grid import/export, cost, carbon emissions</i>"]
            SHARED["shared<br/><i>units, time, environmental conditions</i>"]
        end
    end

    API["src/api<br/><i>solar irradiance, temperature, electricity import/export pricing, carbon intensity</i>"]

    UI <-->|"postMessage protocol"| WORKER
    WORKER --> SIMULATION
    SIMULATION -->|"asks"| CONTROL
    SIMULATION -->|"emits events"| ACCOUNTING
    CONTROL -.-> SHARED
    SIMULATION -.-> SHARED
    ACCOUNTING -.-> SHARED
    WORKER --> API
```
