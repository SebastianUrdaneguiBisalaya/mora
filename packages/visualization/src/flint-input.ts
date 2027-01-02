import type {
  Boundaries,
  ChartAssemblyInput,
  ChartWarning,
} from "flint-chart/core";

import type { ChartTheme } from "@mora/chart-themes";
import {
  type Cell,
  type Chart,
  type ChartChannel,
  type Column,
  type Encoding,
  type MapShapes,
  type Size,
  toComparable,
} from "@mora/core";

import {
  type ChannelSpec,
  chartSpec,
  type DrawableChartType,
  flintName,
  flintOption,
  isECharts,
  optionNames,
} from "./chart-specs";
import { assigned, channelsFor, columnNameOf, isMeasure } from "./encodings";
import { type FieldReader, fieldReader } from "./marks";
import {
  findDepartment,
  locate,
  MAP_REGIONS,
  type MapRegion,
  placeFinder,
} from "./places";
import { arePositions, rank } from "./ranking";
import { toFlintTheme } from "./themes";

type FlintRow = Record<string, Cell>;
type SemanticTypes = NonNullable<ChartAssemblyInput["semantic_types"]>;
type SemanticType = SemanticTypes[string];

/** A chart of a type this package draws. */
export type DrawableChart = Chart & { type: DrawableChartType };

/** Texts in the language of the chart. */
export interface ChartLabels {
  language: string;
  /** Goes before who drew the boundaries of a map. */
  boundaries: string;
  /** Name of what has no name. */
  empty: string;
  /** Title of the positions calculated from a column. */
  rankedBy: (title: string) => string;
  /** A cell as the user reads it, for the charts that only take texts. */
  display: (cell: Cell, type: Column["type"]) => string;
}

/** A chart with the data it draws, after `chartSteps`. */
export interface ChartData {
  columns: readonly Column[];
  /** Each row has its cells in the order of `columns`. */
  rows: readonly (readonly Cell[])[];
  /** What the chart calls a column. By default, its own name. */
  titles?: Readonly<Record<string, string>>;
  /** The map of the user that the chart draws, if it uses one. */
  map?: OwnMap | null;
}

/** A map the user downloaded or imported. */
export interface OwnMap {
  shapes: MapShapes;
  /** Who drew it. Empty if unknown. */
  credit: string;
}

/** Measures that can be missing: they leave a gap, and not a missing row. */
const WITH_GAPS: Partial<Record<DrawableChartType, readonly ChartChannel[]>> = {
  line: ["y"],
  sparkline: ["y"],
  combined: ["y", "y2"],
};

/** The rows that have everything the chart needs to draw them. */
export const drawableRows = (
  chart: DrawableChart,
  { columns, rows }: ChartData,
): ChartData["rows"] => {
  const required = chartSpec(chart.type)
    .channels.filter(
      ({ channel, required: isRequired }) =>
        isRequired && !WITH_GAPS[chart.type]?.includes(channel),
    )
    .map(({ channel }) => {
      const encoding = chart.encodings[channel];
      return columns.findIndex(
        ({ name }) => encoding && name === columnNameOf(encoding),
      );
    });
  return rows.filter((row) =>
    required.every((index) => (row[index] ?? null) !== null),
  );
};

/** Flint's name for the channels that have another one. */
const channelName = (type: DrawableChartType, channel: ChartChannel) => {
  if (type === "gauge") return channel === "value" ? "size" : "column";
  return channel === "place" ? "id" : channel;
};

const YEAR_HEADERS = new Set(["ano", "anio", "year"]);

/** Whether a number is a year, which is written without separators. */
const isYear = (name: string, cells: readonly Cell[]) =>
  YEAR_HEADERS.has(toComparable(name)) &&
  cells.every(
    (cell) =>
      cell === null ||
      (Number.isInteger(cell) && Number(cell) >= 1000 && Number(cell) < 3000),
  );

const DAY_LENGTH = "2026-01-31".length;

/**
 * What a date means. The data engine writes a month or a year as its first
 * day, so several dates that are all first days are months or years.
 */
