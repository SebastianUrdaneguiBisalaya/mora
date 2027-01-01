import type { Database as Sqlite } from "bun:sqlite";

import { toComparable } from "@mora/core";

import type { Driver, SqlRow } from "./driver";

const median = (values: readonly number[]): number | null => {
  const sorted = values.toSorted((a, b) => a - b);
  const upper = sorted[Math.floor(sorted.length / 2)];
  const lower = sorted[Math.ceil(sorted.length / 2) - 1];
  return upper === undefined || lower === undefined
    ? null
    : (lower + upper) / 2;
};

const fold = (toKey: (text: string) => string) => (text: unknown) =>
  typeof text === "string" ? toKey(text) : null;

const toLocalTime = (text: unknown, timeZone: unknown) => {
  const instant =
    typeof text === "string" && /^(.+T\d\d:\d\d:\d\d)(\.\d+)?Z$/.exec(text);
  if (!instant) return typeof text === "string" ? text : null;
  // Swedish writes dates as ISO 8601, but with a space.
  const local = new Date(`${instant[1]}Z`).toLocaleString("sv-SE", {
    timeZone: String(timeZone),
  });
  return local.replace(" ", "T") + (instant[2] ?? "");
};

/** Reads only what the tests need. The crate reads many more formats. */
const readAs = (cell: unknown, format: unknown) => {
  if (typeof cell !== "string" && typeof cell !== "number") return null;
  if (format === "text") return String(cell);
  const text = String(cell);
  if (String(format).startsWith("date"))
    return /^\d{4}-\d{2}-\d{2}/.test(text) ? text : null;
  if (typeof cell === "number") return cell;
  const [thousands, decimal] = String(format).endsWith("comma")
    ? [".", ","]
    : [",", "."];
  const [whole = "", ...fraction] = text.split(decimal);
  const isGrouped = /^-?\d{1,3}$/.test(whole.split(thousands)[0] ?? "");
  const groups = whole.split(thousands).slice(1);
  if (groups.length > 0 && !(isGrouped && groups.every((g) => g.length === 3)))
    return null;
  const number = [whole.replaceAll(thousands, ""), ...fraction].join(".");
  return /^-?\d+(\.\d+)?$/.test(number) ? Number(number) : null;
};

/**
 * Driver for tests, on `bun:sqlite`. It has the same contract and SQL functions
 * as the Rust crate `storage`, which has its own tests.
 */
export const createTestDriver = (sqlite: Sqlite): Driver => {
  sqlite.function("comparable", fold(toComparable));
  sqlite.function(
    "sort_key",
    fold((text) =>
      toComparable(text.normalize("NFC").replace(/ñ/giu, "n\u{1}")).replaceAll(
        "\u{1}",
        "~",
      ),
    ),
  );
  sqlite.function("local_time", toLocalTime);
  sqlite.function("read_as", readAs);
  sqlite.aggregate("median", {
    start: (): number[] => [],
    step: (values: number[], value: unknown) => {
      if (typeof value === "number") values.push(value);
      return values;
    },
    result: median,
  });

  return {
    open: async (migrations) => {
      const version = sqlite
        .query<{ user_version: number }, []>("PRAGMA user_version")
        .get();
      sqlite.transaction(() => {
        for (const sql of migrations.slice(version?.user_version))
          sqlite.run(sql);
        sqlite.run(`PRAGMA user_version = ${migrations.length}`);
      })();
      sqlite.run("PRAGMA foreign_keys = ON");
    },
    run: async (statements) =>
      sqlite.transaction(() =>
        statements.map(({ sql, params = [] }) =>
          sqlite.query<SqlRow, (string | number | null)[]>(sql).all(...params),
        ),
      )(),
  };
};
