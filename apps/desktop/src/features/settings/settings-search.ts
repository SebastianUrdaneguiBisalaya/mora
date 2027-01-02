import { z } from "zod";

/** Sections of the settings, in the order they are shown. */
export const sectionSchema = z.enum([
  "profile",
  "region",
  "appearance",
  "typefaces",
  "maps",
  "agents",
  "data",
  "versions",
]);

/** The open section lives in the address, so the dialog opens over any screen. */
export const settingsSearchSchema = z.object({
  settings: sectionSchema.optional().catch(undefined),
});
