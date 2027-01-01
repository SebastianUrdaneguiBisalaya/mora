import type { Column, ColumnType, Dataset, ReadAs } from "@mora/core";
import type { Driver } from "@mora/database";

import { rowsTable } from "./compile";

/** What to prefer when a column can be read in two ways, like `1,234` or `3/4/2025`. */
export interface ReadingHints {
  decimal: "point" | "comma";
  dayFirst: boolean;
}

/** A dataset with another type in one of its columns. */
export interface Retyped {
  dataset: Dataset;
  /** Values that do not fit the type, and so are empty. */
  unread: number;
}

/** Ways to read a type, the preferred one first. */
const readingsOf = (
  type: ColumnType,
  { decimal, dayFirst }: ReadingHints,
): ReadAs[] => {
  const other = decimal === "point" ? "comma" : "point";
  switch (type) {
    case "number":
    case "percentage":
      return [`${type}-${decimal}`, `${type}-${other}`];
    case "date":
      return dayFirst
        ? ["date-day-first", "date-month-first"]
        : ["date-month-first", "date-day-first"];
    default:
      return ["text"];
  }
};

const isText = (value: ColumnType) => value === "text" || value === "place";

/** Changes the type of a column to the reading most of its values fit. */
export const retype = async (
  driver: Driver,
  dataset: Dataset,
  name: string,
  type: ColumnType,
  hints: ReadingHints,
): Promise<Retyped | null> => {
  const position = dataset.columns.findIndex((column) => column.name === name);
  const column = dataset.columns[position];
  if (!column) return null;
  const withColumn = (next: Column): Dataset => ({
    ...dataset,
    columns: dataset.columns.with(position, next),
  });
  // Both are text, and the same values.
  if (isText(column.type) && isText(type))
    return { dataset: withColumn({ ...column, type }), unread: 0 };

  const readings = readingsOf(type, hints);
  const counts = readings.map(
    (reading, index) =>
      `count(read_as(c${position}, '${reading}')) AS r${index}`,
  );
  const [rows] = await driver.run([
    {
      sql: `SELECT count(c${position}) AS filled, ${counts.join(", ")} FROM ${rowsTable(dataset)}`,
    },
  ]);
  const filled = Number(rows?.[0]?.filled ?? 0);
  const [best] = readings
    .map((readAs, index) => ({
      readAs,
      read: Number(rows?.[0]?.[`r${index}`] ?? 0),
    }))
    // The sort is stable, so the preferred one wins a tie.
    .toSorted((a, b) => b.read - a.read);
  if (!best || (best.read === 0 && filled > 0)) return null;
  return {
    dataset: withColumn({ name, type, readAs: best.readAs }),
    unread: filled - best.read,
  };
};

/**
 * Gives the columns of a new import the types they had, so a strange value in
 * the file does not turn the numbers of a chart into text.
 */
export const keepTypes = async (
  driver: Driver,
  previous: Dataset,
  next: Dataset,
  hints: ReadingHints,
): Promise<Dataset> => {
  let result = next;
  for (const { name, type } of previous.columns) {
    const now = next.columns.find((column) => column.name === name);
    if (now && now.type !== type) {
      // Each one changes the dataset the next one starts from.
      // oxlint-disable-next-line no-await-in-loop
      const retyped = await retype(driver, result, name, type, hints);
      result = retyped?.dataset ?? result;
    }
  }
  return result;
};
