import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import { projectsKey } from "#features/projects";
import { getDatabase } from "#lib/database";
import { useFormatter } from "#providers/preferences-provider";
import { useDataMutation } from "#shared/hooks/use-data-mutation";
import { useErrorToast } from "#shared/hooks/use-error-toast";
import { fileName } from "#utils/file-name";
import type { ColumnType, Dataset, Id } from "@mora/core";
import { fileImport, type RowChanges } from "@mora/ipc";

import { useDataEngine, useReadingHints } from "./use-data-engine";
import { datasetsKey } from "./use-datasets";
import { filesKey, type SourceReview } from "./use-sources";

const invalidates = [datasetsKey, projectsKey, filesKey];

const save = async ({ id, ...dataset }: Dataset) =>
  (await getDatabase()).datasets.update(id, dataset);

/** Says how many rows are new and how many are gone. `null` if none. */
export const useDescribeChanges = () => {
  const { t } = useTranslation();
  const { number } = useFormatter();
  return ({ added, removed }: RowChanges): string | null => {
    const first =
      added > 0 && t("data.newRows", { count: added, rows: number(added) });
    const second =
      removed > 0 &&
      t("data.removedRows", { count: removed, rows: number(removed) });
    if (first && second) return t("data.both", { first, second });
    return first || second || null;
  };
};

/** Gives a dataset the rows its file has now. */
export const useUpdateDataset = (projectId: Id) => {
  const { t } = useTranslation();
  const describeChanges = useDescribeChanges();
  return useDataMutation({
    mutationFn: async ({ next }: { previous: Dataset } & SourceReview) => {
      await save(next);
      const { pieces } = await getDatabase();
      return pieces.countByDataset(projectId, next.id);
    },
    invalidates,
    result: (count, { previous, changes: rows }) => {
      const changes = describeChanges(rows);
      return {
        title: t("data.updated"),
        description: changes
          ? t("data.updatedRows", { count, changes })
          : t("data.updatedPieces", { count }),
        undo: () => save(previous),
      };
    },
  });
};

/** Changes the type of a column, if any of its values fits the new one. */
export const useChangeType = () => {
  const { t } = useTranslation();
  const { number } = useFormatter();
  const engine = useDataEngine();
  const hints = useReadingHints();
  const showError = useErrorToast();

  const { mutate } = useDataMutation({
    mutationFn: ({
      dataset,
    }: {
      previous: Dataset;
      dataset: Dataset;
      name: string;
      type: ColumnType;
      unread: number;
    }) => save(dataset),
    invalidates,
    result: (_, { previous, name, type, unread }) => ({
      title: t("data.typeChanged"),
      description:
        unread > 0
          ? t("data.typeUnread", { count: unread, rows: number(unread) })
          : t("data.typeDetail", { name, type: t(`data.types.${type}`) }),
      undo: () => save(previous),
    }),
  });

  const change = async (previous: Dataset, name: string, type: ColumnType) => {
    const retyped = await engine.retype(previous, name, type, hints);
    if (retyped) mutate({ previous, name, type, ...retyped });
    else
      toast.error(t("data.typeRefused"), {
        description: t("data.typeRefusedDetail", {
          name,
          type: t(`data.types.${type}`),
        }),
      });
  };
  return (...request: Parameters<typeof change>) =>
    void change(...request).catch(showError);
};

/**
 * Asks where the file of a dataset is now. Its rows do not change: if the file
 * is different, the user is told as with any other change.
 */
export const useLocateSource = () => {
  const { t } = useTranslation();
  const showError = useErrorToast();
  const { mutate } = useDataMutation({
    mutationFn: ({ dataset }: { previous: Dataset; dataset: Dataset }) =>
      save(dataset),
    invalidates,
    result: (_, { previous, dataset }) => ({
      title: t("data.located"),
      description: dataset.name,
      undo: () => save(previous),
    }),
  });
  const locate = async (previous: Dataset) => {
    const { source } = previous;
    if (source.kind === "pasted") return;
    const path = await fileImport.chooseFile(t("data.fileTypes"), source.path);
    if (path)
      mutate({
        previous,
        dataset: {
          ...previous,
          name: fileName(path).slice(0, 120),
          source: { ...source, path },
        },
      });
  };
  return (dataset: Dataset) => void locate(dataset).catch(showError);
};

/** Takes a dataset out of a project. */
export const useRemoveDataset = (projectId: Id) => {
  const { t } = useTranslation();
  return useDataMutation({
    mutationFn: async ({ id }: Dataset) => {
      const { datasets, pieces } = await getDatabase();
      await datasets.removeFromProject(projectId, id);
      return pieces.countByDataset(projectId, id);
    },
    invalidates,
    result: (count, { id, name }) => ({
      title: t("data.removed"),
      description: count > 0 ? t("data.removedUsed", { count, name }) : name,
      undo: async () =>
        (await getDatabase()).datasets.addToProject(projectId, id),
    }),
  });
};
