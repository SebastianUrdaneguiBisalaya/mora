import {
  type Id,
  type MapShapes,
  mapShapesSchema,
  type MoraMap,
  stored,
} from "@mora/core";

import type { Driver } from "./driver";
import { createRepository, type Draft, type Repository } from "./repository";

/** Maps the user downloaded or imported. They never change. */
export interface MapRepository extends Pick<
  Repository<MoraMap>,
  "list" | "get" | "delete" | "restore"
> {
  /** What is drawn, which is large. `null` if it does not exist. */
  getShapes: (id: Id) => Promise<MapShapes | null>;
  create: (draft: Draft<MoraMap>, shapes: MapShapes) => Promise<MoraMap>;
  /** How many pieces have a chart with the map, alone or in a composition. */
  countPieces: (id: Id) => Promise<number>;
}

/** Builds the repository of maps. Their shapes live in their own column. */
export const createMapRepository = (driver: Driver): MapRepository => {
  const { list, get, restore, insert, ...records } = createRepository({
    driver,
    table: "maps",
    format: stored.map,
  });
  return {
    list,
    get,
    restore,
    delete: records.delete,

    getShapes: async (id) => {
      const [rows] = await driver.run([
        {
          sql: "SELECT shapes FROM maps WHERE id = ? AND deleted_at IS NULL",
          params: [id],
        },
      ]);
      const shapes = rows?.[0]?.shapes;
      return typeof shapes === "string"
        ? mapShapesSchema.parse(JSON.parse(shapes))
        : null;
    },

    create: async (draft, shapes) => {
      const content = JSON.stringify(mapShapesSchema.parse(shapes));
      const { id, value, statement } = insert(draft);
      await driver.run([
        statement,
        {
          sql: "UPDATE maps SET shapes = ? WHERE id = ?",
          params: [content, id],
        },
      ]);
      return value;
    },

    countPieces: async (id) => {
      const [rows] = await driver.run([
        {
          sql: `SELECT count(*) AS total FROM pieces
            WHERE deleted_at IS NULL
            AND project_id IN (SELECT id FROM projects WHERE deleted_at IS NULL)
            AND ? IN (
              SELECT json_extract(data, '$.data.content.chart.options.region')
              UNION ALL SELECT json_extract(value, '$.chart.options.region')
                FROM json_each(data, '$.data.content.elements'))`,
          params: [id],
        },
      ]);
      return Number(rows?.[0]?.total ?? 0);
    },
  };
};
