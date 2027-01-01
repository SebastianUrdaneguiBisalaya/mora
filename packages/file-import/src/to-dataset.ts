import { type Dataset, utcNow } from "@mora/core";
import type { ImportedTable } from "@mora/ipc";

import { isPlace } from "./places";

/** What was imported, as the user sees it. */
export interface ImportSource {
  rowsId: string;
  name: string;
  /** `null` if the table was pasted. */
  path: string | null;
}

/** Describes an imported table, and recognizes which of its columns are places. */
export const toDataset = (
  { rowsId, name, path }: ImportSource,
  { columns, rowCount, file }: ImportedTable,
): Omit<Dataset, "id"> => ({
  name: name.slice(0, 120),
  rowsId,
  rowCount,
  importedAt: utcNow(),
  columns: columns.map((column) => ({
    name: column.name,
    type: isPlace(column) ? "place" : column.type,
  })),
  source:
    file && path
      ? {
          kind: "file",
          path,
          format: file.format,
          sheet: file.sheet,
          sheets: file.sheets,
          sizeInBytes: file.sizeInBytes,
          modifiedAt: new Date(file.modifiedAt).toISOString(),
        }
      : { kind: "pasted" },
});
