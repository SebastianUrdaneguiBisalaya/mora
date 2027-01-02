import {
  type Chart,
  type ChartChannel,
  chartChannelSchema,
  type Column,
  type ColumnType,
  type Encoding,
  type Step,
} from "@mora/core";

import { type ChannelSpec, chartSpec, isDrawable } from "./chart-specs";

/** Name of the column that `chartSteps` leaves for an encoding. */
export const columnNameOf = ({ column, aggregation }: Encoding): string =>
  aggregation === null ? column : `${aggregation}(${column})`;

/** The channels of a chart that have a column, with it. */
export const assigned = ({ encodings }: Chart): [ChartChannel, Encoding][] =>
  chartChannelSchema.options.flatMap((channel) => {
    const encoding = encodings[channel];
    return encoding ? [[channel, encoding]] : [];
  });

const unique = <T>(items: T[], key: (item: T) => string): T[] => [
  ...new Map(items.map((item) => [key(item), item])).values(),
];

/**
 * Steps that calculate what a chart adds up or counts. They run after the
 * project's own, in the data engine, so a large table is reduced before it
 * leaves SQLite. Empty if the chart draws the rows as they are.
 */
export const chartSteps = (chart: Chart): Step[] => {
  const encodings = assigned(chart).map(([, encoding]) => encoding);
  const aggregated = encodings.filter(({ aggregation }) => aggregation);
  if (aggregated.length === 0) return [];
  return [
    {
      kind: "group",
      by: unique(
        encodings.filter(({ aggregation }) => aggregation === null),
        ({ column }) => column,
      ).map(({ column }) => ({ column, unit: null })),
      aggregates: unique(aggregated, columnNameOf).flatMap((encoding) =>
        encoding.aggregation === null
          ? []
          : [
              {
                name: columnNameOf(encoding),
                column: encoding.column,
                aggregation: encoding.aggregation,
              },
            ],
      ),
    },
  ];
};

/** Why a chart cannot be drawn with the columns it has. */
export type ChartProblem =
  /** The type belongs to another engine, still to come. */
  | { reason: "unsupported-type" }
  /** No row has a value in every column the chart needs. */
  | { reason: "no-data" }
  /** Parallel coordinates compare several columns with numbers, at least two. */
  | { reason: "few-measures" }
  /** The map it draws was deleted. */
  | { reason: "missing-map" }
  /** In a Sankey diagram nothing can flow back to where it came from. */
  | { reason: "circular-flow" }
  | {
      /** No column assigned, one that no longer exists, or one of another type. */
      reason: "missing-channel" | "missing-column" | "wrong-type";
      channel: ChartChannel;
      accepts: readonly ColumnType[];
    };

/** Whether parallel coordinates give an axis to a column. */
export const isMeasure = ({ name, type }: Column, chart: Chart): boolean =>
  (type === "number" || type === "percentage") &&
  !assigned(chart).some(([, encoding]) => columnNameOf(encoding) === name);

const swapped = (channels: readonly ChannelSpec[]): ChannelSpec[] => {
  const other: Partial<Record<ChartChannel, ChartChannel>> = { x: "y", y: "x" };
  return channels.map((spec) => ({
    ...spec,
    channel: other[spec.channel] ?? spec.channel,
  }));
};

/** What each channel takes, sideways if that is how its columns fit. */
export const channelsFor = (
  chart: Chart,
  typeOf: (encoding: Encoding) => ColumnType | undefined,
): readonly ChannelSpec[] => {
  if (!isDrawable(chart.type)) return [];
  const { channels, flippable } = chartSpec(chart.type);
  const fits = (specs: readonly ChannelSpec[]) =>
    specs.every(({ channel, accepts }) => {
      if (channel !== "x" && channel !== "y") return true;
      const encoding = chart.encodings[channel];
      const type = encoding && typeOf(encoding);
      return type === undefined || accepts.includes(type);
    });
  const sideways = swapped(channels);
  return flippable && !fits(channels) && fits(sideways) ? sideways : channels;
};

const typeIn =
  (columns: readonly Column[]) =>
  ({ column, aggregation }: Encoding): ColumnType | undefined => {
    const type = columns.find(({ name }) => name === column)?.type;
    return type && aggregation === "count" ? "number" : type;
  };

/** What each channel of a chart takes, with the columns the user sees. */
export const channelsOf = (
  chart: Chart,
  columns: readonly Column[],
): readonly ChannelSpec[] => channelsFor(chart, typeIn(columns));

/**
 * What prevents a chart from being drawn, if anything. `columns` are the ones
 * before `chartSteps`, that is, those the user sees.
 */
export const checkChart = (
  chart: Chart,
  columns: readonly Column[],
): ChartProblem[] => {
  if (!isDrawable(chart.type)) return [{ reason: "unsupported-type" }];
  const typeOf = typeIn(columns);
  const fewMeasures: ChartProblem[] =
    chart.type === "parallel-coordinates" &&
    columns.filter((column) => isMeasure(column, chart)).length < 2
      ? [{ reason: "few-measures" }]
      : [];
  const inChannels = channelsFor(chart, typeOf).flatMap(
    ({ channel, required, accepts }): ChartProblem[] => {
      const encoding = chart.encodings[channel];
      if (!encoding)
        return required
          ? [{ reason: "missing-channel", channel, accepts }]
          : [];
      const type = typeOf(encoding);
      if (!type) return [{ reason: "missing-column", channel, accepts }];
      return accepts.includes(type)
        ? []
        : [{ reason: "wrong-type", channel, accepts }];
    },
  );
  return [...fewMeasures, ...inChannels];
};
