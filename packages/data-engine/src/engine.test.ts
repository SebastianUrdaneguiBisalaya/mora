import { Database as Sqlite } from "bun:sqlite";
import { beforeEach, describe, expect, test } from "bun:test";

import {
  type Cell,
  type Column,
  type Dataset,
  type Step,
  stepsSchema,
} from "@mora/core";
import { createTestDriver } from "@mora/database/testing";

import { createDataEngine, type DataEngine, StepError } from "./index";

let sqlite: Sqlite;
let engine: DataEngine;

beforeEach(() => {
  sqlite = new Sqlite(":memory:", { strict: true });
  engine = createDataEngine(createTestDriver(sqlite), "America/Lima");
});

/** Stores a table as the Rust crate does when it imports a file. */
const createDataset = (columns: Column[], rows: Cell[][]): Dataset => {
  const rowsId = crypto.randomUUID();
  const table = `rows_${rowsId.replaceAll("-", "")}`;
  const names = columns.map((_, index) => `c${index}`).join(", ");
  sqlite.run(`CREATE TABLE ${table} (${names})`);
  const insert = sqlite.prepare(
    `INSERT INTO ${table} VALUES (${columns.map(() => "?").join(", ")})`,
  );
  for (const row of rows) insert.run(...row);
  return {
    id: crypto.randomUUID(),
    name: "sales.csv",
    source: { kind: "pasted" },
    columns,
    rowsId,
    rowCount: rows.length,
    importedAt: "2026-01-01T00:00:00.000Z",
  };
};

const createSales = () =>
  createDataset(
    [
      { name: "City", type: "place" },
      { name: "Sales", type: "number" },
      { name: "Day", type: "date" },
    ],
    [
      ["Lima", 10, "2026-01-01"],
      ["Áncash", 4, "2026-01-02"],
      ["Lima", 20, "2026-01-03"],
      ["Cusco", null, "2026-01-04"],
      ["Áncash", 8, null],
      [null, 5, "2026-01-06"],
      ["Lima", 60, "2026-01-07"],
    ],
  );

const run = async (dataset: Dataset, steps: Step[]) =>
  (await engine.readRows(dataset, stepsSchema.parse(steps))).items;

const sortBy = (
  column: string,
  direction: "ascending" | "descending" = "ascending",
): Step => ({ kind: "sort", by: [{ column, direction }] });

/** Sales of the rows a filter keeps. They identify each row. */
const keep = async (filter: Step) =>
  (await run(createSales(), [filter])).map(([, sales]) => sales);

const summarize = (type: Column["type"], values: Cell[]) =>
  engine.summarizeColumn(
    createDataset(
      [{ name: "A", type }],
      values.map((value) => [value]),
    ),
    [],
    "A",
  );

/** Ranges that have something, and how many there are. */
const rangesOf = (summary: Awaited<ReturnType<typeof summarize>>) => {
  if (summary?.distribution.kind !== "ranges") throw new Error("No ranges");
  const { ranges } = summary.distribution;
  return {
    length: ranges.length,
    filled: ranges.filter(({ count }) => count > 0),
  };
};

const groupBy = (unit: "month" | "year", column = "At"): Step => ({
  kind: "group",
  by: [{ column, unit }],
  aggregates: [{ name: "Total", column: "Sales", aggregation: "sum" }],
});

