import { defaultUpdateSettings, stored, type UpdateSettings } from "@mora/core";

import type { Driver } from "./driver";
import { dataOf } from "./repository";

/** How the app looks for new versions. It is a single record. */
export interface UpdateRepository {
  /** The ones by default until something changes. */
  getSettings: () => Promise<UpdateSettings>;
  updateSettings: (changes: Partial<UpdateSettings>) => Promise<UpdateSettings>;
}

/** Builds the repository of the new versions. */
export const createUpdateRepository = (driver: Driver): UpdateRepository => {
  const getSettings = async () => {
    const [rows] = await driver.run([
      { sql: "SELECT data FROM update_settings" },
    ]);
    const [data] = dataOf(rows);
    return data === undefined
      ? defaultUpdateSettings
      : stored.updateSettings.parse(data);
  };

  return {
    getSettings,
    updateSettings: async (changes) => {
      const settings = { ...(await getSettings()), ...changes };
      await driver.run([
        {
          sql: "INSERT INTO update_settings (id, data) VALUES (1, ?) ON CONFLICT (id) DO UPDATE SET data = excluded.data",
          params: [stored.updateSettings.serialize(settings)],
        },
      ]);
      return settings;
    },
  };
};
