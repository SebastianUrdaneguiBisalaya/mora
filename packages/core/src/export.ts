import { z } from "zod";

/** How a piece is written to a file. The images have one option for each scale. */
export const exportFormatSchema = z.enum([
  "png-1x",
  "png-2x",
  "png-3x",
  "pdf",
  "svg",
  "html",
]);
export type ExportFormat = z.infer<typeof exportFormatSchema>;
