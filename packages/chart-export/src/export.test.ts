import { expect, test } from "bun:test";

import { moraThemes } from "@mora/chart-themes";

import { type Fixture, fixtures } from "../../visualization/src/fixtures";
import type { Faces } from "./fonts";
import {
  type ExportJob,
  exportNames,
  exportPieces,
  type WriteExport,
} from "./index";
import { portableSvg } from "./svg";

const url = "data:font/woff2;base64,AA==";
const faces = (): Faces => [
  ...["DM Sans Variable", "Manrope Variable", "Source Serif 4 Variable"].map(
    (family) => ({
      family,
      weights: [100, 900] as const,
      url,
      isBundled: true,
    }),
  ),
  { family: "Mine", weights: [1, 599], url, isBundled: false },
  { family: "Mine", weights: [600, 1000], url, isBundled: false },
  { family: "Other", weights: [1, 1000], url, isBundled: false },
];
const id = "00000000-0000-4000-8000-000000000000";
const day = "2026-01-01T00:00:00Z";
function job(data: Fixture, format: ExportJob["format"]): ExportJob {
  return {
    name: data.chart.type + "." + format,
    format,
    piece: {
      id,
      projectId: id,
      name: null,
      createdAt: day,
      updatedAt: day,
      frame: { x: 0, y: 0, width: 800, height: 450 },
      format: { kind: "x" },
      content: {
        kind: "chart",
        chart: data.chart,
        notes: [],
        style: {},
        title: "Café",
        subtitle: "",
        source: "",
        showLogo: false,
      },
    },
    context: {
      theme: { library: null, tokens: moraThemes.corporate },
      brand: null,
      images: {},
      dataOf: () => data,
      preferences: {
        language: "es",
        numberFormat: "dot-comma",
        timeFormat: "24h",
      },
    },
  };
}

for (const fixture of fixtures) {
  test("portable SVG for " + fixture.chart.type, async () => {
    let svg = "";
    const result = await exportPieces([job(fixture, "svg")], {
      folder: "/exports",
      faces,
      write: async (request) => {
        svg = request.source;
        return "written";
      },
    });
    expect(result.written).toBe(1);
    expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(svg).toContain("@font-face");
    expect(svg).not.toContain(" style=");
    const ids = Array.from(svg.matchAll(/ id="([^"]+)"/g), (m) => m[1]);
    expect(new Set(ids).size).toBe(ids.length);
    if (["point-map", "choropleth"].includes(fixture.chart.type))
      expect(svg).toContain("World Bank Official Boundaries");
  });
}
const first = fixtures.find((f) => f.chart.type === "line");
if (!first) throw new Error("No line fixture");

test("offline tooltips keep file data out of executable content", async () => {
  const payload = '</button><script>alert("test")</script>';
  const data = {
    ...first,
    rows: first.rows.map(([date]) => [date ?? null, payload, 1234.5]),
  };
  let html = "";
  await exportPieces([job(data, "html")], {
    folder: "/exports",
    faces,
    write: async (request) => {
      html = request.source;
      return "written";
    },
  });
  expect(html).toContain("default-src 'none'");
  expect(html).toContain("<button ");
  expect(html).toContain("onfocus");
  expect(html).toContain("&lt;/button&gt;");
  expect(html).not.toContain(payload);
  expect(html).toContain("1.234,5");
  expect(html).not.toContain("innerHTML");
  expect(html.match(/<script/g)).toHaveLength(1);
});

test("only published files count and abort skips remaining pieces", async () => {
  const controller = new AbortController();
  const progress: number[] = [];
  const result = await exportPieces(
    [
      job(first, "svg"),
      job(first, "pdf"),
      { ...job(first, "png"), transparent: true, scale: 3 },
      job(first, "html"),
    ],
    {
      folder: "/exports",
      faces,
      signal: controller.signal,
      onProgress: (written) => {
        progress.push(written);
        if (written === 2) controller.abort();
      },
      write: async ({ format, source, scale }) => {
        if (format === "pdf") return "exists";
        if (format === "png") {
          expect(source).not.toMatch(/<svg[^>]*>\s*<rect/);
          expect(scale).toBe(3);
        }
        return "written";
      },
    },
  );
  expect(progress).toEqual([1, 2]);
  expect(result.cancelled).toBe(true);
  expect(result.files[1]).toEqual({ name: "line.pdf", status: "exists" });
  expect(result.files).toHaveLength(3);
});

