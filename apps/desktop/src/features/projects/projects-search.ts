import { z } from "zod";

import { idSchema } from "@mora/core";

/** Filters of the list. They live in the address, so going back keeps them. */
export const projectsSearchSchema = z.object({
  search: z.string().optional().catch(undefined),
  brand: idSchema.optional().catch(undefined),
});
export type ProjectsSearch = z.infer<typeof projectsSearchSchema>;