describe("filter", () => {
  const base = { kind: "filter" } as const;

  test("by exact values, where a negative one keeps the empty cells", async () => {
    const city = { ...base, column: "City", values: ["Lima", "Cusco"] };
    expect(await keep({ ...city, operator: "is" })).toEqual([10, 20, null, 60]);
    expect(await keep({ ...city, operator: "is-not" })).toEqual([4, 8, 5]);
    expect(
      await keep({ ...base, column: "Sales", operator: "is", values: [4, 5] }),
    ).toEqual([4, 5]);
  });

  test("by part of a text, without case or accents", async () => {
    const city = { ...base, column: "City", text: "ANC" };
    expect(await keep({ ...city, operator: "contains" })).toEqual([4, 8]);
    expect(await keep({ ...city, operator: "does-not-contain" })).toEqual([
      10,
      20,
      null,
      5,
      60,
    ]);
    // In SQL patterns these characters mean something else.
    for (const text of ["%", "*", "_", "' OR 1=1 --"])
      expect(
        // oxlint-disable-next-line no-await-in-loop
        await keep({ ...city, operator: "contains", text }),
      ).toEqual([]);
  });

  test("by size and by emptiness", async () => {
    const sales = { ...base, column: "Sales" };
    expect(await keep({ ...sales, operator: "less", value: 8 })).toEqual([
      4, 5,
    ]);
    expect(await keep({ ...sales, operator: "at-most", value: 8 })).toEqual([
      4, 8, 5,
    ]);
    expect(await keep({ ...sales, operator: "greater", value: 20 })).toEqual([
      60,
    ]);
    expect(await keep({ ...sales, operator: "at-least", value: 20 })).toEqual([
      20, 60,
    ]);
    expect(await keep({ ...sales, operator: "is-empty" })).toEqual([null]);
    expect(
      await keep({ ...base, column: "City", operator: "is-not-empty" }),
    ).toEqual([10, 4, 20, null, 8, 60]);
  });

  test("a day includes all its hours", async () => {
    const dataset = createDataset(
      [{ name: "At", type: "date" }],
      [
        ["2026-01-01T23:59:00"],
        ["2026-01-02T00:00:00"],
        ["2026-01-02T18:30:00"],
        ["2026-01-03T00:00:00"],
      ],
    );
    const at = { ...base, column: "At" };
    const day = "2026-01-02";
    const count = async (step: Step) => (await run(dataset, [step])).length;
    expect(await count({ ...at, operator: "is", values: [day] })).toBe(2);
    expect(await count({ ...at, operator: "at-most", value: day })).toBe(3);
    expect(await count({ ...at, operator: "greater", value: day })).toBe(1);
    expect(
      await count({
        ...at,
        operator: "is",
        values: ["2026-01-01T23:59:00", "2026-01-03"],
      }),
    ).toBe(2);
  });
});

describe("sort", () => {
  test("empty values go last in both directions, and ties keep their order", async () => {
    const dataset = createSales();
    const cities = async (direction: "ascending" | "descending") =>
      (await run(dataset, [sortBy("City", direction)])).map(
        ([city, sales]) => `${city} ${sales}`,
      );
    const lima = ["Lima 10", "Lima 20", "Lima 60"];
    const ancash = ["Áncash 4", "Áncash 8"];
    expect(await cities("ascending")).toEqual([
      ...ancash,
      "Cusco null",
      ...lima,
      "null 5",
    ]);
    expect(await cities("descending")).toEqual([
      ...lima,
      "Cusco null",
      ...ancash,
      "null 5",
    ]);
  });

  test("a later sort rules over an earlier one", async () => {
    const rows = await run(createSales(), [
      sortBy("Sales", "descending"),
      sortBy("City"),
    ]);
    expect(rows.map(([, sales]) => sales)).toEqual([8, 4, null, 60, 20, 10, 5]);
  });
});

