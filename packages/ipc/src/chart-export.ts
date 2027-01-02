import { Channel, invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { z } from "zod";

import type { WriteExport } from "@mora/chart-export";

import { call } from "./call";

/** Resolve only after publication so progress cannot count a temporary file. */
export const writeExport: WriteExport = async (request, signal) => {
  const id = crypto.randomUUID();
  const cancel = () => {
    void invoke("chart_export_cancel", { id }).catch(() => undefined);
  };
  const onProgress = new Channel<unknown>((message) => {
    if (z.literal("ready").safeParse(message).success && signal?.aborted)
      cancel();
  });
  signal?.addEventListener("abort", cancel, { once: true });
  try {
    if (signal?.aborted) return "cancelled";
    z.null().parse(
      await invoke<unknown>("chart_export_write", { id, request, onProgress }),
    );
    return "written";
  } catch (error) {
    const code = z
      .enum(["exists", "cancelled", "render", "missingGlyph", "io", "tooLarge"])
      .safeParse(error);
    return code.success ? code.data : "io";
  } finally {
    signal?.removeEventListener("abort", cancel);
  }
};

/** Asks the user for a folder, starting at the last one. `null` if they cancel. */
export const chooseExportFolder = (last: string | null) =>
  open({ directory: true, defaultPath: last ?? undefined });

/** Shows a folder in the file manager. Only those that received an export. */
export const showExportFolder = async (folder: string) => {
  await call("chart_export_show_folder", { folder }, z.null());
};
