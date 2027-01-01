import { type Profile, stored, utcNow } from "@mora/core";

import type { Driver, Statement } from "./driver";
import { insertImage, type NewImage } from "./images";
import { dataOf, type Draft } from "./repository";

/** The profile is a single record, so it has no id or list. */
export interface ProfileRepository {
  /** Returns `null` until the user finishes the onboarding. */
  get: () => Promise<Profile | null>;
  /**
   * Creates the profile, or replaces it. A new photo is stored with it, and the
   * photo it no longer uses is deleted: all or none.
   */
  save: (draft: Draft<Profile>, newPhoto?: NewImage) => Promise<Profile>;
  /** Changes only some fields. Fails if there is no profile yet. */
  update: (
    changes: Partial<Draft<Profile>>,
    newPhoto?: NewImage,
  ) => Promise<Profile>;
  delete: () => Promise<void>;
}

/** Builds the repository of the profile. */
export const createProfileRepository = (driver: Driver): ProfileRepository => {
  const get = async () => {
    const [rows] = await driver.run([{ sql: "SELECT data FROM profile" }]);
    const [data] = dataOf(rows);
    return data === undefined ? null : stored.profile.parse(data);
  };
  const save: ProfileRepository["save"] = async (draft, newPhoto) => {
    const now = utcNow();
    const previous = await get();
    const photo = newPhoto && insertImage(newPhoto);
    const profile = stored.profile.validate({
      ...draft,
      photoId: photo ? photo.image.id : draft.photoId,
      createdAt: previous?.createdAt ?? now,
      updatedAt: now,
    });
    const statements: Statement[] = [
      {
        sql: "INSERT INTO profile (id, data) VALUES (1, ?) ON CONFLICT (id) DO UPDATE SET data = excluded.data",
        params: [stored.profile.serialize(profile)],
      },
    ];
    if (photo) statements.push(photo.statement);
    if (previous?.photoId && previous.photoId !== profile.photoId)
      statements.push({
        sql: "UPDATE images SET deleted_at = ? WHERE id = ?",
        params: [now, previous.photoId],
      });
    await driver.run(statements);
    return profile;
  };

  return {
    get,
    save,

    update: async (changes, newPhoto) => {
      const current = await get();
      if (!current) throw new Error("There is no profile to change");
      return save({ ...current, ...changes }, newPhoto);
    },

    delete: async () => {
      await driver.run([{ sql: "DELETE FROM profile" }]);
    },
  };
};
