import { type Profile, stored, utcNow } from "@mora/core";

import type { Driver } from "./driver";
import { dataOf, type Draft } from "./repository";

/** The profile is a single record, so it has no id or list. */
export interface ProfileRepository {
  /** Returns `null` until the user finishes the onboarding. */
  get: () => Promise<Profile | null>;
  /** Creates the profile, or replaces it. */
  save: (draft: Draft<Profile>) => Promise<Profile>;
  delete: () => Promise<void>;
}

/** Builds the repository of the profile. */
export const createProfileRepository = (driver: Driver): ProfileRepository => {
  const get = async () => {
    const [rows] = await driver.run([{ sql: "SELECT data FROM profile" }]);
    const [data] = dataOf(rows);
    return data === undefined ? null : stored.profile.parse(data);
  };
  return {
    get,

    save: async (draft) => {
      const now = utcNow();
      const previous = await get();
      const profile = stored.profile.validate({
        ...draft,
        createdAt: previous?.createdAt ?? now,
        updatedAt: now,
      });
      await driver.run([
        {
          sql: "INSERT INTO profile (id, data) VALUES (1, ?) ON CONFLICT (id) DO UPDATE SET data = excluded.data",
          params: [stored.profile.serialize(profile)],
        },
      ]);
      return profile;
    },

    delete: async () => {
      await driver.run([{ sql: "DELETE FROM profile" }]);
    },
  };
};
