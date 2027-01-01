import { z } from "zod";

import { call } from "./call";

const sqlValueSchema = z.union([z.string(), z.number(), z.null()]);
const rowsSchema = z.array(z.array(z.record(z.string(), sqlValueSchema)));

const changesSchema = z.object({
  added: z.number().int().nonnegative(),
  removed: z.number().int().nonnegative(),
});

/** Rows that are different between two imports. An edited row is one of each. */
export type RowChanges = z.infer<typeof changesSchema>;

/** SQL text with its positional parameters. */
export interface SqlStatement {
  sql: string;
  params?: readonly (string | number | null)[];
}

/** The SQLite database, which runs in Rust. Only `packages/database` writes its SQL. */
export const storage = {
  /** Opens the database and applies the missing migrations, all or none. */
  open: async (migrations: readonly string[]) => {
    await call("storage_open", { migrations }, z.null());
  },
  /** Runs statements in one transaction and returns the rows of each one. */
  run: (statements: readonly SqlStatement[]) =>
    call("storage_run", { statements }, rowsSchema),
  /**
   * Counts the rows added to a table and removed from it, and copies them to
   * two new ones. `columns` pairs the positions of each column before and after.
   */
  compareRows: (request: {
    before: string;
    after: string;
    columns: readonly (readonly [number, number])[];
    added: string;
    removed: string;
  }) => call("storage_compare_rows", request, changesSchema),
  /** Bytes everything takes on disk. */
  size: () => call("storage_size", {}, z.number().nonnegative()),
  /** Shows the folder with the data in the file manager. */
  showFolder: async () => {
    await call("storage_show_folder", {}, z.null());
  },
};
