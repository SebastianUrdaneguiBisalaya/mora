import type { TFunction } from "i18next";

import { NotFoundError } from "@mora/database";
import { IpcError } from "@mora/ipc";

/** Explains an error to the user. Technical details never reach the interface. */
export const describeError = (error: unknown, t: TFunction): string => {
  if (error instanceof NotFoundError) return t("errors.notFound");
  if (error instanceof IpcError) {
    if (error.code === "newer-version") return t("errors.newerVersion");
    if (error.code === "io") return t("errors.files");
  }
  return t("errors.unknown");
};
