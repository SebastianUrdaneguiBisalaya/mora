import type { TFunction } from "i18next";

import { NotFoundError } from "@mora/database";
import { IpcError } from "@mora/ipc";

/** Why a file was not imported, by the code of the crate `file-import`. */
const IMPORT_ERRORS = {
  "too-large": "tooLarge",
  "too-many-rows": "tooManyRows",
  "too-many-columns": "tooManyColumns",
  empty: "empty",
  damaged: "damaged",
  protected: "protected",
  unsupported: "unsupported",
  changed: "changed",
  "sheet-not-found": "sheetNotFound",
  io: "notRead",
} as const;

const isImportError = (code: string): code is keyof typeof IMPORT_ERRORS =>
  code in IMPORT_ERRORS;

/** Explains an error to the user. Technical details never reach the interface. */
export const describeError = (error: unknown, t: TFunction): string => {
  if (error instanceof NotFoundError) return t("errors.notFound");
  if (error instanceof IpcError) {
    if (error.command === "file_import_start" && isImportError(error.code))
      return t(`errors.import.${IMPORT_ERRORS[error.code]}`);
    if (error.code === "network") return t("errors.network");
    if (error.code === "signature") return t("errors.signature");
    if (error.code === "install") return t("errors.install");
    if (error.code === "newer-version") return t("errors.newerVersion");
    if (error.code === "io") return t("errors.files");
  }
  return t("errors.unknown");
};
