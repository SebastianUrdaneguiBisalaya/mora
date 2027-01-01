import {
  type Brand,
  type Dataset,
  type Id,
  type Piece,
  stored,
  type Theme,
} from "@mora/core";

import type { Driver, Statement } from "./driver";
import { createImageRepository, type ImageRepository } from "./images";
import { migrations } from "./migrations";
import { createProfileRepository, type ProfileRepository } from "./profile";
import { createProjectRepository, type ProjectRepository } from "./projects";
import { createRepository, type Repository } from "./repository";

/** Pieces, which are almost always read by project. */
export interface PieceRepository extends Repository<Piece> {
  listByProject: (projectId: Id) => Promise<Piece[]>;
}

/** Everything Mora stores. */
export interface Database {
  projects: ProjectRepository;
  pieces: PieceRepository;
  datasets: Repository<Dataset>;
  brands: Repository<Brand>;
  themes: Repository<Theme>;
  images: ImageRepository;
  profile: ProfileRepository;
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
  ...["projects", "pieces", "datasets", "brands", "themes", "images"].map(
    (table) => ({
      sql: `UPDATE ${table} SET data = NULL WHERE deleted_at IS NOT NULL AND data IS NOT NULL`,
    }),
  ),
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
  await driver.run(eraseDeleted);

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

  return {
    projects: createProjectRepository(driver, {
      listByProject,
      insert: insertPiece,
    }),
    pieces: { ...pieces, listByProject },
    datasets: createRepository({
      driver,
      table: "datasets",
      format: stored.dataset,
    }),
    brands: createRepository({ driver, table: "brands", format: stored.brand }),
    themes: createRepository({ driver, table: "themes", format: stored.theme }),
    images: createImageRepository(driver),
    profile: createProfileRepository(driver),
  };
};
