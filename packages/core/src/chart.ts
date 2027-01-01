import { z } from "zod";

import { idSchema } from "./primitives";

/** Every chart Mora offers. The names are Mora's own, so stored charts do not depend on a library. */
export const chartTypeSchema = z.enum([
  // Evolution
  "line",
  "area",
  "stream",
  "range-area",
  "sparkline",
  "bump",
  "slope",
  "candlestick",
  "calendar",
  "gantt",
  // Comparison
  "bar",
  "grouped-bar",
  "lollipop",
  "ranged-dot",
  "bullet",
  "radar",
  "combined",
  // Composition
  "stacked-bar",
  "pie",
  "donut",
  "rose",
  "waterfall",
  "pyramid",
  "funnel",
  // Distribution
  "histogram",
  "density",
  "ridgeline",
  "violin",
  "box",
  "strip",
  "cumulative",
  // Relationship
  "scatter",
  "regression",
  "connected-scatter",
  "marginal",
  "heatmap",
  "parallel-coordinates",
  // Hierarchy and flow
  "treemap",
  "sunburst",
  "tree",
  "sankey",
  "network",
  // Maps
  "choropleth",
  "point-map",
  // Tables and indicators
  "table",
  "bar-table",
  "indicator",
  "gauge",
]);
export type ChartType = z.infer<typeof chartTypeSchema>;

/** Visual roles a column can play. Each chart type uses only some of them. */
export const chartChannelSchema = z.enum([
  "x",
  "x2",
  "y",
  "y2",
  "color",
  "size",
  "shape",
  "opacity",
  "strokeDash",
  "strokeWidth",
  "detail",
  "order",
  "group",
  "text",
  // Panels
  "column",
  "row",
  // Candlestick
  "open",
  "high",
  "low",
  "close",
  // Maps
  "place",
  "longitude",
  "latitude",
  // Indicators
  "metric",
  "value",
  "goal",
]);
export type ChartChannel = z.infer<typeof chartChannelSchema>;

export const aggregationSchema = z.enum([
  "sum",
  "average",
  "count",
  "min",
  "max",
  "median",
]);
export type Aggregation = z.infer<typeof aggregationSchema>;

/** Column assigned to a channel. Without an aggregation, its values are used as they are. */
export const encodingSchema = z.object({
  column: z.string().min(1),
  aggregation: aggregationSchema.nullable(),
});
export type Encoding = z.infer<typeof encodingSchema>;

/**
 * A chart, described without any library: what to draw, from which columns.
 *
 * `options` holds the settings of each chart type, like starting at zero or
 * showing points. They differ per type, so `packages/visualization` checks them.
 */
export const chartSchema = z.object({
  type: chartTypeSchema,
  datasetId: idSchema,
  encodings: z.partialRecord(chartChannelSchema, encodingSchema),
  options: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])),
});
export type Chart = z.infer<typeof chartSchema>;
