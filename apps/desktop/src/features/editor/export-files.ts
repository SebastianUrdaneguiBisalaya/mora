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

/** Pieces have no name, so it is the title that is read first. */
export const titleOf = ({ content, format }: Piece, t: TFunction): string => {
  const chartName = ({ type }: { type: string }) =>
    t(`editor.types.${type}`, { defaultValue: t("editor.chart") });
  if (content.kind === "chart")
    return content.title.trim() || chartName(content.chart);
  const texts = content.elements.flatMap((item) =>
    item.kind === "text" && item.role === "title" ? [item.text.trim()] : [],
  );
  const charts = content.elements.flatMap((item) =>
    item.kind === "chart" ? [item.title.trim()] : [],
  );
  return (
    [...texts, ...charts].find(Boolean) ??
    t(format.kind === "a4" ? "export.report" : "export.piece")
  );
};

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
