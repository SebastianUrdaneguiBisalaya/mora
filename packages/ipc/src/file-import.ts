import { Channel } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { z } from "zod";

import { call } from "./call";

/** Extensions Mora can import. The crate `file-import` has the same ones. */
const EXTENSIONS = [
  "csv",
  "tsv",
  "txt",
  "xlsx",
  "xlsm",
  "xlsb",
  "xls",
  "ods",
  "json",
  "jsonl",
  "ndjson",
];

/** Most bytes a file can have. The crate `file-import` has the same limit. */
export const MAX_FILE_SIZE = 200_000_000;

/** A table to import. */
export type ImportOrigin = { path: string } | { text: string };

/** What to import and how to read it. */
export interface ImportRequest {
  /** Names the new table of rows. */
  rowsId: string;
  origin: ImportOrigin;
  /** Sheet to read. With `null`, the first one with data. */
  sheet: string | null;
  /** How to read dates like 3/4/2025 when nothing else tells. */
  dayFirst: boolean;
}

const progressSchema = z.object({
  done: z.number().min(0).max(1),
  rows: z.number().int().nonnegative(),
  total: z.number().int().nonnegative().nullable(),
});

/** How much of an import is done. `total` is known after reading the file once. */
export type ImportProgress = z.infer<typeof progressSchema>;

const importedSchema = z.object({
  columns: z
    .array(
      z.object({
        name: z.string().min(1),
        type: z.enum(["text", "number", "percentage", "date"]),
        samples: z.array(z.string()),
      }),
    )
    .min(1),
  rowCount: z.number().int().positive(),
  file: z
    .object({
      format: z.enum(["csv", "excel", "json"]),
      sizeInBytes: z.number().int().nonnegative(),
      modifiedAt: z.number().int().nonnegative(),
      sheet: z.string().min(1).nullable(),
      sheets: z.array(z.string()),
    })
    .nullable(),
});

/** An imported table, whose rows are already stored. */
export type ImportedTable = z.infer<typeof importedSchema>;

const fileStateSchema = z.object({
  sizeInBytes: z.number().int().nonnegative(),
  /** Milliseconds since 1970. */
  modifiedAt: z.number().int().nonnegative(),
});

/** Size and last change of a file. */
export type FileState = z.infer<typeof fileStateSchema>;

/** Import of files, which runs in Rust. */
export const fileImport = {
  /** Reads a table and stores its rows, all or none. */
  start: (
    request: ImportRequest,
    onProgress: (progress: ImportProgress) => void,
  ) => {
    const channel = new Channel<unknown>((message) => {
      const progress = progressSchema.safeParse(message);
      if (progress.success) onProgress(progress.data);
    });
    return call(
      "file_import_start",
      { request, onProgress: channel },
      importedSchema,
    );
  },
  /** Stops an import, which then fails with the code `cancelled`. */
  cancel: async (rowsId: string) => {
    await call("file_import_cancel", { rowsId }, z.null());
  },
  /** Looks at a file without reading it. `null` if it is not there. */
  lookAt: (path: string): Promise<FileState | null> =>
    call("file_import_look_at", { path }, fileStateSchema.nullable()),
  /** The bytes of a PNG or JPEG. Any other file is refused. */
  readImage: (path: string) =>
    call("file_import_image", { path }, z.instanceof(ArrayBuffer)),
  /** Asks the user for files. Returns their paths, or none if they cancel. */
  chooseFiles: async (filterName: string): Promise<string[]> =>
    (await open({
      multiple: true,
      filters: [{ name: filterName, extensions: EXTENSIONS }],
    })) ?? [],
  /** Asks the user for one file, starting where `path` was. `null` if they cancel. */
  chooseFile: (filterName: string, path: string): Promise<string | null> =>
    open({
      defaultPath: path,
      filters: [{ name: filterName, extensions: EXTENSIONS }],
    }),
};