describe("group", () => {
  test("every aggregation ignores empty values", async () => {
    const aggregations = [
      "sum",
      "average",
      "count",
      "min",
      "max",
      "median",
    ] as const;
    const step: Step = {
      kind: "group",
      by: [{ column: "City", unit: null }],
      aggregates: [
        ...aggregations.map((aggregation) => ({
          name: aggregation,
          column: "Sales",
          aggregation,
        })),
        { name: "rows", column: null, aggregation: "count" },
      ],
    };
    expect(await run(createSales(), [step])).toEqual([
      ["Lima", 90, 30, 3, 10, 60, 20, 3],
      ["Áncash", 12, 6, 2, 4, 8, 6, 2],
      ["Cusco", null, null, 0, null, null, null, 1],
      [null, 5, 5, 1, 5, 5, 5, 1],
    ]);
  });

  test("by a column that is not the first one", async () => {
    const step: Step = {
      kind: "group",
      by: [{ column: "Day", unit: null }],
      aggregates: [
        { name: "Cities", column: "City", aggregation: "count" },
        { name: "Sales", column: "Sales", aggregation: "sum" },
      ],
    };
    const rows = await run(createSales(), [step, sortBy("Sales")]);
    expect(rows.slice(0, 2)).toEqual([
      ["2026-01-02", 1, 4],
      ["2026-01-06", 0, 5],
    ]);
  });

  test("dates by month or year, with and without time", async () => {
    const dataset = createDataset(
      [
        { name: "At", type: "date" },
        { name: "Sales", type: "number" },
      ],
      [
        ["2025-12-31", 1],
        ["2026-01-01T00:00:00", 2],
        ["2026-02-01T01:00:00.500Z", 4],
        [null, 8],
        ["2026-02-01", 16],
      ],
    );
    expect(await run(dataset, [groupBy("month")])).toEqual([
      ["2025-12-01", 1],
      ["2026-01-01", 6],
      [null, 8],
      ["2026-02-01", 16],
    ]);
    expect(await run(dataset, [groupBy("year"), sortBy("At")])).toEqual([
      ["2025-01-01", 1],
      ["2026-01-01", 22],
      [null, 8],
    ]);
    expect(engine.columnsOf(dataset, [groupBy("year")])[0]?.type).toBe("date");
    expect(() => engine.columnsOf(dataset, [groupBy("year", "Sales")])).toThrow(
      StepError,
    );
  });

  test("without columns to group by there is one total, even with no rows", async () => {
    const total: Step = {
      kind: "group",
      by: [],
      aggregates: [
        { name: "Total", column: "Sales", aggregation: "sum" },
        { name: "First", column: "Day", aggregation: "min" },
      ],
    };
    expect(await run(createSales(), [total])).toEqual([[107, "2026-01-01"]]);
    const none: Step = {
      kind: "filter",
      column: "Sales",
      operator: "greater",
      value: 1000,
    };
    expect(await run(createSales(), [none, total])).toEqual([[null, null]]);
  });

  test("repeated names and aggregates without a column are rejected", () => {
    const sum = { name: "City", column: "Sales", aggregation: "sum" };
    const group = { kind: "group", by: [{ column: "City", unit: null }] };
    for (const step of [
      { ...group, aggregates: [sum] },
      { ...group, by: [], aggregates: [] },
      { ...group, aggregates: [{ ...sum, name: "Total", column: null }] },
    ])
      expect(stepsSchema.safeParse([step]).success).toBe(false);
  });
});

describe("steps together", () => {
  const steps: Step[] = [
    { kind: "filter", column: "Sales", operator: "greater", value: 4 },
    {
      kind: "group",
      by: [{ column: "City", unit: null }],
      aggregates: [{ name: "Total", column: "Sales", aggregation: "sum" }],
    },
    { kind: "filter", column: "Total", operator: "at-least", value: 8 },
    sortBy("Total"),
  ];

  test("each one works on the result of the previous one", async () => {
    const dataset = createSales();
    const before = await run(dataset, []);
    expect(await run(dataset, steps)).toEqual([
      ["Áncash", 8],
      ["Lima", 90],
    ]);
    expect(engine.columnsOf(dataset, steps)).toEqual([
      { name: "City", type: "place" },
      { name: "Total", type: "number" },
    ]);
    expect(await run(dataset, steps)).toEqual(await run(dataset, steps));
    expect(await run(dataset, [])).toEqual(before);
  });

  test("pages cover every row once, also when all are tied", async () => {
    const rows = Array.from({ length: 25 }, (_, index) => ["same", index]);
    const dataset = createDataset(
      [
        { name: "Name", type: "text" },
        { name: "Index", type: "number" },
      ],
      rows,
    );
    const pages = await Promise.all(
      [0, 10, 20].map((offset) =>
        engine.readRows(dataset, [sortBy("Name")], { offset, limit: 10 }),
      ),
    );
    expect(pages.flatMap(({ items }) => items)).toEqual(rows);
    expect(pages.map(({ total }) => total)).toEqual([25, 25, 25]);
  });

  test("a step that does not fit says which one and why", () => {
    const dataset = createSales();
    const problem = (step: Step) => {
      try {
        engine.columnsOf(dataset, [sortBy("City"), step]);
      } catch (error) {
        if (error instanceof StepError)
          return [error.reason, error.column, error.step];
      }
      return null;
    };
    const filter = { kind: "filter" } as const;
    expect(problem(sortBy("Gone"))).toEqual(["missing-column", "Gone", 1]);
    for (const step of [
      { ...filter, column: "City", operator: "less", value: "M" },
      { ...filter, column: "City", operator: "is", values: [1] },
      { ...filter, column: "City", operator: "less", value: 1 },
    ] satisfies Step[])
      expect(problem(step)).toEqual(["wrong-type", "City", 1]);
    expect(
      problem({ ...filter, column: "Sales", operator: "contains", text: "1" }),
    ).toEqual(["wrong-type", "Sales", 1]);
    expect(
      problem({
        kind: "group",
        by: [],
        aggregates: [{ name: "Sum", column: "City", aggregation: "sum" }],
      }),
    ).toEqual(["wrong-type", "City", 1]);
  });
});

