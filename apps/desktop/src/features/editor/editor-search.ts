import { z } from "zod";

import { idSchema } from "@mora/core";

/** What is open in the editor. It lives in the address, so a reload keeps it. */
export const editorSearchSchema = z.object({
  /** Without it, the panel with the list is open. */
  data: z.enum(["table", "hidden"]).optional().catch(undefined),
  /** Table in sight. Without it, the first one. */
  dataset: idSchema.optional().catch(undefined),
  /** Changes of its file in sight, in place of its rows. */
  changes: z.enum(["added", "removed"]).optional().catch(undefined),
});
export type EditorSearch = z.infer<typeof editorSearchSchema>;
