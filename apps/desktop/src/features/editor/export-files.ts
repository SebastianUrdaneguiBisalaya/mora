import type { TFunction } from "i18next";

import type { ExportJob, ExportStatus } from "@mora/chart-export";
import type { ExportFormat, Piece } from "@mora/core";

/** How each choice is asked to the exporter. */
export const exportOptions: Record<
  ExportFormat,
  Pick<ExportJob, "format" | "scale">
> = {
  "png-1x": { format: "png", scale: 1 },
  "png-2x": { format: "png", scale: 2 },
  "png-3x": { format: "png", scale: 3 },
  pdf: { format: "pdf" },
  svg: { format: "svg" },
  html: { format: "html" },
};

/** A report is printed or sent, and the others are posted as images. */
export const initialFormat = ({ format }: Piece): ExportFormat =>
  format.kind === "a4" ? "pdf" : "png-2x";

/** The last parts of a path, which are the ones that tell it from others. */
export const shortFolder = (folder: string): string =>
  folder.split(/[/\\]/).filter(Boolean).slice(-2).join(" / ") || folder;

/** Why a file was not written. */
export const describeStatus = (
  status: Exclude<ExportStatus, "written" | "cancelled">,
  t: TFunction,
): string =>
  status === "missingGlyph" || status === "tooLarge"
    ? t(`chartExport.${status}`)
    : t(`export.reasons.${status}`);