test("instants are analyzed in the time zone of the user", async () => {
  const dataset = createDataset(
    [{ name: "At", type: "date" }],
    // In Lima: January 31 at 20:00, and February 1 at 00:00.
    [["2026-02-01T01:00:00Z"], ["2026-02-01T05:00:00Z"]],
  );
  expect(await run(dataset, [])).toEqual([
    ["2026-01-31T20:00:00"],
    ["2026-02-01T00:00:00"],
  ]);
  const day: Step = {
    kind: "filter",
    column: "At",
    operator: "is",
    values: ["2026-01-31"],
  };
  expect(await run(dataset, [day])).toEqual([["2026-01-31T20:00:00"]]);
  expect(await engine.summarizeColumn(dataset, [day], "At")).toMatchObject({
    rowCount: 1,
    minimum: "2026-01-31T20:00:00",
    median: "2026-01-31T20:00:00",
  });
});

describe("column summary", () => {
  test("numbers", async () => {
    const summary = await summarize("number", [0, 1, null, 2, 40]);
    expect(summary).toMatchObject({
      rowCount: 5,
      emptyCount: 1,
      minimum: 0,
      median: 1.5,
      maximum: 40,
    });
    expect(rangesOf(summary)).toEqual({
      length: 20,
      filled: [
        { from: 0, to: 2, count: 2 },
        { from: 2, to: 4, count: 1 },
        { from: 38, to: 40, count: 1 },
      ],
    });
  });

  test("a single value and an empty column", async () => {
    expect(rangesOf(await summarize("number", [7, 7]))).toEqual({
      length: 1,
      filled: [{ from: 7, to: 7, count: 2 }],
    });
    expect(await summarize("number", [null])).toEqual({
      name: "A",
      type: "number",
      rowCount: 1,
      emptyCount: 1,
      minimum: null,
      median: null,
      maximum: null,
      distribution: { kind: "ranges", ranges: [] },
    });
  });

  test("dates are divided in whole days, and keep how they are written", async () => {
    const days = await summarize("date", [
      "2026-01-01",
      "2026-01-01",
      "2026-01-03",
      "2026-01-04",
    ]);
    expect(days).toMatchObject({
      minimum: "2026-01-01",
      median: "2026-01-01",
      maximum: "2026-01-04",
    });
    expect(rangesOf(days)).toEqual({
      length: 4,
      filled: [
        { from: "2026-01-01", to: "2026-01-02", count: 2 },
        { from: "2026-01-03", to: "2026-01-04", count: 1 },
        { from: "2026-01-04", to: "2026-01-04", count: 1 },
      ],
    });
    const hours = await summarize("date", [
      "2026-01-01T00:00:00",
      "2026-01-01T20:00:00",
    ]);
    expect(rangesOf(hours).filled).toEqual([
      {
        from: "2026-01-01T00:00:00.000",
        to: "2026-01-01T01:00:00.000",
        count: 1,
      },
      { from: "2026-01-01T19:00:00.000", to: "2026-01-01T20:00:00", count: 1 },
    ]);
  });

  test("texts show the most repeated values, after the steps", async () => {
    const summary = await engine.summarizeColumn(
      createSales(),
      [{ kind: "filter", column: "Sales", operator: "less", value: 60 }],
      "City",
    );
    expect(summary).toMatchObject({
      rowCount: 5,
      emptyCount: 1,
      minimum: null,
      distribution: {
        kind: "values",
        values: [
          { value: "Lima", count: 2 },
          { value: "Áncash", count: 2 },
        ],
        distinctCount: 2,
      },
    });
    expect(await engine.summarizeColumn(createSales(), [], "Gone")).toBeNull();
  });
});