const dateType = (cells: readonly Cell[]) => {
  const dates = [...new Set(cells.filter((cell) => cell !== null))].map(String);
  if (dates.some((date) => date.length > DAY_LENGTH)) return "DateTime";
  if (dates.length < 2) return "Date";
  if (dates.every((date) => date.endsWith("-01-01"))) return "Year";
  return dates.every((date) => date.endsWith("-01")) ? "YearMonth" : "Date";
};

/** The bump chart draws positions, not values. */
const isRanked = (type: DrawableChartType, channel: ChartChannel | undefined) =>
  type === "bump" && channel === "y";

const semanticType = (
  { name, type }: Column,
  cells: readonly Cell[],
  channel: ChartChannel | undefined,
  chartType: DrawableChartType,
): SemanticType => {
  if (channel === "longitude") return "Longitude";
  if (channel === "latitude") return "Latitude";
  if (isRanked(chartType, channel)) return "Rank";
  switch (type) {
    case "percentage":
      return { semanticType: "Percentage", percentScale: "fraction" };
    case "number":
      return isYear(name, cells) ? "Year" : "Quantity";
    case "date":
      return dateType(cells);
    default:
      return "Category";
  }
};

const PREFIXES: Record<string, number> = {
  Year: "2026".length,
  YearMonth: "2026-01".length,
};

/** The column as Flint reads it best: `2026` for a year and `2026-01` for a month. */
const cellReader = (type: SemanticType): ((cell: Cell) => Cell) => {
  const length = typeof type === "string" ? PREFIXES[type] : undefined;
  return length === undefined
    ? (cell) => cell
    : (cell) => (cell === null ? null : String(cell).slice(0, length));
};

/** What Vega reads as a path or the end of a name. */
const UNSAFE = [".", "[", "]", "\\", '"', "'"];
/** First character for private use in Unicode, where the unsafe ones hide. */
const PRIVATE = 0xe000;
/** Tells apart two columns with the same title. Also private. */
const REPEATED = String.fromCharCode(PRIVATE + UNSAFE.length);

/**
 * A name of field that Vega accepts. It keeps the length and the look of the
 * title because some of Flint's charts write it instead of the title.
 */
const fieldName = (title: string) =>
  Array.from(title, (character) => {
    const index = UNSAFE.indexOf(character);
    return index < 0 ? character : String.fromCharCode(PRIVATE + index);
  }).join("");

/** Brings back, in a finished SVG, the characters `fieldName` hid. */
export const restoreTitles = (svg: string): string =>
  svg.replace(/[\ue000-\ue006]/g, (character) => {
    const original = UNSAFE[character.charCodeAt(0) - PRIVATE] ?? "";
    return original === '"' || original === "'"
      ? `&#${original.charCodeAt(0)};`
      : original;
  });

/** Loaded only when a chart needs it. */
const peruBoundaries = async (label: string): Promise<Boundaries> => ({
  values: (await import("./boundaries/peru.json")).default,
  ids: "as-is",
  attribution: { text: `${label}: Natural Earth` },
});

/** A longer credit would not fit at the foot. The whole one is in the settings. */
const MAX_CREDIT = 110;

const ownBoundaries = (
  { shapes, credit }: OwnMap,
  label: string,
): Boundaries => ({
  values: shapes,
  ids: "as-is",
  ...(credit !== "" && {
    attribution: { text: `${label}: ${shorten(credit)}` },
  }),
});

/** Takes the middle out, because the source is at the start and the license at the end. */
const shorten = (credit: string) =>
  credit.length <= MAX_CREDIT
    ? credit
    : `${credit.slice(0, MAX_CREDIT - 41).trimEnd()}… ${credit.slice(-40).trimStart()}`;

/** The axes that measure something. The others order or separate. */
const measuredAxes = (
  channels: readonly ChannelSpec[],
  typeOf: (channel: ChartChannel) => Column["type"] | undefined,
) =>
  channels.flatMap(({ channel, accepts }) => {
    const type = typeOf(channel);
    return (channel === "x" || channel === "y") &&
      !accepts.includes("text") &&
      (type === "number" || type === "percentage")
      ? [channel]
      : [];
  });

