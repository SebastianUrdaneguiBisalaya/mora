import type { TFunction } from "i18next";

import { NotFoundError } from "@mora/database";
import { IpcError } from "@mora/ipc";
import { MapFileError } from "@mora/maps";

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

/** Why a map was not added. */
const MAP_ERRORS = {
  "not-a-map": "notAMap",
  "no-areas": "noAreas",
  projected: "projected",
  "too-many-places": "tooManyPlaces",
  "no-names": "noNames",
} as const;

/** Why a typeface was not added, by the code of the crate `typefaces`. */
const TYPEFACE_ERRORS = {
  unsupported: "unsupported",
  damaged: "damaged",
  variable: "variable",
  "too-large": "tooLarge",
  io: "notRead",
} as const;

const isTypefaceError = (code: string): code is keyof typeof TYPEFACE_ERRORS =>
  code in TYPEFACE_ERRORS;

const isImportError = (code: string): code is keyof typeof IMPORT_ERRORS =>
  code in IMPORT_ERRORS;

/** Explains an error to the user. Technical details never reach the interface. */
export const describeError = (error: unknown, t: TFunction): string => {
  if (error instanceof NotFoundError) return t("errors.notFound");
  if (error instanceof MapFileError)
    return t(`errors.map.${MAP_ERRORS[error.problem]}`);
  if (error instanceof IpcError) {
    if (error.code === "too-large" && error.command.startsWith("map_"))
      return t("errors.map.tooLarge");
    if (error.code === "io" && error.command === "map_read")
      return t("errors.import.notRead");
    if (error.command === "typeface_read" && isTypefaceError(error.code))
      return t(`errors.typeface.${TYPEFACE_ERRORS[error.code]}`);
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
