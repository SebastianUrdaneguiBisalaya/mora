import { describe, expect, test } from "bun:test";

import {
  type Dataset,
  type Piece,
  type Profile,
  stored,
  utcNow,
} from "./index";

const id = () => crypto.randomUUID();
const now = utcNow();

const profile: Profile = {
  firstName: "Ana",
  lastName: "Quispe",
  photoId: null,
  language: "es",
  appearance: "system",
  numberFormat: "comma-dot",
  timeZone: "America/Lima",
  timeFormat: "24h",
  createdAt: now,
  updatedAt: now,
};

const dataset: Dataset = {
  id: id(),
  name: "sales.xlsx",
  source: {
    kind: "file",
    path: "/data/sales.xlsx",
    format: "excel",
    sheet: "2025",
    sheets: ["2025"],
    sizeInBytes: 2048,
    modifiedAt: now,
  },
  columns: [
    { name: "Month", type: "date" },
    { name: "Sales", type: "number" },
  ],
  rowsId: id(),
  rowCount: 12,
  importedAt: now,
};

const chartPiece: Piece = {
  id: id(),
  projectId: id(),
  name: "Chart 1",
  format: { kind: "x" },
  frame: { x: -40, y: 0, width: 1600, height: 900 },
  content: {
    kind: "chart",
    title: "Sales grew",
    subtitle: "",
    source: "",
    showLogo: true,
    chart: {
      type: "line",
      datasetId: dataset.id,
      encodings: {
        x: { column: "Month", aggregation: null },
        y: { column: "Sales", aggregation: "sum" },
      },
      options: { includeZero: true },
    },
    notes: [
      {
        id: id(),
        text: "Best month",
        anchor: { Month: "2025-12" },
        offset: { x: 24, y: -16 },
        connector: "curved",
      },
    ],
    style: { lineWidth: 3 },
  },
  createdAt: now,
  updatedAt: now,
};

/** Writes the envelope by hand, as damaged or outdated data would come. */
const json = (data: unknown) => JSON.stringify({ version: 1, data });

describe("stored models", () => {
  test("a chart piece and a composition survive being stored", () => {
    const { kind: _, ...chart } = chartPiece.content;
    const composition = {
      ...chartPiece,
      format: { kind: "custom", size: { width: 800, height: 600 } },
      content: {
        kind: "composition",
        elements: [
          { ...chart, kind: "chart", id: id(), frame: chartPiece.frame },
          {
            kind: "text",
            id: id(),
            frame: chartPiece.frame,
            text: "Report",
            role: "title",
          },
        ],
      },
    };
    expect(stored.piece.parse(stored.piece.serialize(chartPiece))).toEqual(
      chartPiece,
    );
    expect(
      stored.piece.parse(
        JSON.stringify({ version: stored.piece.version, data: composition }),
      ) as unknown,
    ).toEqual(composition);
  });

  test("pieces stored before they had names have none", () => {
    const { name: _, ...unnamed } = chartPiece;
    expect(stored.piece.parse(json(unnamed))).toEqual({
      ...chartPiece,
      name: null,
    });
  });

  test("dates with an offset are rejected", () => {
    expect(stored.profile.parse(json(profile))).toEqual(profile);
    for (const createdAt of ["2025-12-01T10:00:00-05:00", "2025-12-01"])
      expect(() =>
        stored.profile.parse(json({ ...profile, createdAt })),
      ).toThrow();
  });

  test("unknown time zones and fixed offsets are rejected", () => {
    for (const timeZone of ["America/Nowhere", "-05:00", ""])
      expect(() =>
        stored.profile.parse(json({ ...profile, timeZone })),
      ).toThrow();
  });

  test("projects stored before the steps and theme drafts existed have none", () => {
    const project = {
      id: id(),
      name: "Sales",
      brandId: null,
      theme: { origin: "mora", key: "editorial" },
      datasetIds: [dataset.id],
      createdAt: now,
      updatedAt: now,
    };
    expect(stored.project.parse(json(project)) as unknown).toEqual({
      ...project,
      steps: {},
      themeDraft: null,
    });
  });

  test("themes stored before they could start from the library have none", () => {
    const theme = {
      id: id(),
      name: "Mine",
      tokens: {
        seriesColors: ["#b3261e"],
        background: "#ffffff",
        textColor: "#171717",
        gridColor: "#e5e5e5",
        titleFont: "DM Sans",
        textFont: "Manrope",
        grid: "horizontal",
        lineWidth: 3,
        directLabels: true,
      },
      createdAt: now,
      updatedAt: now,
    };
    expect(stored.theme.parse(json(theme)) as unknown).toEqual({
      ...theme,
      library: null,
    });
  });

  test("datasets stored before the sheets were listed have the one that was read", () => {
    const { source, ...rest } = dataset;
    if (source.kind !== "file") throw new Error("Not a file");
    const { sheets: _, ...file } = source;
    expect(stored.dataset.parse(json({ ...rest, source: file }))).toEqual(
      dataset,
    );
    const pasted = { ...rest, source: { kind: "pasted" } };
    expect(stored.dataset.parse(json(pasted)) as unknown).toEqual(pasted);
  });

  test("repeated column names are rejected", () => {
    expect(stored.dataset.parse(json(dataset))).toEqual(dataset);
    const columns = [...dataset.columns, { name: "Sales", type: "text" }];
    expect(() => stored.dataset.parse(json({ ...dataset, columns }))).toThrow();
  });
});
