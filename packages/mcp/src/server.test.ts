import { Database as Sqlite } from "bun:sqlite";
import { beforeEach, describe, expect, test } from "bun:test";

import { z } from "zod";

import { moraThemes } from "@mora/chart-themes";
import type {
  AgentActivity,
  AgentSettings,
  Dataset,
  Project,
} from "@mora/core";
import { createDataEngine } from "@mora/data-engine";
import { type Database, type Draft, openDatabase } from "@mora/database";
import { createTestDriver } from "@mora/database/testing";

import type { AgentHost, ExportRequest, ImportRequest } from "./host";
import { MAX_REPORT_CHARTS, MAX_TABLE_TEXT, pathSchema } from "./inputs";
import { createAgentHandler } from "./server";

let sqlite: Sqlite;
let db: Database;
let project: Project;
let dataset: Dataset;
let activity: AgentActivity[];
let imports: ImportRequest[];
let exported: ExportRequest[];
let images: string[];
let handle: (request: Request) => Promise<Response>;

const IMAGE = "00000000-0000-4000-8000-000000000001";
const NEW_IMAGE = "00000000-0000-4000-8000-000000000002";
const LOGO = { width: 64, height: 64 };

/** An application that does what the tools ask, without an interface. */
const createHost = (): AgentHost => {
  const driver = createTestDriver(sqlite);
  return {
    database: () => Promise.resolve(db),
    engine: () => createDataEngine(driver, "America/Lima"),
    nameOf: ({ name }) => name ?? "Chart",
    createProject: (name) => db.projects.create({ ...draftProject, name }),
    importTable: (request) => {
      imports.push(request);
      return Promise.resolve(dataset);
    },
    createPiece: ({ name, ...piece }) =>
      db.pieces.create({
        ...piece,
        name: name ?? "Chart 1",
        frame: { x: 0, y: 0, width: 800, height: 450 },
      }),
    reportStyle: () =>
      Promise.resolve({
        tokens: moraThemes.report,
        brand: { name: "Kallpa", logo: { imageId: IMAGE, size: LOGO } },
        source: "Own records",
      }),
    addImage: (path) => {
      images.push(path);
      return Promise.resolve(NEW_IMAGE);
    },
    updatePiece: async ({ id }, { content, ...changes }) => {
      const current = await db.pieces.get(id);
      if (!current) throw new Error("Missing piece");
      return db.pieces.update(id, {
        ...changes,
        ...(content && { content: content(current.content) }),
      });
    },
    deletePiece: ({ id }) => db.pieces.delete(id),
    exportPieces: (request) => {
      exported.push(request);
      return Promise.resolve(
        request.pieces.map(({ id }) => ({ name: id, status: "written" })),
      );
    },
    record: (one) => {
      activity.push(one);
      return Promise.resolve();
    },
  };
};

const draftProject: Draft<Project> = {
  name: "Sales",
  brandId: null,
  theme: { origin: "mora", key: "editorial" },
  themeDraft: null,
  datasetIds: [],
  steps: {},
};

const replySchema = z.object({
  result: z.record(z.string(), z.unknown()).optional(),
  error: z.object({ message: z.string() }).optional(),
});
const resultSchema = z.object({
  content: z.tuple([z.object({ text: z.string() })]),
  isError: z.boolean().optional(),
});

/** Sends a message as agents do, and reads the answer, alone or in a stream. */
const send = async (method: string, params: object) => {
  const response = await handle(
    new Request("http://127.0.0.1/mcp", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }),
  );
  const text = await response.text();
  const data = /^data: (.+)$/m.exec(text)?.[1] ?? text;
  return replySchema.parse(JSON.parse(data));
};

const use = async (name: string, input: object) => {
  const { result, error } = await send("tools/call", {
    name,
    arguments: input,
  });
  if (error) return { isError: true, text: error.message };
  const { content, isError = false } = resultSchema.parse(result);
  return { isError, text: content[0].text };
};

/** The answer of a tool that must work. */
const ask = async <Schema extends z.ZodType>(
  name: string,
  input: object,
  schema: Schema,
) => {
  const { isError, text } = await use(name, input);
  if (isError) throw new Error(text);
  return schema.parse(JSON.parse(text));
};

