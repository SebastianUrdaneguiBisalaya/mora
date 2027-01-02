import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import { z } from "zod";

import type { Cell, Chart, Column } from "@mora/core";

import { isECharts } from "./chart-specs";
import { fixtures } from "./fixtures";
import {
  ChartError,
  type ChartPreferences,
  type OwnMap,
  renderChart,
} from "./index";

const size = { width: 640, height: 400 };
const spanish: ChartPreferences = {
  language: "es",
  numberFormat: "dot-comma",
  timeFormat: "24h",
};

/** What can be read in a chart, without repeating. */
const textsOf = (svg: string) => [
  ...new Set(
    [...svg.matchAll(/<(?:text|tspan)[^>]*>([^<]+)</g)].map(
      ([, text = ""]) => text,
    ),
  ),
];

const chartOf = (
  type: Chart["type"],
  header: Record<string, Column["type"]>,
  rows: Cell[][],
  channels: Chart["encodings"],
  options: Chart["options"] = {},
) => ({
  chart: {
    type,
    datasetId: "00000000-0000-4000-8000-000000000000",
    encodings: channels,
    options,
  } satisfies Chart,
  data: {
    columns: Object.entries(header).map(([name, kind]) => ({
      name,
      type: kind,
    })),
    rows,
  },
});
const use = (column: string) => ({ column, aggregation: null });

const mapOf = (places: string[], options: Chart["options"] = {}) =>
  chartOf(
    "choropleth",
    { Lugar: "place", Tasa: "percentage" },
    places.map((place, index) => [place, (index + 1) / 10]),
    { place: use("Lugar"), color: use("Tasa") },
    options,
  );

const forbidden = () => {
  throw new EvalError("Forbidden by the CSP");
};

describe("every chart type", () => {
  // oxlint-disable-next-line no-eval
  const original = { Function: globalThis.Function, eval: globalThis.eval };
  // The app's CSP forbids both, so a chart that uses them would not appear.
  beforeAll(() => {
    // Zod asks once if it can use them, and here the answer changes.
    z.config({ jitless: true });
    Object.assign(globalThis, { Function: forbidden, eval: forbidden });
  });
  afterAll(() => {
    Object.assign(globalThis, original);
  });

  test("there are 48", () => {
    expect(new Set(fixtures.map(({ chart }) => chart.type)).size).toBe(48);
  });

  test.each(fixtures.map((fixture) => [fixture.chart.type, fixture] as const))(
    "%s",
    async (_, { chart, ...data }) => {
      const { svg } = await renderChart(chart, data, size, spanish);
      expect(svg).toStartWith("<svg");
      expect(svg).toContain(' width="640" height="400" viewBox="');
      expect(svg).not.toMatch(/NaN|undefined|[\ue000-\uf8ff]/);
      const texts = textsOf(svg).filter(
        (text) => !text.startsWith("Map based"),
      );
      expect(texts.length).toBeGreaterThan(2);
      for (const text of texts) {
        expect(text).not.toMatch(
          /\b(Jan|Apr|Aug|Dec|January|April|Mon|Sun|Price|Type|total|increase|target|Average|Count|Others|density|of)\b/,
        );
        // The separator of thousands in English. `0,001` is right in Spanish.
        expect(text).not.toMatch(/[1-9]\d{0,2},\d{3}\b/);
      }
    },
  );
});

