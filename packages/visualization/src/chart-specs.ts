import type { ChartChannel, ChartType, ColumnType } from "@mora/core";

import { MAP_REGIONS } from "./places";

/** What a channel of a chart takes. */
export interface ChannelSpec {
  channel: ChartChannel;
  required: boolean;
  accepts: readonly ColumnType[];
}

/** Every value that a setting can be chosen from. The interface names them all. */
export type ChoiceName =
  | "straight"
  | "smooth"
  | "steps"
  | "stacked"
  | "share"
  | "centered"
  | "overlapped"
  | "data"
  | "descending"
  | "ascending"
  | "mean"
  | "median"
  | "zero"
  | "none"
  | "linear"
  | "logarithmic"
  | "exponential"
  | "power"
  | "quadratic"
  | "density"
  | "histogram"
  | "box"
  | "typical"
  | "extremes"
  | "auto"
  | "first"
  | "last"
  | "both"
  | "grid"
  | "horizontal"
  | "vertical"
  | "world"
  | "us"
  | "peru"
  | "state"
  | "county"
  | "quantile"
  | "equal"
  | "continuous"
  | "circular"
  | "free";

/** A setting of a chart type. Its value is stored in `chart.options`. */
export type OptionSpec =
  | { kind: "toggle" }
  | { kind: "number"; min: number; max: number; integer: boolean }
  /** The first one is what the chart does by itself. */
  | { kind: "choice"; choices: readonly [ChoiceName, ...ChoiceName[]] };

/** What a chart type needs and what can be set in it. */
export interface ChartSpec {
  /** In the order the interface should ask for them. */
  channels: readonly ChannelSpec[];
  /** Whether `x` and `y` can swap their columns, to draw the chart sideways. */
  flippable: boolean;
  options: Readonly<Partial<Record<OptionName, OptionSpec>>>;
}

/** How an option of Mora is written for Flint. */
interface FlintOption {
  spec: OptionSpec;
  /** `axis` goes to the property of the axis with the measure, like `includeZero_y`. */
  property: string;
  perAxis?: boolean;
  /** Flint's value for each choice. `undefined` leaves its default. */
  values?: Record<string, string | undefined>;
}

const toggle = (property: string): FlintOption => ({
  spec: { kind: "toggle" },
  property,
});
const number = (
  property: string,
  min: number,
  max: number,
  integer = false,
): FlintOption => ({
  spec: { kind: "number", min, max, integer },
  property,
});
const choice = <First extends ChoiceName, Rest extends ChoiceName>(
  property: string,
  choices: [First, ...Rest[]],
  values: Partial<Record<First | Rest, string | undefined>> = {},
): FlintOption => ({
  spec: { kind: "choice", choices },
  property,
  values: Object.fromEntries(
    choices.map((name) => [name, name in values ? values[name] : name]),
  ),
});

/** Every option, and its equivalent in Flint. */
const OPTIONS = {
  showValues: toggle("showValueLabels"),
  startAtZero: { ...toggle("includeZero"), perAxis: true },
  logarithmic: { ...toggle("logScale"), perAxis: true },
  showPoints: toggle("showPoints"),
  independentPanels: toggle("independentYAxis"),
  curve: choice("interpolate", ["straight", "smooth", "steps"], {
    straight: "linear",
    smooth: "monotone",
    steps: "step",
  }),
  stacking: choice("stackMode", ["stacked", "share", "centered"], {
    stacked: undefined,
    share: "normalize",
    centered: "center",
  }),
  overlap: choice("stackMode", ["stacked", "share", "overlapped"], {
    stacked: undefined,
    share: "normalize",
    overlapped: "layered",
  }),
  bins: number("binCount", 2, 100, true),
  opacity: number("opacity", 0.1, 1),
  innerRadius: number("innerRadius", 0, 100),
  slices: choice("sortSlices", ["data", "descending", "ascending"], {
    data: "none",
  }),
  baseline: choice("baseline", ["mean", "median", "zero", "none"]),
  trend: choice(
    "regressionMethod",
    ["linear", "logarithmic", "exponential", "power", "quadratic"],
    {
      logarithmic: "log",
      exponential: "exp",
      power: "pow",
      quadratic: "quad",
    },
  ),
  margins: choice("marginal", ["density", "histogram", "box"], {
    density: undefined,
    box: "boxplot",
  }),
  whiskers: choice("whiskerMethod", ["typical", "extremes"], {
    typical: "iqr",
    extremes: "minmax",
  }),
  showOutliers: toggle("showOutliers"),
  showMedian: toggle("showMedian"),
  filled: toggle("filled"),
  totals: choice("totals", ["auto", "none", "first", "last", "both"]),
  maxRows: number("maxRows", 1, 200, true),
  showShare: toggle("showPercent"),
  layout: choice("layout", ["grid", "horizontal", "vertical"]),
  region: choice("region", [...MAP_REGIONS]),
  detail: choice("level", ["auto", "state", "county"]),
  classes: choice("classes", ["auto", "quantile", "equal", "continuous"]),
  direction: choice("orient", ["horizontal", "vertical"]),
  arrangement: choice("layout", ["circular", "free"], { free: "force" }),
  scaleStart: number("min", -1e15, 1e15),
  scaleEnd: number("max", -1e15, 1e15),
  /** Mora's own: two vertical axes, or one for both measures. */
  secondAxis: toggle("secondAxis"),
  /** Mora's own: a map without the places that have no data. */
  onlyWithData: toggle("onlyWithData"),
} satisfies Record<string, FlintOption>;
export type OptionName = keyof typeof OPTIONS;

