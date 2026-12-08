/** Number formats for the page, in British English. Money is held in pence and shown in pounds. */

const PENCE_PER_POUND = 100;

const pounds = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" });
const whole = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 0 });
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
