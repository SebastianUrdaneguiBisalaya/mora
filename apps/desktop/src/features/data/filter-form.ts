import { z } from "zod";

import {
  type Column,
  type ColumnType,
  type FilterStep,
  filterStepSchema,
} from "@mora/core";
import type { Formatter } from "@mora/i18n";

const COMPARISONS = ["greater", "at-least", "less", "at-most"] as const;
const EMPTY = ["is-empty", "is-not-empty"] as const;

export type Operator = FilterStep["operator"];

const isText = (type: ColumnType) => type === "text" || type === "place";

/** Conditions that make sense for a type. */
export const operatorsOf = (type: ColumnType): readonly Operator[] =>
  isText(type)
    ? ["is", "is-not", "contains", "does-not-contain", ...EMPTY]
    : ["is", "is-not", ...COMPARISONS, ...EMPTY];

/** What the user must fill for a condition. */
export const inputOf = (
  type: ColumnType,
  operator: Operator,
): "values" | "text" | "number" | "date" | null => {
  if (operator === "is-empty" || operator === "is-not-empty") return null;
  if (type === "date") return "date";
  if (!isText(type)) return "number";
  return operator === "is" || operator === "is-not" ? "values" : "text";
};

const fieldsSchema = z.object({
  column: z.string(),
  operator: z.enum([
    "is",
    "is-not",
    "contains",
    "does-not-contain",
    ...COMPARISONS,
    ...EMPTY,
  ]),
  /** Chosen from the list. */
  values: z.array(z.string()),
  /** Written by hand: a text, a number or a date. */
  operand: z.string().trim(),
});
export type FilterFields = z.infer<typeof fieldsSchema>;

/** Checks the form and turns it into the filter it describes. */
export const filterFormSchema = (
  columns: readonly Column[],
  parseNumber: Formatter["parseNumber"],
  messages: { required: string; number: string },
) =>
  fieldsSchema.transform((fields, context): FilterStep => {
    const { column, operator, values, operand } = fields;
    const fail = (path: keyof FilterFields, message: string) => {
      context.addIssue({ code: "custom", path: [path], message });
      return z.NEVER;
    };
    const type = columns.find(({ name }) => name === column)?.type;
    if (!type) return fail("column", messages.required);
    const input = inputOf(type, operator);
    if (input === "values" && values.length === 0)
      return fail("values", messages.required);
    if (input !== null && input !== "values" && operand === "")
      return fail("operand", messages.required);

    const number = parseNumber(operand.replace("%", ""));
    if (input === "number" && number === null)
      return fail("operand", messages.number);
    // A percentage is stored as a fraction. Rounded, because 7 / 100 is not exact.
    const figure =
      type === "percentage"
        ? Number(((number ?? 0) / 100).toPrecision(12))
        : (number ?? 0);
    const value = input === "number" ? figure : operand;
    const step = filterStepSchema.safeParse({
      kind: "filter",
      column,
      operator,
      values: input === "values" ? values : [value],
      text: operand,
      value,
    });
    return step.success ? step.data : fail("operand", messages.required);
  });

/** Fills the form with a filter, or with an empty one for the first column. */
export const filterFields = (
  filter: FilterStep | undefined,
  columns: readonly Column[],
  number: Formatter["number"],
): FilterFields => {
  const empty: FilterFields = {
    column: columns[0]?.name ?? "",
    operator: "is",
    values: [],
    operand: "",
  };
  if (!filter) return empty;
  const { column, operator } = filter;
  const type = columns.find(({ name }) => name === column)?.type;
  const write = (value: string | number | undefined) => {
    if (typeof value !== "number") return value ?? "";
    return number(type === "percentage" ? value * 100 : value, {
      maximumFractionDigits: 10,
      useGrouping: false,
    });
  };
  const fields = { ...empty, column, operator };
  if ("text" in filter) return { ...fields, operand: filter.text };
  if ("value" in filter) return { ...fields, operand: write(filter.value) };
  if ("values" in filter)
    return {
      ...fields,
      values: filter.values.map(String),
      operand: write(filter.values[0]),
    };
  return fields;
};
