import {
  useMutation,
  useMutationState,
  useQueryClient,
} from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { z } from "zod";

import { projectsKey } from "#features/projects";
import { getDatabase } from "#lib/database";
import { useFormatter } from "#providers/preferences-provider";
import { useErrorToast } from "#shared/hooks/use-error-toast";
import { fileName } from "#utils/file-name";
import type { Dataset, Id } from "@mora/core";

import { datasetsKey } from "./use-datasets";
import { type ImportJob, useImporter } from "./use-importer";

const importKey = (projectId: Id) => ["import", projectId] as const;

interface Import extends ImportJob {
  /** Table whose rows change, or `null` to add a new one. */
  replaced: Dataset | null;
}

/**
 * Imports tables into a project. Each one has a toast from start to end, which
 * stays even if the user leaves the project.
 */
export const useImportTable = (projectId: Id) => {
  const { t } = useTranslation();
  const { number } = useFormatter();
  const client = useQueryClient();
  const importer = useImporter();
  const showError = useErrorToast();

  const refresh = () =>
    Promise.all(
      [datasetsKey, projectsKey].map((queryKey) =>
        client.invalidateQueries({ queryKey }),
      ),
    );

  const { mutate } = useMutation({
    mutationKey: importKey(projectId),
    mutationFn: async ({ replaced, ...job }: Import) => {
      const draft = await importer.read(
        job,
        t("data.importing", { name: job.name }),
      );
      const { datasets } = await getDatabase();
      return replaced
        ? datasets.update(replaced.id, draft)
        : datasets.createInProject(projectId, draft);
    },
    onSuccess: async ({ rowCount }, { rowsId, name, sheet, replaced }) => {
      const rows = t("data.rows", { count: rowCount, rows: number(rowCount) });
      if (replaced) {
        const undo = async () => {
          const { id, ...previous } = replaced;
          await (await getDatabase()).datasets.update(id, previous);
          await refresh();
        };
        importer.succeed(
          rowsId,
          t("data.sheetChanged"),
          t("data.addedDescription", { name: sheet ?? name, rows }),
          () => void undo().catch(showError),
        );
      } else
        importer.succeed(
          rowsId,
          t("data.added"),
          t("data.addedDescription", { name, rows }),
        );
      await refresh();
    },
    onError: (error, { rowsId, name }) => importer.fail(rowsId, name, error),
  });

  return {
    importFiles: (paths: readonly string[]) => {
      for (const path of paths)
        mutate({
          rowsId: crypto.randomUUID(),
          name: fileName(path),
          path,
          origin: { path },
          sheet: null,
          replaced: null,
        });
    },
    importText: (text: string) =>
      mutate({
        rowsId: crypto.randomUUID(),
        name: t("data.pastedName"),
        path: null,
        origin: { text },
        sheet: null,
        replaced: null,
      }),
    /** Reads another sheet of the file in place of the one a table has. */
    changeSheet: (dataset: Dataset, sheet: string) => {
      const { source, name } = dataset;
      if (source.kind === "file")
        mutate({
          rowsId: crypto.randomUUID(),
          name,
          path: source.path,
          origin: { path: source.path },
          sheet,
          replaced: dataset,
        });
    },
  };
};

/** What the panel shows of an import. The cache of mutations has no types. */
const pendingSchema = z.object({
  rowsId: z.string(),
  name: z.string(),
  replaced: z.object({ id: z.string() }).nullable(),
});

/** Tables being imported into a project. */
export const usePendingImports = (projectId: Id) =>
  useMutationState({
    filters: { mutationKey: importKey(projectId), status: "pending" },
    select: ({ state }) => pendingSchema.parse(state.variables),
  });
