/** Value SQLite can receive and return. Images are stored as Base64 text. */
export type SqlValue = string | number | null;

/** A row, by column name. */
export type SqlRow = Record<string, SqlValue>;

/** SQL text with its positional parameters. */
export interface Statement {
  sql: string;
  params?: readonly SqlValue[];
}

/**
 * What the repositories need from SQLite. The app passes the client of
 * `packages/ipc`; the tests, one on `bun:sqlite`.
 */
export interface Driver {
  /** Opens the database and applies the missing migrations, all or none. */
  open: (migrations: readonly string[]) => Promise<void>;
  /** Runs statements in one transaction and returns the rows of each one. */
  run: (statements: readonly Statement[]) => Promise<SqlRow[][]>;
}