const allow = (changes: Partial<AgentSettings>) =>
  db.agents.updateSettings(changes);

const pieceSchema = z.looseObject({
  pieceId: z.string(),
  name: z.string(),
  title: z.string(),
  chart: z.looseObject({
    type: z.string(),
    encodings: z.record(
      z.string(),
      z.object({ column: z.string(), aggregation: z.string().nullable() }),
    ),
    options: z.record(z.string(), z.unknown()),
  }),
});

const createChart = (input: object = {}) =>
  ask(
    "create_chart",
    { projectId: project.id, datasetId: dataset.id, ...input },
    pieceSchema,
  );

const reportSchema = z.object({
  pieceId: z.string(),
  kind: z.literal("composition"),
  format: z.object({ kind: z.literal("a4") }),
  size: z.object({ width: z.number(), height: z.number() }),
  elements: z.array(
    z.looseObject({
      elementId: z.string(),
      kind: z.string(),
      role: z.string().optional(),
      text: z.string().optional(),
      title: z.string().optional(),
      alternativeText: z.string().optional(),
      chart: z.looseObject({ type: z.string() }).optional(),
      frame: z.object({
        x: z.number(),
        y: z.number(),
        width: z.number(),
        height: z.number(),
      }),
    }),
  ),
});
type Report = z.infer<typeof reportSchema>;

const reportOf = (changes: object = {}) => ({
  projectId: project.id,
  title: "The south sells more",
  introduction: "It sold five of every eight.",
  charts: [
    { datasetId: dataset.id, title: "By region" },
    { datasetId: dataset.id, title: "Share", type: "pie" },
  ],
  ...changes,
});

const createReport = (changes?: object) =>
  ask("create_report", reportOf(changes), reportSchema);

const elementOf = ({ elements }: Report, kind: string, role?: string) => {
  const item = elements.find(
    (one) => one.kind === kind && (!role || one.role === role),
  );
  if (!item) throw new Error(`No ${kind}`);
  return item;
};

const isValid = (path: string) => pathSchema.safeParse(path).success;

beforeEach(async () => {
  sqlite = new Sqlite(":memory:", { strict: true });
  db = await openDatabase(createTestDriver(sqlite));
  [activity, imports, exported, images] = [[], [], [], []];
  project = await db.projects.create(draftProject);
  const rowsId = crypto.randomUUID();
  const table = `rows_${rowsId.replaceAll("-", "")}`;
  sqlite.run(`CREATE TABLE ${table} (c0, c1)`);
  sqlite.run(`INSERT INTO ${table} VALUES ('North', 3), ('South', 5)`);
  dataset = await db.datasets.createInProject(project.id, {
    name: "regions.csv",
    source: { kind: "pasted" },
    columns: [
      { name: "Region", type: "text" },
      { name: "Sales", type: "number" },
    ],
    rowsId,
    rowCount: 2,
    importedAt: "2026-01-02T00:00:00.000Z",
  });
  handle = createAgentHandler(createHost());
  await allow({ connect: true });
});

describe("protocol", () => {
  test("introduces itself and lists its tools", async () => {
    const { result } = await send("initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "test", version: "1" },
    });
    expect(result?.serverInfo).toMatchObject({ name: "mora" });

    const list = await send("tools/list", {});
    const { tools } = z
      .object({
        tools: z.array(
          z.object({
            name: z.string(),
            inputSchema: z.looseObject({ type: z.literal("object") }),
            annotations: z.object({ destructiveHint: z.boolean() }),
          }),
        ),
      })
      .parse(list.result);
    expect(tools.map(({ name }) => name)).toContain("create_chart");
    expect(
      tools
        .filter(({ annotations }) => annotations.destructiveHint)
        .map(({ name }) => name),
    ).toEqual(["delete_piece"]);
  });
});

