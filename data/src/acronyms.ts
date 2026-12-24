/**
 * Every acronym the site uses, in its data or its pages, and what each means.
 * This is the only place they are defined: the pages show these definitions
 * when a reader points at an acronym, and list them all in the glossary.
 * They describe the words, not a release's values, so they are not versioned.
 */
export interface Acronym {
  /** The words it stands for, written as they would be in the middle of a sentence. */
  readonly meaning: string;
  /** What those words mean, for a reader who has not met them, in a sentence or two. */
  readonly explanation?: string;
}

export const ACRONYMS: Readonly<Record<string, Acronym>> = {
  "°C": {
    meaning: "degrees Celsius",
    explanation:
      "A unit of temperature. Water freezes at 0 °C and boils at 100 °C. A difference in temperature is given in it too.",
  },
  AC: {
    meaning: "alternating current",
    explanation: "The kind of electricity the grid supplies and most appliances use.",
  },
  ADAC: {
    meaning: "Allgemeiner Deutscher Automobil-Club",
    explanation: "Germany's largest motoring club, which tests vehicles.",
  },
  AGPL: {
    meaning: "Affero General Public License",
    explanation:
      "An open source licence. Anyone who runs a changed version as a service must share its source code.",
  },
  API: {
    meaning: "application programming interface",
    explanation: "A way for one program to ask another for data.",
  },
  BECCS: {
    meaning: "bioenergy with carbon capture and storage",
    explanation: "Generating power from plants and storing the CO2 underground.",
  },
  BRE: { meaning: "Building Research Establishment" },
  BREDEM: {
    meaning: "BRE Domestic Energy Model",
    explanation:
      "A method for estimating the energy a home uses, from the Building Research Establishment.",
  },
  CIBSE: { meaning: "Chartered Institution of Building Services Engineers" },
  CO2: { meaning: "carbon dioxide", explanation: "The main greenhouse gas from burning fuel." },
  CO2e: {
    meaning: "carbon dioxide equivalent",
    explanation:
      "Every greenhouse gas counted as the amount of CO2 that would warm the planet as much.",
  },
  COP: {
    meaning: "coefficient of performance",
    explanation:
      "The heat a heat pump delivers for each unit of electricity it uses. At a COP of 3, 1 kWh of electricity gives 3 kWh of heat.",
  },
  CPI: {
    meaning: "Consumer Prices Index",
    explanation: "A measure of UK inflation.",
  },
  CPU: {
    meaning: "central processing unit",
    explanation: "The part of a computer that does its calculations.",
  },
  DC: {
    meaning: "direct current",
    explanation: "The kind of electricity that solar panels produce and batteries store.",
  },
  EU: { meaning: "European Union" },
  EV: {
    meaning: "electric vehicle",
    explanation: "Here, one that runs only on a battery charged from a plug.",
  },
  eVED: {
    meaning: "electric Vehicle Excise Duty",
    explanation: "The UK Government's planned charge for each mile an electric vehicle drives.",
  },
  FHS: {
    meaning: "Future Homes Standard",
    explanation: "The UK Government's energy rules for new homes in England.",
  },
  GB: { meaning: "Great Britain", explanation: "England, Scotland and Wales." },
  HEM: {
    meaning: "Home Energy Model",
    explanation: "The UK Government's method for estimating the energy a home uses.",
  },
  HM: { meaning: "His Majesty's" },
  ICCT: { meaning: "International Council on Clean Transportation" },
  IEA: { meaning: "International Energy Agency" },
  JSON: {
    meaning: "JavaScript Object Notation",
    explanation: "A plain text format for data that programs can read.",
  },
  kW: {
    meaning: "kilowatt",
    explanation:
      "A unit of power: how fast energy is used or produced. 1 kW is 1,000 watts. A kettle uses about 3 kW while it boils.",
  },
  kWh: {
    meaning: "kilowatt-hour",
    explanation:
      "A unit of energy, and what electricity and gas are billed in. 1 kWh is what something using 1 kW uses in an hour.",
  },
  kWp: {
    meaning: "kilowatt peak",
    explanation:
      "The size of a set of solar panels: the power they produce in standard test conditions, which are close to full sun on cool panels. They usually produce less than this.",
  },
  LCA: {
    meaning: "life cycle assessment",
    explanation: "Adding up a product's effects on the environment, from making it to disposal.",
  },
  LFP: {
    meaning: "lithium iron phosphate",
    explanation: "A type of lithium-ion battery, common in homes.",
  },
  LV: { meaning: "low voltage", explanation: "The voltage that homes are supplied at." },
  MCS: {
    meaning: "Microgeneration Certification Scheme",
    explanation: "Sets the UK's standards for installing heat pumps and solar panels in homes.",
  },
  MJ: { meaning: "megajoule", explanation: "A unit of energy. 1 kWh is 3.6 MJ." },
  MWh: { meaning: "megawatt-hour", explanation: "A unit of energy. 1 MWh is 1,000 kWh." },
  NESO: {
    meaning: "National Energy System Operator",
    explanation: "Runs Great Britain's electricity system.",
  },
  NMC622: {
    meaning: "nickel manganese cobalt, in the ratio 6:2:2",
    explanation: "A type of lithium-ion battery, common in vehicles.",
  },
  NREL: { meaning: "National Renewable Energy Laboratory", explanation: "In the United States." },
  PERC: {
    meaning: "passivated emitter and rear cell",
    explanation: "A type of solar panel.",
  },
  PV: {
    meaning: "photovoltaic",
    explanation: "Turning light into electricity, as solar panels do.",
  },
  PVPS: {
    meaning: "Photovoltaic Power Systems Programme",
    explanation: "Research into solar power by the International Energy Agency's members.",
  },
  RAC: { meaning: "Royal Automobile Club" },
  REHVA: {
    meaning: "Federation of European Heating, Ventilation and Air Conditioning Associations",
  },
  RHPP: {
    meaning: "Renewable Heat Premium Payment",
    explanation: "A UK Government grant for renewable heating, from 2011 to 2014.",
  },
  SEG: {
    meaning: "Smart Export Guarantee",
    explanation:
      "Requires larger suppliers in Great Britain to pay homes for the electricity they send to the grid.",
  },
  TOPCon: {
    meaning: "tunnel oxide passivated contact",
    explanation: "A newer type of solar panel.",
  },
  TWh: { meaning: "terawatt-hour", explanation: "A unit of energy. 1 TWh is a billion kWh." },
  UK: {
    meaning: "United Kingdom",
    explanation: "England, Scotland, Wales and Northern Ireland.",
  },
  UTC: {
    meaning: "Coordinated Universal Time",
    explanation: "The time the UK keeps in winter. It does not change for summer.",
  },
  VAT: {
    meaning: "Value Added Tax",
    explanation: "A tax included in the price of most goods and services.",
  },
};

