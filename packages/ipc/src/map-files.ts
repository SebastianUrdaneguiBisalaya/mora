import { Channel } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { z } from "zod";

import { call } from "./call";

const progressSchema = z.object({
  received: z.number().int().nonnegative(),
  total: z.number().int().nonnegative().nullable(),
});

/** What was read so far, in bytes. */
export type MapProgress = z.infer<typeof progressSchema>;

/** Maps come as bytes, because they are too long to be written as JSON. */
const textSchema = z
  .instanceof(ArrayBuffer)
  .transform((bytes) => new TextDecoder().decode(bytes));

/** What to bring, and how to follow it. */
interface MapJob {
  /** Chosen by who asks, to cancel it. */
  id: string;
  onProgress: (progress: MapProgress) => void;
}

const channelOf = ({ onProgress }: MapJob) =>
  new Channel<unknown>((message) => {
    const progress = progressSchema.safeParse(message);
    if (progress.success) onProgress(progress.data);
  });

/** The contents of maps, which Rust downloads or reads. */
export const mapFiles = {
  /** The list of maps that can be downloaded. It needs internet. */
  catalog: () => call("map_catalog", {}, textSchema),
  /** Downloads a map of the catalog. Any other address is rejected. */
  download: (url: string, job: MapJob) =>
    call(
      "map_download",
      { id: job.id, url, onProgress: channelOf(job) },
      textSchema,
    ),
  /** Reads a file of the user. */
  read: (path: string, job: MapJob) =>
    call(
      "map_read",
      { id: job.id, path, onProgress: channelOf(job) },
      textSchema,
    ),
  /** Stops a download or a reading, which then fails with the code `cancelled`. */
  cancel: async (id: string) => {
    await call("map_cancel", { id }, z.null());
  },
  /** Asks the user for a map. `null` if they cancel. */
  choose: (filterName: string): Promise<string | null> =>
    open({
      filters: [
        { name: filterName, extensions: ["geojson", "topojson", "json"] },
      ],
    }),
};
