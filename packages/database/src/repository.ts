import {
  type Id,
  type Page,
  type PageRequest,
  pageRequestSchema,
  type StoredFormat,
  utcNow,
} from "@mora/core";

import type { Driver, SqlRow, SqlValue, Statement } from "./driver";

/** Tables with one row per record. Their names are never user input. */
export type Table =
  | "projects"
  | "pieces"
  | "datasets"
  | "brands"
  | "themes"
  | "images"
  | "maps"
  | "typefaces";

/** What the repository fills in by itself. */
type Generated = "id" | "createdAt" | "updatedAt";

/** A model before being stored. */
export type Draft<T> = Omit<T, Generated>;

/**
 * Stores one model. The interface depends on this and not on SQLite, so the
 * data could come from another place without changing the screens.
 */
export interface Repository<T> {
  list: (request?: PageRequest) => Promise<Page<T>>;
  /** Returns `null` if it does not exist or was deleted. */
  get: (id: Id) => Promise<T | null>;
  create: (draft: Draft<T>) => Promise<T>;
  /** Changes only the given fields. */
  update: (id: Id, changes: Partial<Draft<T>>) => Promise<T>;
  delete: (id: Id) => Promise<void>;
  /** Undoes a deletion. Possible until the app is opened again. */
  restore: (id: Id) => Promise<T>;
}

/** The record does not exist, or was deleted. */
export class NotFoundError extends Error {
  override name = "NotFoundError";

  constructor(
    readonly table: Table,
    readonly id: Id,
  ) {
    super(`No record ${id} in ${table}`);
  }
}

interface Options<T> {
  driver: Driver;
  table: Table;
  format: StoredFormat<T>;
  /** Defaults to the order of creation. */
  orderBy?: string;
  /** Columns stored apart from the JSON, to search by them. */
  columns?: (value: T) => Record<string, SqlValue>;
  /** Statements that run in the same transaction, after each write. */
  afterWrite?: (id: Id, now: string) => Statement[];
}

const isText = (value: SqlValue | undefined) => typeof value === "string";

/** The `data` of every row that has one. */
export const dataOf = (rows: readonly SqlRow[] | undefined): string[] =>
  (rows ?? []).map(({ data }) => data).filter(isText);

/** From here on, reading a sorted page with `LIMIT` is several times slower. */
const DEEP_OFFSET = 100_000;

interface PageQuery {
  select: string;
  from: string;
  params?: SqlValue[];
  orderBy: string;
  /**
   * Column that identifies each row. With it, pages far from the start of a
   * long sorted list are found by numbering only this column.
   */
  key?: string;
}

const pageStatement = (
  { select, from, params = [], orderBy, key }: PageQuery,
  offset: number,
  limit: number,
): Statement =>
  key !== undefined && offset >= DEEP_OFFSET
    ? {
        sql: `SELECT ${select} FROM ${from} JOIN (
            SELECT wanted, place FROM (
              SELECT ${key} AS wanted, row_number() OVER (ORDER BY ${orderBy}) AS place FROM ${from}
            ) WHERE place > ? AND place <= ?
          ) ON ${key} = wanted ORDER BY place`,
        params: [...params, ...params, offset, offset + limit],
      }
    : {
        sql: `SELECT ${select} FROM ${from} ORDER BY ${orderBy} LIMIT ? OFFSET ?`,
        params: [...params, limit, offset],
      };

/** Reads a page and the size of the whole list at the same instant. */
export const readPage = async (
  driver: Driver,
  query: PageQuery,
  request: PageRequest = {},
): Promise<Page<SqlRow>> => {
  const { offset, limit } = pageRequestSchema.parse(request);
  const [items = [], totals] = await driver.run([
    pageStatement(query, offset, limit),
    {
      sql: `SELECT count(*) AS total FROM ${query.from}`,
      params: query.params,
    },
  ]);
  return { items, offset, total: Number(totals?.[0]?.total ?? 0) };
};