describe("language and format", () => {
  const sales = chartOf(
    "bar",
    { Mes: "text", Ventas: "number" },
    [
      ["Enero", 1_200_000_000],
      ["Febrero", 3_400_000_000],
    ],
    { x: use("Mes"), y: use("Ventas") },
    { showValues: true },
  );

  test("large numbers follow each language", async () => {
    const inSpanish = await renderChart(sales.chart, sales.data, size, spanish);
    expect(textsOf(inSpanish.svg)).toContain("1,2 mil M");
    const inEnglish = await renderChart(sales.chart, sales.data, size, {
      language: "en",
      numberFormat: "comma-dot",
      timeFormat: "12h",
    });
    expect(textsOf(inEnglish.svg)).toContain("1.2B");
  });

  test("hours follow the profile", async () => {
    const { chart, data } = chartOf(
      "line",
      { Hora: "date", Ventas: "number" },
      Array.from({ length: 10 }, (_, hour) => [
        `2025-03-01T${String(hour + 8).padStart(2, "0")}:00:00`,
        hour,
      ]),
      { x: use("Hora"), y: use("Ventas") },
    );
    const { svg } = await renderChart(chart, data, size, spanish);
    expect(textsOf(svg)).toContain("15:00");
    const english = await renderChart(chart, data, size, {
      ...spanish,
      language: "en",
      timeFormat: "12h",
    });
    expect(textsOf(english.svg)).toContain("3 PM");
  });

  test("a calculated column says how", async () => {
    const { chart, data } = chartOf(
      "bar",
      { Mes: "text", "average(Ventas)": "number" },
      [["Enero", 5]],
      {
        x: use("Mes"),
        y: { column: "Ventas", aggregation: "average" },
      },
    );
    const { svg } = await renderChart(chart, data, size, spanish);
    expect(textsOf(svg)).toContain("Promedio de Ventas");
  });
});

describe("long names", () => {
  const names: Record<string, string> = {
    Lima: "Lima Metropolitana y Callao",
    "La Libertad": "La Libertad y provincias del norte",
    Mayoristas: "Distribuidores mayoristas autorizados",
  };
  test.each(fixtures.map((fixture) => [fixture.chart.type, fixture] as const))(
    "%s never cuts them",
    async (_, { chart, columns, rows }) => {
      const long = rows.map((row) =>
        row.map((cell) => names[String(cell)] ?? cell),
      );
      const { svg } = await renderChart(
        chart,
        { columns, rows: long },
        size,
        spanish,
      );
      expect(textsOf(svg).filter((text) => text.includes("…"))).toEqual([]);
    },
  );
});

test("the bump chart calculates the positions", async () => {
  const { chart, data } = chartOf(
    "bump",
    { Mes: "date", Canal: "text", Ventas: "number" },
    [
      ["2025-01-01", "Tienda", 900],
      ["2025-01-01", "Web", 400],
      ["2025-02-01", "Tienda", 700],
      ["2025-02-01", "Web", 1100],
    ],
    { x: use("Mes"), y: use("Ventas"), color: use("Canal") },
  );
  const { svg } = await renderChart(chart, data, size, spanish);
  const texts = textsOf(svg);
  expect(texts.join(" ")).toContain("Posición según Ventas");
  expect(texts).toContain("2");
  expect(texts).not.toContain("900");
});

describe("the user's data", () => {
  test("is never read as code or as a path", async () => {
    const name = `a.b[0] "c" 'd' <i>`;
    const { chart, data } = chartOf(
      "bar",
      { Canal: "text", [name]: "number" },
      [["<script>", 5]],
      { x: use("Canal"), y: use(name) },
    );
    const { svg } = await renderChart(chart, data, size, spanish);
    expect(svg).not.toContain("<script>");
    expect(textsOf(svg)).toContain(`a.b[0] "c" 'd' &lt;i&gt;`);
  });

  test("is not translated, though Flint uses the same word", async () => {
    const { chart, data } = chartOf(
      "waterfall",
      { Concepto: "text", Monto: "number" },
      [
        ["total", 10],
        ["resto", -3],
      ],
      { x: use("Concepto"), y: use("Monto") },
    );
    const { svg } = await renderChart(chart, data, size, spanish);
    expect(textsOf(svg)).toContain("total");
  });

  test("a chart without the columns or the rows it needs says it", async () => {
    const { chart, data } = chartOf(
      "line",
      { Mes: "date", Ventas: "number" },
      [["2025-01-01", 3]],
      { x: use("Mes") },
    );
    const render = (content: Chart, rows: Cell[][]) =>
      renderChart(content, { ...data, rows }, size, spanish);
    await expect(render(chart, data.rows)).rejects.toThrow(
      "missing-channel in y",
    );
    const whole = {
      ...chart,
      encodings: { ...chart.encodings, y: use("Ventas") },
    };
    await expect(render(whole, [[null, 3]])).rejects.toThrow("no-data");
    await expect(
      render({ ...chart, type: "sankey" }, data.rows),
    ).rejects.toBeInstanceOf(ChartError);
  });
});

