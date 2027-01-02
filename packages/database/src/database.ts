import { type Id, type Piece, stored, utcNow } from "@mora/core";

import { type AgentRepository, createAgentRepository } from "./agents";
import { type BrandRepository, createBrandRepository } from "./brands";
import {
  createDatasetRepository,
  type DatasetRepository,
  deleteUnused,
  dropUnusedRows,
} from "./datasets";
import type { Driver, Statement } from "./driver";
import { createExportRepository, type ExportRepository } from "./exports";
import { createImageRepository, type ImageRepository } from "./images";
import { createMapRepository, type MapRepository } from "./maps";
import { migrations } from "./migrations";
import { createProfileRepository, type ProfileRepository } from "./profile";
import { createProjectRepository, type ProjectRepository } from "./projects";
import { createRepository, type Repository } from "./repository";
import { createThemeRepository, type ThemeRepository } from "./themes";
import { createTypefaceRepository, type TypefaceRepository } from "./typefaces";
import { createUpdateRepository, type UpdateRepository } from "./updates";

/** Pieces, which are almost always read by project. */
export interface PieceRepository extends Repository<Piece> {
  listByProject: (projectId: Id) => Promise<Piece[]>;
  /** How many pieces of a project draw a dataset, alone or in a composition. */
  countByDataset: (projectId: Id, datasetId: Id) => Promise<number>;
}

/** Everything Mora stores. */
export interface Database {
  projects: ProjectRepository;
  pieces: PieceRepository;
  datasets: DatasetRepository;
  brands: BrandRepository;
  themes: ThemeRepository;
  images: ImageRepository;
  maps: MapRepository;
  typefaces: TypefaceRepository;
  profile: ProfileRepository;
  exports: ExportRepository;
  agents: AgentRepository;
  updates: UpdateRepository;
}

/**
 * Erases the content of what was deleted and leaves only the mark. Pieces of a
 * deleted project go with it; until now they were kept so it could be restored.
 */
const eraseDeleted: readonly Statement[] = [
  {
    sql: `UPDATE pieces SET deleted_at = (SELECT deleted_at FROM projects WHERE id = project_id)
      WHERE deleted_at IS NULL
      AND project_id IN (SELECT id FROM projects WHERE deleted_at IS NOT NULL)`,
  },
  {
    sql: "UPDATE projects SET thumbnail = NULL, search_name = NULL WHERE deleted_at IS NOT NULL AND data IS NOT NULL",
  },
  {
    sql: "UPDATE images SET content = NULL WHERE deleted_at IS NOT NULL AND content IS NOT NULL",
  },
  {
    sql: "UPDATE maps SET shapes = NULL WHERE deleted_at IS NOT NULL AND shapes IS NOT NULL",
  },
  {
    sql: "UPDATE typefaces SET content = NULL WHERE deleted_at IS NOT NULL AND content IS NOT NULL",
  },
  ...[
    "projects",
    "pieces",
    "datasets",
    "brands",
    "themes",
    "images",
    "maps",
    "typefaces",
  ].map((table) => ({
    sql: `UPDATE ${table} SET data = NULL WHERE deleted_at IS NOT NULL AND data IS NOT NULL`,
  })),
];

/** Moves a project to the top of the list when one of its pieces changes. */
const touchProject = (pieceId: Id, now: string): Statement[] => [
  {
    sql: `UPDATE projects SET updated_at = ?, data = json_set(data, '$.data.updatedAt', ?)
      WHERE id = (SELECT project_id FROM pieces WHERE id = ?) AND data IS NOT NULL`,
    params: [now, now, pieceId],
  },
];

/** Opens the database, brings its schema up to date and returns its repositories. */
export const openDatabase = async (driver: Driver): Promise<Database> => {
  await driver.open(migrations);
  await driver.run([deleteUnused(utcNow()), ...eraseDeleted]);
  await dropUnusedRows(driver);

  const {
    listWhere: listPieces,
    insert: insertPiece,
    ...pieces
  } = createRepository({
    driver,
    table: "pieces",
    format: stored.piece,
    columns: ({ projectId }) => ({ project_id: projectId }),
    afterWrite: touchProject,
  });

  const listByProject = (projectId: Id) =>
    listPieces("project_id = ?", [projectId]);

  const countByDataset = async (projectId: Id, datasetId: Id) => {
    const [rows] = await driver.run([
      {
        sql: `SELECT count(*) AS total FROM pieces WHERE project_id = ? AND deleted_at IS NULL
          AND ? IN (
            SELECT json_extract(data, '$.data.content.chart.datasetId')
            UNION ALL SELECT json_extract(value, '$.chart.datasetId')
              FROM json_each(data, '$.data.content.elements'))`,
        params: [projectId, datasetId],
      },
    ]);
    return Number(rows?.[0]?.total ?? 0);
  };

  return {
    projects: createProjectRepository(driver, {
      listByProject,
      insert: insertPiece,
    }),
    pieces: { ...pieces, listByProject, countByDataset },
    datasets: createDatasetRepository(driver),
    brands: createBrandRepository(driver),
    themes: createThemeRepository(driver),
    images: createImageRepository(driver),
    maps: createMapRepository(driver),
    typefaces: createTypefaceRepository(driver),
    profile: createProfileRepository(driver),
    exports: createExportRepository(driver),
    agents: createAgentRepository(driver),
    updates: createUpdateRepository(driver),
  };
};
