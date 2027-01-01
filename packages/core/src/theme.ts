import { z } from "zod";

import { colorSchema, idSchema, nameSchema, utcDateSchema } from "./primitives";

/** Values that give a chart its look. */
export const themeTokensSchema = z.object({
  /** Series colors, in order of use. */
  seriesColors: z.array(colorSchema).min(1),
  background: colorSchema,
  textColor: colorSchema,
  gridColor: colorSchema,
  titleFont: z.string().min(1),
  textFont: z.string().min(1),
  grid: z.enum(["none", "horizontal", "vertical", "both"]),
  lineWidth: z.number().positive().max(20),
  directLabels: z.boolean(),
});
export type ThemeTokens = z.infer<typeof themeTokensSchema>;

/**
 * Points to a theme: one of Mora's, one of the library's, or one of the user's.
 * Only the user's are stored; the others ship with the app and have a fixed key.
 */
export const themeReferenceSchema = z.discriminatedUnion("origin", [
  z.object({ origin: z.literal("mora"), key: z.string().min(1) }),
  z.object({ origin: z.literal("library"), key: z.string().min(1) }),
  z.object({ origin: z.literal("custom"), id: idSchema }),
]);
export type ThemeReference = z.infer<typeof themeReferenceSchema>;

/** Theme of a new project. */
export const defaultTheme: ThemeReference = {
  origin: "mora",
  key: "editorial",
};

/** Changes to the values of a theme that the user has not saved in one yet. */
export const themeDraftSchema = z.object({
  /** The theme of the project when it was changed. */
  reference: themeReferenceSchema,
  tokens: themeTokensSchema,
});
export type ThemeDraft = z.infer<typeof themeDraftSchema>;

/** Theme saved by the user, available in every project. */
export const themeSchema = z.object({
  id: idSchema,
  name: nameSchema,
  /**
   * Key of the library's theme it started from, or `null`. It keeps the details
   * of that one that no token describes, like where its axes go.
   */
  library: z.string().min(1).nullable(),
  tokens: themeTokensSchema,
  createdAt: utcDateSchema,
  updatedAt: utcDateSchema,
});
export type Theme = z.infer<typeof themeSchema>;
