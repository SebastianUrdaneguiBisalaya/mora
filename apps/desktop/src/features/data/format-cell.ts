import type { Cell, Column, Step } from "@mora/core";
import type { Formatter } from "@mora/i18n";

/** A year is a number that nobody writes as 2,025. */
const YEAR_NAME = /^(año|year)$/i;

/** Period each date column is grouped by, to show only that part. */
export const unitsOf = (steps: readonly Step[]) => {
  const group = steps.findLast((step) => step.kind === "group");
  return new Map(group?.by.map(({ column, unit }) => [column, unit]));
};

/** Writes a value of a column the way the user reads it. */
export const formatCell = (
  value: Cell,
  { name, type }: Column,
  { number, localDate }: Formatter,
  unit?: "month" | "year" | null,
): string => {
  if (value === null) return "";
  if (type === "date") return localDate(String(value), unit);
  if (typeof value !== "number") return String(value);
  if (type === "percentage")
    return number(value, { style: "percent", maximumFractionDigits: 2 });
  return number(value, {
    maximumFractionDigits: 4,
    useGrouping: !YEAR_NAME.test(name.trim()),
  });
};

/** Columns whose figures are compared from top to bottom. */
export const isNumeric = ({ type }: Column) =>
  type === "number" || type === "percentage";
