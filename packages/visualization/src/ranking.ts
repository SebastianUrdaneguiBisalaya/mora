import { type Cell, toComparable } from "@mora/core";

/** Headers of a column that already has positions, in the languages of the app. */
const POSITION_HEADERS =
  /\b(puesto|posicion|lugar|ranking|rank|position|place|standing)\b/;

/**
 * Whether a column already has positions. Only its header can say it: 3, 5 and 8
 * could be places in a league or units sold.
 */
export const arePositions = (name: string, values: readonly Cell[]): boolean =>
  POSITION_HEADERS.test(toComparable(name)) &&
  values.every(
    (value) => value === null || (Number.isInteger(value) && Number(value) > 0),
  );

/**
 * The position of each value among those of the same period, the highest first.
 * Ties share a position, and the next one is skipped.
 */
export const rank = (
  values: readonly Cell[],
  periods: readonly string[],
): Cell[] => {
  const rivals = new Map<string, number[]>();
  for (const [index, value] of values.entries()) {
    const period = periods[index] ?? "";
    if (typeof value !== "number") continue;
    const found = rivals.get(period);
    if (found) found.push(value);
    else rivals.set(period, [value]);
  }
  for (const found of rivals.values()) found.sort((a, b) => b - a);
  return values.map((value, index) =>
    typeof value === "number"
      ? (rivals.get(periods[index] ?? "")?.indexOf(value) ?? 0) + 1
      : null,
  );
};
