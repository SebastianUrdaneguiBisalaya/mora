import { describe, expect, test } from "bun:test";

import { moraThemes } from "@mora/chart-themes";
import type {
  Cell,
  ChartContent,
  Format,
  Note,
  Piece,
  PieceElement,
} from "@mora/core";
import { type ChartData, textWidth } from "@mora/visualization";

import { composePiece, type PieceContext } from "./compose";
import { arrangeReport } from "./report";

const ID = "00000000-0000-4000-8000-000000000000";
const DATE = "2026-01-01T00:00:00Z";

const SALES: Record<string, number[]> = {
  "Tienda propia": [412, 398, 431, 455, 502, 488, 530, 498, 476, 491, 528, 611],
  Mayoristas: [620, 605, 642, 590, 571, 566, 549, 538, 529, 515, 508, 520],
  "En línea": [148, 163, 181, 214, 259, 271, 318, 342, 377, 421, 498, 574],
};
const salesOf = (series: Record<string, number[]>): ChartData => ({
  columns: [
    { name: "Mes", type: "date" },
    { name: "Canal", type: "text" },
    { name: "Ventas", type: "number" },
  ],
  rows: Object.entries(series).flatMap(([channel, values]) =>
    values.map((value, month): Cell[] => [
      `2025-${String(month + 1).padStart(2, "0")}-01`,
      channel,
      value,
    ]),
  ),
});

const note: Note = {
  id: ID,
  text: "La tienda en línea casi cuadruplicó sus ventas",
  anchor: { Mes: "2025-12-01", Canal: "En línea" },
  offset: { x: -220, y: 90 },
  connector: "curved",
};

const content = (changes: Partial<ChartContent> = {}): ChartContent => ({
  kind: "chart",
  title: "Las ventas en línea superaron a las mayoristas en diciembre",
  subtitle: "Ventas mensuales por canal en 2025, en miles de soles",
  source: "Fuente: registros internos de ventas",
  showLogo: true,
  chart: {
    type: "line",
    datasetId: ID,
    encodings: {
      x: { column: "Mes", aggregation: null },
      y: { column: "Ventas", aggregation: null },
      color: { column: "Canal", aggregation: null },
    },
    options: {},
  },
  notes: [note],
  style: {},
  ...changes,
});

const pieceOf = (
  format: Format,
  pieceContent: Piece["content"] = content(),
): Piece => ({
  id: ID,
  projectId: ID,
  name: null,
  format,
  frame: { x: 0, y: 0, width: 800, height: 450 },
  content: pieceContent,
  createdAt: DATE,
  updatedAt: DATE,
});

const contextOf = (data = salesOf(SALES)): PieceContext => ({
  theme: { library: null, tokens: moraThemes.corporate },
  preferences: {
    language: "es",
    numberFormat: "dot-comma",
    timeFormat: "24h",
  },
  brand: {
    name: "Kallpa Café",
    logo: {
      url: "data:image/png;base64,AA==",
      size: { width: 64, height: 64 },
    },
  },
  images: {},
  dataOf: () => data,
});

interface Box {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

const ATTRIBUTE = / ([\w-]+)="([^"]*)"/g;
const attributesOf = (tag: string) =>
  Object.fromEntries(
    [...tag.matchAll(ATTRIBUTE)].map(([, name = "", value = ""]) => [
      name,
      value,
    ]),
  );

