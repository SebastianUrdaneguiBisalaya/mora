import { z } from "zod";

import type { Piece } from "@mora/core";
import { composePiece, layoutOf, type PieceContext } from "@mora/design-system";

import { embedFonts, type Face, type Faces, facesIn } from "./fonts";
import { interactive } from "./html";
import { portableSvg } from "./svg";

export { exportNames } from "./names";

const options = z.object({
  name: z
    .string()
    .min(1)
    .regex(/^[^/\\:]+$/),
  format: z.enum(["svg", "html", "png", "pdf"]),
  scale: z.union([z.literal(1), z.literal(2), z.literal(3)]).default(1),
  transparent: z.boolean().default(false),
  replace: z.boolean().default(false),
});

/** Names include the extension, so retries identify exactly the same file. */
export type ExportJob = z.input<typeof options> & {
  piece: Piece;
  /** A function is called at its turn, and if it fails only this piece does. */
  context: PieceContext | (() => Promise<PieceContext>);
};

/** Only a successful atomic publication counts toward progress. */
export type ExportStatus =
  | "written"
  | "exists"
  | "io"
  | "render"
  | "tooLarge"
  | "missingGlyph"
  | "cancelled";

/** The native boundary accepts one complete document at a time. */
export type WriteExport = (
  request: Omit<z.output<typeof options>, "transparent"> & {
    source: string;
    /** The ones of the drawing that the native exporter does not have. */
    typefaces: (Pick<Face, "family" | "weights"> & { content: string })[];
    folder: string;
    a4: boolean;
  },
  signal?: AbortSignal,
) => Promise<ExportStatus>;

/** Supply the editor's local fonts and an IPC writer from the desktop app. */
export interface ExportOptions {
  folder: string;
  /** Read at the turn of each piece, which may bring its own. */
  faces: () => Faces;
  write: WriteExport;
  signal?: AbortSignal;
  onProgress?: (written: number, total: number, name: string) => void;
}

async function exportOne(
  job: ExportJob,
  { folder, faces, write, signal }: ExportOptions,
): Promise<ExportStatus> {
  const { name, format, scale, transparent, replace } = options.parse(job);
  if (!name.endsWith("." + format)) return "io";
  const { piece } = job;
  const { size } = layoutOf(piece.format);
  const multiplier = format === "png" ? scale : 1;
  if (
    Math.max(size.width, size.height) * multiplier > 16384 ||
    size.width * size.height * multiplier ** 2 > 24_000_000
  )
    return "tooLarge";
  const context =
    typeof job.context === "function" ? await job.context() : job.context;
  const composed = await composePiece(piece, context);
  if (composed.charts.some((c) => c.problems.length)) return "render";
  if (signal?.aborted) return "cancelled";
  let source = portableSvg(composed.svg, format === "png" && transparent);
  if (format === "svg" || format === "html")
    source = embedFonts(source, faces());
  const typefaces =
    format === "png" || format === "pdf"
      ? facesIn(source, faces()).flatMap(
          ({ isBundled, family, weights, url }) =>
            isBundled
              ? []
              : [{ family, weights, content: url.slice(url.indexOf(",") + 1) }],
        )
      : [];
  if (format === "html")
    source = await interactive(source, composed, context.preferences, name);
  if (signal?.aborted) return "cancelled";
  return write(
    {
      name,
      folder,
      format,
      source,
      typefaces,
      scale,
      replace,
      a4: piece.format.kind === "a4",
    },
    signal,
  );
}

/** Keep successful siblings on disk and report every attempted destination. */
export async function exportPieces(
  jobs: readonly ExportJob[],
  config: ExportOptions,
) {
  const files: { name: string; status: ExportStatus }[] = [];
  let written = 0;
  for (const job of jobs) {
    if (config.signal?.aborted) break;
    // A 3x piece can use most of the raster budget by itself.
    // oxlint-disable-next-line no-await-in-loop
    const status = await exportOne(job, config).catch(() => "render" as const);
    files.push({ name: job.name, status });
    if (status === "cancelled") break;
    if (status === "written") {
      written++;
      config.onProgress?.(written, jobs.length, job.name);
    }
  }
  return {
    files,
    written,
    cancelled:
      config.signal?.aborted === true || files.at(-1)?.status === "cancelled",
  };
}
