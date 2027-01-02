import { FileSpreadsheetIcon } from "lucide-react";
import { useTranslation } from "react-i18next";

import { useFormatter, usePreferences } from "#providers/preferences-provider";
import { useProgressToast } from "#shared/components/progress-toast";
import { describeError } from "#utils/describe-error";
import type { Dataset } from "@mora/core";
import { type ImportSource, toDataset } from "@mora/file-import";
import {
  fileImport,
  type ImportOrigin,
  type ImportProgress,
  IpcError,
} from "@mora/ipc";

/** A table to read. */
export interface ImportJob extends ImportSource {
  origin: ImportOrigin;
  /** Sheet to read. With `null`, the first one with data. */
  sheet: string | null;
}

const isCancelled = (error: unknown) =>
  error instanceof IpcError && error.code === "cancelled";

/**
 * Reads tables with a toast that shows their progress. Whoever reads one must
 * end its toast with `succeed`, `fail` or `dismiss`.
 */
export const useImporter = () => {
  const { t } = useTranslation();
  const { number } = useFormatter();
  const { language } = usePreferences();
  const progressToast = useProgressToast();

  const showProgress = (
    rowsId: string,
    title: string,
    { done, rows, total }: ImportProgress,
  ) =>
    progressToast.show(rowsId, {
      title,
      done,
      icon: FileSpreadsheetIcon,
      description:
        total === null
          ? t("data.reading")
          : t("data.progress", { rows: number(rows), total: number(total) }),
      onCancel: () => void fileImport.cancel(rowsId),
    });

  return {
    read: async (
      { origin, sheet, ...source }: ImportJob,
      title: string,
    ): Promise<Omit<Dataset, "id">> => {
      const { rowsId } = source;
      showProgress(rowsId, title, { done: 0, rows: 0, total: null });
      let isReading = true;
      try {
        const imported = await fileImport.start(
          { rowsId, origin, sheet, dayFirst: language === "es" },
          (progress) => {
            // A late message must not bring the toast back.
            if (isReading) showProgress(rowsId, title, progress);
          },
        );
        return toDataset(source, imported);
      } finally {
        isReading = false;
      }
    },

    succeed: (
      rowsId: string,
      title: string,
      description: string,
      undo?: () => void,
    ) =>
      progressToast.finish(rowsId, "success", title, {
        description,
        action: undo && { label: t("common.undo"), onClick: undo },
      }),

    fail: (rowsId: string, name: string, error: unknown) =>
      isCancelled(error)
        ? progressToast.finish(rowsId, "info", t("data.cancelled"), {
            description: name,
          })
        : progressToast.finish(rowsId, "error", t("data.failed", { name }), {
            description: describeError(error, t),
          }),

    dismiss: progressToast.dismiss,
  };
};