/** Every level line of text of an SVG, where it is really drawn, in units. */
const linesOf = (svg: string): Box[] => {
  const boxes: Box[] = [];
  const stack = [{ x: 0, y: 0, look: {} as Record<string, string> }];
  for (const [, closing, name = "", tag = "", self, text = ""] of svg.matchAll(
    /<(\/?)([\w:]+)((?: [\w:-]+="[^"]*")*)(\/?)>([^<]*)/g,
  )) {
    if (closing) {
      stack.pop();
      continue;
    }
    const parent = stack.at(-1) ?? { x: 0, y: 0, look: {} };
    const own = attributesOf(tag);
    const [, moveX = 0, moveY = 0] = (
      /translate\(([-\d.]+)[, ]+([-\d.]+)\)/.exec(own.transform ?? "") ?? []
    ).map(Number);
    let x = parent.x + moveX;
    let y = parent.y + moveY;
    const look = { ...parent.look, ...own };
    if (name === "svg" && stack.length > 1) {
      // Charts are as large as their `viewBox`, so it only moves them.
      const [left = 0, top = 0] = (own.viewBox ?? "").split(" ").map(Number);
      x += Number(own.x ?? 0) - left;
      y += Number(own.y ?? 0) - top;
    }
    // The name of a vertical axis is turned, and it has its own column.
    if (text.trim() && !own.transform?.includes("rotate")) {
      const size = Number.parseFloat(look["font-size"] ?? "0");
      const width = textWidth(text, {
        fontSize: size,
        font: look["font-family"],
        fontWeight: look["font-weight"],
      });
      const anchor = { end: 1, middle: 0.5 }[look["text-anchor"] ?? ""] ?? 0;
      const isLine = name === "tspan" && own.y !== undefined;
      boxes.push({
        text,
        x: x + (isLine ? Number(own.x ?? 0) : 0) - width * anchor,
        y: y + Number(own.y ?? own.dy ?? 0) - size * 0.8,
        width,
        height: size,
      });
    }
    if (!self) stack.push({ x, y, look });
  }
  return boxes;
};

const overlap = (a: Box, b: Box) =>
  a.x < b.x + b.width &&
  b.x < a.x + a.width &&
  a.y < b.y + b.height &&
  b.y < a.y + a.height;

const textOf = (svg: string) =>
  linesOf(svg)
    .map(({ text }) => text)
    .join(" ");

const formats: Format[] = [
  { kind: "x" },
  { kind: "linkedin" },
  { kind: "instagram" },
  { kind: "a4" },
  { kind: "custom", size: { width: 600, height: 400 } },
  { kind: "custom", size: { width: 320, height: 900 } },
];

const draw = (
  notes: Note[],
  data?: ChartData,
  format: Format = { kind: "x" },
) => composePiece(pieceOf(format, content({ notes })), contextOf(data));

const connector = async (kind: Note["connector"]) => {
  const { svg } = await draw([{ ...note, connector: kind }]);
  return / d="(M[^"]*)"[^>]* stroke-width="1.25"/.exec(svg)?.[1];
};

const isOver = (a: PieceElement, b: PieceElement) =>
  overlap({ text: "", ...a.frame }, { text: "", ...b.frame });

describe("a piece with one chart", () => {
  test.each([
    [{ kind: "x" }, 1600, 900],
    [{ kind: "linkedin" }, 1200, 627],
    [{ kind: "instagram" }, 1080, 1350],
    [{ kind: "a4" }, 1240, 1754],
    [{ kind: "custom", size: { width: 600, height: 400 } }, 600, 400],
  ] as [Format, number, number][])("%j", async (format, width, height) => {
    const { svg, size, charts } = await composePiece(
      pieceOf(format),
      contextOf(),
    );
    expect(size).toEqual({ width, height });
    expect(svg).toContain(` width="${width}" height="${height}" viewBox="0 0 `);
    expect(svg).not.toMatch(/NaN|undefined|Infinity/);
    expect(charts[0]?.problems).toEqual([]);
  });

  test.each(formats)(
    "keeps every text whole and inside: %j",
    async (format) => {
      const long =
        "Una explicación larga que no cabe en una sola línea ".repeat(5);
      const { svg, scale, size } = await composePiece(
        pieceOf(
          format,
          content({ subtitle: long, source: `Fuente: ${long}`, notes: [] }),
        ),
        contextOf(),
      );
      const text = textOf(svg);
      expect(text).toContain("superaron a las mayoristas".split(" ")[0] ?? "");
      expect(text.split("explicación").length - 1).toBe(10);
      for (const { x, y, width, height } of linesOf(svg)) {
        expect(x).toBeGreaterThanOrEqual(-1);
        expect(y).toBeGreaterThanOrEqual(-1);
        expect(x + width).toBeLessThanOrEqual(size.width / scale + 1);
        expect(y + height).toBeLessThanOrEqual(size.height / scale + 1);
      }
    },
  );

  test.each(formats)("no text is over another: %j", async (format) => {
    const close = {
      "Tienda propia": [100, 200, 500],
      Mayoristas: [300, 250, 504],
      "En línea": [50, 90, 508],
    };
    for (const series of [SALES, close]) {
      // oxlint-disable-next-line no-await-in-loop
      const { svg } = await composePiece(
        pieceOf(format, content({ notes: [] })),
        contextOf(salesOf(series)),
      );
      const lines = linesOf(svg);
      for (const channel of Object.keys(series))
        expect(textOf(svg)).toContain(channel.split(" ")[0] ?? "");
      for (const [index, line] of lines.entries())
        for (const other of lines.slice(index + 1))
          expect([line.text, other.text, overlap(line, other)]).toEqual([
            line.text,
            other.text,
            false,
          ]);
    }
  });

  test("without the columns it needs, keeps its texts", async () => {
    const { svg, charts } = await composePiece(
      pieceOf({ kind: "x" }),
      contextOf({ columns: [{ name: "Mes", type: "date" }], rows: [] }),
    );
    expect(textOf(svg)).toContain("Kallpa Café");
    expect(charts[0]?.problems).not.toEqual([]);
  });

  test("writes what the user typed as text", async () => {
    const { svg } = await composePiece(
      pieceOf(
        { kind: "x" },
        content({ title: '<script>"R&D"</script>\u0000' }),
      ),
      contextOf(),
    );
    expect(svg).toContain("&lt;script&gt;&quot;R&amp;D&quot;");
    expect(svg).not.toContain("<script");
    expect(svg).not.toContain("\u0000");
  });
});

