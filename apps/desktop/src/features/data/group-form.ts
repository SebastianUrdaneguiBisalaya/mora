import { z } from "zod";

import {
  type Aggregation,
  aggregationSchema,
  type Column,
  type GroupStep,
  groupStepSchema,
} from "@mora/core";

import { isNumeric } from "./format-cell";

/** The fields of the form cannot be empty: these say there is no column or unit. */
export const ALL_ROWS = "";
export const NO_UNIT = "none" as const;

export const groupFormSchema = z.object({
  by: z
    .array(
      z.object({
        column: z.string().min(1),
        unit: z.enum([NO_UNIT, "month", "year"]),
      }),
    )
    .min(1),
  aggregates: z.array(
    z.object({ aggregation: aggregationSchema, column: z.string() }),
  ),
});
export type GroupFields = z.infer<typeof groupFormSchema>;

/** Columns a calculation can use. Counting can use any, and the rows themselves. */
export const columnsFor = (
  aggregation: Aggregation,
  columns: readonly Column[],
): string[] => {
  if (aggregation === "count")
    return [ALL_ROWS, ...columns.map(({ name }) => name)];
  const isOrder = aggregation === "min" || aggregation === "max";
  return columns
    .filter(
      (column) => isNumeric(column) || (isOrder && column.type === "date"),
    )
    .map(({ name }) => name);
};

/** Fills the form with a group, or with the one most tables need. */
export const groupFields = (
  group: GroupStep | undefined,
  columns: readonly Column[],
): GroupFields => {
  if (group)
    return {
      by: group.by.map(({ column, unit }) => ({
        column,
        unit: unit ?? NO_UNIT,
      })),
      aggregates: group.aggregates.map(({ aggregation, column }) => ({
        aggregation,
        column: column ?? ALL_ROWS,
      })),
    };
  const key = columns.find((column) => !isNumeric(column)) ?? columns[0];
  const figure = columns.find(
    (column) => isNumeric(column) && column.name !== key?.name,
  );
  return {
    by: key
      ? [{ column: key.name, unit: key.type === "date" ? "month" : NO_UNIT }]
      : [],
    aggregates: [
      figure
        ? { aggregation: "sum", column: figure.name }
        : { aggregation: "count", column: ALL_ROWS },
    ],
  };
};

/** Builds the group. Repeated lines count once, and each result has its own name. */
export const toGroupStep = (
  { by, aggregates }: GroupFields,
  nameOf: (aggregation: Aggregation, column: string | null) => string,
): GroupStep => {
  const keys = new Map(by.map((key) => [key.column, key]));
  const used = new Set(keys.keys());
  const unique = (name: string) => {
    let candidate = name;
    for (let count = 2; used.has(candidate); count += 1)
      candidate = `${name} ${count}`;
    used.add(candidate);
    return candidate;
  };
  const calculations = new Map(
    aggregates.map((item) => [`${item.aggregation} ${item.column}`, item]),
  );
  return groupStepSchema.parse({
    kind: "group",
    by: [...keys.values()].map(({ column, unit }) => ({
      column,
      unit: unit === NO_UNIT ? null : unit,
    })),
    aggregates: [...calculations.values()].map(({ aggregation, column }) => {
      const source = column === ALL_ROWS ? null : column;
      return {
        name: unique(nameOf(aggregation, source)),
        column: source,
        aggregation,
      };
    }),
  });
};