describe("permissions", () => {
  test("deleting is off until the user allows it", async () => {
    const { pieceId } = await createChart();
    const denied = await use("delete_piece", { pieceId });
    expect(denied.isError).toBe(true);
    expect(denied.text).toContain("does not allow deleting pieces");
    expect(await db.pieces.get(pieceId)).not.toBeNull();

    await allow({ delete: true });
    expect((await use("delete_piece", { pieceId })).isError).toBe(false);
    expect(await db.pieces.get(pieceId)).toBeNull();
  });

  test("each one stops its tools", async () => {
    const { pieceId } = await createChart();
    const projectId = project.id;
    const report = await createReport();
    const title = elementOf(report, "text", "title");
    const move = { elementId: title.elementId, frame: { x: 100 } };
    const photo = {
      pieceId: report.pieceId,
      elementId: elementOf(report, "image").elementId,
      path: "/a/b.png",
    };
    const calls = [
      ["readFiles", "import_file", { projectId, path: "/a/b.csv" }],
      ["edit", "create_project", { name: "New" }],
      ["edit", "add_table", { projectId, name: "T", text: "a\n1" }],
      ["edit", "edit_piece", { pieceId, title: "New" }],
      ["edit", "create_report", reportOf()],
      ["edit", "edit_elements", { pieceId: report.pieceId, changes: [move] }],
      ["edit", "replace_image", photo],
      ["readFiles", "replace_image", photo],
      [
        "export",
        "export_pieces",
        { projectId, pieceIds: [pieceId], folder: "/a" },
      ],
      ["connect", "list_projects", {}],
    ] as const;
    for (const [permission, tool, input] of calls) {
      // One after the other, because they share the permissions.
      // oxlint-disable no-await-in-loop
      await allow({ [permission]: false });
      expect(await use(tool, input)).toMatchObject({ isError: true });
      await allow({ [permission]: true });
      expect(await use(tool, input)).toMatchObject({ isError: false });
      // oxlint-enable no-await-in-loop
    }
  });
});

describe("limits", () => {
  test("lists come in pages", async () => {
    for (const name of ["Two", "Three"])
      // In order, because the last one goes first.
      // oxlint-disable-next-line no-await-in-loop
      await db.projects.create({ ...draftProject, name });
    const schema = z.object({
      items: z.array(z.unknown()),
      total: z.number(),
      nextOffset: z.number().nullable(),
    });
    const first = await ask("list_projects", { limit: 2 }, schema);
    expect(first).toMatchObject({ total: 3, nextOffset: 2 });
    const last = await ask("list_projects", { limit: 2, offset: 2 }, schema);
    expect(last.items).toHaveLength(1);
    expect(last.nextOffset).toBeNull();
    expect((await use("list_projects", { limit: 201 })).isError).toBe(true);

    const input = { projectId: project.id, datasetId: dataset.id, limit: 1 };
    const rows = await ask("read_rows", input, schema);
    expect(rows).toEqual({ items: [["North", 3]], total: 2, nextOffset: 1 });
  });

  test("refuses what is not valid", async () => {
    const projectId = project.id;
    const wrong = [
      ["create_project", { name: " " }],
      ["create_project", { name: "A", other: 1 }],
      ["list_pieces", { projectId: "1; DROP TABLE pieces" }],
      [
        "add_table",
        { projectId, name: "T", text: "a".repeat(MAX_TABLE_TEXT + 1) },
      ],
      ["import_file", { projectId, path: "../secret.csv" }],
    ] as const;
    const results = await Promise.all(
      wrong.map(([tool, input]) => use(tool, input)),
    );
    expect(results.map(({ isError }) => isError)).toEqual(
      wrong.map(() => true),
    );
    expect(imports).toEqual([]);
    expect(activity).toEqual([]);
  });

  test("only takes absolute paths of this computer", () => {
    expect(
      ["/Users/a/b.csv", "C:\\Users\\b.csv", "d:/b.csv"].every(isValid),
    ).toBe(true);
    expect(
      [
        "b.csv",
        "~/b.csv",
        "\\\\server\\b.csv",
        "//server/b.csv",
        "C:b.csv",
        "file:///b.csv",
        "/a\0.csv",
      ].some(isValid),
    ).toBe(false);
  });
});

