import { Channel, invoke } from "@tauri-apps/api/core";
import { z } from "zod";

import type { WriteExport } from "@mora/chart-export";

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