const svg = (href: string) => `<svg><image href="${href}"/></svg>`;
test("images are embedded and external references rejected", () => {
  for (const href of [
    "https://example.org/file",
    "file:///test",
    "data:image/svg+xml;base64," + btoa(svg("/secret")),
    "data:image/svg+xml;base64," + btoa("<svg><script/></svg>"),
  ])
    expect(() => portableSvg(svg(href))).toThrow();
  for (const href of [
    "data:image/jpeg;base64,AA==",
    "data:image/png;base64,AA==",
    "data:image/svg+xml;base64," +
      btoa(
        '<svg><style>.a{fill:red}</style><filter id="f"/><path class="a" filter="url(#f)"/></svg>',
      ),
  ])
    expect(portableSvg(svg(href))).toContain("xlink:href=");
});

test("a large custom piece fails before drawing and A4 at 3x fits", async () => {
  const huge = job(first, "png");
  huge.piece.format = { kind: "custom", size: { width: 10000, height: 9000 } };
  const page = job(first, "png");
  page.piece.format = { kind: "a4" };
  page.scale = 3;
  const result = await exportPieces([huge, page], {
    faces,
    folder: "/exports",
    write: async (request) => (request.a4 ? "written" : "io"),
  });
  expect(result.files.map((file) => file.status)).toEqual([
    "tooLarge",
    "written",
  ]);
});

test("a piece whose images cannot be read does not stop the others", async () => {
  const broken: ExportJob = {
    ...job(first, "png"),
    context: () => Promise.reject(new Error("Missing image")),
  };
  const result = await exportPieces([broken, job(first, "svg")], {
    faces,
    folder: "/exports",
    write: async () => "written",
  });
  expect(result.files.map((file) => file.status)).toEqual([
    "render",
    "written",
  ]);
});

test("the typefaces of the user travel with the files that use them", async () => {
  const mine = job(first, "pdf");
  if (mine.piece.content.kind !== "chart") throw new Error("Not a chart");
  mine.piece.content.style = { titleFont: "Mine", textFont: "Mine" };
  const plain = { ...mine, name: "line.svg", format: "svg" as const };
  const requests: Parameters<WriteExport>[0][] = [];
  await exportPieces([mine, plain, job(first, "pdf")], {
    folder: "/exports",
    faces,
    write: async (request) => {
      requests.push(request);
      return "written";
    },
  });
  const [pdf, drawing, without] = requests;
  expect(pdf?.typefaces).toEqual([
    { family: "Mine", weights: [1, 599], content: "AA==" },
    { family: "Mine", weights: [600, 1000], content: "AA==" },
  ]);
  // It carries them inside, and not those that it does not use.
  expect(drawing?.typefaces).toEqual([]);
  expect(drawing?.source).toContain("font-family:'Mine';font-weight:1 599");
  expect(drawing?.source).not.toContain("'Other'");
  expect(without?.typefaces).toEqual([]);
});

const files = (...titles: string[]) =>
  exportNames(titles.map((title) => ({ title, place: "X" }))).map(
    ({ fileName }) => fileName,
  );

test("files have valid and different names", () => {
  expect(
    exportNames([
      { title: "Ventas", place: "X" },
      { title: "ventas", place: "Instagram" },
      { title: "Ventas", place: "X" },
      { title: "Costos", place: "X" },
    ]).map(({ name }) => name),
  ).toEqual(["Ventas, X", "ventas, Instagram", "Ventas, X (2)", "Costos"]);
  expect(files("¿Lima: 37 % / año?", "A|B", "A?B")).toEqual([
    "¿Lima 37 % año",
    "A B",
    "A B (2)",
  ]);
  expect(files("con", "..", "Ventas.", "a\nb")).toEqual([
    "_con",
    "X",
    "Ventas",
    "a b",
  ]);
  const [long = ""] = files("😀".repeat(120));
  expect(new TextEncoder().encode(long).length).toBeLessThanOrEqual(200);
});
