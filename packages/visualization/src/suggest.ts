import type {
  Chart,
  ChartChannel,
  Column,
  ColumnType,
  Encoding,
} from "@mora/core";

import {
  type ChannelSpec,
  chartSpec,
  type DrawableChartType,
  isDrawable,
  type OptionSpec,
} from "./chart-specs";
import { assigned, checkChart } from "./encodings";
import { ownMapId } from "./places";

/** They draw their rows one by one. The others add up those that share a place. */
const WITH_EVERY_ROW: ReadonlySet<DrawableChartType> = new Set([
  "candlestick",
  "gantt",
  "histogram",
  "density",
  "ridgeline",
  "violin",
  "box",
  "strip",
  "cumulative",
  "scatter",
  "regression",
  "connected-scatter",
  "marginal",
  "parallel-coordinates",
  "point-map",
  "table",
]);

/** Columns that are recognized by their name, in both languages of the app. */
const NAMES: Partial<Record<ChartChannel, RegExp>> = {
  latitude: /^lat/i,
  longitude: /^(lon|lng)/i,
  open: /^(open|apertura)/i,
  high: /^(high|m[aá]x|alto)/i,
  low: /^(low|m[ií]n|bajo)/i,
  close: /^(close|cierre)/i,
  goal: /^(goal|target|meta|objetivo)/i,
};

const isFigure = (type: ColumnType) =>
  type === "number" || type === "percentage";

const onlyFigures = ({ accepts }: ChannelSpec) => accepts.every(isFigure);

/** What fits better in a channel, from best to worst. */
const preferred = (
  type: DrawableChartType,
  { channel, accepts }: ChannelSpec,
): readonly ColumnType[] => {
  if (channel === "place") return ["place", "text"];
  if (type === "choropleth" && channel === "color")
    return ["percentage", "number", "text"];
  // A figure is rarely a category, and it is needed to measure something.
  return accepts[0] === "date" && accepts.includes("text")
    ? ["date", "text", "place", "number", "percentage"]
    : accepts;
};

const isValid = (spec: OptionSpec, value: string | number | boolean) => {
  if (spec.kind === "toggle") return typeof value === "boolean";
  if (spec.kind === "choice") return spec.choices.some((one) => one === value);
  return typeof value === "number" && value >= spec.min && value <= spec.max;
};

/** The settings that a chart type does not have, or with a value it does not take. */
export const invalidOptions = (
  type: DrawableChartType,
  values: Chart["options"],
): string[] => {
  const options = new Map<string, OptionSpec>(
    Object.entries(chartSpec(type).options),
  );
  return Object.entries(values).flatMap(([name, value]) => {
    const spec = options.get(name);
    return spec && isValid(spec, value) ? [] : [name];
  });
};

/**
 * A chart of a type with the columns that fit it better. From another chart it
 * keeps what the new one can use. What is missing is left empty, and
 * `checkChart` says it.
 */
export const fillChart = (
  type: DrawableChartType,
  datasetId: string,
  columns: readonly Column[],
  previous?: Chart,
): Chart => {
  const { channels } = chartSpec(type);
  const invalid = new Set(invalidOptions(type, previous?.options ?? {}));
  if (previous && ownMapId({ type, options: previous.options }) !== null)
    invalid.delete("region");
  const sums = !WITH_EVERY_ROW.has(type);
  const before =
    previous?.datasetId === datasetId
      ? assigned(previous).map(([channel, encoding]) => ({ channel, encoding }))
      : [];
  const typeOf = (name: string) =>
    columns.find((column) => column.name === name)?.type;
  const free = new Set(columns.map(({ name }) => name));
  const encodings: Chart["encodings"] = {};

  const assign = (spec: ChannelSpec, { name, type: kind }: Column) => {
    const earlier = before.find(({ encoding }) => encoding.column === name);
    // The color of a map is a figure for each place.
    const isShade =
      type === "choropleth" && spec.channel === "color" && isFigure(kind);
    const calculated: Encoding["aggregation"] =
      earlier?.encoding.aggregation ??
      (kind === "percentage" ? "average" : "sum");
    encodings[spec.channel] = {
      column: name,
      aggregation: sums && (onlyFigures(spec) || isShade) ? calculated : null,
    };
    free.delete(name);
  };

  for (const spec of channels) {
    const same = before.find(({ channel }) => channel === spec.channel);
    const kind = same && typeOf(same.encoding.column);
    if (!same || !kind || !free.has(same.encoding.column)) continue;
    if (spec.accepts.includes(kind))
      assign(spec, { name: same.encoding.column, type: kind });
  }

  const missing = channels.filter(
    ({ channel, required }) => required && !encodings[channel],
  );
  const used = new Set(before.map(({ encoding }) => encoding.column));
  const candidates = columns.toSorted(
    (one, other) => Number(used.has(other.name)) - Number(used.has(one.name)),
  );
  const fitsIn = (spec: ChannelSpec) => {
    // Something cannot start on a date and end in a figure.
    const start = spec.channel === "x2" ? encodings.x : undefined;
    return preferred(type, spec)
      .filter((kind) => !start || kind === typeOf(start.column))
      .flatMap((kind) =>
        candidates.filter(
          (column) => column.type === kind && free.has(column.name),
        ),
      );
  };
  for (const spec of missing) {
    const named = fitsIn(spec).find(({ name }) =>
      NAMES[spec.channel]?.test(name),
    );
    if (named) assign(spec, named);
  }
  // First the channels that accept less, so the others do not take their column.
  const pending = missing
    .filter(({ channel }) => !encodings[channel])
    .toSorted((one, other) => one.accepts.length - other.accepts.length);
  for (const spec of pending) {
    const [best] = fitsIn(spec);
    if (best) assign(spec, best);
  }

  // Without figures, the rows of each category can still be counted.
  const uncounted = pending.find(
    (spec) => onlyFigures(spec) && !encodings[spec.channel],
  );
  const category = assigned({ type, datasetId, encodings, options: {} })[0];
  const isAlone =
    pending.filter(({ channel }) => !encodings[channel]).length === 1;
  if (sums && uncounted && category && isAlone)
    encodings[uncounted.channel] = {
      column: category[1].column,
      aggregation: "count",
    };

  return {
    type,
    datasetId,
    encodings,
    options: Object.fromEntries(
      Object.entries(previous?.options ?? {}).filter(
        ([name]) => !invalid.has(name),
      ),
    ),
  };
};

/** The chart to start with: how something changes, if there are dates, or a comparison. */
export const suggestChart = (
  datasetId: string,
  columns: readonly Column[],
): Chart | undefined => {
  const hasDate = columns.some(({ type }) => type === "date");
  const types: DrawableChartType[] = hasDate
    ? ["line", "bar", "histogram", "table"]
    : ["bar", "histogram", "table"];
  return columns.length === 0
    ? undefined
    : types
        .map((type) => fillChart(type, datasetId, columns))
        .find(
          (chart) =>
            isDrawable(chart.type) && checkChart(chart, columns).length === 0,
        );
};
