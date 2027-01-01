import { type Id, type StoredFormat, utcNow } from "@mora/core";

import type { Driver, SqlRow, SqlValue, Statement } from "./driver";

/** Tables with one row per record. Their names are never user input. */
export type Table =
  "projects" | "pieces" | "datasets" | "brands" | "themes" | "images";

/** What the repository fills in by itself. */
type Generated = "id" | "createdAt" | "updatedAt";

/** A model before being stored. */
export type Draft<T> = Omit<T, Generated>;

/**
 * Stores one model. The interface depends on this and not on SQLite, so the
 * data could come from another place without changing the screens.
 */
export interface Repository<T> {
  list: () => Promise<T[]>;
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

/** Builds the repository of a model, plus `listWhere` for more specific lists. */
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

  const repository: Repository<T> = {
    list: () => listWhere("TRUE"),

    get: async (id) => {
      const data = await read(id);
      return data === undefined ? null : format.parse(data);
    },

    create: async (draft) => {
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
      await write(id, now, {
        sql: `INSERT INTO ${table} (${names.join(", ")}) VALUES (${names.map(() => "?").join(", ")})`,
        params: Object.values(row),
      });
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

  return { ...repository, listWhere };
};
