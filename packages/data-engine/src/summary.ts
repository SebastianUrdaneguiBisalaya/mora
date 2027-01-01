import type { Column } from "@mora/core";
import type { Driver, SqlValue } from "@mora/database";

import { isNumeric, type Query } from "./compile";

/** Part of a column between two values. `to` belongs to the next range, except in the last one. */
export interface Range<T = number | string> {
  from: T;
  to: T;
  count: number;
}

/** How the values of a column are spread. Empty ones do not count. */
export type Distribution =
  | { kind: "ranges"; ranges: Range[] }
  | {
      kind: "values";
      /** The most repeated ones, first the most common. */
      values: { value: string; count: number }[];
      /** How many different values the column has. */
      distinctCount: number;
    };

/** What a column holds. Minimum, median and maximum are `null` in texts and empty columns. */
export interface ColumnSummary extends Column {
  rowCount: number;
  emptyCount: number;
  minimum: number | string | null;
  /** In dates with two middle values, the first one. */
  median: number | string | null;
  maximum: number | string | null;
  distribution: Distribution;
}

/** Most ranges or values of a distribution. */
const MAX_PARTS = 20;

const DAY_IN_MS = 86_400_000;

/** How to divide the values of a column, measured as numbers. */
interface Scale {
  start: number;
  width: number;
  count: number;
  write: (measure: number) => number | string;
}

const numberScale = (minimum: number, maximum: number): Scale => ({
  start: minimum,
  width: (maximum - minimum) / MAX_PARTS,
  count: maximum > minimum ? MAX_PARTS : 1,
  write: (measure) => measure,
});

/** Without a time zone a date is read as UTC and written back the same way. */
const toMs = (date: string) =>
  Date.parse(date.includes("T") && !date.endsWith("Z") ? `${date}Z` : date);

const dateScale = (minimum: string, maximum: string): Scale => {
  const start = toMs(minimum);
  const length = toMs(maximum) - start;
  if (!minimum.includes("T") && !maximum.includes("T")) {
    // Ranges of whole days: a fraction of a day would mean nothing.
    const days = Math.round(length / DAY_IN_MS) + 1;
    const width = Math.ceil(days / MAX_PARTS);
    return {
      start,
      width: width * DAY_IN_MS,
      count: Math.ceil(days / width),
      write: (measure) => new Date(measure).toISOString().slice(0, 10),
    };
  }
  const end = minimum.endsWith("Z") ? undefined : -1;
  return {
    ...numberScale(start, start + length),
    write: (measure) => new Date(measure).toISOString().slice(0, end),
  };
};

/** Milliseconds since 1970 of a date in SQL. The rounding removes the error of the Julian day. */
const sqlToMs = (sql: string) =>
  `round((julianday(${sql}) - 2440587.5) * ${DAY_IN_MS})`;

const isValue = (value: SqlValue | undefined) =>
  value !== null && value !== undefined;

/** Summarizes the column in a position of a query. */
export const summarize = async (
  driver: Driver,
  { columns, from, params }: Query,
  position: number,
): Promise<ColumnSummary> => {
  const column = columns[position];
  if (!column) throw new RangeError(`No column ${position}`);
  const sql = `c${position}`;
  const isOrdered = isNumeric(column.type) || column.type === "date";
  const filled = `${from} WHERE ${sql} IS NOT NULL`;

  const [totals] = await driver.run([
    {
      sql: `SELECT count(*) AS total, count(${sql}) AS filled, min(${sql}) AS low, max(${sql}) AS high,
        ${isNumeric(column.type) ? `median(${sql})` : "NULL"} AS median FROM ${from}`,
      params,
    },
  ]);
  const {
    total = 0,
    filled: filledCount = 0,
    low,
    high,
    median,
  } = totals?.[0] ?? {};
  const rowCount = Number(total);
  const count = Number(filledCount);
  const base = { ...column, rowCount, emptyCount: rowCount - count };

  if (!isOrdered) {
    const [values = []] = await driver.run([
      {
        sql: `SELECT ${sql} AS value, count(*) AS count, count(*) OVER () AS distinct_count
          FROM ${filled} GROUP BY ${sql} ORDER BY 2 DESC, 1 LIMIT ${MAX_PARTS}`,
        params,
      },
    ]);
    return {
      ...base,
      minimum: null,
      median: null,
      maximum: null,
      distribution: {
        kind: "values",
        values: values.map((row) => ({
          value: String(row.value),
          count: Number(row.count),
        })),
        distinctCount: Number(values[0]?.distinct_count ?? 0),
      },
    };
  }

  if (!isValue(low) || !isValue(high))
    return {
      ...base,
      minimum: null,
      median: null,
      maximum: null,
      distribution: { kind: "ranges", ranges: [] },
    };
  const isDate = column.type === "date";
  const minimum = isDate ? String(low) : Number(low);
  const maximum = isDate ? String(high) : Number(high);
  const scale = isDate
    ? dateScale(String(low), String(high))
    : numberScale(Number(low), Number(high));

  const [parts = [], middle = []] = await driver.run([
    {
      sql: `SELECT min(CAST((${isDate ? sqlToMs(sql) : sql} - ?) / ? AS INTEGER), ?) AS part, count(*) AS count
        FROM ${filled} GROUP BY 1`,
      // A single value has no width, and dividing by zero is `NULL`.
      params: [scale.start, scale.width || 1, scale.count - 1, ...params],
    },
    // Dates have no average, so their median is one of them.
    ...(isDate
      ? [
          {
            sql: `SELECT ${sql} AS value FROM ${filled} ORDER BY ${sql} LIMIT 1 OFFSET ?`,
            params: [...params, Math.floor((count - 1) / 2)],
          },
        ]
      : []),
  ]);
  const counts = new Map(
    parts.map((row) => [Number(row.part), Number(row.count)]),
  );
  return {
    ...base,
    minimum,
    median: isDate ? String(middle[0]?.value) : Number(median),
    maximum,
    distribution: {
      kind: "ranges",
      ranges: Array.from({ length: scale.count }, (_, part) => ({
        from: scale.write(scale.start + part * scale.width),
        to:
          part === scale.count - 1
            ? maximum
            : scale.write(scale.start + (part + 1) * scale.width),
        count: counts.get(part) ?? 0,
      })),
    },
  };
};