const text = (values: Cell[], name = "A") =>
  createDataset(
    [{ name, type: "text" }],
    values.map((value) => [value]),
  );

describe("column types", () => {
  const hints = { decimal: "point", dayFirst: true } as const;
  test("a column is read with the format most of its values have", async () => {
    const dataset = text(["1,5", "12,25", "3", "n/d", null]);
    const retyped = await engine.retype(dataset, "A", "number", hints);
    expect(retyped?.unread).toBe(1);
    const changed = retyped?.dataset ?? dataset;
    expect(changed.columns).toEqual([
      { name: "A", type: "number", readAs: "number-comma" },
    ]);
    expect(await run(changed, [sortBy("A", "descending")])).toEqual([
      [12.25],
      [3],
      [1.5],
      [null],
      [null],
    ]);
    // What was imported is still there.
    const back = await engine.retype(changed, "A", "text", hints);
    expect(back?.unread).toBe(0);
    expect(await run(back?.dataset ?? dataset, [])).toEqual(
      await run(dataset, []),
    );
  });

  test("a type no value fits is refused, and the hint decides a tie", async () => {
    expect(
      await engine.retype(text(["Lima", "Cusco"]), "A", "number", hints),
    ).toBeNull();
    const tie = await engine.retype(text(["1,234"]), "A", "number", hints);
    expect(tie?.dataset.columns[0]?.readAs).toBe("number-point");
  });

  test("a new import keeps the types it can", async () => {
    const previous = createDataset(
      [
        { name: "Sales", type: "number" },
        { name: "City", type: "place" },
        { name: "Gone", type: "date" },
      ],
      [],
    );
    const next = createDataset(
      [
        { name: "City", type: "text" },
        { name: "Sales", type: "text" },
      ],
      [
        ["Lima", "10"],
        ["Cusco", "ten"],
      ],
    );
    const kept = await engine.keepTypes(previous, next, hints);
    expect(kept.columns).toEqual([
      { name: "City", type: "place" },
      { name: "Sales", type: "number", readAs: "number-point" },
    ]);
  });
});

const values = (search?: string, limit?: number) =>
  engine.listValues(createSales(), [], "City", { search, limit });

test("the values of a column are listed once, in order and by pages", async () => {
  expect(await values()).toEqual({
    items: ["Áncash", "Cusco", "Lima"],
    offset: 0,
    total: 3,
  });
  expect((await values("ANC")).items).toEqual(["Áncash"]);
  expect(await values("", 1)).toMatchObject({ items: ["Áncash"], total: 3 });
});

test("pages far from the start of a sorted table are the same", async () => {
  const total = 100_400;
  const dataset = createDataset([{ name: "A", type: "number" }], []);
  sqlite.run(
    `WITH RECURSIVE n(i) AS (SELECT 0 UNION ALL SELECT i + 1 FROM n WHERE i < ${total - 1})
     INSERT INTO rows_${dataset.rowsId.replaceAll("-", "")} SELECT i FROM n`,
  );
  const page = await engine.readRows(
    dataset,
    [
      { kind: "filter", column: "A", operator: "at-least", value: 100 },
      sortBy("A", "descending"),
    ],
    { offset: 100_200, limit: 200 },
  );
  expect(page.total).toBe(total - 100);
  expect(page.items.map(([value]) => value)).toEqual(
    Array.from({ length: 100 }, (_, index) => 199 - index),
  );
});
