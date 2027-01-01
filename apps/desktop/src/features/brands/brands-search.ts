import { z } from "zod";

import { idSchema } from "@mora/core";

/** Which brand is open, kept in the address bar. */
export const brandsSearchSchema = z.object({
  brand: idSchema.optional(),
});
export type BrandsSearch = z.infer<typeof brandsSearchSchema>;
