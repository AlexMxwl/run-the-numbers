/** Number formats for the page, in British English. Money is held in pence and shown in pounds. */

const PENCE_PER_POUND = 100;

// signDisplay "negative": a value that rounds to zero reads £0.00, not -£0.00.
const pounds = new Intl.NumberFormat("en-GB", {
  style: "currency",
  currency: "GBP",
  signDisplay: "negative",
});
const whole = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 0, signDisplay: "negative" });
const oneDecimal = new Intl.NumberFormat("en-GB", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

export const penceToPounds = (pence: number): number => pence / PENCE_PER_POUND;
export const formatPounds = (amount: number): string => pounds.format(amount);
export const formatPence = (pence: number): string => pounds.format(penceToPounds(pence));
export const formatWhole = (value: number): string => whole.format(value);
export const formatDecimal = (value: number): string => oneDecimal.format(value);
/** Large counts in millions, to one decimal place: "36.3 million". */
export const formatMillions = (value: number): string => `${formatDecimal(value / 1e6)} million`;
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

const wholePounds = new Intl.NumberFormat("en-GB", {
  style: "currency",
  currency: "GBP",
  maximumFractionDigits: 0,
  signDisplay: "negative",
});
/** Prices and savings over years, to the pound: "£12,500". */
export const formatWholePounds = (amount: number): string => wholePounds.format(amount);
const percentFormat = new Intl.NumberFormat("en-GB", {
  style: "percent",
  maximumFractionDigits: 0,
});
/** A 0 to 1 share as a whole percentage: "42%". */
export const formatPercent = (share: number): string => percentFormat.format(share);