const placeOf = (name: string, parent: string, x: number, code = "") => ({
  type: "Feature" as const,
  id: `${parent}-${name}`,
  properties: { name, parent, code: code || null },
  geometry: {
    type: "MultiPolygon" as const,
    coordinates: [
      [
        [
          [x, 0],
          [x, 1],
          [x + 1, 1],
          [x + 1, 0],
          [x, 0],
        ] satisfies [number, number][],
      ],
    ],
  },
});
const drawMap = (
  { chart, data }: ReturnType<typeof mapOf>,
  map?: OwnMap | null,
) => renderChart(chart, { ...data, map }, size, spanish);

const shapes = (svg: string) =>
  svg.match(/aria-roledescription="geoshape"/g)?.length ?? 0;

/** Height that the shapes of a map take in its drawing. */
const tallness = (svg: string) => {
  const heights: number[] = [];
  for (const [, path = ""] of svg.matchAll(
    /<path[^>]*"geoshape"[^>]*? d="([^"]*)"/g,
  ))
    for (const [, y] of path.matchAll(/,(-?[\d.]+)/g)) heights.push(Number(y));
  return Math.max(...heights) - Math.min(...heights);
};

describe("maps", () => {
  test("the world keeps its credit and reads names in Spanish", async () => {
    const { svg, warnings } = await drawMap(
      mapOf(["Francia", "Alemania", "Costa de Marfil", "EE. UU."]),
    );
    expect(svg).toContain("World Bank Official Boundaries (CC BY 4.0)");
    expect(warnings).toEqual([]);
  });

  test("Peru is recognized by its departments", async () => {
    const { svg, warnings } = await drawMap(
      mapOf(["Lima", "Áncash", "Región San Martín", "PE-CUS"]),
    );
    expect(svg).toContain("Límites: Natural Earth");
    expect(svg.match(/aria-roledescription="geoshape"/g)?.length).toBe(25);
    expect(warnings).toEqual([]);
  });

  test("the states of the US, Georgia included", async () => {
    const { svg, warnings } = await drawMap(
      mapOf(["California", "Texas", "Georgia", "Ohio"]),
    );
    expect(svg).not.toContain("World Bank");
    expect(warnings).toEqual([]);
  });

  describe("of the user", () => {
    const region = "00000000-0000-4000-8000-000000000001";
    const map: OwnMap = {
      shapes: {
        type: "FeatureCollection",
        center: null,
        features: [
          placeOf("Áncash", "North", 0, "PE-ANC"),
          placeOf("Santa Rosa", "North", 1),
          placeOf("Santa Rosa", "South", 2),
        ],
      },
      credit: "IGN, geoBoundaries (CC BY 4.0)",
    };
    const draw = (places: string[], own: OwnMap | null = map) =>
      drawMap(mapOf(places, { region }), own);

    test("its places are found by name or code, with its credit", async () => {
      const { svg, warnings } = await draw(["ancash", "Santa Rosa, South"]);
      expect(warnings).toEqual([]);
      expect(svg).toContain("Límites: IGN, geoBoundaries (CC BY 4.0)");
      expect((await draw(["PE-ANC"])).warnings).toEqual([]);
    });

    test("a name that two places have is not guessed", async () => {
      const { warnings } = await draw(["Áncash", "Santa Rosa"]);
      expect(warnings.map(({ code }) => code)).toEqual(["unknownPlaces"]);
    });

    test("without its map the chart says so", async () => {
      await expect(draw(["Áncash"], null)).rejects.toThrow("missing-map");
    });
  });

  describe("with only the places with data", () => {
    const on = { onlyWithData: true };

    test.each([
      ["peru", ["Lima", "Cusco"]],
      ["peru", ["Lima"]],
      ["world", ["Alemania", "Polonia"]],
      ["us", ["California", "Texas"]],
    ])("draws those of %s: %s", async (region, places) => {
      const { svg, warnings } = await drawMap(mapOf(places, { region, ...on }));
      expect(shapes(svg)).toBe(places.length);
      expect(svg).not.toContain("NaN");
      // They take the room of the chart, not their part of the whole map.
      expect(tallness(svg)).toBeGreaterThan(size.height / 2);
      expect(warnings).toEqual([]);
    });

    test("draws some places of a map of the user, or one", async () => {
      const region = "00000000-0000-4000-8000-000000000001";
      const map: OwnMap = {
        shapes: {
          type: "FeatureCollection",
          center: null,
          features: [
            placeOf("North", "Peru", 0),
            placeOf("Center", "Peru", 1),
            placeOf("South", "Peru", 2),
          ],
        },
        credit: "",
      };
      const draw = async (places: string[]) =>
        shapes((await drawMap(mapOf(places, { region, ...on }), map)).svg);
      expect(
        await Promise.all([draw(["North", "South"]), draw(["Center"])]),
      ).toEqual([2, 1]);
    });

    test("without known places it draws the whole map", async () => {
      const [cropped, whole] = await Promise.all(
        [on, {}].map((options) =>
          drawMap(mapOf(["Gotham"], { region: "peru", ...options })),
        ),
      );
      expect(cropped?.svg).toBe(whole?.svg);
    });
  });

  test("an unknown place is a warning", async () => {
    const { warnings } = await drawMap(mapOf(["Lima", "Cusco", "Gotham"]));
    expect(warnings).toEqual([
      {
        code: "unknownPlaces",
        message:
          "Algunos lugares de «Lugar» no están en el mapa. Revisa cómo están escritos.",
      },
    ]);
  });

  test.each(["us", "peru", "world"])(
    "a map of %s without known places has no legend",
    async (region) => {
      const { svg, warnings } = await drawMap(
        mapOf(["Gotham", "Narnia"], { region }),
      );
      expect(svg).not.toContain("NaN");
      expect(svg).not.toContain("role-legend");
      expect(warnings.map(({ code }) => code)).toEqual(["unknownPlaces"]);
    },
  );

  test("a place that is not drawn does not change the colors", async () => {
    const known = ["Lima", "Cusco", "Piura"];
    const [alone, accompanied] = await Promise.all([
      drawMap(mapOf(known)),
      drawMap(mapOf([...known, "Gotham"])),
    ]);
    expect(accompanied.svg).toBe(alone.svg);
  });

  test("detail that cannot be seen does not make them heavy", async () => {
    const { svg } = await drawMap(mapOf(["Francia", "España", "Italia"]));
    expect(svg.length).toBeLessThan(600_000);
  });
});

