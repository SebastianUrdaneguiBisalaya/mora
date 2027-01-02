import { z } from "zod";

/** The list lives in the address, so it opens over any screen. */
export const shortcutsSearchSchema = z.object({
  shortcuts: z.literal(true).optional().catch(undefined),
});
