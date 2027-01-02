import { getVersion } from "@tauri-apps/api/app";
import { Channel } from "@tauri-apps/api/core";
import { z } from "zod";

import { call } from "./call";

const bytesSchema = z.number().int().nonnegative();

const newVersionSchema = z.object({
  version: z.string().min(1).max(50),
  /** Markdown with what changed. */
  notes: z.string().max(20_000).nullable(),
  /** `null` if the server does not say it. */
  size: bytesSchema.nullable(),
});

/** A version newer than the installed one. */
export type NewVersion = z.infer<typeof newVersionSchema>;

const progressSchema = z.object({
  received: bytesSchema,
  total: bytesSchema.nullable(),
});

/** What was downloaded so far, in bytes. */
export type DownloadProgress = z.infer<typeof progressSchema>;

/** New versions of the app, which Rust downloads and verifies. */
export const updates = {
  installedVersion: () => getVersion(),
  /** Returns `null` if the installed one is the last. */
  check: () => call("update_check", {}, newVersionSchema.nullable()),
  /** Downloads the version that `check` found. Fails if its signature is wrong. */
  download: async (onProgress: (progress: DownloadProgress) => void) => {
    const channel = new Channel<unknown>((message) =>
      onProgress(progressSchema.parse(message)),
    );
    await call("update_download", { onProgress: channel }, z.null());
  },
  /** Installs what was downloaded and restarts. In development it does nothing. */
  install: async () => {
    await call("update_install", {}, z.null());
  },
};