describe("marks", () => {
  /** Charts that do not draw their rows one by one. */
  const summarized = new Set(["histogram", "table"]);

  test.each(
    fixtures
      .filter(({ chart }) => !summarized.has(chart.type))
      .map((fixture) => [fixture.chart.type, fixture] as const),
  )("%s says where its data is", async (_, { chart, ...data }) => {
    const { marks } = await renderChart(chart, data, size, spanish);
    expect(marks.length).toBeGreaterThan(0);
    for (const { values, frame } of marks) {
      expect(frame.x).toBeWithin(-1, size.width + 1);
      expect(frame.y).toBeWithin(-1, size.height + 1);
      for (const [column, cell] of Object.entries(values)) {
        const index = data.columns.findIndex(({ name }) => name === column);
        expect(data.rows.map((row) => row[index])).toContain(cell);
      }
    }
  });
});

const axesOf = async ({ chart, data }: ReturnType<typeof chartOf>) =>
  (await renderChart(chart, data, size, spanish)).svg.match(
    /aria-label="Y-axis/g,
  )?.length;

const flow = (type: "sankey" | "network", rows: Cell[][]) =>
  chartOf(type, { De: "text", A: "text", Monto: "number" }, rows, {
    x: use("De"),
    y: use("A"),
    size: use("Monto"),
  });
