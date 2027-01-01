import { type Brand, type Id, stored, utcNow } from "@mora/core";

import type { Driver, Statement } from "./driver";
import { insertImage, type NewImage } from "./images";
import {
  createRepository,
  dataOf,
  NotFoundError,
  type Repository,
} from "./repository";

/** Result of replacing or removing a brand's logo. */
export interface BrandLogoChange {
  brand: Brand;
  previousLogoId: Id | null;
}

/** Brands, keeping at most one marked for new projects and handling logo swaps atomically. */
export interface BrandRepository extends Repository<Brand> {
  /** Number of active projects using each brand id. */
  countProjects: () => Promise<Record<Id, number>>;
  /** Stores a new logo, points the brand to it and soft-deletes the previous one in one transaction. */
  setLogo: (id: Id, newLogo: NewImage) => Promise<BrandLogoChange>;
  /** Clears the brand's logo and soft-deletes its stored image in one transaction. */
  removeLogo: (id: Id) => Promise<BrandLogoChange>;
  /** Restores a logo that was replaced and updates the brand back to it in one transaction. */
  restoreLogo: (
    id: Id,
    logoId: Id | null,
    replacedLogoId?: Id | null,
  ) => Promise<Brand>;
  /** Soft-deletes the brand and clears `brandId` on its projects in one transaction. Returns their ids for undo. */
  deleteWithProjects: (id: Id) => Promise<Id[]>;
  /** Restores a deleted brand and re-attaches it to the given projects that currently have no brand. */
  restoreWithProjects: (id: Id, projectIds: readonly Id[]) => Promise<Brand>;
}

const unsetOtherDefaults = (exceptId: Id, now: string): Statement => ({
  sql: `UPDATE brands SET updated_at = ?, data = json_set(data, '$.data.useInNewProjects', json('false'), '$.data.updatedAt', ?)
    WHERE id != ? AND deleted_at IS NULL AND json_extract(data, '$.data.useInNewProjects') = 1`,
  params: [now, now, exceptId],
});

