import {
  type Id,
  idSchema,
  type Page,
  type PageRequest,
  type Piece,
  type Project,
  type Step,
  stepsSchema,
  stored,
  toComparable,
  utcNow,
} from "@mora/core";

import type { Driver, SqlValue } from "./driver";
import {
  createRepository,
  type Draft,
  NotFoundError,
  readPage,
  type Repository,
} from "./repository";

/** What the list of projects shows of each one. */
export interface ProjectSummary {
  project: Project;
  pieceCount: number;
  /** It has a single piece, and it is a chart. */
  isSingleChart: boolean;
  /** SVG of its chart, or of its canvas. `null` until it is edited. */
  thumbnail: string | null;
}

/** Part of the list of projects that is wanted. */
export interface ProjectQuery extends PageRequest {
  /** Text anywhere in the name. Case and accents do not matter. */
  search?: string;
  brandId?: Id;
}

/** Projects, with what belongs to them. */
export interface ProjectRepository extends Omit<Repository<Project>, "list"> {
  /** The last edited first. Editing a piece counts as editing its project. */
  list: (query?: ProjectQuery) => Promise<Page<ProjectSummary>>;
  /** Copies a project with its pieces, all or none. */
  duplicate: (id: Id, name: string) => Promise<Project>;
  /** Replaces what is done to one of its datasets. The others do not change. */
  setSteps: (id: Id, datasetId: Id, steps: readonly Step[]) => Promise<void>;
  /** Stores the picture for the list. It does not count as an edit. */
  saveThumbnail: (id: Id, svg: string | null) => Promise<void>;
}

const PIECES =
  "FROM pieces WHERE project_id = projects.id AND deleted_at IS NULL";

/** Builds the repository of projects. `insertPiece` prepares the copy of a piece. */
export const createProjectRepository = (
  driver: Driver,
  pieces: {
    listByProject: (id: Id) => Promise<Piece[]>;
    insert: (draft: Draft<Piece>) => {
      statement: { sql: string; params: SqlValue[] };
    };
  },
): ProjectRepository => {
  const {
    insert,
    listWhere: _,
    ...records
  } = createRepository({
    driver,
    table: "projects",
    format: stored.project,
    columns: ({ name, brandId }) => ({
      search_name: toComparable(name),
      brand_id: brandId,
    }),
  });

  return {
    ...records,

    list: async ({ search = "", brandId, ...request } = {}) => {
      const conditions = ["deleted_at IS NULL"];
      const params: SqlValue[] = [];
      const text = toComparable(search);
      if (text) {
        // Not LIKE: in it, `%` and `_` have a meaning.
        conditions.push("instr(search_name, ?) > 0");
        params.push(text);
      }
      if (brandId) {
        conditions.push("brand_id = ?");
        params.push(brandId);
      }
      const { items, ...page } = await readPage(
        driver,
        {
          select: `data, thumbnail,
            (SELECT count(*) ${PIECES}) AS piece_count,
            (SELECT count(*) ${PIECES} AND json_extract(data, '$.data.content.kind') = 'chart') AS chart_count`,
          from: `projects WHERE ${conditions.join(" AND ")}`,
          params,
          orderBy: "updated_at DESC, rowid DESC",
        },
        request,
      );
      return {
        ...page,
        items: items.map((row) => ({
          project: stored.project.parse(String(row.data)),
          pieceCount: Number(row.piece_count),
          isSingleChart: row.piece_count === 1 && row.chart_count === 1,
          thumbnail: typeof row.thumbnail === "string" ? row.thumbnail : null,
        })),
      };
    },

    duplicate: async (id, name) => {
      const [original, originalPieces] = await Promise.all([
        records.get(id),
        pieces.listByProject(id),
      ]);
      if (!original) throw new NotFoundError("projects", id);
      const copy = insert({ ...original, name });
      await driver.run([
        copy.statement,
        ...originalPieces.map(
          (piece) => pieces.insert({ ...piece, projectId: copy.id }).statement,
        ),
        {
          sql: "UPDATE projects SET thumbnail = (SELECT thumbnail FROM projects WHERE id = ?) WHERE id = ?",
          params: [id, copy.id],
        },
      ]);
      return copy.value;
    },

    setSteps: async (id, datasetId, steps) => {
      // Stores it in the current format: older ones have no place for the steps.
      await records.update(id, {});
      const now = utcNow();
      const [projects] = await driver.run([
        {
          sql: `UPDATE projects SET updated_at = ?, data = json_set(
              data, '$.data.steps."' || ? || '"', json(?), '$.data.updatedAt', ?)
            WHERE id = ? AND deleted_at IS NULL RETURNING id`,
          params: [
            now,
            idSchema.parse(datasetId),
            JSON.stringify(stepsSchema.parse(steps)),
            now,
            id,
          ],
        },
      ]);
      if (projects?.length !== 1) throw new NotFoundError("projects", id);
    },

    saveThumbnail: async (id, svg) => {
      await driver.run([
        {
          sql: "UPDATE projects SET thumbnail = ? WHERE id = ? AND deleted_at IS NULL",
          params: [svg, id],
        },
      ]);
    },
  };
};