describe("charts", () => {
  test("chooses what the agent does not say", async () => {
    const { chart, name } = await createChart({ title: "Sales" });
    expect(name).toBe("Chart 1");
    expect(chart.type).toBe("bar");
    const columns = Object.values(chart.encodings).map(({ column }) => column);
    expect(columns.toSorted()).toEqual(["Region", "Sales"]);
    expect(activity).toEqual([
      { kind: "piece-created", name: "Chart 1", project: "Sales" },
    ]);
  });

  test("does not store a chart that cannot be drawn", async () => {
    const base = { projectId: project.id, datasetId: dataset.id, type: "bar" };
    const wrong = [
      { encodings: { x: { column: "Nothing" }, y: { column: "Sales" } } },
      { encodings: { x: { column: "Region" } } },
      { encodings: { goal: { column: "Sales" } } },
      { options: { nothing: true } },
      { type: "candlestick" },
    ];
    const results = await Promise.all(
      wrong.map((input) => use("create_chart", { ...base, ...input })),
    );
    expect(results.every(({ isError }) => isError)).toBe(true);
    expect(results[0]?.text).toContain('"Region" (text), "Sales" (number)');
    expect(await db.pieces.listByProject(project.id)).toEqual([]);
  });

  test("does not use a table of another project", async () => {
    const other = await db.projects.create({ ...draftProject, name: "Other" });
    const input = { projectId: other.id, datasetId: dataset.id };
    expect((await use("create_chart", input)).isError).toBe(true);
    expect((await use("read_rows", input)).isError).toBe(true);
  });

  test("edits only what is given", async () => {
    const before = await createChart({
      title: "Old",
      encodings: {
        x: { column: "Region" },
        y: { column: "Sales", aggregation: "max" },
      },
      type: "bar",
      options: { showValues: true },
    });
    const { pieceId } = before;
    const titled = await ask(
      "edit_piece",
      { pieceId, title: "New" },
      pieceSchema,
    );
    expect(titled).toEqual({ ...before, title: "New" });

    const changed = await ask(
      "edit_piece",
      { pieceId, type: "lollipop" },
      pieceSchema,
    );
    expect(changed.title).toBe("New");
    expect(changed.chart.type).toBe("lollipop");
    expect(changed.chart.encodings).toEqual(before.chart.encodings);
    expect((await use("edit_piece", { pieceId })).isError).toBe(true);
  });
});

