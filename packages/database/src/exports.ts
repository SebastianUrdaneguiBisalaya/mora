import { type ExportFormat, exportFormatSchema, type Id } from "@mora/core";

import type { Driver } from "./driver";

/** What was chosen the last time something was exported. */
export interface ExportChoices {
  /** The same one for every project. `null` until something is exported. */
  folder: string | null;
  /** By piece. Those that were never exported are not here. */
  formats: Record<Id, ExportFormat>;
}

/** Remembers how pieces are exported. It does not count as editing them. */
export interface ExportRepository {
  get: (projectId: Id) => Promise<ExportChoices>;
  save: (choices: ExportChoices & { folder: string }) => Promise<void>;
}

/** Builds the repository of the choices of an export. */
export const createExportRepository = (driver: Driver): ExportRepository => ({
  get: async (projectId) => {
    const [profiles = [], pieces = []] = await driver.run([
      { sql: "SELECT export_folder FROM profile" },
      {
        sql: `SELECT id, export_format FROM pieces
          WHERE project_id = ? AND deleted_at IS NULL AND export_format IS NOT NULL`,
        params: [projectId],
      },
    ]);
    const folder = profiles[0]?.export_folder;
    return {
      folder: typeof folder === "string" ? folder : null,
      formats: Object.fromEntries(
        pieces.flatMap(({ id, export_format: stored }) => {
          // A later release may have others. It is only a preference.
          const format = exportFormatSchema.safeParse(stored);
          return format.success ? [[String(id), format.data]] : [];
        }),
      ),
    };
  },

  save: async ({ folder, formats }) => {
    await driver.run([
      { sql: "UPDATE profile SET export_folder = ?", params: [folder] },
      ...Object.entries(formats).map(([id, format]) => ({
        sql: "UPDATE pieces SET export_format = ? WHERE id = ?",
        params: [exportFormatSchema.parse(format), id],
      })),
    ]);
  },
});
