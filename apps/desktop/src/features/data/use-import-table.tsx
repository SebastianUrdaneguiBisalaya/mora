import {
  useMutation,
  useMutationState,
  useQueryClient,
} from "@tanstack/react-query";
import { FileSpreadsheetIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { z } from "zod";

import { projectsKey } from "#features/projects";
import { getDatabase } from "#lib/database";
import { useFormatter } from "#providers/preferences-provider";
import { ProgressSquares } from "#shared/components/progress-squares";
import { describeError } from "#utils/describe-error";
import type { Id } from "@mora/core";
import { type ImportSource, toDataset } from "@mora/file-import";
import {
  fileImport,
  type ImportOrigin,
  type ImportProgress,
  IpcError,
} from "@mora/ipc";

import { datasetsKey } from "./use-datasets";

const importKey = (projectId: Id) => ["import", projectId] as const;

interface Import extends ImportSource {
  origin: ImportOrigin;
}

/** The last part of a path, on macOS and Windows. */
const fileName = (path: string) => path.split(/[/\\]/).at(-1) ?? path;

const isCancelled = (error: unknown) =>
  error instanceof IpcError && error.code === "cancelled";

/**
 * Imports tables into a project. Each one has a toast from start to end, which
 * stays even if the user leaves the project.
 */
export const useImportTable = (projectId: Id) => {
  const { t, i18n } = useTranslation();
  const { number } = useFormatter();
  const client = useQueryClient();

  const showProgress = (
    { rowsId, name }: Import,
    { done, rows, total }: ImportProgress,
  ) => {
    const title = t("data.importing", { name });
    toast(title, {
      id: rowsId,
      duration: Number.POSITIVE_INFINITY,
      dismissible: false,
      icon: <FileSpreadsheetIcon className="size-4" />,
      description: (
        <>
          {total === null
            ? t("data.reading")
            : t("data.progress", { rows: number(rows), total: number(total) })}
          <div className="pt-3 text-foreground">
            <ProgressSquares done={done} label={title} />
          </div>
        </>
      ),
      action: {
        label: t("common.cancel"),
        onClick: (event) => {
          // The toast stays until the import really stops.
          event.preventDefault();
          void fileImport.cancel(rowsId);
        },
      },
    });
  };
  /** Takes the place of the progress, so what it had must be removed. */
  const end = { icon: undefined, action: undefined, dismissible: true };

  const { mutate } = useMutation({
    mutationKey: importKey(projectId),
    mutationFn: async (table: Import) => {
      showProgress(table, { done: 0, rows: 0, total: null });
      const { rowsId, origin } = table;
      const imported = await fileImport.start(
        {
          rowsId,
          origin,
          sheet: null,
          dayFirst: i18n.language.startsWith("es"),
        },
        (progress) => showProgress(table, progress),
      );
      const { datasets } = await getDatabase();
      return datasets.createInProject(projectId, toDataset(table, imported));
    },
    onSuccess: async ({ rowCount }, { rowsId, name }) => {
      const rows = t("data.rows", { count: rowCount, rows: number(rowCount) });
      toast.success(t("data.added"), {
        ...end,
        id: rowsId,
        duration: undefined,
        description: t("data.addedDescription", { name, rows }),
      });
      await Promise.all(
        [datasetsKey, projectsKey].map((queryKey) =>
          client.invalidateQueries({ queryKey }),
        ),
      );
    },
    onError: (error, { rowsId, name }) => {
      if (isCancelled(error))
        toast.info(t("data.cancelled"), {
          ...end,
          id: rowsId,
          duration: undefined,
          description: name,
        });
      else
        toast.error(t("data.failed", { name }), {
          ...end,
          id: rowsId,
          duration: undefined,
          description: describeError(error, t),
        });
    },
  });

  return {
    importFiles: (paths: readonly string[]) => {
      for (const path of paths)
        mutate({
          rowsId: crypto.randomUUID(),
          name: fileName(path),
          path,
          origin: { path },
        });
    },
    importText: (text: string) =>
      mutate({
        rowsId: crypto.randomUUID(),
        name: t("data.pastedName"),
        path: null,
        origin: { text },
      }),
  };
};

/** What the panel shows of an import. The cache of mutations has no types. */
const pendingSchema = z.object({ rowsId: z.string(), name: z.string() });

/** Tables being imported into a project. */
export const usePendingImports = (projectId: Id) =>
  useMutationState({
    filters: { mutationKey: importKey(projectId), status: "pending" },
    select: ({ state }) => pendingSchema.parse(state.variables),
  });