/** The stored options that the chart type has and whose value is valid, for Flint. */
const properties = (
  { type, options }: DrawableChart,
  axes: readonly ChartChannel[],
): Record<string, unknown> => {
  const entries = optionNames(type).flatMap((name): [string, unknown][] => {
    const value = options[name];
    const { spec, property, perAxis, values } = flintOption(name);
    if (spec.kind === "toggle") {
      if (typeof value !== "boolean") return [];
      return perAxis
        ? axes.map((axis) => [`${property}_${axis}`, value])
        : [[property, value]];
    }
    if (spec.kind === "number")
      return typeof value === "number" &&
        value >= spec.min &&
        value <= spec.max &&
        (!spec.integer || Number.isInteger(value))
        ? [[property, value]]
        : [];
    const chosen = typeof value === "string" ? values?.[value] : undefined;
    return chosen === undefined ? [] : [[property, chosen]];
  });
  return Object.fromEntries(entries);
};

const wantedRegion = ({ options }: DrawableChart): MapRegion =>
  MAP_REGIONS.find((region) => region === options.region) ?? "auto";

/**
 * Writes a chart of Mora as Flint asks for it. Dates, years and places are
 * written the way Flint recognizes them, and each column says what it means.
 */
export const toFlintInput = async (
  chart: DrawableChart,
  { columns, rows: unsorted, titles = {}, map: ownMap }: ChartData,
  size: Size,
  labels: ChartLabels,
  theme: ChartTheme,
): Promise<{
  input: ChartAssemblyInput;
  warnings: ChartWarning[];
  readers: FieldReader[];
}> => {
  const encodings = assigned(chart).flatMap(([channel, encoding]) => {
    const index = columns.findIndex(
      ({ name }) => name === columnNameOf(encoding),
    );
    return index < 0 ? [] : [{ channel, index }];
  });
  const assignedIndexes = [...new Set(encodings.map(({ index }) => index))];
  const usedBy = (type: DrawableChartType): number[] => {
    // A table has no channels: it shows every column.
    if (type === "table") return columns.map((_, index) => index);
    if (type !== "parallel-coordinates") return assignedIndexes;
    const measures = columns.flatMap((column, index) =>
      isMeasure(column, chart) ? [index] : [],
    );
    return [...assignedIndexes, ...measures];
  };
  const used = usedBy(chart.type);

  // The charts of ECharts only take texts as categories, in order of appearance.
  const isText = (channel: ChartChannel | undefined) =>
    isECharts(chart.type) &&
    channel !== undefined &&
    channel !== "size" &&
    channel !== "value";
  const dates = encodings.flatMap(({ channel, index }) =>
    isText(channel) && columns[index]?.type === "date" ? [index] : [],
  );
  const rows =
    dates.length === 0
      ? unsorted
      : unsorted.toSorted((a, b) => {
          const [one, other] = [a, b].map((row) =>
            dates.map((index) => String(row[index] ?? "")).join(" "),
          );
          return (one ?? "") < (other ?? "") ? -1 : Number(one !== other);
        });

  const region = wantedRegion(chart);
  let map: Record<string, unknown> =
    region === "auto" || region === "peru" ? { region: undefined } : { region };
  let isPeru = region === "peru";
  // Flint does not know the places of these maps.
  let findPlace = ownMap ? placeFinder(ownMap.shapes) : undefined;

  const keys = new Map<number, string>();
  const warnings: ChartWarning[] = [];
  const taken = new Set<string>();
  // Series compete inside each period and each panel.
  const periodIndexes = encodings
    .filter(({ channel }) => ["x", "column", "row"].includes(channel))
    .map(({ index }) => index);
  const periods = rows.map((row) =>
    JSON.stringify(periodIndexes.map((index) => row[index] ?? null)),
  );
  const fields = used.flatMap((index) => {
    const column = columns[index];
    if (!column) return [];
    const channel = encodings.find((item) => item.index === index)?.channel;
    const values = rows.map((row) => row[index] ?? null);
    const mustRank =
      isRanked(chart.type, channel) && !arePositions(column.name, values);
    const cells = mustRank ? rank(values, periods) : values;
    const ownTitle = titles[column.name] ?? column.name;
    const title = mustRank ? labels.rankedBy(ownTitle) : ownTitle;
    let key = fieldName(title);
    while (taken.has(key)) key += REPEATED;
    taken.add(key);
    keys.set(index, key);
    const semantic = isText(channel)
      ? "Category"
      : semanticType(column, cells, channel, chart.type);
    let read = isText(channel)
      ? (cell: Cell) => labels.display(cell, column.type)
      : cellReader(semantic);
    // Without a name, a series without one would be called `null`.
    const isLabel =
      chart.type !== "table" &&
      (isText(channel) || column.type === "text" || column.type === "place");
    if (chart.type === "choropleth" && channel === "place") {
      if (!findPlace) {
        const located = locate(cells, region);
        isPeru = located.region === "peru";
        if (isPeru) findPlace = findDepartment;
        if (located.region === "world") map = { region: "world" };
        read = located.keyOf;
      }
      const find = findPlace;
      if (find) read = (cell) => find(String(cell)) ?? cell;
      // Flint only checks the places of its own maps.
      if (find && cells.some((cell) => !find(String(cell))))
        warnings.push({
          severity: "warning",
          code: "map-unmatched-keys",
          message: "Not in the map",
          field: key,
        });
    }
    const drawn = cells.map((cell) =>
      cell === null && isLabel ? labels.empty : read(cell),
    );
    return [
      {
        key,
        title,
        semantic,
        cells: drawn,
        // A position is not a cell of the data.
        reader: mustRank
          ? null
          : fieldReader(key, column, values, drawn, title),
      },
    ];
  });
  if (ownMap) map = { boundaries: ownBoundaries(ownMap, labels.boundaries) };
  else if (isPeru)
    map = { boundaries: await peruBoundaries(labels.boundaries) };

  const typeAt = (channel: ChartChannel) => {
    const found = encodings.find((item) => item.channel === channel);
    return found && columns[found.index]?.type;
  };
  const axes = measuredAxes(
    channelsFor(
      chart,
      (encoding: Encoding) =>
        columns.find(({ name }) => name === columnNameOf(encoding))?.type,
    ),
    typeAt,
  );
  const isMap = chart.type === "choropleth" || chart.type === "point-map";

  // With its own maps Flint leaves out the places it does not know. With
  // others it does not, and their values would change the colors of the rest.
  const placeIndex = encodings.find(
    ({ channel }) => channel === "place",
  )?.index;
  const isDrawn = (row: readonly Cell[]) =>
    chart.type !== "choropleth" ||
    !findPlace ||
    placeIndex === undefined ||
    findPlace(String(row[placeIndex])) !== undefined;
  const values = rows.flatMap((cells, row): FlintRow[] =>
    isDrawn(cells)
      ? [
          Object.fromEntries(
            fields.map((field) => [field.key, field.cells[row] ?? null]),
          ),
        ]
      : [],
  );

  // Mora draws the line of a combined chart over the bars.
  const isInFlint = ({ channel }: { channel: ChartChannel }) =>
    chart.type !== "combined" || channel !== "y2";

  const input: ChartAssemblyInput = {
    data: { values },
    semantic_types: Object.fromEntries(
      fields.map(({ key, semantic }) => [key, semantic]),
    ),
    field_display_names: Object.fromEntries(
      fields.map(({ key, title }) => [key, title]),
    ),
    chart_spec: {
      chartType: flintName(chart.type),
      encodings: Object.fromEntries(
        encodings
          .filter(isInFlint)
          .map(({ channel, index }) => [
            channelName(chart.type, channel),
            { field: keys.get(index) ?? "" },
          ]),
      ),
      chartProperties: {
        ...properties(chart, axes),
        ...(isMap ? map : {}),
        // Its values would be over the line.
        ...(chart.type === "combined" && { showValueLabels: false }),
      },
      baseSize: size,
      canvasSize: size,
    },
    theme_spec: toFlintTheme(theme),
    options: { locale: labels.language },
  };
  return {
    input,
    warnings,
    readers: fields.flatMap(({ reader }) => (reader ? [reader] : [])),
  };
};
