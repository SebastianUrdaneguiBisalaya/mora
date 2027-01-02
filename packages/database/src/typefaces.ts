import { z } from "zod";

import { type Id, stored, type Typeface } from "@mora/core";

import type { Driver, Statement } from "./driver";
import { createRepository, type Draft, type Repository } from "./repository";

const contentSchema = z.base64().min(1);

/** A font with its bytes, in Base64. */
export interface TypefaceWithContent extends Typeface {
  content: string;
}

/** Typefaces of the user. Each font is a record, and the family joins them. */
export interface TypefaceRepository extends Pick<Repository<Typeface>, "list"> {
  /** The fonts of a family, ready to be drawn. */
  readFamily: (family: string) => Promise<TypefaceWithContent[]>;
  /** Stores fonts together. The same weight of the same family is replaced. */
  add: (
    fonts: readonly (Draft<Typeface> & { content: string })[],
  ) => Promise<void>;
  /** Returns the ids of its fonts, to undo it. */
  deleteFamily: (family: string) => Promise<Id[]>;
  restore: (ids: readonly Id[]) => Promise<void>;
  /** How many brands, themes and projects use a family. */
  countUses: (family: string) => Promise<number>;
}

const FAMILY = "json_extract(data, '$.data.family')";

/** Builds the repository of typefaces. Their bytes live in their own column. */
export const createTypefaceRepository = (
  driver: Driver,
): TypefaceRepository => {
  const { list, insert } = createRepository({
    driver,
    table: "typefaces",
    format: stored.typeface,
  });
  return {
    list,

    readFamily: async (family) => {
      const [rows = []] = await driver.run([
        {
          sql: `SELECT data, content FROM typefaces
            WHERE deleted_at IS NULL AND ${FAMILY} = ? ORDER BY created_at, rowid`,
          params: [family],
        },
      ]);
      return rows.flatMap(({ data, content }) =>
        typeof data === "string" && typeof content === "string"
          ? [{ ...stored.typeface.parse(data), content }]
          : [],
      );
    },

    add: async (fonts) => {
      const statements = fonts.flatMap(({ content, ...draft }): Statement[] => {
        const { id, now, value, statement } = insert(draft);
        return [
          {
            sql: `UPDATE typefaces SET deleted_at = ? WHERE deleted_at IS NULL AND ${FAMILY} = ?
              AND json_extract(data, '$.data.weight') = ? AND json_extract(data, '$.data.italic') = ?`,
            params: [now, value.family, value.weight, value.italic ? 1 : 0],
          },
          statement,
          {
            sql: "UPDATE typefaces SET content = ? WHERE id = ?",
            params: [contentSchema.parse(content), id],
          },
        ];
      });
      await driver.run(statements);
    },

    deleteFamily: async (family) => {
      const [rows = []] = await driver.run([
        {
          sql: `UPDATE typefaces SET deleted_at = ? WHERE deleted_at IS NULL AND ${FAMILY} = ? RETURNING id`,
          params: [new Date().toISOString(), family],
        },
      ]);
      return rows.map(({ id }) => String(id));
    },

    restore: async (ids) => {
      await driver.run(
        ids.map((id) => ({
          sql: "UPDATE typefaces SET deleted_at = NULL WHERE id = ? AND data IS NOT NULL",
          params: [id],
        })),
      );
    },

    countUses: async (family) => {
      const [rows] = await driver.run([
        {
          sql: `SELECT
            (SELECT count(*) FROM brands WHERE deleted_at IS NULL AND ?1 IN (
              json_extract(data, '$.data.titleFont'), json_extract(data, '$.data.textFont')))
            + (SELECT count(*) FROM themes WHERE deleted_at IS NULL AND ?1 IN (
              json_extract(data, '$.data.tokens.titleFont'), json_extract(data, '$.data.tokens.textFont')))
            + (SELECT count(*) FROM projects WHERE deleted_at IS NULL AND (
              ?1 IN (SELECT json_extract(data, '$.data.themeDraft.tokens.titleFont')
                UNION ALL SELECT json_extract(data, '$.data.themeDraft.tokens.textFont'))
              OR EXISTS (SELECT 1 FROM pieces WHERE project_id = projects.id
                AND pieces.deleted_at IS NULL AND ?1 IN (
                  SELECT json_extract(pieces.data, '$.data.content.style.titleFont')
                  UNION ALL SELECT json_extract(pieces.data, '$.data.content.style.textFont')
                  UNION ALL SELECT json_extract(value, '$.style.titleFont')
                    FROM json_each(pieces.data, '$.data.content.elements')
                  UNION ALL SELECT json_extract(value, '$.style.textFont')
                    FROM json_each(pieces.data, '$.data.content.elements'))))) AS total`,
          params: [family],
        },
      ]);
      return Number(rows?.[0]?.total ?? 0);
    },
  };
};
