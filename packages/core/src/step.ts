import { z } from "zod";

import { aggregationSchema } from "./chart";

const columnNameSchema = z.string().min(1);

/** Value to compare with. Dates are ISO 8601 text, in the time zone of the user and without `Z`. */
const operandSchema = z.union([z.string().min(1), z.number()]);

const filterBase = { kind: z.literal("filter"), column: columnNameSchema };

/** Keeps the rows whose value in a column meets a condition. */
export const filterStepSchema = z.discriminatedUnion("operator", [
  z.object({
    ...filterBase,
    /** Equal to any of the values, or to none. */
    operator: z.enum(["is", "is-not"]),
    values: z.array(operandSchema).min(1),
  }),
  z.object({
    ...filterBase,
    /** Case and accents do not matter. */
    operator: z.enum(["contains", "does-not-contain"]),
    text: z.string().trim().min(1).max(200),
  }),
  z.object({
    ...filterBase,
    operator: z.enum(["less", "at-most", "greater", "at-least"]),
    value: operandSchema,
  }),
  z.object({
    ...filterBase,
    operator: z.enum(["is-empty", "is-not-empty"]),
  }),
]);
export type FilterStep = z.infer<typeof filterStepSchema>;

/** Column calculated from the rows of each group. */
export const aggregateSchema = z
  .object({
    /** Name of the new column. */
    name: columnNameSchema,
    /** Empty values are ignored. `null` counts rows, whatever they have. */
    column: columnNameSchema.nullable(),
    aggregation: aggregationSchema,
  })
  .refine(
    ({ column, aggregation }) => column !== null || aggregation === "count",
    "Only a count can do without a column",
  );
export type Aggregate = z.infer<typeof aggregateSchema>;

/** Column whose equal values form a group. */
export const groupKeySchema = z.object({
  column: columnNameSchema,
  /** Only for dates: joins those of the same month or year. `null` uses them as they are. */
  unit: z.enum(["month", "year"]).nullable(),
});
export type GroupKey = z.infer<typeof groupKeySchema>;

/**
 * Joins the rows with the same values into one. Its columns are those of `by`
 * and then the aggregates. Without `by`, everything is a single group.
 */
export const groupStepSchema = z
  .object({
    kind: z.literal("group"),
    by: z.array(groupKeySchema),
    aggregates: z.array(aggregateSchema),
  })
  .refine(({ by, aggregates }) => {
    const names = [
      ...by.map(({ column }) => column),
      ...aggregates.map(({ name }) => name),
    ];
    return names.length > 0 && new Set(names).size === names.length;
  }, "A group needs columns, with unique names");
export type GroupStep = z.infer<typeof groupStepSchema>;

/** Orders the rows. Empty values go last in both directions. */
export const sortStepSchema = z.object({
  kind: z.literal("sort"),
  by: z
    .array(
      z.object({
        column: columnNameSchema,
        direction: z.enum(["ascending", "descending"]),
      }),
    )
    .min(1),
});
export type SortStep = z.infer<typeof sortStepSchema>;

/** One transformation of a table. Each step works on the result of the previous one. */
export const stepSchema = z.union([
  filterStepSchema,
  groupStepSchema,
  sortStepSchema,
]);
export type Step = z.infer<typeof stepSchema>;

/** Steps in the order they run. They never change the imported rows. */
export const stepsSchema = z.array(stepSchema).max(50);
