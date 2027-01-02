import { z } from "zod";

import { idSchema, utcDateSchema } from "./primitives";

/** One font of a typeface of the user: a single weight, straight or slanted. */
export const typefaceSchema = z.object({
  id: idSchema,
  /** What the fonts of the same typeface share, and what themes and brands store. */
  family: z
    .string()
    .max(120)
    // It is written inside CSS and SVG.
    .regex(/^[\p{L}\p{N}\p{M}\-_.+ ]+$/u),
  weight: z.number().int().min(1).max(1000),
  italic: z.boolean(),
  createdAt: utcDateSchema,
  updatedAt: utcDateSchema,
});
export type Typeface = z.infer<typeof typefaceSchema>;