describe("notes", () => {
  test("follow their data", async () => {
    const before = await draw([note]);
    const after = await draw(
      [note],
      salesOf({
        ...SALES,
        "En línea": [...(SALES["En línea"] ?? []).slice(0, 11), 100],
      }),
    );
    const [one, other] = [before, after].map(
      ({ charts }) => charts[0]?.notes[0]?.target,
    );
    expect(one?.x).toBeCloseTo(other?.x ?? 0, -1);
    expect(other?.y).toBeGreaterThan((one?.y ?? 0) + 200);
  });

  test.each(formats)("stay inside the piece: %j", async (format) => {
    const far = { ...note, offset: { x: 5000, y: -5000 } };
    const { charts, size } = await draw([far], undefined, format);
    const frame = charts[0]?.notes[0]?.frame;
    expect(frame?.y).toBeGreaterThanOrEqual(0);
    expect((frame?.x ?? 0) + (frame?.width ?? 0)).toBeLessThanOrEqual(
      size.width,
    );
  });

  test("say when their data is no longer there", async () => {
    const rest = Object.entries(SALES).filter(([name]) => name !== "En línea");
    const { svg, charts } = await draw(
      [note],
      salesOf(Object.fromEntries(rest)),
    );
    expect(charts[0]?.missingNotes).toEqual([ID]);
    expect(textOf(svg)).not.toContain("cuadruplicó");
  });

  test("have the connector that was chosen", async () => {
    expect(await connector("curved")).toContain("C");
    expect(await connector("straight")).toMatch(/^M[-\d. ]+L[-\d. ]+$/);
    expect(await connector("none")).toBeUndefined();
  });
});

describe("a report", () => {
  const report = {
    brand: {
      name: "Kallpa Café",
      logo: { imageId: ID, size: { width: 64, height: 64 } },
    },
    label: "Informe anual 2025",
    title: "La tienda en línea cerró el año por encima de los mayoristas",
    introduction: "La tienda en línea cerró diciembre con S/ 574 mil. ".repeat(
      4,
    ),
    charts: [content(), content({ title: "Por región" })],
    closing: { title: "Lima y el resto", text: "Lima concentra el 37 %." },
    source: "Fuente: registros internos de ventas",
  };

  test("says when its parts do not fit in the page", async () => {
    const charts = Array.from({ length: 30 }, () => content());
    const { fits } = await arrangeReport(
      { ...report, charts },
      moraThemes.report,
    );
    expect(fits).toBe(false);
  });

  test("combines text and charts without covering any", async () => {
    const { content: composition, fits } = await arrangeReport(
      report,
      moraThemes.report,
    );
    expect(fits).toBe(true);
    const { elements } = composition;
    for (const [index, one] of elements.entries())
      for (const other of elements.slice(index + 1))
        expect(isOver(one, other)).toBe(false);

    const { svg, charts, size } = await composePiece(
      pieceOf({ kind: "a4" }, composition),
      contextOf(),
    );
    expect(charts.length).toBe(2);
    for (const { frame } of elements) {
      expect(frame.x + frame.width).toBeLessThanOrEqual(size.width);
      expect(frame.y + frame.height).toBeLessThanOrEqual(size.height);
    }
    for (const text of ["Kallpa Café", "Informe anual 2025", "Lima y el resto"])
      expect(textOf(svg)).toContain(text);
    // Two charts never share the shapes that cut them.
    const ids = [...svg.matchAll(/ id="([^"]+)"/g)].map(([, id]) => id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
