/**
 * Imports a file without Rust, in the same way as the crate `file-import`: it
 * reads it once to find the types and once to store the rows in batches. It
 * does less than the crate, which also recognizes encodings, separators, other
 * ways to write numbers and dates, and damaged files.
 */
import { Database } from "bun:sqlite";
import { createReadStream } from "node:fs";

import { streamXlsxRows } from "hucre";
import { parse } from "papaparse";

import { ROWS_TABLE } from "#shared/native";

type Cell = string | number | null;
type OnRow = (cells: readonly unknown[]) => void;

/** Rows stored at once, as in the crate. */
const BATCH = 5_000;

const NUMBER = /^-?\d+(\.\d+)?$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const readCsv = (path: string, onRow: OnRow) =>
  new Promise<void>((resolve, reject) => {
    // Without the encoding, letters like `ñ` break where two blocks meet.
    parse<string[]>(createReadStream(path, "utf8"), {
      skipEmptyLines: true,
      chunk: ({ data }) => {
        for (const row of data) onRow(row);
      },
      complete: () => resolve(),
      error: reject,
    });
  });

const readExcel = async (path: string, onRow: OnRow) => {
  const content = new Uint8Array(await Bun.file(path).arrayBuffer());
  for await (const { values } of streamXlsxRows(content)) onRow(values);
};

const toCell = (value: unknown, isNumber: boolean): Cell => {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number") return value;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return isNumber ? Number(text) : text;
};

const importFile = async (path: string, database: string) => {
  const read = path.endsWith(".csv") ? readCsv : readExcel;

  let names: string[] = [];
  let areNumbers: boolean[] = [];
  let areDates: boolean[] = [];
  let isHeader = true;
  await read(path, (cells) => {
    if (isHeader) {
      isHeader = false;
      names = cells.map(String);
      areNumbers = names.map(() => true);
      areDates = names.map(() => true);
      return;
    }
    for (const [index, value] of cells.entries()) {
      if (value === null || value === "") continue;
      if (areNumbers[index] && typeof value !== "number")
        areNumbers[index] = typeof value === "string" && NUMBER.test(value);
      if (areDates[index] && !(value instanceof Date))
        areDates[index] = typeof value === "string" && DATE.test(value);
    }
  });

  const sqlite = new Database(database, { create: true });
  sqlite.run("PRAGMA journal_mode = WAL");
  sqlite.run("PRAGMA synchronous = NORMAL");
  const columns = names.map((_, index) => `c${index}`);
  sqlite.run(`CREATE TABLE ${ROWS_TABLE} (${columns.join(", ")})`);
  const insert = sqlite.prepare<unknown, Cell[]>(
    `INSERT INTO ${ROWS_TABLE} VALUES (${columns.map(() => "?").join(", ")})`,
  );
  const store = sqlite.transaction((rows: readonly Cell[][]) => {
    for (const row of rows) insert.run(...row);
  });
  let rows = 0;
  let batch: Cell[][] = [];
  isHeader = true;
  await read(path, (cells) => {
    if (isHeader) {
      isHeader = false;
      return;
    }
    batch.push(
      cells.map((value, index) => toCell(value, areNumbers[index] === true)),
    );
    rows += 1;
    if (batch.length === BATCH) {
      store(batch);
      batch = [];
    }
  });
  store(batch);
  sqlite.close();
  return rows;
};

const [path = "", database = ""] = Bun.argv.slice(2);
const start = performance.now();
const rows = await importFile(path, database);
const milliseconds = performance.now() - start;
console.log(JSON.stringify({ milliseconds, rows }));
