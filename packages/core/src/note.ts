import { z } from "zod";

import { cellSchema, idSchema } from "./primitives";

/**
 * Text that points to a place in a chart.
 *
 * The anchor stores the values that identify the data point, by column name,
 * and not its pixels: that is how the note follows the point when data changes.
 */
export const noteSchema = z.object({
  id: idSchema,
  text: z.string().min(1),
  anchor: z
    .record(z.string(), cellSchema)
    .refine(
      (anchor) => Object.keys(anchor).length > 0,
      "A note needs an anchor",
    ),
  /** Distance in pixels from the data point to the text. */
  offset: z.object({ x: z.number(), y: z.number() }),
  connector: z.enum(["curved", "straight", "none"]),
});
export type Note = z.infer<typeof noteSchema>;