/** An option by its name, with its equivalent in Flint. */
export const flintOption = (name: OptionName): FlintOption => OPTIONS[name];

const any = ["text", "place", "number", "percentage", "date"] as const;
const numeric = ["number", "percentage"] as const;
const measured = ["number", "percentage", "date"] as const;
const label = ["text", "place"] as const;
const ordered = ["date", "number", "percentage", "text", "place"] as const;

const needs = (
  channel: ChartChannel,
  accepts: readonly ColumnType[] = any,
): ChannelSpec => ({ channel, required: true, accepts });
const allows = (
  channel: ChartChannel,
  accepts: readonly ColumnType[] = any,
): ChannelSpec => ({ channel, required: false, accepts });
const panels = [allows("column"), allows("row")];

interface Definition {
  flint: string;
  /** Who draws it. Vega-Lite, unless it does not have this chart. */
  engine?: "echarts";
  channels: readonly ChannelSpec[];
  flippable?: boolean;
  options?: readonly OptionName[];
}

const lineOptions = [
  "startAtZero",
  "logarithmic",
  "independentPanels",
] as const;
const position = [needs("x", ordered), needs("y", numeric)];
const numbers = [needs("x", numeric), needs("y", numeric)];

/** Every chart that can be drawn. The names on the right are Flint's. */
const DEFINITIONS = {
  line: {
    flint: "Line Chart",
    channels: [
      ...position,
      allows("color"),
      allows("strokeDash", label),
      allows("opacity"),
      allows("detail"),
      ...panels,
    ],
    options: ["curve", "showPoints", ...lineOptions],
  },
  area: {
    flint: "Area Chart",
    channels: [...position, allows("color"), allows("opacity"), ...panels],
    options: ["curve", "overlap", "opacity", "independentPanels"],
  },
  stream: {
    flint: "Streamgraph",
    channels: [...position, needs("color"), ...panels],
    options: ["curve", "independentPanels"],
  },
  "range-area": {
    flint: "Range Area Chart",
    channels: [...position, needs("y2", numeric), allows("color"), ...panels],
    options: ["curve", "opacity", "independentPanels"],
  },
  sparkline: {
    flint: "Sparkline",
    channels: [...position, allows("color"), allows("detail"), ...panels],
    options: ["curve", "baseline"],
  },
  bump: {
    flint: "Bump Chart",
    channels: [...position, needs("color"), allows("detail"), ...panels],
    options: ["curve", "independentPanels"],
  },
  slope: {
    flint: "Slope Chart",
    channels: [...position, needs("color"), allows("detail"), ...panels],
    options: ["showPoints", ...lineOptions],
  },
  candlestick: {
    flint: "Candlestick Chart",
    channels: [
      needs("x", ordered),
      needs("open", numeric),
      needs("high", numeric),
      needs("low", numeric),
      needs("close", numeric),
      ...panels,
    ],
    options: ["independentPanels"],
  },
  calendar: {
    flint: "Calendar Heatmap",
    channels: [needs("x", ["date"]), needs("color", numeric)],
  },
  gantt: {
    flint: "Gantt Chart",
    channels: [
      needs("y", label),
      needs("x", ["date", ...numeric]),
      needs("x2", ["date", ...numeric]),
      allows("color"),
      allows("detail"),
      ...panels,
    ],
  },
  bar: {
    flint: "Bar Chart",
    channels: [
      needs("x"),
      needs("y", numeric),
      allows("color"),
      allows("opacity"),
      allows("detail"),
      ...panels,
    ],
    flippable: true,
    options: ["showValues", "independentPanels"],
  },
  "grouped-bar": {
    flint: "Grouped Bar Chart",
    channels: [
      needs("x"),
      needs("y", numeric),
      needs("group"),
      allows("color"),
      allows("detail"),
      ...panels,
    ],
    flippable: true,
    options: ["showValues", "independentPanels"],
  },
  lollipop: {
    flint: "Lollipop Chart",
    channels: [needs("x"), needs("y", numeric), allows("color"), ...panels],
    flippable: true,
    options: ["showValues", "independentPanels"],
  },
  "ranged-dot": {
    flint: "Ranged Dot Plot",
    channels: [needs("y"), needs("x", numeric), needs("color")],
    flippable: true,
    options: ["startAtZero", "logarithmic"],
  },
  bullet: {
    flint: "Bullet Chart",
    channels: [
      needs("y", label),
      needs("x", numeric),
      needs("goal", numeric),
      allows("color"),
      ...panels,
    ],
    options: ["independentPanels"],
  },
  radar: {
    flint: "Radar Chart",
    channels: [needs("x"), needs("y", numeric), allows("color"), ...panels],
    options: ["filled", "independentPanels"],
  },
  "stacked-bar": {
    flint: "Stacked Bar Chart",
    channels: [
      needs("x"),
      needs("y", numeric),
      needs("color"),
      allows("detail"),
      ...panels,
    ],
    flippable: true,
    options: ["stacking", "showValues", "independentPanels"],
  },
  pie: {
    flint: "Pie Chart",
    channels: [needs("color"), needs("size", numeric), ...panels],
    options: ["slices", "showValues"],
  },
  donut: {
    flint: "Donut Chart",
    channels: [needs("color"), needs("size", numeric), ...panels],
    options: ["slices", "innerRadius", "showValues"],
  },
  rose: {
    flint: "Rose Chart",
    channels: [needs("x"), needs("y", numeric), allows("color"), ...panels],
    options: ["slices", "showValues"],
  },
  waterfall: {
    flint: "Waterfall Chart",
    channels: [needs("x"), needs("y", numeric), allows("color"), ...panels],
    options: ["totals", "showValues", "independentPanels"],
  },
  pyramid: {
    flint: "Pyramid Chart",
    channels: [needs("y"), needs("x", numeric), needs("color")],
    options: ["showValues"],
  },
  histogram: {
    flint: "Histogram",
    channels: [needs("x", numeric), allows("color"), ...panels],
    options: ["bins", "independentPanels"],
  },
  density: {
    flint: "Density Plot",
    channels: [needs("x", numeric), allows("color"), ...panels],
    options: ["overlap", "opacity", "independentPanels"],
  },
  ridgeline: {
    flint: "Ridgeline Plot",
    channels: [needs("x", numeric), needs("y"), allows("color")],
    options: ["opacity"],
  },
  violin: {
    flint: "Violin Plot",
    channels: [needs("x"), needs("y", numeric), allows("color"), allows("row")],
    flippable: true,
    options: ["showPoints", "showMedian", "independentPanels"],
  },
  box: {
    flint: "Boxplot",
    channels: [
      needs("x"),
      needs("y", numeric),
      allows("color"),
      allows("opacity"),
      ...panels,
    ],
    flippable: true,
    options: ["whiskers", "showOutliers", "showPoints", ...lineOptions],
  },
  strip: {
    flint: "Strip Plot",
    channels: [
      needs("x"),
      needs("y", numeric),
      allows("color"),
      allows("size", numeric),
      ...panels,
    ],
    flippable: true,
    options: ["opacity", ...lineOptions],
  },
  cumulative: {
    flint: "ECDF Plot",
    channels: [
      needs("x", numeric),
      allows("color"),
      allows("detail"),
      ...panels,
    ],
    options: ["showPoints", "independentPanels"],
  },
  scatter: {
    flint: "Scatter Plot",
    channels: [
      needs("x", measured),
      needs("y", measured),
      allows("color"),
      allows("size", numeric),
      allows("shape", label),
      allows("opacity"),
      allows("detail"),
      ...panels,
    ],
    options: ["opacity", ...lineOptions],
  },
  regression: {
    flint: "Regression",
    channels: [...numbers, allows("color"), allows("size", numeric), ...panels],
    options: ["trend", ...lineOptions],
  },
  "connected-scatter": {
    flint: "Connected Scatter Plot",
    channels: [
      ...numbers,
      needs("order", ordered),
      allows("color"),
      allows("detail"),
      ...panels,
    ],
    options: lineOptions,
  },
  marginal: {
    flint: "Marginal Plot",
    channels: [
      ...numbers,
      allows("color"),
      allows("size", numeric),
      allows("shape", label),
      allows("opacity"),
    ],
    options: ["margins", "opacity", "bins", "startAtZero", "logarithmic"],
  },
  heatmap: {
    flint: "Heatmap",
    channels: [needs("x"), needs("y"), needs("color", numeric), ...panels],
    options: ["showValues"],
  },
  choropleth: {
    flint: "Choropleth",
    channels: [
      needs("place", label),
      needs("color"),
      allows("text"),
      allows("detail"),
    ],
    options: ["region", "detail", "classes", "onlyWithData"],
  },
  "point-map": {
    flint: "Map",
    channels: [
      needs("longitude", numeric),
      needs("latitude", numeric),
      allows("size", numeric),
      allows("color"),
      allows("shape", label),
      allows("opacity"),
      allows("text"),
      allows("order", ordered),
      allows("strokeWidth", numeric),
      allows("detail"),
    ],
    options: ["region", "opacity"],
  },
  table: { flint: "Table", channels: [] },
  "bar-table": {
    flint: "Bar Table",
    channels: [needs("y"), needs("x", numeric), allows("color"), ...panels],
    options: ["maxRows", "showShare"],
  },
  indicator: {
    flint: "KPI Card",
    channels: [
      needs("metric", label),
      needs("value", numeric),
      allows("goal", numeric),
    ],
    options: ["layout"],
  },
  // Flint only has it in another library, so Mora adds the line to its bars.
  combined: {
    flint: "Bar Chart",
    channels: [...position, needs("y2", numeric)],
    options: ["secondAxis", "curve", "showPoints"],
  },
  funnel: {
    flint: "Funnel Chart",
    engine: "echarts",
    channels: [needs("y"), needs("size", numeric)],
    options: ["showValues", "showShare"],
  },
  treemap: {
    flint: "Treemap",
    engine: "echarts",
    channels: [needs("color"), needs("size", numeric), allows("detail")],
    options: ["showValues"],
  },
  sunburst: {
    flint: "Sunburst Chart",
    engine: "echarts",
    channels: [
      needs("color"),
      needs("size", numeric),
      allows("group"),
      allows("detail"),
    ],
    options: ["showValues"],
  },
  tree: {
    flint: "Tree",
    engine: "echarts",
    channels: [needs("color"), allows("detail"), allows("size", numeric)],
    options: ["showValues"],
  },
  // It draws every column with numbers.
  "parallel-coordinates": {
    flint: "Parallel Coordinates",
    engine: "echarts",
    channels: [allows("color")],
  },
  gauge: {
    flint: "Gauge Chart",
    engine: "echarts",
    channels: [needs("value", numeric), allows("metric")],
    options: ["scaleStart", "scaleEnd"],
  },
  sankey: {
    flint: "Sankey Diagram",
    engine: "echarts",
    channels: [needs("x"), needs("y"), allows("size", numeric)],
    options: ["direction", "showValues"],
  },
  network: {
    flint: "Network Graph",
    engine: "echarts",
    channels: [needs("x"), needs("y"), allows("size", numeric)],
    options: ["arrangement"],
  },
} as const satisfies Partial<Record<ChartType, Definition>>;

