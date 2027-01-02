import {
  type AgentActivity,
  type AgentActivityRecord,
  agentActivityRecordSchema,
  agentActivitySchema,
  type AgentSettings,
  defaultAgentSettings,
  type Page,
  type PageRequest,
  stored,
  utcNow,
} from "@mora/core";

import type { Driver } from "./driver";
import { dataOf, readPage } from "./repository";

/** Only today is shown, but the day of the user can start a day before in UTC. */
const KEPT_DAYS = 2;
const DAY = 86_400_000;

/** What agents may do, and what they did. */
export interface AgentRepository {
  /** The ones by default until the user changes one. */
  getSettings: () => Promise<AgentSettings>;
  updateSettings: (changes: Partial<AgentSettings>) => Promise<AgentSettings>;
  /** Notes something an agent did, and forgets what is too old to be shown. */
  record: (activity: AgentActivity) => Promise<void>;
  /** What they did today in a time zone, the last first. */
  listToday: (
    timeZone: string,
    request?: PageRequest,
  ) => Promise<Page<AgentActivityRecord>>;
}

/** Builds the repository of the agents. */
export const createAgentRepository = (driver: Driver): AgentRepository => {
  const getSettings = async () => {
    const [rows] = await driver.run([
      { sql: "SELECT data FROM agent_permissions" },
    ]);
    const [data] = dataOf(rows);
    return data === undefined
      ? defaultAgentSettings
      : stored.agentSettings.parse(data);
  };

  return {
    getSettings,

    updateSettings: async (changes) => {
      const settings = { ...(await getSettings()), ...changes };
      await driver.run([
        {
          sql: "INSERT INTO agent_permissions (id, data) VALUES (1, ?) ON CONFLICT (id) DO UPDATE SET data = excluded.data",
          params: [stored.agentSettings.serialize(settings)],
        },
      ]);
      return settings;
    },

    record: async (activity) => {
      const { kind, name, project } = agentActivitySchema.parse(activity);
      const oldest = new Date(Date.now() - KEPT_DAYS * DAY).toISOString();
      await driver.run([
        {
          sql: "INSERT INTO agent_activity (kind, name, project, created_at) VALUES (?, ?, ?, ?)",
          params: [kind, name, project, utcNow()],
        },
        {
          sql: "DELETE FROM agent_activity WHERE created_at < ?",
          params: [oldest],
        },
      ]);
    },

    listToday: async (timeZone, request) => {
      const { items, ...page } = await readPage(
        driver,
        {
          select: "id, kind, name, project, created_at",
          from: `agent_activity
            WHERE substr(local_time(created_at, ?), 1, 10) = substr(local_time(?, ?), 1, 10)`,
          params: [timeZone, utcNow(), timeZone],
          orderBy: "id DESC",
        },
        request,
      );
      return {
        ...page,
        items: items.map(({ created_at: createdAt, ...row }) =>
          agentActivityRecordSchema.parse({ ...row, createdAt }),
        ),
      };
    },
  };
};
