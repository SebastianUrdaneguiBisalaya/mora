import { type Dataset, type Id, stored } from "@mora/core";

import type { Driver, Statement } from "./driver";
import {
  createRepository,
  type Draft,
  NotFoundError,
  type Repository,
} from "./repository";

/** Imported tables. Several projects can use the same one. */
export interface DatasetRepository extends Repository<Dataset> {
  /** The ones a project uses, in the order they were added. */
  listByProject: (projectId: Id) => Promise<Dataset[]>;
  /** Creates one and adds it to a project, both or none. */
  createInProject: (projectId: Id, draft: Draft<Dataset>) => Promise<Dataset>;
}

const DATASETS_OF_PROJECTS =
  "SELECT value FROM projects, json_each(projects.data, '$.data.datasetIds')";

/** Builds the repository of datasets. Their rows are in tables of their own. */
export const createDatasetRepository = (driver: Driver): DatasetRepository => {
  const { listWhere, insert, ...datasets } = createRepository({
    driver,
    table: "datasets",
    format: stored.dataset,
  });
  return {
    ...datasets,
    listByProject: (projectId) =>
      listWhere(`id IN (${DATASETS_OF_PROJECTS} WHERE projects.id = ?)`, [
        projectId,
      ]),
    createInProject: async (projectId, draft) => {
      const { id, now, value, statement } = insert(draft);
      // If the project does not exist, the dataset is unused and `deleteUnused` removes it.
      const [, projects] = await driver.run([
        statement,
        {
          // In SQL and not with `update`, so two imports at once are both kept.
          sql: `UPDATE projects SET updated_at = ?, data = json_set(
              json_insert(data, '$.data.datasetIds[#]', ?), '$.data.updatedAt', ?)
            WHERE id = ? AND deleted_at IS NULL RETURNING id`,
          params: [now, id, now, projectId],
        },
      ]);
      if (projects?.length !== 1)
        throw new NotFoundError("projects", projectId);
      return value;
    },
  };
};

/** Marks as deleted the datasets no project uses. */
export const deleteUnused = (now: string): Statement => ({
  sql: `UPDATE datasets SET deleted_at = ? WHERE deleted_at IS NULL
    AND id NOT IN (${DATASETS_OF_PROJECTS} WHERE projects.deleted_at IS NULL)`,
  params: [now],
});

/** Deletes the rows of erased datasets, and those of imports that did not finish. */
export const dropUnusedRows = async (driver: Driver) => {
  const [tables = []] = await driver.run([
    {
      sql: `SELECT name FROM sqlite_schema WHERE type = 'table' AND name GLOB 'rows_*'
        AND substr(name, 6) NOT IN (
          SELECT replace(json_extract(data, '$.data.rowsId'), '-', '')
          FROM datasets WHERE data IS NOT NULL)`,
    },
  ]);
  if (tables.length > 0)
    await driver.run(
      tables.map(({ name }) => ({ sql: `DROP TABLE "${name}"` })),
    );
};