/** Chart types that can be drawn. */
export type DrawableChartType = keyof typeof DEFINITIONS;

export const isDrawable = (type: ChartType): type is DrawableChartType =>
  type in DEFINITIONS;

/** Chart types that ECharts draws, because Vega-Lite does not have them. */
export type EChartsType = {
  [Type in DrawableChartType]: (typeof DEFINITIONS)[Type] extends {
    engine: "echarts";
  }
    ? Type
    : never;
}[DrawableChartType];

export const isECharts = (type: DrawableChartType): type is EChartsType =>
  "engine" in DEFINITIONS[type];

const SHOWN: Partial<Record<DrawableChartType, readonly OptionName[]>> = {
  slope: ["showPoints"],
  combined: ["showPoints"],
  radar: ["filled"],
  box: ["showOutliers"],
};
const AUTOMATIC: ReadonlySet<OptionName> = new Set([
  "startAtZero",
  "independentPanels",
  "secondAxis",
]);

/**
 * What a toggle does until the user changes it. `null` if it depends on the
 * data, so the interface does not say something that is not true.
 */
export const toggleDefault = (
  type: DrawableChartType,
  name: OptionName,
  directLabels: boolean,
): boolean | null => {
  if (AUTOMATIC.has(name)) return null;
  if (name === "showValues") return directLabels;
  return SHOWN[type]?.includes(name) ?? false;
};

/** Name of a chart type in Flint. */
export const flintName = (type: DrawableChartType): string =>
  DEFINITIONS[type].flint;

/** The options a chart type has. */
export const optionNames = (type: DrawableChartType): readonly OptionName[] => {
  const definition: Definition = DEFINITIONS[type];
  return definition.options ?? [];
};

/** What a chart type needs and what can be set in it. */
export const chartSpec = (type: DrawableChartType): ChartSpec => {
  const definition: Definition = DEFINITIONS[type];
  return {
    channels: definition.channels,
    flippable: definition.flippable ?? false,
    options: Object.fromEntries(
      optionNames(type).map((name) => [name, OPTIONS[name].spec]),
    ),
  };
};
