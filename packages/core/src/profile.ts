import { z } from "zod";

import { idSchema, nameSchema, utcDateSchema } from "./primitives";

export const languageSchema = z.enum(["en", "es"]);
export type Language = z.infer<typeof languageSchema>;

export const appearanceSchema = z.enum(["system", "light", "dark"]);
export type Appearance = z.infer<typeof appearanceSchema>;

/** Thousands and decimal separators: `1,234.56`, `1.234,56` or `1 234,56`. */
export const numberFormatSchema = z.enum([
  "comma-dot",
  "dot-comma",
  "space-comma",
]);
export type NumberFormat = z.infer<typeof numberFormatSchema>;

export const timeFormatSchema = z.enum(["12h", "24h"]);
export type TimeFormat = z.infer<typeof timeFormatSchema>;

const isTimeZone = (value: string) => {
  try {
    Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
};

/** Time zone name, like `America/Lima`. Fixed offsets are rejected: they ignore daylight saving. */
export const timeZoneSchema = z
  .string()
  .refine(
    (value) => !/^[+-]/.test(value) && isTimeZone(value),
    "Unknown time zone",
  );

/** The person using the app and how they want to see it. There is only one. */
export const profileSchema = z.object({
  firstName: nameSchema,
  lastName: nameSchema,
  photoId: idSchema.nullable(),
  language: languageSchema,
  appearance: appearanceSchema,
  numberFormat: numberFormatSchema,
  timeZone: timeZoneSchema,
  timeFormat: timeFormatSchema,
  createdAt: utcDateSchema,
  updatedAt: utcDateSchema,
});
export type Profile = z.infer<typeof profileSchema>;
