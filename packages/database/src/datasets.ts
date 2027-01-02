import { type Dataset, type Id, stored, utcNow } from "@mora/core";

import type { Driver, SqlValue, Statement } from "./driver";
import {
  createRepository,
  dataOf,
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
  /** Adds one that already exists. Undoes `removeFromProject`. */
  addToProject: (projectId: Id, id: Id) => Promise<void>;
  /** Takes it out of a project. Its rows are deleted later, if no other uses it. */
  removeFromProject: (projectId: Id, id: Id) => Promise<void>;
  /** The files imported last that a project still uses, each one once. */
  listRecentFiles: (limit: number) => Promise<Dataset[]>;
}

const DATASETS_OF_PROJECTS =
  "SELECT value FROM projects, json_each(projects.data, '$.data.datasetIds')";

/** Those that a project which was not deleted has. */
const USED_DATASETS = `${DATASETS_OF_PROJECTS} WHERE projects.deleted_at IS NULL`;

/** In SQL and not with `update`, so two changes at once are both kept. */
const ADD = "json_insert(data, '$.data.datasetIds[#]', ?)";
const REMOVE = `json_set(data, '$.data.datasetIds', json((
  SELECT json_group_array(value) FROM json_each(data, '$.data.datasetIds') WHERE value <> ?)))`;

const changeDatasets = (
  change: string,
  projectId: Id,
  id: Id,
  now: string,
): { sql: string; params: SqlValue[] } => ({
  sql: `UPDATE projects SET updated_at = ?, data = json_set(${change}, '$.data.updatedAt', ?)
    WHERE id = ? AND deleted_at IS NULL RETURNING id`,
  params: [now, id, now, projectId],
});

/** Builds the repository of datasets. Their rows are in tables of their own. */
export const createDatasetRepository = (driver: Driver): DatasetRepository => {
  const { listWhere, insert, ...datasets } = createRepository({
    driver,
    table: "datasets",
    format: stored.dataset,
  });
  const changeProject = async (change: string, projectId: Id, id: Id) => {
    const [projects] = await driver.run([
      changeDatasets(change, projectId, id, utcNow()),
    ]);
    if (projects?.length !== 1) throw new NotFoundError("projects", projectId);
  };
  return {
    ...datasets,
    addToProject: (projectId, id) => changeProject(ADD, projectId, id),
    removeFromProject: (projectId, id) => changeProject(REMOVE, projectId, id),
    listRecentFiles: async (limit) => {
      // With `max`, the other columns are those of the latest row.
      const [rows] = await driver.run([
        {
          sql: `SELECT data, max(updated_at) AS latest FROM datasets
            WHERE deleted_at IS NULL AND json_extract(data, '$.data.source.kind') = 'file'
              AND id IN (${USED_DATASETS})
            GROUP BY json_extract(data, '$.data.source.path') ORDER BY latest DESC LIMIT ?`,
          params: [limit],
        },
      ]);
      return dataOf(rows).map(stored.dataset.parse);
    },
    listByProject: (projectId) =>
      listWhere(`id IN (${DATASETS_OF_PROJECTS} WHERE projects.id = ?)`, [
        projectId,
      ]),
    createInProject: async (projectId, draft) => {
      const { id, now, value, statement } = insert(draft);
      // If the project does not exist, the dataset is unused and `deleteUnused` removes it.
      const [, projects] = await driver.run([
        statement,
        changeDatasets(ADD, projectId, id, now),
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
    AND id NOT IN (${USED_DATASETS})`,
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