/**
 * Builds the repository of a model, plus `listWhere` for short lists that are
 * always needed whole, and `insert` to create records in a larger transaction.
 */
export const createRepository = <T extends object>({
  driver,
  table,
  format,
  orderBy = "created_at, rowid",
  columns = () => ({}),
  afterWrite = () => [],
}: Options<T>) => {
  const listWhere = async (condition: string, params: SqlValue[] = []) => {
    const [rows] = await driver.run([
      {
        sql: `SELECT data FROM ${table} WHERE deleted_at IS NULL AND ${condition} ORDER BY ${orderBy}`,
        params,
      },
    ]);
    return dataOf(rows).map(format.parse);
  };

  /** Runs a write that returns the `data` of the row it changed, if any. */
  const write = async (id: Id, now: string, statement: Statement) => {
    const [rows] = await driver.run([statement, ...afterWrite(id, now)]);
    return dataOf(rows)[0];
  };

  const read = async (id: Id) => {
    const [rows] = await driver.run([
      {
        sql: `SELECT data FROM ${table} WHERE id = ? AND deleted_at IS NULL`,
        params: [id],
      },
    ]);
    return dataOf(rows)[0];
  };

  const update: Repository<T>["update"] = async (id, changes) => {
    const previous = await read(id);
    if (previous === undefined) throw new NotFoundError(table, id);
    const now = utcNow();
    const value = format.validate({
      ...format.parse(previous),
      ...changes,
      updatedAt: now,
    });
    const row = {
      data: format.serialize(value),
      updated_at: now,
      ...columns(value),
    };
    const assignments = Object.keys(row).map((name) => `${name} = ?`);
    const written = await write(id, now, {
      sql: `UPDATE ${table} SET ${assignments.join(", ")} WHERE id = ? AND data = ? AND deleted_at IS NULL RETURNING data`,
      params: [...Object.values(row), id, previous],
    });
    // The interface and an agent can edit the same record at once. If it
    // changed since it was read, start over so both changes are kept.
    return written === undefined ? update(id, changes) : value;
  };

  const insert = (draft: Draft<T>) => {
    const id = crypto.randomUUID();
    const now = utcNow();
    const value = format.validate({
      ...draft,
      id,
      createdAt: now,
      updatedAt: now,
    });
    const row = {
      id,
      data: format.serialize(value),
      created_at: now,
      updated_at: now,
      ...columns(value),
    };
    const names = Object.keys(row);
    return {
      id,
      now,
      value,
      statement: {
        sql: `INSERT INTO ${table} (${names.join(", ")}) VALUES (${names.map(() => "?").join(", ")})`,
        params: Object.values(row),
      },
    };
  };

  const repository: Repository<T> = {
    list: async (request) => {
      const { items, ...page } = await readPage(
        driver,
        { select: "data", from: `${table} WHERE deleted_at IS NULL`, orderBy },
        request,
      );
      return { ...page, items: dataOf(items).map(format.parse) };
    },

    get: async (id) => {
      const data = await read(id);
      return data === undefined ? null : format.parse(data);
    },

    create: async (draft) => {
      const { id, now, value, statement } = insert(draft);
      await write(id, now, statement);
      return value;
    },

    update,

    delete: async (id) => {
      const now = utcNow();
      const deleted = await write(id, now, {
        sql: `UPDATE ${table} SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL RETURNING data`,
        params: [now, id],
      });
      if (deleted === undefined) throw new NotFoundError(table, id);
    },

    restore: async (id) => {
      const restored = await write(id, utcNow(), {
        sql: `UPDATE ${table} SET deleted_at = NULL WHERE id = ? AND data IS NOT NULL RETURNING data`,
        params: [id],
      });
      if (restored === undefined) throw new NotFoundError(table, id);
      return format.parse(restored);
    },
  };

  return { ...repository, listWhere, insert };
};
