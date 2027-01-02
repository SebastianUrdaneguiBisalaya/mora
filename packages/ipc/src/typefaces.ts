import { open } from "@tauri-apps/plugin-dialog";
import { z } from "zod";

import { typefaceSchema } from "@mora/core";

import { call } from "./call";

const fontSchema = typefaceSchema
  .pick({ family: true, weight: true, italic: true })
  .extend({ content: z.base64().min(1) });

/** Typefaces of the user, which Rust reads and turns into plain fonts. */
export const typefaceFiles = {
  /** Asks the user for files. Returns their paths, or none if they cancel. */
  choose: async (filterName: string): Promise<string[]> =>
    (await open({
      multiple: true,
      filters: [
        { name: filterName, extensions: ["otf", "ttf", "woff", "woff2"] },
      ],
    })) ?? [],
  /** The fonts of a file. A variable one has several weights. */
  read: (path: string) =>
    call("typeface_read", { path }, z.array(fontSchema).min(1)),
};
