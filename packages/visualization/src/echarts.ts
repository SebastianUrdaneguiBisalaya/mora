import {
  FunnelChart,
  GaugeChart,
  GraphChart,
  ParallelChart,
  SankeyChart,
  SunburstChart,
  TreeChart,
  TreemapChart,
} from "echarts/charts";
import {
  GraphicComponent,
  LegendComponent,
  ParallelComponent,
} from "echarts/components";
import { init, setPlatformAPI, use } from "echarts/core";
import { LabelLayout } from "echarts/features";
import { SVGRenderer } from "echarts/renderers";
import type {
  ChartAssemblyInput,
  ChartWarning as FlintWarning,
} from "flint-chart/core";
import { assembleECharts } from "flint-chart/echarts";

import type { Size } from "@mora/core";

import { echartsMarks, treemapRooms } from "./echarts-marks";
import {
  type EChartsContext,
  type EChartsOption,
  echartsOption,
  hasCircularFlow,
} from "./echarts-options";
import type { ChartMark } from "./marks";
import { ChartError } from "./problems";
import { textWidth } from "./text-width";
import { type ChartWarning, toWarnings } from "./warnings";

use([
  FunnelChart,
  GaugeChart,
  GraphChart,
  ParallelChart,
  SankeyChart,
  SunburstChart,
  TreeChart,
  TreemapChart,
  GraphicComponent,
  LegendComponent,
  ParallelComponent,
  LabelLayout,
  SVGRenderer,
]);

const FONT =
  /^(?:(?:normal|italic|oblique) )?(?:(normal|bold|\d+) )?([\d.]+)px (.+)$/;

// It measures the texts like the rest of the charts.
setPlatformAPI({
  measureText: (text, font = "") => {
    const [, weight = "400", size = "12", family] = FONT.exec(font) ?? [];
    return {
      width: textWidth(text, {
        font: family,
        fontSize: Number(size),
        fontWeight: weight,
      }),
    };
  },
});

/** Draws an option and reads something from it before it is thrown away. */
const drawOption = <T>(
  { option }: EChartsOption,
  { width, height }: Size,
  read: (chart: object, svg: string) => T,
): T => {
  const chart = init(null, null, { renderer: "svg", ssr: true, width, height });
  try {
    chart.setOption(option);
    return read(chart, chart.renderToSVGString());
  } finally {
    chart.dispose();
  }
};

/**
 * Takes out what only works with a pointer over the chart, and starts the SVG
 * like Vega's.
 */
const still = (svg: string, { width, height }: Size) =>
  svg
    .replace(
      /^<svg\b[^>]*>/,
      `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" version="1.1" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    )
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/g, "")
    .replace(/ (?:class|ecmeta_\w+)="[^"]*"/g, "");

/** Charts where the size of each part is a measure, so it cannot be negative. */
const SIZED = new Set(["funnel", "treemap", "sunburst", "sankey", "network"]);

/**
 * Draws the charts that Vega-Lite does not have. It is in a module of its own
 * because ECharts is large, and most projects never use it.
 */
export const drawECharts = (
  context: EChartsContext & { input: ChartAssemblyInput },
): { svg: string; marks: ChartMark[]; warnings: ChartWarning[] } => {
  const { chart, input, size, tokens, t } = context;
  const found: FlintWarning[] = [];
  const warn = (code: string, field?: string) =>
    found.push({ severity: "warning", code, message: code, field });

  const fieldOf = (channel: string) => {
    const encoding = input.chart_spec.encodings[channel];
    return typeof encoding === "object" &&
      encoding !== null &&
      "field" in encoding &&
      typeof encoding.field === "string"
      ? encoding.field
      : undefined;
  };
  const measure = fieldOf("size");
  const all: Record<string, unknown>[] =
    "values" in input.data && Array.isArray(input.data.values)
      ? input.data.values
      : [];
  const isNegative = (row: Record<string, unknown>) =>
    measure !== undefined && Number(row[measure]) < 0;
  const values =
    SIZED.has(chart.type) && all.some(isNegative)
      ? all.filter((row) => !isNegative(row))
      : all;
  if (values.length < all.length) warn("negative-values-pyramid", measure);
  if (values.length === 0) throw new ChartError([{ reason: "no-data" }]);

  const { _warnings: own, ...flint }: Record<string, unknown> = assembleECharts(
    {
      ...input,
      data: { values },
    },
  );
  // Without links between two different places there is no series.
  if (!Array.isArray(flint.series) || flint.series.length === 0)
    throw new ChartError([{ reason: "no-data" }]);
  if (chart.type === "sankey" && hasCircularFlow(flint))
    throw new ChartError([{ reason: "circular-flow" }]);

  let option = echartsOption(flint, context);
  if (chart.type === "treemap") {
    // Its names can only be fitted once each part has its size.
    const rooms = drawOption(option, size, treemapRooms);
    option = echartsOption(flint, context, (path) => rooms.get(path));
  }
  const { svg, marks } = drawOption(option, size, (drawing, drawn) => ({
    svg: still(drawn, size),
    marks: echartsMarks(drawing, context),
  }));
  const lines = svg.match(/<text/g)?.length ?? 0;
  if (option.hasHiddenLabels || lines < (option.expectedLines ?? 0))
    warn("map-labels-dropped");

  return {
    svg: svg.replace(
      /(<rect [^>]*)fill="none"/,
      `$1fill="${tokens.background}"`,
    ),
    marks,
    warnings: toWarnings(
      [...(Array.isArray(own) ? own : []), ...found],
      (field) => input.field_display_names?.[field],
      fieldOf,
      t,
    ),
  };
};
