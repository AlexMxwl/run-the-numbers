/** Number formats for the page, in British English. Money is held in pence and shown in pounds. */

const PENCE_PER_POUND = 100;

const whole = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 0, signDisplay: "negative" });
const oneDecimal = new Intl.NumberFormat("en-GB", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

const wholePounds = new Intl.NumberFormat("en-GB", {
  style: "currency",
  currency: "GBP",
  maximumFractionDigits: 0,
  signDisplay: "negative",
});
// signDisplay "negative": a value that rounds to zero reads £0, not -£0.

export const penceToPounds = (pence: number): number => pence / PENCE_PER_POUND;
/** Pence as whole pounds: averages over years of weather are shown to the pound. */
export const formatPence = (pence: number): string => wholePounds.format(penceToPounds(pence));
const unitPrice = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 });

/** A price of electricity, such as "8.5p/kWh". */
export const formatUnitPrice = (pencePerKWh: number): string =>
  `${unitPrice.format(pencePerKWh)}p/kWh`;

export const formatWhole = (value: number): string => whole.format(value);
export const formatDecimal = (value: number): string => oneDecimal.format(value);
/** Large counts in millions, to one decimal place: "36.3 million". */
export const formatMillions = (value: number): string => `${formatDecimal(value / 1e6)} million`;
const tonnes = new Intl.NumberFormat("en-GB", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
  signDisplay: "negative",
});
/** Kilograms as tonnes, to one decimal place: "12.3". */
export const formatTonnes = (kg: number): string => tonnes.format(kg / 1000);
const fineTonnes = new Intl.NumberFormat("en-GB", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  signDisplay: "negative",
});
/** One year's kilograms as tonnes, to two decimal places, so years a little apart still differ: "1.23". */
export const formatFineTonnes = (kg: number): string => fineTonnes.format(kg / 1000);
const tonnesTick = new Intl.NumberFormat("en-GB", {
  maximumFractionDigits: 3,
  signDisplay: "negative",
});
/** Kilograms as tonnes for an axis, whose title gives the unit, with only the decimals needed: "12", "0.25". */
export const formatTonnesTick = (kg: number): string => tonnesTick.format(kg / 1000);
export const formatMs = (ms: number): string => `${formatDecimal(ms)} ms`;

export const MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

/** Prices and savings over years, to the pound: "£12,500". */
export const formatWholePounds = (amount: number): string => wholePounds.format(amount);
const percentFormat = new Intl.NumberFormat("en-GB", {
  style: "percent",
  maximumFractionDigits: 0,
});
/** A 0 to 1 share as a whole percentage: "42%". */
export const formatPercent = (share: number): string => percentFormat.format(share);
