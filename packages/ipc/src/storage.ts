import { z } from "zod";

import { call } from "./call";

const sqlValueSchema = z.union([z.string(), z.number(), z.null()]);
const rowsSchema = z.array(z.array(z.record(z.string(), sqlValueSchema)));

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
  /** Bytes everything takes on disk. */
  size: () => call("storage_size", {}, z.number().nonnegative()),
  /** Shows the folder with the data in the file manager. */
  showFolder: async () => {
    await call("storage_show_folder", {}, z.null());
  },
};
