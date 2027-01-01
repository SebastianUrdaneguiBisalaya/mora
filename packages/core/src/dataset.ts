import { z } from "zod";

import { idSchema, nameSchema, utcDateSchema } from "./primitives";

export const columnTypeSchema = z.enum([
  "text",
  "number",
  "percentage",
  "date",
  "place",
]);
export type ColumnType = z.infer<typeof columnTypeSchema>;

/**
 * How to read the stored cells of a column when the user changed its type. The
 * cells stay as they were imported, so any other type can be chosen later.
 */
export const readAsSchema = z.enum([
  "text",
  "number-point",
  "number-comma",
  "percentage-point",
  "percentage-comma",
  "date-day-first",
  "date-month-first",
]);
export type ReadAs = z.infer<typeof readAsSchema>;

/** Column of a dataset. Charts refer to it by name, so they survive a re-import. */
export const columnSchema = z.object({
  name: z.string().min(1),
  type: columnTypeSchema,
  /** Only if the type is not the one that was detected. */
  readAs: readAsSchema.optional(),
});
export type Column = z.infer<typeof columnSchema>;

/** Where the data came from. A file keeps what is needed to notice that it changed. */
export const dataSourceSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("file"),
    path: z.string().min(1),
    format: z.enum(["csv", "excel", "json"]),
    /** Sheet that was read. Only Excel files have one. */
    sheet: z.string().min(1).nullable(),
    /** Every sheet the file had. Empty if it is not Excel. */
    sheets: z.array(z.string()),
    sizeInBytes: z.number().int().nonnegative(),
    modifiedAt: utcDateSchema,
  }),
  z.object({ kind: z.literal("pasted") }),
]);
export type DataSource = z.infer<typeof dataSourceSchema>;

/** Description of an imported table. Its rows are stored apart. */
export const datasetSchema = z.object({
  id: idSchema,
  name: nameSchema,
  source: dataSourceSchema,
  columns: z
    .array(columnSchema)
    .min(1)
    .refine(
      (columns) =>
        new Set(columns.map(({ name }) => name)).size === columns.length,
      "Column names must be unique",
    ),
  /** Names the table with its rows. Importing again creates another one. */
  rowsId: idSchema,
  rowCount: z.number().int().nonnegative(),
  importedAt: utcDateSchema,
});
export type Dataset = z.infer<typeof datasetSchema>;
