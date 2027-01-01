/** Why files are read in Rust: the same import, in Rust and in TypeScript. */
import { Database } from "bun:sqlite";

import { z } from "zod";

import {
  NATIVE,
  newDatabase,
  prepare,
  ROWS_TABLE,
  SALES,
  type SalesFormat,
} from "#shared/native";
import {
  type Measurement,
  measurement,
  RUNS,
  rustVersion,
  save,
  versionOf,
} from "#shared/results";

const VARIANTS = {
  Rust: [NATIVE, "import"],
  TypeScript: [process.execPath, `${import.meta.dir}/typescript.ts`],
} as const;
type Variant = keyof typeof VARIANTS;

const reportSchema = z.object({ milliseconds: z.number(), rows: z.number() });

/** Each import has its own process, so its memory can be measured. */
const importWith = async (variant: Variant, format: SalesFormat) => {
  const database = await newDatabase(`${variant.toLowerCase()}-${format}`);
  const child = Bun.spawn([...VARIANTS[variant], SALES[format], database]);
  const report = await new Response(child.stdout).text();
  if ((await child.exited) !== 0) throw new Error(`${variant} failed`);
  const { milliseconds, rows } = reportSchema.parse(JSON.parse(report));
  // Bun always gives it in bytes, whatever the system.
  const bytes = child.resourceUsage()?.maxRSS ?? 0;
  return { milliseconds, rows, megabytes: bytes / 1e6, database };
};

/** A comparison is only fair if both stored the same. */
const checkSame = (one: string, other: string) => {
  const sqlite = new Database(one);
  sqlite.run("ATTACH ? AS other", [other]);
  const differences = sqlite
    .query<{ total: number }, []>(
      `SELECT count(*) AS total FROM main.${ROWS_TABLE} AS a
        JOIN other.${ROWS_TABLE} AS b ON a.rowid = b.rowid
        WHERE (${Array.from({ length: 14 }, (_, i) => `a.c${i} IS b.c${i}`).join(" AND ")})`,
    )
    .get();
  sqlite.close();
  return differences?.total;
};

await prepare();
const measurements: Measurement[] = [];
let rowCount = 0;
for (const format of ["csv", "excel"] as const) {
  const found = { Rust: [], TypeScript: [] } as Record<
    Variant,
    Awaited<ReturnType<typeof importWith>>[]
  >;
  // They take turns, so a hot computer slows down both the same.
  for (let run = 0; run < RUNS; run += 1)
    for (const variant of ["Rust", "TypeScript"] as const)
      // At the same time, they would compete for the processor.
      // oxlint-disable-next-line no-await-in-loop
      found[variant].push(await importWith(variant, format));
  const [rust, typescript] = [found.Rust[0], found.TypeScript[0]];
  if (!rust || !typescript) throw new Error("Nothing was imported");
  rowCount = rust.rows;
  const same = checkSame(rust.database, typescript.database);
  if (typescript.rows !== rowCount || same !== rowCount)
    throw new Error(`Only ${same} of ${rowCount} rows are the same`);

  const task = format === "csv" ? "Import a CSV file" : "Import an Excel file";
  for (const variant of ["Rust", "TypeScript"] as const)
    measurements.push(
      measurement(
        { task, variant, unit: "ms" },
        found[variant].map(({ milliseconds }) => milliseconds),
      ),
      measurement(
        { task, variant, unit: "MB" },
        found[variant].map(({ megabytes }) => megabytes),
      ),
    );
}

await save(import.meta.dir, {
  title: "Import a file in Rust and in TypeScript",
  method:
    "Each import runs in its own process, by turns. Both read the file twice, find the type of each column and store the rows in SQLite, and the stored rows are checked to be the same. Memory is the most the process used.",
  versions: {
    bun: Bun.version,
    rust: await rustVersion(),
    papaparse: await versionOf("papaparse"),
    hucre: await versionOf("hucre"),
  },
  data: {
    rows: rowCount,
    columns: 14,
    csvInMegabytes: Math.round(Bun.file(SALES.csv).size / 1e6),
    excelInMegabytes: Math.round(Bun.file(SALES.excel).size / 1e6),
  },
  measurements,
});
