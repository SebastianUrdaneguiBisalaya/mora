import { z } from "zod";

import { idSchema, utcDateSchema } from "./primitives";

/**
 * Image added by the user: a photo, a logo or a picture in a composition.
 * Other models point to it by id, so saving them does not rewrite its bytes.
 */
export const imageSchema = z.object({
  id: idSchema,
  mediaType: z.enum(["image/png", "image/jpeg", "image/svg+xml"]),
  createdAt: utcDateSchema,
});
export type Image = z.infer<typeof imageSchema>;
