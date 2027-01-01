import {
  keepPreviousData,
  queryOptions,
  useQueries,
  useQuery,
} from "@tanstack/react-query";

import { usePreferences } from "#providers/preferences-provider";
import {
  type Cell,
  type Column,
  type Dataset,
  MAX_PAGE_SIZE,
  type Page,
  type Step,
} from "@mora/core";
import type { DataEngine } from "@mora/data-engine";

import { useDataEngine } from "./use-data-engine";

/** Most cells read at once, so a table with many columns is not slow. */
const MAX_PAGE_CELLS = 20_000;

/** Rows of a table, with what they were read from. */
export interface RowsPage extends Page<Cell[]> {
  dataset: Dataset;
  steps: readonly Step[];
  columns: Column[];
  /** Rows of a full page. */
  size: number;
}

/** An engine cannot be part of a key, and its time zone changes the dates. */
const useEngine = () => ({
  engine: useDataEngine(),
  timeZone: usePreferences().timeZone,
});

const rowsQuery = (
  { engine, timeZone }: { engine: DataEngine; timeZone: string },
  dataset: Dataset,
  steps: readonly Step[],
  page: number,
) =>
  queryOptions({
    queryKey: ["rows", timeZone, dataset.rowsId, dataset.columns, steps, page],
    queryFn: async (): Promise<RowsPage> => {
      const columns = engine.columnsOf(dataset, steps);
      const size = Math.min(
        MAX_PAGE_SIZE,
        Math.max(20, Math.floor(MAX_PAGE_CELLS / columns.length)),
      );
      const rows = await engine.readRows(dataset, steps, {
        offset: page * size,
        limit: size,
      });
      return { ...rows, dataset, steps, columns, size };
    },
    // Enough to scroll back and forth without filling the memory.
    gcTime: 30_000,
  });

/** The first rows, and how many there are. The previous ones stay meanwhile. */
export const useFirstRows = (dataset: Dataset, steps: readonly Step[]) =>
  useQuery({
    ...rowsQuery(useEngine(), dataset, steps, 0),
    placeholderData: keepPreviousData,
  });

/** Finds the rows of some pages. `undefined` while they are read. */
export const useRowPages = (
  first: RowsPage,
  from: number,
  to: number,
): ((index: number) => Cell[] | undefined) => {
  const engine = useEngine();
  const pages = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  const results = useQueries({
    queries: pages.map((page) =>
      rowsQuery(engine, first.dataset, first.steps, page),
    ),
  });
  return (index) => {
    const page = Math.floor(index / first.size);
    const rows = page === 0 ? first : results[page - from]?.data;
    return rows?.items[index % first.size];
  };
};
