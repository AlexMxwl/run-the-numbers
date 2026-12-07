# 2. Users and Use Cases

## 2.1 User Personas

The following user personas are not exhaustive, nor have they been validated by user research, but they attempt to capture some of the perspectives and priorities that owner-occupiers may have in relation to home electrification:

- **Busy Ben** has no particular interest in technology, and wouldn’t necessarily know or care what a kilowatt-hour is. He just wants a _reliably_ warm home for his family without astronomically high bills (last Christmas the boiler broke down and it was costly to get it fixed at short notice). Ben doesn’t have much capacity to weigh up the different alternatives available to him; he just wants to know what he should choose for minimal fuss and monthly outgoings.

- **Cost-conscious Carol** is a regular on the [MoneySavingExpert](https://www.moneysavingexpert.com/energy/) website, and she wants to minimise her energy bills as much as possible. She is curious about which technology (or combination of technologies) gives the biggest return on investment. Even as a highly numerate person, she is struggling to figure out how much she would actually save with a time-of-use electricity tariff. She would even consider switching between tariffs seasonally if she was convinced it would save her more money. Carol is a shrewd investor and would rather keep her ISA intact if she can find an interest-free finance deal for her home electrification upgrades.

- **Environmentalist Eddie** cares about reducing his personal carbon footprint from heating and transport and wants to estimate this as easily and accurately as possible. He is curious about the whole lifecycle carbon footprint of consumer grade renewable technologies and how long it takes for them to “pay off” their embedded emissions from manufacturing. He owns a small petrol car that he only drives occasionally, and wonders whether upgrading to an electric one would really be an environmentally sound choice for him.

- **Flat-dweller Fi** lives in a city-centre apartment whose only outdoor space is a small balcony. There is no district heating network planned for their area. Fi assumes that a heat pump isn’t feasible either, but plug-in solar and a battery probably are. Really, though, they want to replace their ageing gas combi boiler, and are looking for any way to electrify heating and hot water, provided it isn’t hugely more expensive to run than fossil fuels.

- **Resilient Rosie** lives in a rural coastal area which has experienced blackouts during winter storms in recent years; this has been stressful for her because she is reliant on medication that must be kept refrigerated. Rosie has an oil-fired central heating system with small vintage radiators that she is fond of and would be unwilling to replace.

- **Sweltering Sarah** has been finding her house increasingly unbearable during summer heatwaves and fans just don’t seem to be cutting it anymore. She’s concerned that a portable air conditioning unit would be too noisy for her to sleep at night (and she can’t try it out anyway because they’re all sold out). A professionally installed system seems like too much of an expense to avoid a couple of weeks of discomfort per year, but perhaps it could be justified if it were an economical replacement for part, or all, of her existing heating system.

- **Technical Thomas** is a retired engineer who reads [The Telegraph](https://www.telegraph.co.uk/net-zero/) and views “the green agenda” with some suspicion. He is appalled that the government is subsidising heat pumps and has yet to see any sufficiently rigorous analysis which demonstrates that this technology could hold its own in a free market. He refuses to get a smart meter.

## 2.2 Use Cases

**Table 2.1 - Mapping of user personas to use cases for home electrification.**

| Persona | Use Case |
| ------- | -------- |
| Busy Ben | Simple recommendation |
| Cost-conscious Carol | Cost optimisation |
| Environmentalist Eddie | Carbon accounting |
| Flat-dweller Fi | Electrification options for a constrained property |
| Resilient Rosie | Backup power solutions |
| Sweltering Sarah | Multi-season heating/cooling system optimisation |
| Technical Thomas | Economic analysis with a transparent, verifiable methodology |

## 2.3 Existing Solutions and Limitations

There are a variety of free-to-use online calculator tools available to consumers who are considering home electrification, or who are trying to optimise their existing setup. I have listed some of the best ones I've found (as of December 2026), covering the full range of home electrification technologies. Each of these does its own job well. The limitations outlined below relate to the use cases in Section 2.2 (which most of them weren't built for), rather than shortcomings of the tools themselves.

**Table 2.2 - Calculator tools for home electrification technologies**

| Name | Description | Gaps for these use cases |
| ---- | ----------- | ----------- |
| [Agile Portal](https://agile.octopushome.net/compare-your-consumption) (Octopus Energy) | The "compare your consumption" tool allows Octopus customers to use their smart meter data to calculate what their expenses would have been on the Octopus Agile import tariff over the past year. | This tool cannot estimate what the expenses would be for a home energy system that actively responds to the half-hourly price signals (for import and export); which is where most of the savings on a dynamic tariff like this come from. |
| [Heat Pump Savings Calculator](https://www.heatgeek.com/heat-pump-savings) (Heat Geek) | This tool estimates annual and cumulative operational savings from installing an air source heat pump, relative to a baseline boiler type. Interestingly, it also considers the potential property value gain from making this home improvement (which is a rare feature in tools like this). | While there are options to add solar and battery to the home energy system, there are currently no configuration options to tailor their sizing to a specific home. The calculator also appears not to account for geographical climate variability, e.g. the actual coefficient of performance achieved by a heat pump in Scotland is likely to be different to the same model running in the south of England. |
| [Predbat Savings Calculator](https://predbat.com/whatif) | This does a full year simulation of a home energy system (with options to include and configure all device types), running four energy deployment scenarios; it then presents the relative costs of each. | This is intended for people who already have an electrified home, or have a good idea of what they are going to have installed. It is built to optimise a system that is already installed or planned, rather than to compare many candidate configurations side by side. |
| [Solarazma](https://www.solarazma.com/landing/) (Gary Does Solar) | This payback calculator enables exploration of solar and battery integration, and/or battery deployment with time-of-use tariffs. There is a paid version for even more detailed analysis. | There is not (yet) any provision for large electrical loads like electric vehicle charging and heating which can make investments in solar panels and batteries far more worthwhile. |
| [UK Home Energy](https://www.ukhomeenergy.co.uk/tools/) | This website offers an extensive suite of calculators for understanding home energy use. Many of these are embedded in interactive guides, helping consumers to make informed purchasing decisions. | This is arguably the best available resource for many of the user personas identified above. The main gap is that it cannot easily be used to demonstrate the benefits from integrating multiple devices in a home energy system. |

Some tools, notably Predbat, can already simulate a home with solar panels, a battery, a heat pump and an electric vehicle working together. However, they are designed around a system that is already installed or chosen. As far as I can tell, no publicly available tool helps someone who hasn't yet decided: one that compares the possible combinations for their home side by side and shows what each is worth, and in what order to invest.

## 2.4 Approach

This project sets out to fill that gap. Price comparison websites offer a useful precedent; they collect enough detail about a person's circumstances through a short questionnaire, then present a ranked list of options that can be sorted and filtered by what matters to them. Run The Numbers applies the same pattern to home energy systems:

1. **Start from the home as it is.** The user describes their property, their current equipment and how they use energy today. This is the baseline that every option is compared against. Sensible defaults fill any gaps, so that someone like *Busy Ben* can get an answer from a few basic details.

1. **Generate the options.** From the baseline, the tool builds the combinations of devices and sizes that the property can physically accommodate. For someone like *Flat-dweller Fi*, that might rule out a heat pump's outdoor unit or a driveway charger.

1. **Simulate each option.** Every candidate system is simulated over a year of realistic weather and prices, with its devices responding to each other and to price signals; this captures the value of the system as a whole. For someone like *Sweltering Sarah*, this means heating and cooling are assessed together across the seasons, so a system chosen to keep the home cool in summer isn't found wanting in winter.

1. **Rank the results by what the user cares about.** Options are compared on cost, carbon, and resilience. *Cost-conscious Carol*, *Environmentalist Eddie* and *Resilient Rosie* can each sort by their own priority.

1. **Let the user dig deeper.** Every assumption behind a result can be seen and changed, and the options re-run. *Technical Thomas* can check the workings, while others can simply take the top recommendation.

[Next: 3. Modelling Methodology](/docs/03-modelling-methodology.md)
