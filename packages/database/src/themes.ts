import { type Id, stored, type Theme } from "@mora/core";

import type { Driver } from "./driver";
import { createRepository, type Repository } from "./repository";

/** Themes of the user. */
export interface ThemeRepository extends Repository<Theme> {
  /** Number of active projects using each theme id. */
  countProjects: () => Promise<Record<Id, number>>;
}

/** Builds the repository of themes. */
export const createThemeRepository = (driver: Driver): ThemeRepository => ({
  ...createRepository({ driver, table: "themes", format: stored.theme }),

  countProjects: async () => {
    const [rows = []] = await driver.run([
      {
        sql: `SELECT json_extract(data, '$.data.theme.id') AS theme_id, count(*) AS total
          FROM projects WHERE deleted_at IS NULL
          AND json_extract(data, '$.data.theme.origin') = 'custom' GROUP BY theme_id`,
      },
    ]);
    return Object.fromEntries(
      rows.map(({ theme_id: id, total }) => [String(id), Number(total)]),
    );
  },
});
