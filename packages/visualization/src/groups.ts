import type { DrawableChartType } from "./chart-specs";

/** The charts by what they are for, in the order the gallery shows them. */
export const chartGroups = {
  evolution: [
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
  ],
  comparison: [
    "bar",
    "grouped-bar",
    "lollipop",
    "ranged-dot",
    "bullet",
    "radar",
    "combined",
  ],
  composition: [
    "stacked-bar",
    "pie",
    "donut",
    "rose",
    "waterfall",
    "pyramid",
    "funnel",
  ],
  distribution: [
    "histogram",
    "density",
    "ridgeline",
    "violin",
    "box",
    "strip",
    "cumulative",
  ],
  relationship: [
    "scatter",
    "regression",
    "connected-scatter",
    "marginal",
    "heatmap",
    "parallel-coordinates",
  ],
  flow: ["treemap", "sunburst", "tree", "sankey", "network"],
  maps: ["choropleth", "point-map"],
  tables: ["table", "bar-table", "indicator", "gauge"],
} as const satisfies Record<string, readonly DrawableChartType[]>;
export type ChartGroup = keyof typeof chartGroups;
