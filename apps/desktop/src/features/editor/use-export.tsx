import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { DownloadIcon } from "lucide-react";
import { useTranslation } from "react-i18next";

import { getDatabase } from "#lib/database";
import { allFaces } from "#lib/display-svg";
import { useFormatter } from "#providers/preferences-provider";
import { useProgressToast } from "#shared/components/progress-toast";
import { describeError } from "#utils/describe-error";
import { type ExportJob, exportPieces } from "@mora/chart-export";
import type { Id } from "@mora/core";
import type { ExportChoices } from "@mora/database";
import { showExportFolder, writeExport } from "@mora/ipc";

import { describeStatus, shortFolder } from "./export-files";

const exportsKey = ["exports"] as const;

/** What was chosen the last time, or `undefined` while it is read. */
export const useExportChoices = (projectId: Id): ExportChoices | undefined => {
  const { data, isFetching } = useQuery({
    queryKey: [...exportsKey, projectId],
    queryFn: async () => (await getDatabase()).exports.get(projectId),
  });
  // The form starts only once, so it must not start with old choices.
  return isFetching ? undefined : data;
};

interface ExportRequest {
  /** Of its toast. */
  id: string;
  folder: string;
  /** Remembered with the folder for the next time. `null` if the user did not choose them. */
  formats: ExportChoices["formats"] | null;
  jobs: ExportJob[];
}

/** Time to read why some files were not written. */
const LONG = 15_000;

/**
 * Writes pieces to files. Its toast stays from start to end, even if the user
 * leaves the project.
 */
export const useExport = () => {
  const { t } = useTranslation();
  const { number } = useFormatter();
  const client = useQueryClient();
  const progressToast = useProgressToast();

  return useMutation({
    mutationFn: async ({ id, folder, formats, jobs }: ExportRequest) => {
      const controller = new AbortController();
      const total = jobs.length;
      const showProgress = (written: number) =>
        progressToast.show(id, {
          title: t("export.exporting", { count: total }),
          description: t("export.progress", {
            written: number(written),
            count: total,
          }),
          done: written / total,
          icon: DownloadIcon,
          onCancel: () => controller.abort(),
        });
      showProgress(0);
      if (formats) {
        await (await getDatabase()).exports.save({ folder, formats });
        await client.invalidateQueries({ queryKey: exportsKey });
      }
      return exportPieces(jobs, {
        folder,
        faces: allFaces,
        write: writeExport,
        signal: controller.signal,
        onProgress: showProgress,
      });
    },
    onSuccess: ({ files, written, cancelled }, { id, folder, jobs }) => {
      const total = jobs.length;
      const failed = files.flatMap(({ name, status }) =>
        status === "written" || status === "cancelled"
          ? []
          : [{ name, reason: describeStatus(status, t) }],
      );
      const place = t("export.written", {
        count: written,
        folder: shortFolder(folder),
      });
      const reasons = failed.length > 0 && (
        <ul className="flex flex-col gap-1 pt-1">
          {failed.map(({ name, reason }) => (
            <li key={name} className="wrap-anywhere">
              <span className="font-medium text-foreground">{name}</span>
              {`: ${reason}`}
            </li>
          ))}
        </ul>
      );
      const showFolder = () => {
        showExportFolder(folder).catch((error: unknown) => {
          console.error(error);
          progressToast.finish(id, "error", t("export.openFailed"), {
            description: shortFolder(folder),
          });
        });
      };
      const options = {
        description: (written > 0 || reasons) && (
          <>
            {written > 0 && place}
            {reasons}
          </>
        ),
        action:
          written > 0
            ? { label: t("export.open"), onClick: showFolder }
            : undefined,
        duration: failed.length > 0 ? LONG : undefined,
      };
      if (cancelled)
        progressToast.finish(id, "info", t("export.cancelled"), options);
      else if (failed.length === 0)
        progressToast.finish(id, "success", t("export.finished"), options);
      else
        progressToast.finish(
          id,
          written > 0 ? "warning" : "error",
          t("export.failed", { failed: number(failed.length), count: total }),
          options,
        );
    },
    onError: (error, { id }) =>
      progressToast.finish(id, "error", t("errors.title"), {
        description: describeError(error, t),
      }),
  });
};
