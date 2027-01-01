import { describe, expect, test } from "bun:test";

import {
  type ChartTheme,
  moraThemeKeys,
  moraThemes,
  withStyle,
} from "@mora/chart-themes";
import { type ThemeTokens, themeTokensSchema } from "@mora/core";

import { fixtures } from "./fixtures";
import { toFlintInput } from "./flint-input";
import { type ChartPreferences, isDrawable, renderChart } from "./index";
import { libraryThemes, toFlintTheme } from "./themes";

const size = { width: 640, height: 400 };
const spanish: ChartPreferences = {
  language: "es",
  numberFormat: "dot-comma",
  timeFormat: "24h",
};

const themes: [string, ChartTheme][] = [
  ...moraThemeKeys.map((key): [string, ChartTheme] => [
    key,
    { library: null, tokens: moraThemes[key] },
  ]),
  ...Object.entries(libraryThemes).map(
    ([key, { tokens }]): [string, ChartTheme] => [
      key,
      { library: key, tokens },
    ],
  ),
];

const fixtureOf = (type: string) => {
  const fixture = fixtures.find(({ chart }) => chart.type === type);
  if (!fixture) throw new Error(`No fixture of ${type}`);
  return fixture;
};
const draw = async (type: string, theme: ChartTheme) => {
  const { chart, ...data } = fixtureOf(type);
  return (await renderChart(chart, data, size, spanish, theme)).svg;
};

const editorial: ChartTheme = { library: null, tokens: moraThemes.editorial };
const economist: ChartTheme = {
  library: "economist",
  tokens: libraryThemes.economist?.tokens ?? moraThemes.editorial,
};

test("there are 14 themes of the library, with valid tokens", () => {
  const tokens = Object.values(libraryThemes).map((theme) => theme.tokens);
  expect(tokens).toHaveLength(14);
  for (const item of tokens)
    expect(themeTokensSchema.parse(item)).toEqual(item);
});

describe.each(themes)("%s", (_, theme) => {
  test.each([
    "line",
    "bar",
    "pie",
    "choropleth",
    "table",
    "indicator",
    "combined",
    "funnel",
    "treemap",
    "sunburst",
    "tree",
    "parallel-coordinates",
    "gauge",
    "sankey",
    "network",
  ])("draws a %s chart without cutting its names", async (type) => {
    const svg = await draw(type, theme);
    expect(svg).toContain('width="640"');
    expect(svg).not.toContain("…");
    expect(svg).not.toContain("NaN");
  });

  test("does not change the data or the type of the chart", async () => {
    const { chart, ...data } = fixtureOf("grouped-bar");
    const { type } = chart;
    if (!isDrawable(type)) throw new Error("Not drawable");
    const labels = {
      language: "es",
      boundaries: "",
      empty: "",
      rankedBy: (title: string) => title,
      display: String,
    };
    const [first, themed] = await Promise.all(
      [editorial, theme].map(
        async (one) =>
          (await toFlintInput({ ...chart, type }, data, size, labels, one))
            .input,
      ),
    );
    expect(themed?.data).toEqual(first?.data);
    expect(themed?.chart_spec).toEqual(first?.chart_spec);
  });
});

/** A line chart with some tokens changed. Its lines end far from each other. */
const change = async (style: Partial<ThemeTokens>) => {
  const { chart, columns } = fixtureOf("line");
  const rows = ["2025-01-01", "2025-02-01", "2025-03-01"].flatMap((month) => [
    [month, "Tienda propia", 1000],
    [month, "Mayoristas", 2000],
    [month, "En línea", 3000],
  ]);
  const theme = withStyle(editorial, style);
  return (await renderChart(chart, { columns, rows }, size, spanish, theme))
    .svg;
};

describe("tokens", () => {
  test("each one reaches the chart", async () => {
    const svg = await change({
      seriesColors: ["#123456", "#654321", "#0f7f0f"],
      background: "#fefefe",
      textColor: "#010203",
      gridColor: "#abcdef",
      textFont: "Manrope",
      lineWidth: 7,
    });
    for (const text of [
      "#123456",
      "#fefefe",
      "#abcdef",
      "Manrope Variable",
      'stroke-width="7"',
    ])
      expect(svg).toContain(text);
  });

  test("the grid can be hidden", async () => {
    const gridColor = "#abcdef";
    expect(await change({ gridColor, grid: "both" })).toContain(gridColor);
    expect(await change({ gridColor, grid: "none" })).not.toContain(gridColor);
  });

  test("direct labels replace the legend where they fit", async () => {
    expect(await change({ directLabels: false })).toContain("role-legend");
    expect(await change({ directLabels: true })).not.toContain("role-legend");
  });

  test("a light color keeps its line, but its name can be read", () => {
    const { ink } = toFlintTheme(
      withStyle(editorial, { seriesColors: ["#eeeeee"] }),
    );
    expect(ink?.series?.single).toBe("#eeeeee");
    expect(ink?.series?.categoricalText).toEqual(["#171717"]);
  });

  test("a theme that starts from one of the library keeps its details", () => {
    const original = toFlintTheme(economist);
    const changed = toFlintTheme(
      withStyle(economist, { background: "#fff8e7" }),
    );
    expect(changed.ink?.surface?.canvas).toBe("#fff8e7");
    expect(changed.structure).toEqual(original.structure);
    expect(changed.type?.headline).toEqual(original.type?.headline);
  });
});