/** A part of some text: its words, or an acronym as written there, such as "EVs", and its key in ACRONYMS. */
export type AcronymPart =
  | { readonly text: string }
  | { readonly text: string; readonly acronym: string };

/**
 * An acronym standing as a word, or as its plural. CO2 and CO2e also count
 * after a unit of mass, as in "kgCO2e", and °C straight after a figure. The
 * longest is tried first, so that CO2e is not read as CO2.
 */
const ACRONYM = new RegExp(
  `(?:(?<![A-Za-z0-9])|(?<=(?<![A-Za-z0-9])(?:g|kg|t))(?=CO2)|(?<=[0-9])(?=°C))(${Object.keys(
    ACRONYMS,
  )
    .sort((a, b) => b.length - a.length)
    .join("|")})s?(?![A-Za-z0-9])`,
  "g",
);

/** Text split around the acronyms in it, in order. */
export function acronymParts(text: string): AcronymPart[] {
  const parts: AcronymPart[] = [];
  let end = 0;
  for (const match of text.matchAll(ACRONYM)) {
    if (match.index > end) parts.push({ text: text.slice(end, match.index) });
    parts.push({ text: match[0], acronym: match[1]! });
    end = match.index + match[0].length;
  }
  if (end < text.length) parts.push({ text: text.slice(end) });
  return parts;
}
