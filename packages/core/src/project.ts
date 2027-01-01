import { z } from "zod";

import { idSchema, nameSchema, utcDateSchema } from "./primitives";
import { stepsSchema } from "./step";
import { themeReferenceSchema } from "./theme";

/**
 * Groups pieces that share data, a brand and a theme. Pieces point to their
 * project and not the other way around, so editing one saves only that piece.
 */
export const projectSchema = z.object({
  id: idSchema,
  name: nameSchema,
  brandId: idSchema.nullable(),
  theme: themeReferenceSchema,
  /** Datasets listed in its data panel, used by a piece or not. */
  datasetIds: z.array(idSchema),
  /** What is done to each dataset before drawing it, by its id. */
  steps: z.record(idSchema, stepsSchema),
  createdAt: utcDateSchema,
  updatedAt: utcDateSchema,
});
export type Project = z.infer<typeof projectSchema>;
