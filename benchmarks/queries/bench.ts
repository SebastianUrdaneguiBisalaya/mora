import { z } from "zod";

import { NATIVE, newDatabase, prepare, ROWS_ID, SALES } from "#shared/native";
import { measurement, RUNS, rustVersion, save } from "#shared/results";
/** How long the table and the charts wait for SQLite with the most rows Mora accepts. */
import { type Dataset, type Step, stepsSchema } from "@mora/core";
import { createDataEngine } from "@mora/data-engine";
import type { Driver } from "@mora/database";

const importedSchema = z.object({
  rows: z.number(),
  columns: z.array(
    z.object({ name: z.string(), type: z.enum(["text", "number", "date"]) }),
  ),
});
const answerSchema = z.object({
  milliseconds: z.number(),
  results: z.array(
    z.array(z.record(z.string(), z.union([z.string(), z.number(), z.null()]))),
  ),
});

await prepare();
const database = await newDatabase("queries");
const imported = importedSchema.parse(
  await Bun.$`${NATIVE} import ${SALES.csv} ${database}`.json(),
);
const dataset: Dataset = {
  id: ROWS_ID,
  rowsId: ROWS_ID,
  name: "sales.csv",
  source: { kind: "pasted" },
  columns: imported.columns,
  rowCount: imported.rows,
  importedAt: new Date().toISOString(),
};

const native = Bun.spawn([NATIVE, "query", database], { stdin: "pipe" });
const answers = async function* () {
  const decoder = new TextDecoder();
  let pending = "";
  for await (const chunk of native.stdout) {
    pending += decoder.decode(chunk, { stream: true });
    const lines = pending.split("\n");
    pending = lines.pop() ?? "";
    yield* lines;
  }
};
const lines = answers();

/** Time that SQLite took since it was set to zero, without the way here. */
let spent = 0;
const driver: Driver = {
  open: async () => {},
  run: async (statements) => {
    await native.stdin.write(`${JSON.stringify({ statements })}\n`);
    await native.stdin.flush();
    const { value } = await lines.next();
    const answer = answerSchema.parse(JSON.parse(value ?? ""));
    spent += answer.milliseconds;
    return answer.results;
  },
};
const engine = createDataEngine(driver, "America/Lima");

const steps = (...list: Step[]) => stepsSchema.parse(list);
const byCustomer = steps({
  kind: "sort",
  by: [{ column: "Cliente", direction: "ascending" }],
});
const LAST_ROWS = { offset: 900_000, limit: 200 };

const TASKS: Record<string, () => Promise<unknown>> = {
  "Show the first rows": () => engine.readRows(dataset, []),
  "Sort by text": () => engine.readRows(dataset, byCustomer),
  "Sort by text and go to row 900,000": () =>
    engine.readRows(dataset, byCustomer, LAST_ROWS),
  "Search a text": () =>
    engine.readRows(
      dataset,
      steps({
        kind: "filter",
        column: "Comentario",
        operator: "contains",
        text: "almacen",
      }),
    ),
  "Group by city with a sum": () =>
    engine.readRows(
      dataset,
      steps({
        kind: "group",
        by: [{ column: "Ciudad", unit: null }],
        aggregates: [{ name: "Ventas", column: "Total", aggregation: "sum" }],
      }),
    ),
  "Group by month with a median": () =>
    engine.readRows(
      dataset,
      steps({
        kind: "group",
        by: [{ column: "Fecha", unit: "month" }],
        aggregates: [
          { name: "Mediana", column: "Total", aggregation: "median" },
        ],
      }),
    ),
  "Summarize a column of numbers": () =>
    engine.summarizeColumn(dataset, [], "Total"),
};

const found = new Map(
  Object.keys(TASKS).map((task): [string, number[]] => [task, []]),
);
// The first round only fills the cache of SQLite, and does not count.
for (let run = 0; run <= RUNS; run += 1)
  for (const [task, execute] of Object.entries(TASKS)) {
    spent = 0;
    // At the same time, they would compete for the processor.
    // oxlint-disable-next-line no-await-in-loop
    await execute();
    if (run > 0) found.get(task)?.push(spent);
  }
await native.stdin.end();

await save(import.meta.dir, {
  title: "Queries with 1 million rows",
  method:
    "The data engine of Mora on its SQLite crate. The time is the one of SQLite, which in the app is outside the thread of the interface. It does not include sending the rows to the interface or drawing them. A first round fills the cache and does not count.",
  versions: { bun: Bun.version, rust: await rustVersion() },
  data: { rows: imported.rows, columns: imported.columns.length },
  measurements: [...found].map(([task, values]) =>
    measurement({ task, variant: "Mora", unit: "ms" }, values),
  ),
});