/** Builds the repository of brands. */
export const createBrandRepository = (driver: Driver): BrandRepository => {
  const { insert, ...records } = createRepository({
    driver,
    table: "brands",
    format: stored.brand,
  });

  const readRaw = async (id: Id) => {
    const [rows] = await driver.run([
      {
        sql: "SELECT data FROM brands WHERE id = ? AND deleted_at IS NULL",
        params: [id],
      },
    ]);
    return dataOf(rows)[0];
  };

  const update: BrandRepository["update"] = async (id, changes) => {
    const previous = await readRaw(id);
    if (previous === undefined) throw new NotFoundError("brands", id);
    const now = utcNow();
    const value = stored.brand.validate({
      ...stored.brand.parse(previous),
      ...changes,
      updatedAt: now,
    });
    const statements: Statement[] = [
      {
        sql: "UPDATE brands SET data = ?, updated_at = ? WHERE id = ? AND data = ? AND deleted_at IS NULL RETURNING data",
        params: [stored.brand.serialize(value), now, id, previous],
      },
    ];
    if (value.useInNewProjects) statements.push(unsetOtherDefaults(id, now));
    const [rows] = await driver.run(statements);
    // Retry if another write raced with this one so both changes are kept.
    return dataOf(rows)[0] === undefined ? update(id, changes) : value;
  };

  const swapLogo = async (
    id: Id,
    newLogo: NewImage | null,
  ): Promise<BrandLogoChange> => {
    const previous = await readRaw(id);
    if (previous === undefined) throw new NotFoundError("brands", id);
    const current = stored.brand.parse(previous);
    const now = utcNow();
    const inserted = newLogo ? insertImage(newLogo) : null;
    const value = stored.brand.validate({
      ...current,
      logoId: inserted ? inserted.image.id : null,
      updatedAt: now,
    });
    const statements: Statement[] = [
      {
        sql: "UPDATE brands SET data = ?, updated_at = ? WHERE id = ? AND data = ? AND deleted_at IS NULL RETURNING data",
        params: [stored.brand.serialize(value), now, id, previous],
      },
    ];
    if (inserted) statements.push(inserted.statement);
    if (current.logoId)
      statements.push({
        sql: "UPDATE images SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL",
        params: [now, current.logoId],
      });
    const [rows] = await driver.run(statements);
    if (dataOf(rows)[0] === undefined) return swapLogo(id, newLogo);
    return { brand: value, previousLogoId: current.logoId };
  };

  return {
    ...records,

    create: async (draft) => {
      const { id, now, value, statement } = insert(draft);
      const statements: Statement[] = [statement];
      if (value.useInNewProjects) statements.push(unsetOtherDefaults(id, now));
      await driver.run(statements);
      return value;
    },

    update,

    countProjects: async () => {
      const [rows] = await driver.run([
        {
          sql: "SELECT brand_id, count(*) AS total FROM projects WHERE deleted_at IS NULL AND brand_id IS NOT NULL GROUP BY brand_id",
        },
      ]);
      const counts: Record<Id, number> = {};
      for (const row of rows ?? []) {
        if (typeof row.brand_id === "string")
          counts[row.brand_id] = Number(row.total ?? 0);
      }
      return counts;
    },

    setLogo: (id, newLogo) => swapLogo(id, newLogo),

    removeLogo: (id) => swapLogo(id, null),

    restoreLogo: async (id, logoId, replacedLogoId = null) => {
      const previous = await readRaw(id);
      if (previous === undefined) throw new NotFoundError("brands", id);
      const current = stored.brand.parse(previous);
      const now = utcNow();
      const value = stored.brand.validate({
        ...current,
        logoId,
        updatedAt: now,
      });
      const statements: Statement[] = [
        {
          sql: "UPDATE brands SET data = ?, updated_at = ? WHERE id = ? AND data = ? AND deleted_at IS NULL RETURNING data",
          params: [stored.brand.serialize(value), now, id, previous],
        },
      ];
      if (logoId)
        statements.push({
          sql: "UPDATE images SET deleted_at = NULL WHERE id = ? AND data IS NOT NULL",
          params: [logoId],
        });
      if (replacedLogoId && replacedLogoId !== logoId)
        statements.push({
          sql: "UPDATE images SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL",
          params: [now, replacedLogoId],
        });
      const [rows] = await driver.run(statements);
      if (dataOf(rows)[0] === undefined) throw new NotFoundError("brands", id);
      return value;
    },

    deleteWithProjects: async (id) => {
      const now = utcNow();
      const [deleted, linked] = await driver.run([
        {
          sql: "UPDATE brands SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL RETURNING data",
          params: [now, id],
        },
        {
          sql: "SELECT id FROM projects WHERE brand_id = ? AND deleted_at IS NULL",
          params: [id],
        },
        {
          sql: "UPDATE projects SET brand_id = NULL, data = json_set(data, '$.data.brandId', null) WHERE brand_id = ? AND deleted_at IS NULL",
          params: [id],
        },
      ]);
      if (dataOf(deleted)[0] === undefined)
        throw new NotFoundError("brands", id);
      return (linked ?? []).flatMap((row) =>
        typeof row.id === "string" ? [row.id] : [],
      );
    },

    restoreWithProjects: async (id, projectIds) => {
      const now = utcNow();
      const statements: Statement[] = [
        {
          sql: "UPDATE brands SET deleted_at = NULL WHERE id = ? AND data IS NOT NULL RETURNING data",
          params: [id],
        },
        {
          sql: `UPDATE brands SET updated_at = ?, data = json_set(data, '$.data.useInNewProjects', json('false'), '$.data.updatedAt', ?)
            WHERE id != ? AND deleted_at IS NULL AND json_extract(data, '$.data.useInNewProjects') = 1
            AND EXISTS (SELECT 1 FROM brands WHERE id = ? AND deleted_at IS NULL AND json_extract(data, '$.data.useInNewProjects') = 1)`,
          params: [now, now, id, id],
        },
      ];
      if (projectIds.length > 0) {
        const placeholders = projectIds.map(() => "?").join(", ");
        statements.push({
          sql: `UPDATE projects SET brand_id = ?, data = json_set(data, '$.data.brandId', ?)
            WHERE id IN (${placeholders}) AND brand_id IS NULL AND deleted_at IS NULL`,
          params: [id, id, ...projectIds],
        });
      }
      const [restored] = await driver.run(statements);
      const data = dataOf(restored)[0];
      if (data === undefined) throw new NotFoundError("brands", id);
      return stored.brand.parse(data);
    },
  };
};
