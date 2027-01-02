import { z } from "zod";

import { nameSchema, utcDateSchema } from "./primitives";

/** Where agents connect. The system keeps the lower ones for its own services. */
export const agentPortSchema = z.number().int().min(1024).max(65_535);

/** The port to start with, which the user can change. */
export const DEFAULT_AGENT_PORT = 4317;

const permissionSchema = z.object({
  /** Without it nobody can connect, whatever the others say. */
  connect: z.boolean(),
  readFiles: z.boolean(),
  edit: z.boolean(),
  export: z.boolean(),
  delete: z.boolean(),
});
/** Something the user can let their agents do. */
export type AgentPermission = keyof z.infer<typeof permissionSchema>;

/** What the user lets their agents do, and where they connect. */
export const agentSettingsSchema = permissionSchema.extend({
  port: agentPortSchema,
});
export type AgentSettings = z.infer<typeof agentSettingsSchema>;

/** Until the user changes them. No port is opened before they ask for it. */
export const defaultAgentSettings: AgentSettings = {
  connect: false,
  port: DEFAULT_AGENT_PORT,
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
