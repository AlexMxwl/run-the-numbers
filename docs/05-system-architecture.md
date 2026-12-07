# 5. System Architecture

The system architecture is primarily shaped by three design constraints:

- **Cost:** the aspiration is for the tool to be free at the point of use, so it has no direct revenue to pay for server infrastructure and upstream data services.
- **Performance:** many of the use cases involve solving optimisation problems, which require multiple simulation runs before any results can be returned.
- **Privacy:** users are asked to supply information about their homes and habits, and the system should be built so that this is handled with restraint.

These constraints are not in conflict so much as in tension; the same choices that keep costs down (delegating computation to the client) also serve privacy (most primary input data never has to leave the user’s machine), but the compute resources available on a client machine, and associated technology choices, are more limited than a server-side architecture would allow.

![System architecture for Run The Numbers](/docs/figures/architecture.drawio.svg)

**Figure 2 - The system architecture with simulation delegated to the client and data services retained on the server. Public data APIs are reached through the server and responses are cached in the inputs database to minimise the number of requests.**

### Cost

To keep operating costs minimal, the majority of computation is delegated to the client with the simulation engine running on the user’s own machine. Cloud infrastructure serves the application, relays calls to simulation input data sources, and stores simulation results for users who choose to retain them. Calls to upstream APIs are kept to a minimum by using a low resolution for location-based data requests (e.g. 10 km × 10 km) and caching the responses, since these may have usage-sensitive subscription fees or rate limits.

### Performance

Simulation runs are mutually independent, which means that execution speed can be achieved through parallelism. Simulations are dispatched to web workers on the client machine, keeping the interface responsive while they execute on separate threads. Interim progress reports from the web workers provide feedback while the user waits for results.

### Privacy

Computation on the client also achieves a high level of privacy, as most of the primary data a user supplies never has to leave their device, and only derived results need to be displayed or retained. In addition to this, the system requests the absolute minimum of personally identifiable information required to achieve its purpose, which is:

- Location (Required) - precise location (i.e. address) is discarded as soon as the aggregated area that it sits within has been identified. Location is relevant for retrieving the relevant weather data, energy tariffs, and carbon emissions.
- Vehicle Registration Number (Optional) - this data is used to provide a more convenient method of supplying vehicle technical specifications, and is discarded once the information has been looked up.
- Email Address (Optional) - this could be provided if the user wanted to be sent a summary of their results. It could be retained as a sign-in identity (e.g. enter the email address and be sent a magic link or sign-in code) if the user wanted to revisit or re-run their numbers. Deleting the account should be a straightforward option in the user interface.

### Transparency

A final consequence of this client-side architecture is that the simulation engine’s workings are inspectable, leaving no hidden logic to take on faith. While most users will scrutinise the assumptions and defaults surfaced in the interface rather than the code itself, publishing the source provides an additional level of openness for those who wish to look deeper.