const combined = (margins: number[], options: Chart["options"] = {}) =>
  chartOf(
    "combined",
    { Mes: "text", Ventas: "number", Costo: "number" },
    margins.map((margin, index) => [`M${index}`, 1000 + index, margin]),
    { x: use("Mes"), y: use("Ventas"), y2: use("Costo") },
    options,
  );
describe("charts that Vega-Lite does not have", () => {
  test("a combined chart has a second axis only if it helps or is asked", async () => {
    expect(await axesOf(combined([800, 900]))).toBe(1);
    expect(await axesOf(combined([8, 9]))).toBe(2);
    expect(await axesOf(combined([800, 900], { secondAxis: true }))).toBe(2);
    expect(await axesOf(combined([8, 9], { secondAxis: false }))).toBe(1);
  });

  const circle: Cell[][] = [
    ["Lima", "Cusco", 5],
    ["Cusco", "Piura", 4],
    ["Piura", "Lima", 3],
  ];

  test("a flow that goes back is a problem in a Sankey, not in a network", async () => {
    const sankey = flow("sankey", circle);
    await expect(
      renderChart(sankey.chart, sankey.data, size, spanish),
    ).rejects.toThrow("circular-flow");
    const network = flow("network", circle);
    const { marks } = await renderChart(
      network.chart,
      network.data,
      size,
      spanish,
    );
    expect(marks.length).toBeGreaterThan(0);
  });

  test("a negative size is left out and the user knows", async () => {
    const { chart, data } = chartOf(
      "funnel",
      { Etapa: "text", Monto: "number" },
      [
        ["Visitas", 100],
        ["Compras", 20],
        ["Devoluciones", -5],
      ],
      { y: use("Etapa"), size: use("Monto") },
    );
    const { svg, warnings } = await renderChart(chart, data, size, spanish);
    expect(textsOf(svg).join(" ")).not.toContain("Devoluciones");
    expect(warnings).toHaveLength(1);
  });

  test("parallel coordinates need two measures", async () => {
    const { chart, data } = chartOf(
      "parallel-coordinates",
      { Canal: "text", Monto: "number" },
      [["Tienda", 5]],
      { color: use("Canal") },
    );
    await expect(renderChart(chart, data, size, spanish)).rejects.toThrow(
      "few-measures",
    );
  });

  test("a tree of a single level has names", async () => {
    const { chart, data } = chartOf(
      "tree",
      { Canal: "text" },
      [["Tienda"], ["Web"]],
      { color: use("Canal") },
    );
    const { svg } = await renderChart(chart, data, size, spanish);
    expect(textsOf(svg)).toEqual(expect.arrayContaining(["Tienda", "Web"]));
  });

  test("nothing in them waits for a pointer", async () => {
    const svgs = await Promise.all(
      fixtures
        .filter(({ chart }) => isECharts(chart.type))
        .map(async ({ chart, ...data }) => {
          const { svg } = await renderChart(chart, data, size, spanish);
          return svg;
        }),
    );
    expect(svgs).toHaveLength(8);
    for (const svg of svgs) expect(svg).not.toMatch(/<style| class=|ecmeta/);
  });
});