describe("reports", () => {
  test("join a title, texts and charts in a page", async () => {
    const report = await createReport();
    const texts = report.elements.flatMap(({ text }) => text ?? []);
    for (const text of ["The south sells more", "Kallpa", "Own records"])
      expect(texts).toContain(text);
    const charts = report.elements.filter(({ kind }) => kind === "chart");
    expect(charts.map(({ title }) => title)).toEqual(["By region", "Share"]);
    expect(charts[1]?.chart?.type).toBe("pie");
    for (const { frame } of report.elements)
      expect(frame.y + frame.height).toBeLessThanOrEqual(report.size.height);

    const { pieceId } = report;
    expect(await ask("get_piece", { pieceId }, reportSchema)).toEqual(report);
    const list = await use("list_pieces", { projectId: project.id });
    expect(list.text).not.toContain("The south sells more");
    expect(activity.map(({ kind }) => kind)).toEqual(["piece-created"]);
  });

  test("are not stored if something is wrong", async () => {
    const chart = { datasetId: dataset.id };
    const other = await db.projects.create({ ...draftProject, name: "Other" });
    const wrong = [
      { title: "" },
      { charts: [] },
      { charts: Array.from({ length: MAX_REPORT_CHARTS + 1 }, () => chart) },
      { charts: [chart, { ...chart, type: "candlestick" }] },
      { projectId: other.id },
      { introduction: "a".repeat(3001) },
      // Each limit is respected, but together they do not fit.
      {
        introduction: "long words ".repeat(270),
        closing: { title: "End", text: "long words ".repeat(270) },
        charts: Array.from({ length: MAX_REPORT_CHARTS }, () => chart),
      },
    ];
    const results = await Promise.all(
      wrong.map((changes) => use("create_report", reportOf(changes))),
    );
    expect(results.map(({ isError }) => isError)).toEqual(
      wrong.map(() => true),
    );
    expect(results.at(-1)?.text).toContain("does not fit");
    expect(await db.pieces.listByProject(project.id)).toEqual([]);
  });

  test("change only the elements that are given", async () => {
    const report = await createReport();
    const body = elementOf(report, "text", "body");
    const chart = elementOf(report, "chart");
    const edited = await ask(
      "edit_elements",
      {
        pieceId: report.pieceId,
        changes: [
          {
            elementId: body.elementId,
            text: "Longer than before. ".repeat(20),
          },
          {
            elementId: chart.elementId,
            type: "lollipop",
            title: "Sales",
            frame: { width: 600 },
          },
        ],
      },
      reportSchema,
    );
    const after = new Map(edited.elements.map((one) => [one.elementId, one]));
    // Its height is the one of its new text.
    expect(after.get(body.elementId)?.frame.height).toBeGreaterThan(
      body.frame.height,
    );
    expect(after.get(chart.elementId)).toMatchObject({
      title: "Sales",
      chart: { type: "lollipop" },
      frame: { ...chart.frame, width: 600 },
    });
    const changed = new Set([body.elementId, chart.elementId]);
    const others = ({ elements }: Report) =>
      elements.filter(({ elementId }) => !changed.has(elementId));
    expect(others(edited)).toEqual(others(report));
  });

  test("do not change if one of the changes is wrong", async () => {
    const report = await createReport();
    const { pieceId } = report;
    const { elementId } = elementOf(report, "text", "title");
    const good = { elementId, text: "New" };
    const chart = elementOf(report, "chart").elementId;
    const wrong = [
      [],
      [good, good],
      [good, { elementId: chart, text: "A chart has no text" }],
      [good, { elementId: chart }],
      [good, { elementId: chart, type: "candlestick" }],
      [good, { elementId: chart, frame: { x: 5000 } }],
      [good, { elementId: chart, frame: { width: -1 } }],
      [good, { elementId: crypto.randomUUID(), title: "No" }],
    ];
    const results = await Promise.all(
      wrong.map((changes) => use("edit_elements", { pieceId, changes })),
    );
    expect(results.map(({ isError }) => isError)).toEqual(
      wrong.map(() => true),
    );
    expect(await ask("get_piece", { pieceId }, reportSchema)).toEqual(report);

    const single = await createChart();
    const input = { pieceId: single.pieceId, changes: [good] };
    expect((await use("edit_elements", input)).text).toContain("edit_piece");
    const title = { pieceId, title: "New" };
    expect((await use("edit_piece", title)).text).toContain("edit_elements");
  });

  test("replace an image, and nothing else", async () => {
    const report = await createReport();
    const { pieceId } = report;
    const { elementId } = elementOf(report, "image");
    const path = "/photos/store.png";
    await ask(
      "replace_image",
      { pieceId, elementId, path, alternativeText: "The store" },
      reportSchema,
    );
    const piece = await db.pieces.get(pieceId);
    if (piece?.content.kind !== "composition") throw new Error("No report");
    expect(piece.content.elements).toContainEqual(
      expect.objectContaining({
        id: elementId,
        imageId: NEW_IMAGE,
        alternativeText: "The store",
      }),
    );
    const { elementId: text } = elementOf(report, "text");
    const wrong = { pieceId, elementId: text, path };
    expect((await use("replace_image", wrong)).isError).toBe(true);
    expect(images).toEqual([path]);
  });
});

describe("export", () => {
  test("uses the last folder, and asks for one if there is none", async () => {
    const { pieceId } = await createChart();
    const input = { projectId: project.id, pieceIds: [pieceId] };
    expect((await use("export_pieces", input)).text).toContain("folder");

    await use("export_pieces", { ...input, folder: "/charts" });
    expect(exported).toMatchObject([{ folder: "/charts", format: "png-2x" }]);
    expect(activity.at(-1)).toEqual({
      kind: "piece-exported",
      name: "Chart 1",
      project: "Sales",
    });
  });
});
