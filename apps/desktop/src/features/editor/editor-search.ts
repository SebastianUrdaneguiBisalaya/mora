import { z } from "zod";

import { idSchema, type ThemeReference } from "@mora/core";
import { type ChartGroup, chartGroups } from "@mora/visualization";

/** Parts of the properties panel. */
export const editorTabs = ["chart", "text", "notes", "style"] as const;

/** Tabs of the panel of themes, by where they come from. */
export const themeOrigins = [
  "mora",
  "library",
  "custom",
] as const satisfies readonly ThemeReference["origin"][];

const isGroup = (value: unknown): value is ChartGroup =>
  typeof value === "string" && Object.hasOwn(chartGroups, value);

/** What is open in the editor. It lives in the address, so a reload keeps it. */
export const editorSearchSchema = z.object({
  /** The dialog with the list of tables, or the sheet with their rows. */
  data: z.enum(["files", "table"]).optional().catch(undefined),
  /** Table in sight. Without it, the first one. */
  dataset: idSchema.optional().catch(undefined),
  /** Changes of its file in sight, in place of its rows. */
  changes: z.enum(["added", "removed"]).optional().catch(undefined),
  /** Tab of the panel of themes. Without it, the panel is closed. */
  themes: z.enum(themeOrigins).optional().catch(undefined),
  /** The dialog that exports the pieces is open. */
  export: z.literal(true).optional().catch(undefined),
  /** The gallery is open, for a new chart or for the selected one. */
  gallery: z.enum(["insert", "change"]).optional().catch(undefined),
  /** Group of the gallery in sight. Without it, every chart. */
  group: z.custom<ChartGroup>(isGroup).optional().catch(undefined),
  /** Name searched in the gallery. */
  find: z.string().optional().catch(undefined),
  /** Without it, the first one. */
  tab: z.enum(editorTabs).optional().catch(undefined),
});
export type EditorSearch = z.infer<typeof editorSearchSchema>;
