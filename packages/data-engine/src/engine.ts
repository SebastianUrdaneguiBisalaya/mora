import type {
  Cell,
  Column,
  Dataset,
  Page,
  PageRequest,
  Step,
} from "@mora/core";
import { type Driver, readPage } from "@mora/database";

import { compile } from "./compile";
import { type ColumnSummary, summarize } from "./summary";

/**
 * Runs steps over imported data. Everything happens inside SQLite, which in the
 * app is on another thread, so only what is shown reaches the interface.
 *
 * The steps are not stored here: they are in the project, and these functions
 * throw a `StepError` if they do not fit the dataset.
 */
export interface DataEngine {
  /** Columns that are left after the steps. Does not read the data. */
  columnsOf: (dataset: Dataset, steps: readonly Step[]) => Column[];
  /** Rows after the steps. Each one has its cells in the order of `columnsOf`. */
  readRows: (
    dataset: Dataset,
    steps: readonly Step[],
    request?: PageRequest,
  ) => Promise<Page<Cell[]>>;
  /**
   * Summary of one column after the steps, or `null` if there is no such
   * column. One at a time, so a wide table does not block other queries.
   */
  summarizeColumn: (
    dataset: Dataset,
    steps: readonly Step[],
    column: string,
  ) => Promise<ColumnSummary | null>;
}

/**
 * Builds the engine on an open database. `timeZone` is the one of the profile:
 * exact instants are filtered, grouped and returned as its local time, without
 * `Z`. Show them as they are, without converting them again.
 */
export const createDataEngine = (
  driver: Driver,
  timeZone: string,
): DataEngine => ({
  columnsOf: (dataset, steps) => compile(dataset, steps, timeZone).columns,

  readRows: async (dataset, steps, request) => {
    const { columns, ...query } = compile(dataset, steps, timeZone);
    const names = columns.map((_, index) => `c${index}`);
    const { items, ...page } = await readPage(
      driver,
      { select: names.join(", "), ...query },
      request,
    );
    return {
      ...page,
      items: items.map((row) => names.map((name) => row[name] ?? null)),
    };
  },

  summarizeColumn: async (dataset, steps, name) => {
    const query = compile(dataset, steps, timeZone);
    const position = query.columns.findIndex((column) => column.name === name);
    return position < 0 ? null : summarize(driver, query, position);
  },
});
