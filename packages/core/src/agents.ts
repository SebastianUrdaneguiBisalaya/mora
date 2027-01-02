import { z } from "zod";

import { nameSchema, utcDateSchema } from "./primitives";

/** What the user lets their agents do. */
export const agentPermissionsSchema = z.object({
  /** Without it nobody can connect, whatever the others say. */
  connect: z.boolean(),
  readFiles: z.boolean(),
  edit: z.boolean(),
  export: z.boolean(),
  delete: z.boolean(),
});
export type AgentPermissions = z.infer<typeof agentPermissionsSchema>;

/** Until the user changes them. Deleting has to be asked for. */
export const defaultAgentPermissions: AgentPermissions = {
  connect: true,
  readFiles: true,
  edit: true,
  export: true,
  delete: false,
};

/** Something an agent did, to tell the user. */
export const agentActivitySchema = z.object({
  kind: z.enum([
    "project-created",
    "file-read",
    "table-added",
    "piece-created",
    "piece-edited",
    "piece-deleted",
    "piece-exported",
  ]),
  /** What it did it to: a project, a file, a table or a piece. */
  name: nameSchema,
  /** Name the project had then. `null` if it is about the project itself. */
  project: nameSchema.nullable(),
});
export type AgentActivity = z.infer<typeof agentActivitySchema>;

/** An activity with the moment it happened. */
export const agentActivityRecordSchema = agentActivitySchema.extend({
  id: z.number().int(),
  createdAt: utcDateSchema,
});
export type AgentActivityRecord = z.infer<typeof agentActivityRecordSchema>;
