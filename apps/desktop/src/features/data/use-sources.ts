import { useQueries, useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import type { Dataset, Id } from "@mora/core";
import {
  sharedColumns,
  type SourceStatus,
  sourceStatus,
} from "@mora/file-import";
import {
  fileImport,
  type FileState,
  type RowChanges,
  storage,
} from "@mora/ipc";

import { useDataEngine, useReadingHints } from "./use-data-engine";
import { useImporter } from "./use-importer";

/** Every query about the files of the datasets starts with it. */
export const filesKey = ["files"] as const;

/** The file of a dataset as it is now. */
export interface Source {
  status: SourceStatus;
  state: FileState | null;
}

/** Looks at the files when a project opens and when the user comes back to the app. */
export const useSources = (
  datasets: readonly Dataset[],
): ReadonlyMap<Id, Source> => {
  const files = datasets.flatMap((dataset) =>
    dataset.source.kind === "file"
      ? [{ dataset, path: dataset.source.path }]
      : [],
  );
  const states = useQueries({
    queries: files.map(({ path }) => ({
      queryKey: [...filesKey, path],
      queryFn: () => fileImport.lookAt(path),
      staleTime: 0,
      refetchOnWindowFocus: true,
      // Without an answer there is nothing to say, and the data still works.
      throwOnError: false,
    })),
  });
  return new Map(
    files.flatMap(({ dataset }, index): [Id, Source][] => {
      const state = states[index]?.data;
      return state === undefined
        ? []
        : [[dataset.id, { status: sourceStatus(dataset, state), state }]];
    }),
  );
};

/** What updating a dataset would change. */
export interface SourceReview {
  /** The dataset with the rows and columns the file has now. */
  next: Dataset;
  changes: RowChanges;
  /** Only the new rows. */
  added: Dataset;
  /** Only the rows that are no longer there. */
  removed: Dataset;
}

/**
 * Reads a file that changed and compares it, without touching the dataset. If
 * the user does not update, its rows are erased the next time the app opens.
 */
export const useSourceReview = (dataset: Dataset, source: Source) => {
  const { t } = useTranslation();
  const importer = useImporter();
  const engine = useDataEngine();
  const hints = useReadingHints();
  return useQuery({
    queryKey: ["review", dataset.rowsId, dataset.columns, source.state],
    enabled: source.status === "changed",
    // Reading it again would leave more rows to erase.
    gcTime: Infinity,
    throwOnError: false,
    queryFn: async (): Promise<SourceReview> => {
      if (dataset.source.kind !== "file")
        throw new Error("Only files can change");
      const { path, sheet } = dataset.source;
      const rowsId = crypto.randomUUID();
      const { name } = dataset;
      try {
        const draft = await importer.read(
          { rowsId, name, path, origin: { path }, sheet },
          t("data.readingChanges", { name }),
        );
        const next = await engine.keepTypes(
          dataset,
          { ...draft, id: dataset.id },
          hints,
        );
        const [added, removed] = [crypto.randomUUID(), crypto.randomUUID()];
        const changes = await storage.compareRows({
          before: dataset.rowsId,
          after: rowsId,
          columns: sharedColumns(dataset, next),
          added,
          removed,
        });
        return {
          next,
          changes,
          added: { ...next, rowsId: added, rowCount: changes.added },
          removed: { ...dataset, rowsId: removed, rowCount: changes.removed },
        };
      } finally {
        importer.dismiss(rowsId);
      }
    },
  });
};
